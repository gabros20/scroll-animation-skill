// @ts-check
/**
 * ticker.js: the page's one animation loop. Render loops, Lenis and scenes subscribe here; nothing else calls
 * requestAnimationFrame. Coupled values must share one tick, producer first (scroll position, then what reads it):
 * a second loop on the same path is exactly one frame late.
 *
 * Without GSAP it runs its own requestAnimationFrame, only while something is subscribed. On a page that loads GSAP,
 * call `driveWith(gsap.ticker)` once, before anything subscribes, so GSAP, ScrollTrigger and Lenis share one tick.
 *
 *   const off = ticker.add((time, deltaMs) => { ... }); // time in seconds, delta in ms, like gsap.ticker
 *   off();
 */

/** @typedef {(time: number, deltaMs: number, frame: number) => void} Tick */
/** @typedef {{ add(fn: Tick): unknown, remove(fn: Tick): void }} TickSource */

/** @type {Set<Tick>} */
const firsts = new Set();
/** @type {Set<Tick>} */
const subscribers = new Set();
/** @type {TickSource | null} */
let source = null;
let raf = 0;
let last = 0;
let count = 0;

/** @type {Tick} */
const run = (time, deltaMs, frame) => {
  for (const fn of firsts) fn(time, deltaMs, frame);
  for (const fn of subscribers) fn(time, deltaMs, frame);
};

/** @param {number} now */
const loop = (now) => {
  const delta = last ? now - last : 16.7;
  last = now;
  run(now / 1000, delta, ++count);
  raf = subscribers.size + firsts.size ? requestAnimationFrame(loop) : 0;
};

export const ticker = {
  /** `first`: runs before every other subscriber (the scroll producer: Lenis). @param {Tick} fn @param {{ first?: boolean }} [options] @returns {() => void} */
  add(fn, { first = false } = {}) {
    (first ? firsts : subscribers).add(fn);
    if (!source && !raf) {
      last = 0;
      raf = requestAnimationFrame(loop);
    }
    return () => ticker.remove(fn);
  },
  /** @param {Tick} fn */
  remove(fn) {
    firsts.delete(fn);
    subscribers.delete(fn);
  },
};

/** Hands the loop to another ticker (gsap.ticker), so every subscriber runs in its tick. Call once. @param {TickSource} next */
export function driveWith(next) {
  if (source) return;
  source = next;
  cancelAnimationFrame(raf);
  raf = 0;
  next.add(run);
}
