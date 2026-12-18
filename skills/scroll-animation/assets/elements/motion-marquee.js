// @ts-check
/**
 * <motion-marquee [data-reverse] [data-speed="80"]>
 *   <div data-marquee-track>
 *     <ul data-marquee-row>…items…</ul>
 *     <ul data-marquee-row aria-hidden="true">…the same items…</ul>
 *   </div>
 *   <button type="button" data-marquee-toggle hidden data-pause="Pause" data-play="Play" aria-label="Pause">…</button>
 * </motion-marquee>
 *
 * A line that runs sideways on its own and runs further while the page scrolls past it, then settles back to its own
 * pace. Both motions run on every item, so each item is its own small layer (Safari leaves parts of very wide moving
 * layers unpainted), each on its own property, so nothing is composited additively (that flicked on iOS 26):
 * - the loop (`translate`) moves every item by one row width at --marquee-duration (data-speed px/s, default 80);
 * - the boost (`transform`) moves it by --marquee-boost (default -45vw) over the marquee's view timeline: scrolling
 *   down pushes the line on, scrolling up holds it back. CSS only, so no script runs while scrolling.
 * This element measures one row (ResizeObserver) into --marquee-shift and --marquee-duration, runs the loop only
 * while on screen (data-running) and wires the pause button (data-paused; WCAG 2.2.2: anything moving by itself for
 * more than 5 s needs one). Pausing stops the loop; the boost still follows the reader's own scroll.
 * Each row must be at least as wide as the screen plus the boost (1.45 screens by default): repeat the items.
 * CSS: elements/motion-marquee.css. Reduced motion and no JavaScript: the rows stand still, the button stays hidden.
 */
import { prefersReducedMotion, onReducedMotionChange } from '../core/reduced.js';

export class MotionMarquee extends HTMLElement {
  /** @type {AbortController | null} */ #life = null;

  connectedCallback() {
    const row = /** @type {HTMLElement | null} */ (this.querySelector('[data-marquee-row]'));
    if (!row) return;
    this.#life = new AbortController();
    const { signal } = this.#life;
    const speed = Number(this.dataset.speed) || 80;
    const measure = () => {
      if (signal.aborted) return;
      const width = row.getBoundingClientRect().width;
      this.style.setProperty('--marquee-shift', `${width.toFixed(2)}px`);
      this.style.setProperty('--marquee-duration', `${(width / speed).toFixed(2)}s`);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(row);
    const io = new IntersectionObserver(([entry]) => this.toggleAttribute('data-running', entry.isIntersecting));
    io.observe(this);
    document.fonts?.ready.then(measure);

    const toggle = /** @type {HTMLButtonElement | null} */ (this.querySelector('[data-marquee-toggle]'));
    const syncToggle = () => {
      if (!toggle) return;
      toggle.hidden = prefersReducedMotion() || !document.documentElement.hasAttribute('data-motion');
      const paused = this.hasAttribute('data-paused');
      toggle.setAttribute('aria-label', (paused ? toggle.dataset.play : toggle.dataset.pause) ?? '');
      toggle.setAttribute('aria-pressed', String(paused));
    };
    toggle?.addEventListener('click', () => {
      this.toggleAttribute('data-paused');
      syncToggle();
    }, { signal });
    onReducedMotionChange(syncToggle, signal);

    signal.addEventListener('abort', () => {
      ro.disconnect();
      io.disconnect();
      this.removeAttribute('data-ready');
      this.removeAttribute('data-running');
    });
    measure();
    syncToggle();
    this.setAttribute('data-ready', '');
  }

  disconnectedCallback() {
    this.#life?.abort();
    this.#life = null;
  }
}

if (!customElements.get('motion-marquee')) customElements.define('motion-marquee', MotionMarquee);
