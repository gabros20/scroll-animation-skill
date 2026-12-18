// @ts-check
/**
 * lenis.js: weighted scrolling, OFF by default. Turn it on per page only where inertia is part of the concept and a
 * real device shows it helps: native scrolling runs at 120 Hz where Safari caps Lenis at 60 (30 in Low Power Mode),
 * keeps CSS scroll-snap and wheel over iframes, and CSS scroll timelines read the current frame.
 *
 *   import Lenis from 'lenis';
 *   const lenis = enableLenis(Lenis, { signal, gsap, ScrollTrigger }); // null where it stays native
 *
 * - Fine pointers only (syncTouch off: touch keeps native momentum), never under reduced motion, followed live:
 *   switching to reduced motion destroys it and the page scrolls natively.
 * - One loop: stepped from core/ticker.js, first in the tick (scroll is the producer), autoRaf off. With GSAP, call
 *   setupGsap() (scroll/gsap.js) first so the ticker is gsap.ticker; then lenis.on('scroll', ScrollTrigger.update) and
 *   lagSmoothing(0) keep ScrollTrigger in the same frame (measured: 0 frames late; without the scroll hook, 1).
 * - lerp only, never duration or easing too (in Lenis 1.3 a numeric duration silently overrides lerp).
 * - Starts where the browser restored the scroll (immediate), stamps <html data-scroll-authority="lenis">, which
 *   motion-pin reads to move rails from the ticker instead of a CSS timeline (Safari would draw it a frame late).
 * - No CSS scroll-behavior: smooth with it or with ScrollTrigger. Nested scrollers: data-lenis-prevent. Modals:
 *   lenis.stop() / start().
 */
import { ticker } from '../core/ticker.js';
import { prefersReducedMotion, onReducedMotionChange } from '../core/reduced.js';

/**
 * @param {any} Lenis the class from 'lenis'
 * @param {{ signal: AbortSignal, lerp?: number, gsap?: any, ScrollTrigger?: any }} options
 * @returns {any | null} the Lenis instance, or null where scrolling stays native
 */
export function enableLenis(Lenis, { signal, lerp = 0.1, gsap, ScrollTrigger }) {
  if (prefersReducedMotion() || !matchMedia('(pointer: fine)').matches) return null;
  const root = document.documentElement;
  const lenis = new Lenis({ autoRaf: false, syncTouch: false, lerp, anchors: true, stopInertiaOnNavigate: true });
  lenis.scrollTo(scrollY, { immediate: true });
  if (ScrollTrigger) lenis.on('scroll', ScrollTrigger.update);
  gsap?.ticker.lagSmoothing(0);
  const off = ticker.add((time) => lenis.raf(time * 1000), { first: true });
  root.dataset.scrollAuthority = 'lenis';
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    off();
    lenis.destroy();
    gsap?.ticker.lagSmoothing(500, 33);
    root.dataset.scrollAuthority = 'native';
  };
  onReducedMotionChange((reduced) => reduced && stop(), signal);
  signal.addEventListener('abort', stop, { once: true });
  return lenis;
}
