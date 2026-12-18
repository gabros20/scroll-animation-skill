// @ts-check
/**
 * gsap.js: GSAP for choreography only (timelines, pinning that sticky can't do, SplitText, Flip), on the page's one
 * loop. CSS does entrances, reveals and decoration (core/motion.css, scroll/scroll-fx.css); reach for GSAP when a
 * section needs four or more coordinated spans, a scrubbed timeline, or a plugin.
 *
 *   import { gsap } from 'gsap'; import { ScrollTrigger } from 'gsap/ScrollTrigger';
 *   setupGsap(gsap, { ScrollTrigger });                       once per page, before anything subscribes to the ticker
 *   await arrival();                                           core/arrival.js: never animate under a transition
 *   const ctx = gsap.context(() => { … }, element);            per element; ctx.revert() in disconnectedCallback
 *
 * - The ticker: core/ticker.js hands its loop to gsap.ticker, so GSAP, ScrollTrigger, Lenis and render loops share one
 *   tick.
 * - Refresh: ScrollTrigger measures once; anything that moves layout later (fonts, images without dimensions, a late
 *   mount) leaves triggers stale (300 px, measured). One body ResizeObserver refreshes 150 ms after the last change
 *   (refresh(true) waits for the scroll to end), plus once after document.fonts.ready. queueRefresh() is for elements:
 *   custom elements upgrade per define() call, not in page order, so each new trigger asks for one sorted refresh.
 * - ignoreMobileResize: an iOS toolbar resize is not a layout change.
 * - Never ship markers, ScrollTrigger.matchMedia() (deprecated), or CSS scroll-behavior: smooth.
 */
import { driveWith } from '../core/ticker.js';

/** @type {any} */ let ST = null;
let queued = 0;

/** @param {any} gsap @param {{ ScrollTrigger?: any, plugins?: any[] }} [options] */
export function setupGsap(gsap, { ScrollTrigger, plugins = [] } = {}) {
  if (ST !== null) return;
  gsap.registerPlugin(...(ScrollTrigger ? [ScrollTrigger] : []), ...plugins);
  driveWith(gsap.ticker);
  ST = ScrollTrigger ?? false;
  if (!ScrollTrigger) return;
  ScrollTrigger.config({ ignoreMobileResize: true });
  let timer = 0;
  let height = document.body.scrollHeight;
  new ResizeObserver(() => {
    if (document.body.scrollHeight === height) return;
    height = document.body.scrollHeight;
    clearTimeout(timer);
    timer = setTimeout(() => ScrollTrigger.refresh(true), 150);
  }).observe(document.body);
  document.fonts?.ready.then(() => ScrollTrigger.refresh());
}

/** One sorted refresh in the next frame, however many elements ask: triggers then measure in page order. */
export function queueRefresh() {
  if (!ST || queued) return;
  queued = requestAnimationFrame(() => {
    queued = 0;
    ST.sort();
    ST.refresh();
  });
}

/**
 * A CSS cubic-bezier as a GSAP ease, so CSS and GSAP curves are identical. Needs CustomEase registered.
 * @param {any} CustomEase @param {string} name @param {[number, number, number, number]} curve
 */
export function cssEase(CustomEase, name, [x1, y1, x2, y2]) {
  return CustomEase.create(name, `M0,0 C${x1},${y1} ${x2},${y2} 1,1`);
}
