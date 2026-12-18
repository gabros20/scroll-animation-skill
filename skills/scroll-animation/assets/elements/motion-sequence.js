// @ts-check
/**
 * <motion-pin><div data-pin-stage>
 *   <motion-sequence data-manifest="/seq/manifest.json">
 *     <img src="/seq/0001.webp" alt="…" width="1600" height="900">   the poster: frame one, always in the HTML
 *   </motion-sequence>
 * </div></motion-pin>
 *
 * An image sequence scrubbed by its pin's progress (elements/motion-pin) on a canvas over the poster. Frames come
 * from `scroll-animation media sequence` (manifest.json: count, width, height, frames). Prefer it to a scrubbed video
 * for short rendered moves: the frame is exact at any speed and no play() can be refused (Low Power Mode).
 *
 * - Fetches when within 1.5 viewports, as compressed blobs: frame one, the next 12, the last, then coarse to fine.
 *   Decodes and draws only after the page has arrived (core/arrival.js), never while prerendered.
 * - Decodes two frames at a time, never a burst (24 at once stalled Chromium's main thread 149 ms), resized to the
 *   canvas, in one worker (media/sequence-worker.js; CSP: worker-src 'self'). Two in flight on the main thread
 *   stalled it 23–26 ms in Chromium and WebKit (a dropped frame); through the worker, 5–9 ms (references/media.md).
 *   Falls back to the main thread when the worker can't start or hasn't said hello within 2 s.
 * - Decoded frames live in a window sized by a memory budget (24 MiB per GB of navigator.deviceMemory, 24–192 MiB,
 *   64 MiB unknown), mostly ahead of the direction of travel; every evicted ImageBitmap is closed.
 * - The canvas's backing store is its CSS size × min(DPR, 2), never finer than the frames, never above 4096².
 * - State: data-state = idle | loading | ready (the canvas shows over the poster from ready); data-frame on the canvas.
 * Reduced motion: the poster only; nothing is fetched.
 */
import { afterArrival } from '../core/arrival.js';
import { prefersReducedMotion } from '../core/reduced.js';

/** @type {Map<number, (r: { bitmap?: ImageBitmap, error?: string }) => void>} */ const jobs = new Map();
let jobId = 0;
/** @type {Promise<Worker | null> | null} */ let starting = null;
/** One worker for every sequence on the page; null where workers can't run (a CSP without worker-src, an error). */
const workerReady = () =>
  (starting ??= new Promise((resolve) => {
    /** @type {Worker} */ let w;
    try {
      w = new Worker(new URL('../media/sequence-worker.js', import.meta.url));
    } catch {
      return resolve(null);
    }
    const fail = () => { w.terminate(); jobs.forEach((done) => done({ error: 'no worker' })); jobs.clear(); resolve(null); };
    const timer = setTimeout(fail, 2000);
    w.onerror = fail;
    w.onmessage = ({ data }) => {
      if (data.hello) { clearTimeout(timer); return resolve(w); }
      jobs.get(data.id)?.(data);
      jobs.delete(data.id);
    };
  }));
/** @param {Blob} blob @param {number} width @param {number} height @returns {Promise<ImageBitmap>} */
async function decode(blob, width, height) {
  const w = await workerReady();
  if (!w) return createImageBitmap(blob, { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' });
  const id = ++jobId;
  return new Promise((resolve, reject) => {
    jobs.set(id, (r) => (r.bitmap ? resolve(r.bitmap) : createImageBitmap(blob).then(resolve, reject)));
    w.postMessage({ id, blob, width, height });
  });
}

export class MotionSequence extends HTMLElement {
  /** @type {AbortController | null} */ #life = null;
  /** @type {{ count: number, width: number, height: number, frames: string[] } | null} */ #m = null;
  /** @type {(Blob | undefined)[]} */ #blobs = [];
  /** @type {Map<number, ImageBitmap>} */ #bitmaps = new Map();
  /** @type {Set<number>} */ #decoding = new Set();
  #target = 0; #drawn = -1; #dir = 1; #cap = 2; #w = 0; #h = 0; #live = false;
  /** @type {HTMLCanvasElement | null} */ #canvas = null;

  async connectedCallback() {
    if (prefersReducedMotion() || !this.dataset.manifest) return;
    this.#life = new AbortController();
    const { signal } = this.#life;
    this.dataset.state = 'idle';
    const warm = new IntersectionObserver(([e]) => e.isIntersecting && (warm.disconnect(), this.#load(signal)), { rootMargin: '150% 0px' });
    warm.observe(this);
    signal.addEventListener('abort', () => warm.disconnect());
    /** @type {any} */ const pin = this.closest('motion-pin');
    afterArrival(() => {
      this.#live = true;
      const off = pin?.onProgress?.((/** @type {number} */ p) => this.#seek(p));
      signal.addEventListener('abort', () => off?.());
      this.#pump();
    }, signal);
  }

  disconnectedCallback() {
    this.#life?.abort();
    this.#life = null;
    this.#bitmaps.forEach((b) => b.close());
    this.#bitmaps.clear();
  }

  /** @param {AbortSignal} signal */
  async #load(signal) {
    this.dataset.state = 'loading';
    const base = new URL(/** @type {string} */ (this.dataset.manifest), location.href);
    /** @type {{ count: number, width: number, height: number, frames: string[] }} */
    const m = (this.#m = await (await fetch(base, { signal })).json());
    this.#fit();
    const order = [...new Set([0, ...Array.from({ length: 12 }, (_, i) => i + 1), m.count - 1, ...coarseToFine(m.count)])].filter((i) => i < m.count);
    let next = 0;
    const fetchOne = async () => {
      while (next < order.length && !signal.aborted) {
        const i = order[next++];
        try { this.#blobs[i] = await (await fetch(new URL(m.frames[i], base), { signal })).blob(); } catch { return; }
        this.#pump();
      }
    };
    await Promise.all([fetchOne(), fetchOne(), fetchOne(), fetchOne()]);
  }

  #fit() {
    const m = this.#m;
    if (!m) return;
    this.#canvas ??= this.querySelector('canvas') ?? this.appendChild(Object.assign(document.createElement('canvas'), { ariaHidden: 'true' }));
    const scale = Math.min(devicePixelRatio || 1, 2);
    const box = this.getBoundingClientRect();
    this.#w = Math.min(m.width, Math.round(box.width * scale), 4096);
    this.#h = Math.min(Math.round((this.#w * m.height) / m.width), 4096);
    Object.assign(this.#canvas, { width: this.#w, height: this.#h });
    const mib = /** @type {any} */ (navigator).deviceMemory;
    const budget = (mib ? Math.min(192, Math.max(24, mib * 24)) : 64) * 1024 * 1024;
    this.#cap = Math.max(2, Math.floor(budget / (this.#w * this.#h * 4)));
  }

  /** @param {number} p */
  #seek(p) {
    const m = this.#m;
    if (!m) return;
    const target = Math.round(p * (m.count - 1));
    if (target !== this.#target) this.#dir = target > this.#target ? 1 : -1;
    this.#target = target;
    this.#pump();
  }

  #pump() {
    const m = this.#m;
    if (!m || !this.#live) return;
    // The window: ¾ ahead in the direction of travel. Decode what's missing, two at a time; evict what's outside.
    const ahead = Math.ceil(this.#cap * 0.75), behind = this.#cap - ahead;
    const lo = Math.max(0, this.#target - (this.#dir > 0 ? behind : ahead));
    const hi = Math.min(m.count - 1, lo + this.#cap - 1);
    for (const [i, b] of this.#bitmaps) if (i < lo || i > hi) { b.close(); this.#bitmaps.delete(i); }
    const wanted = [];
    for (let d = 0; d <= hi - lo; d++) for (const i of [this.#target + d * this.#dir, this.#target - d * this.#dir]) if (i >= lo && i <= hi) wanted.push(i);
    for (const i of wanted) {
      if (this.#decoding.size >= 2) break;
      const blob = this.#blobs[i];
      if (!blob || this.#bitmaps.has(i) || this.#decoding.has(i)) continue;
      this.#decoding.add(i);
      decode(blob, this.#w, this.#h).then((bitmap) => {
        this.#decoding.delete(i);
        if (!this.#life || i < lo - this.#cap || i > hi + this.#cap) return bitmap.close();
        this.#bitmaps.get(i)?.close();
        this.#bitmaps.set(i, bitmap);
        this.#draw();
        this.#pump();
      }, () => this.#decoding.delete(i));
    }
    this.#draw();
  }

  #draw() {
    let best = -1;
    for (const i of this.#bitmaps.keys()) if (best < 0 || Math.abs(i - this.#target) < Math.abs(best - this.#target)) best = i;
    if (best < 0 || best === this.#drawn || !this.#canvas) return;
    const ctx = this.#canvas.getContext('2d');
    ctx?.drawImage(/** @type {ImageBitmap} */ (this.#bitmaps.get(best)), 0, 0, this.#w, this.#h);
    this.#drawn = best;
    this.#canvas.dataset.frame = String(best);
    if (this.dataset.state !== 'ready') this.dataset.state = 'ready';
  }
}

/** @param {number} n */
function coarseToFine(n) {
  const out = [];
  for (let step = 64; step >= 1; step /= 2) for (let i = 0; i < n; i += step) out.push(i);
  return out;
}

if (!customElements.get('motion-sequence')) customElements.define('motion-sequence', MotionSequence);
