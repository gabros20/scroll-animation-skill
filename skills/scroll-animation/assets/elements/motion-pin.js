// @ts-check
/**
 * <motion-pin [style="--runway: 3"] [data-rail]>
 *   <div data-pin-stage>…stage: [data-act]s, a [data-rail-track], a <motion-sequence> or <motion-scene>…</div>
 *   <div data-pin-content>…optional copy that scrolls over the pinned stage…</div>
 * </motion-pin>
 *
 * A pinned scroll scene: CSS sticky (elements/motion-pin.css) pins the stage for the element's height (--runway
 * viewports, or the height of [data-pin-content]); this element only measures progress 0–1 through that range.
 * Progress = (scrollY − top) / (element height − stage height): the stage's own box is the ruler, never innerHeight,
 * which follows the iOS toolbar. Measured on resize of the element or stage, never per frame; read per frame only
 * while on screen, on the page's one ticker.
 *
 * Writes: --p (0–1) on the stage; data-state = before | active | after; with [data-act]s in the stage, data-active
 * (index) on the element and `inert` on every act but the active one (switching 0.1 past the midpoint, so it never
 * flickers). Consumers inside: `pin.onProgress((p) => …)` returns an unsubscribe; `pin.progress` reads the latest.
 *
 * data-rail: the stage holds a [data-rail-track] wider than the stage; the element sets its own height to the track's
 * travel plus two dwells and moves the track sideways. The reader changes direction only from rest: the stage pins
 * and holds still for --rail-dwell of scroll, the track eases in (--rail-ease, sine in-out), travels, eases into
 * the last panel, holds still again, then the page scrolls on. Where CSS scroll timelines run and the native
 * scroller owns the page, the move is a scroll(root) timeline with px offsets (compositor, in the scroll's own
 * frame); otherwise the ticker writes it on the same sine curve. --p stays the raw progress through the whole pin.
 *
 * Never put a transform, overflow: hidden or content-visibility on the element, the stage or an ancestor: the stage
 * stops pinning. Reduced motion and no JavaScript: the CSS collapses the scene to normal flow; a rail becomes a native
 * horizontal scroller.
 */
import { ticker } from '../core/ticker.js';
import { prefersReducedMotion, onReducedMotionChange } from '../core/reduced.js';

export class MotionPin extends HTMLElement {
  /** @type {AbortController | null} */ #life = null;
  /** @type {Set<(p: number) => void>} */ #subs = new Set();
  #top = 0; #range = 1; #travel = 0; #dwell = 0; #p = -1; #act = -1;
  /** @type {(() => void) | null} */ #off = null;

  get progress() { return Math.max(0, this.#p); }

  /** @param {(p: number) => void} fn */
  onProgress(fn) {
    this.#subs.add(fn);
    if (this.#p >= 0) fn(this.#p);
    return () => this.#subs.delete(fn);
  }

  connectedCallback() {
    this.#life = new AbortController();
    const { signal } = this.#life;
    const stage = this.#stage();
    if (!stage) return;
    const ro = new ResizeObserver(() => requestAnimationFrame(() => this.#measure()));
    ro.observe(this);
    ro.observe(stage);
    const io = new IntersectionObserver(([entry]) => {
      this.#off?.();
      this.#off = entry.isIntersecting ? ticker.add(() => this.#tick()) : null;
      this.#tick();
    });
    io.observe(this);
    signal.addEventListener('abort', () => { ro.disconnect(); io.disconnect(); this.#off?.(); this.#off = null; });
    document.fonts?.ready.then(() => !signal.aborted && this.#measure());
    addEventListener('pageshow', () => this.#measure(), { signal });
    onReducedMotionChange(() => this.#measure(), signal);
    this.#measure();
  }

  disconnectedCallback() {
    this.#life?.abort();
    this.#life = null;
  }

  #stage() { return /** @type {HTMLElement | null} */ (this.querySelector(':scope > [data-pin-stage]')); }
  #track() { return /** @type {HTMLElement | null} */ (this.querySelector('[data-rail-track]')); }

  #measure() {
    const stage = this.#stage();
    if (!stage) return;
    const track = this.hasAttribute('data-rail') ? this.#track() : null;
    const still = prefersReducedMotion() || !document.documentElement.hasAttribute('data-motion');
    if (track) {
      // Exact travel: the far panel's edge plus its margin plus the track's end padding (engines leave end padding
      // out of a non-scrolling box's scrollWidth), minus the stage's inner width.
      const last = /** @type {HTMLElement | null} */ (track.lastElementChild);
      const cs = getComputedStyle(track);
      const end = last ? last.offsetLeft + last.offsetWidth + parseFloat(getComputedStyle(last).marginRight) : 0;
      this.#travel = still ? 0 : Math.max(0, end + parseFloat(cs.paddingRight) - stage.clientWidth);
      // --rail-dwell is a registered <length> (motion-pin.css), so it computes to px here; unregistered, it reads 0.
      this.#dwell = still ? 0 : parseFloat(getComputedStyle(this).getPropertyValue('--rail-dwell')) || 0;
      this.style.height = still ? '' : `${this.#travel + stage.offsetHeight + 2 * this.#dwell}px`;
    }
    this.#top = this.getBoundingClientRect().top + scrollY;
    this.#range = Math.max(1, this.offsetHeight - stage.offsetHeight);
    if (track) this.#railTimeline(track, still);
    this.#p = -1;
    this.#tick();
  }

  /** @param {HTMLElement} track @param {boolean} still */
  #railTimeline(track, still) {
    const timeline = !still && CSS.supports('animation-timeline: scroll()') && CSS.supports('animation-range: 0px 1px');
    track.toggleAttribute('data-rail-timeline', timeline);
    track.style.setProperty('--rail-from', `${this.#top + this.#dwell}px`);
    track.style.setProperty('--rail-to', `${this.#top + this.#range - this.#dwell}px`);
    track.style.setProperty('--rail-x', `${-Math.floor(this.#travel)}px`);
    if (timeline || still) track.style.translate = '';
  }

  #tick() {
    const p = Math.min(1, Math.max(0, (scrollY - this.#top) / this.#range));
    if (p === this.#p) return;
    this.#p = p;
    const stage = this.#stage();
    stage?.style.setProperty('--p', p.toFixed(4));
    const state = p <= 0 ? 'before' : p >= 1 ? 'after' : 'active';
    if (this.dataset.state !== state) this.dataset.state = state;
    const track = this.#track();
    // The CSS timeline moves the track unless Lenis owns the scroll: Safari reads the previous frame's scroll there.
    if (track && this.#travel && (!track.hasAttribute('data-rail-timeline') || document.documentElement.dataset.scrollAuthority === 'lenis')) {
      const dpr = devicePixelRatio || 1;
      const run = Math.max(1, this.#range - 2 * this.#dwell);
      const q = Math.min(1, Math.max(0, (p * this.#range - this.#dwell) / run));
      const eased = 0.5 - Math.cos(Math.PI * q) / 2; // sine in-out, the default --rail-ease
      track.style.translate = `${-Math.floor(this.#travel * eased * dpr) / dpr}px 0`;
    }
    this.#acts(p);
    for (const fn of this.#subs) fn(p);
  }

  /** @param {number} p */
  #acts(p) {
    const acts = this.#stage()?.querySelectorAll(':scope > [data-act]');
    if (!acts?.length) return;
    const at = p * (acts.length - 1);
    let next = this.#act < 0 ? Math.round(at) : this.#act;
    if (at > next + 0.6) next = Math.round(at);
    if (at < next - 0.6) next = Math.round(at);
    if (next === this.#act) return;
    this.#act = next;
    this.dataset.active = String(next);
    acts.forEach((act, i) => act.toggleAttribute('inert', i !== next));
  }
}

if (!customElements.get('motion-pin')) customElements.define('motion-pin', MotionPin);
