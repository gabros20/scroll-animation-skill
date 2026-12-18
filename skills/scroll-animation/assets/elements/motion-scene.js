// @ts-check
/**
 * <motion-scene scene="ink" [load="visible|interaction"] [data-assets='{"image":"/…"}']>
 *   <img src="/poster.avif" alt="…">                 the poster: always in the HTML, the LCP, the fallback
 *   <button data-scene-start hidden>Play</button>     required for load="interaction"
 * </motion-scene>
 *
 * A canvas scene (WebGL, 2D, any engine) behind one contract, loaded by tier and only after the page has arrived
 * (core/arrival.js): never before first paint, under a view transition or while prerendered. The canvas fades in over
 * the poster only once the scene's first frame has been presented (drawn is not shown: a frame drawn in a long task
 * reaches the screen later, and a canvas faded in before it flashes empty), and that first frame must match the
 * poster (a scene that "develops" from a different state un-develops the visible poster). Any error or lost context
 * leaves the poster. Scenes spread their set-up over frames: references/scenes.md, "Activation".
 *
 * Register scenes once, where your bundler can see the imports:
 *   MotionScene.register('ink', { main: () => import('./scenes/ink.js') });           a module: mount(host, opts)
 *   MotionScene.register('noise', { worker: () => new Worker(new URL('./scenes/noise.worker.js', import.meta.url),
 *     { type: 'module' }), main: () => import('./scenes/noise.js') });                OffscreenCanvas, main fallback
 * Main-thread modules: `mount(host, { canvas, assets, ticker, signal, reducedMotion, maxDpr })` resolves after the
 * first frame with { play, pause, resize(w, h, dpr), setReducedMotion(r), dispose }. They render on core/ticker.js,
 * so scroll-coupled scenes stay in the scroll's frame. Worker scenes get the canvas transferred
 * (transferControlToOffscreen) and the protocol in media/scene-worker.js: for self-driven scenes whose setup or frames
 * would otherwise block the main thread; anything coupled to scroll stays on the main thread.
 *
 * Tiers: visible (default) loads when idle after it nears the viewport; interaction after the button. Pauses off
 * screen and in hidden tabs; at most one scene plays at a time. State: data-state = loading | ready | error,
 * data-playing, data-thread = main | worker. Reduced motion: the poster; an interaction scene renders one still.
 */
import { arrival } from '../core/arrival.js';
import { ticker } from '../core/ticker.js';
import { prefersReducedMotion, onReducedMotionChange } from '../core/reduced.js';

/** @typedef {{ play(): void, pause(): void, resize(w: number, h: number, dpr: number): void, setReducedMotion(r: boolean): void, dispose(): void }} Instance */
/** @typedef {{ main?: () => Promise<{ mount(host: HTMLElement, opts: object): Promise<Instance> }>, worker?: () => Worker }} Entry */
/** @type {Map<string, Entry>} */ const registry = new Map();
/** @type {Set<MotionScene>} */ const playing = new Set();
const maxDpr = () => Math.min(devicePixelRatio || 1, innerWidth < 768 ? 1.5 : 2);
/** Resolves once a frame drawn before the call has reached the screen: two animation frames later. */
const presented = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const offscreen = () => typeof HTMLCanvasElement !== 'undefined' && 'transferControlToOffscreen' in HTMLCanvasElement.prototype;

export class MotionScene extends HTMLElement {
  /** @param {string} name @param {Entry} entry */
  static register(name, entry) { registry.set(name, entry); }

  /** @type {AbortController | null} */ #life = null;
  /** @type {Instance | null} */ #instance = null;
  /** @type {HTMLCanvasElement | null} */ #canvas = null;
  #visible = false;

  connectedCallback() {
    this.#life = new AbortController();
    const { signal } = this.#life;
    const io = new IntersectionObserver(([e]) => { this.#visible = e.isIntersecting; this.#sync(); });
    io.observe(this);
    signal.addEventListener('abort', () => io.disconnect());
    const button = /** @type {HTMLButtonElement | null} */ (this.querySelector('[data-scene-start]'));
    if (this.getAttribute('load') === 'interaction') {
      if (button) Object.assign(button, { hidden: false, disabled: false }).addEventListener('click', () => this.#load(), { signal });
    } else if (!prefersReducedMotion()) {
      const near = new IntersectionObserver(([e]) => {
        if (!e.isIntersecting) return;
        near.disconnect();
        const idle = /** @type {any} */ (window).requestIdleCallback ?? ((/** @type {() => void} */ f) => setTimeout(f, 200));
        idle(() => this.#load(), { timeout: 1500 });
      }, { rootMargin: '50% 0px' });
      near.observe(this);
      signal.addEventListener('abort', () => near.disconnect());
    }
    document.addEventListener('visibilitychange', () => this.#sync(), { signal });
    addEventListener('pageshow', () => this.#sync(), { signal });
    onReducedMotionChange((r) => { this.#instance?.setReducedMotion(r); this.#sync(); }, signal);
  }

  disconnectedCallback() {
    this.#life?.abort();
    this.#life = null;
    this.#teardown();
  }

  async #load() {
    if (this.dataset.state === 'loading' || this.dataset.state === 'ready' || !this.#life) return;
    await arrival();
    const life = this.#life;
    if (!life) return;
    this.dataset.state = 'loading';
    try {
      const entry = registry.get(this.getAttribute('scene') ?? '');
      if (!entry) throw new Error(`unknown scene "${this.getAttribute('scene')}"`);
      const canvas = this.#canvas = Object.assign(document.createElement('canvas'), { ariaHidden: 'true' });
      this.append(canvas);
      const { width, height } = this.getBoundingClientRect();
      const opts = { assets: JSON.parse(this.dataset.assets ?? '{}'), reducedMotion: prefersReducedMotion(), maxDpr: maxDpr(), width, height };
      const tryWorker = !!entry.worker && offscreen();
      let instance = tryWorker ? await workerScene(/** @type {() => Worker} */ (entry.worker)(), canvas, opts, life.signal).catch(() => null) : null;
      if (instance) this.dataset.thread = 'worker';
      else if (entry.main) {
        // A canvas whose control went to a worker can never give a context again: start on a new one.
        if (tryWorker) canvas.replaceWith(this.#canvas = Object.assign(document.createElement('canvas'), { ariaHidden: 'true' }));
        instance = await (await entry.main()).mount(this, { ...opts, canvas: this.#canvas, ticker, signal: life.signal });
        this.dataset.thread = 'main';
      }
      if (!instance) throw new Error('no thread could run the scene');
      if (life.signal.aborted) return instance.dispose();
      await presented();
      if (life.signal.aborted) return instance.dispose();
      this.#instance = instance;
      this.#canvas?.addEventListener('webglcontextlost', () => this.#fail(), { signal: life.signal });
      const ro = new ResizeObserver(([e]) => this.#instance?.resize(e.contentRect.width, e.contentRect.height, maxDpr()));
      ro.observe(this);
      life.signal.addEventListener('abort', () => ro.disconnect());
      this.dataset.state = 'ready';
      this.querySelector('[data-scene-start]')?.setAttribute('hidden', '');
      this.#sync();
    } catch {
      this.#fail();
    }
  }

  #sync() {
    const inst = this.#instance;
    if (!inst) return;
    const play = this.#visible && document.visibilityState === 'visible' && !prefersReducedMotion();
    if (play) {
      for (const other of playing) if (other !== this) other.#stop();
      playing.add(this);
      inst.play();
    } else this.#stop();
    this.toggleAttribute('data-playing', play);
  }

  #stop() { playing.delete(this); this.#instance?.pause(); this.removeAttribute('data-playing'); }

  #fail() { this.#teardown(); this.dataset.state = 'error'; }

  #teardown() {
    playing.delete(this);
    this.#instance?.dispose();
    this.#instance = null;
    this.#canvas?.remove();
    this.#canvas = null;
    delete this.dataset.state;
    this.removeAttribute('data-playing');
  }
}

/**
 * Runs a scene in a worker on the canvas's OffscreenCanvas. Resolves after the worker's first frame; rejects if the
 * worker can't get a context (Safari before 17 has no WebGL in workers) so the caller falls back to the main thread.
 * @param {Worker} worker @param {HTMLCanvasElement} canvas @param {any} opts @param {AbortSignal} signal
 * @returns {Promise<Instance>}
 */
function workerScene(worker, canvas, opts, signal) {
  return new Promise((resolve, reject) => {
    const post = (/** @type {object} */ m) => worker.postMessage(m);
    const instance = {
      play: () => post({ type: 'play' }), pause: () => post({ type: 'pause' }),
      resize: (/** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ dpr) => post({ type: 'resize', width: w, height: h, dpr }),
      setReducedMotion: (/** @type {boolean} */ r) => post({ type: 'reduced', reducedMotion: r }),
      dispose: () => post({ type: 'dispose' }), // the worker drops its context and closes itself
    };
    worker.onmessage = ({ data }) => (data.type === 'ready' ? resolve(instance) : data.type === 'error' && (worker.terminate(), reject(new Error(data.message))));
    worker.onerror = () => { worker.terminate(); reject(new Error('worker failed')); };
    signal.addEventListener('abort', () => instance.dispose(), { once: true });
    const surface = canvas.transferControlToOffscreen();
    worker.postMessage({ type: 'init', canvas: surface, width: opts.width, height: opts.height, dpr: opts.maxDpr, reducedMotion: opts.reducedMotion, assets: opts.assets }, [surface]);
  });
}

if (!customElements.get('motion-scene')) customElements.define('motion-scene', MotionScene);
