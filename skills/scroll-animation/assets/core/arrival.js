// @ts-check
/**
 * arrival.js: the page's arrival, for elements and choreography. Anything that animates in or starts playing because
 * the page appeared awaits `arrival()` first: it resolves once the page is shown, any view transition has finished
 * and every declared hold is released (core/gate.js). So nothing animates under a transition, behind a loader or on
 * a prerendered page nobody sees yet. Without the gate it resolves at once (after prerender activation).
 */

/** @type {Promise<void> | null} */
let fallback = null;

/** @returns {Promise<void>} */
export function arrival() {
  if (window.pageMotion) return window.pageMotion.arrival;
  fallback ??= /** @type {Document & { prerendering?: boolean }} */ (document).prerendering
    ? new Promise((resolve) => document.addEventListener('prerenderingchange', () => resolve(), { once: true }))
    : Promise.resolve();
  return fallback;
}

/**
 * True when this arrival shows the page at rest (back/forward, a bfcache restore, or a link on this site in crossfade
 * mode): choreography that plays "because the page appeared" jumps to its end state.
 */
export function arrivesAtRest() {
  return document.documentElement.hasAttribute('data-arrival-static');
}

/** Releases a hold declared in <html data-hold="name">. Safe without the gate. */
export function release(/** @type {string} */ name) {
  window.pageMotion?.release(name);
}

/**
 * Runs `start` after arrival, one job per frame: each costly start (a canvas, a video, an embed, a timeline) runs in
 * its own task after a paint, so none piles into the frame the entrances start in. Not requestIdleCallback: it never
 * fires while the page keeps animating, and Safari doesn't have it.
 * @param {() => void} start
 * @param {AbortSignal} [signal]
 */
export function afterArrival(start, signal) {
  arrival().then(() => {
    if (signal?.aborted) return;
    queue.push(() => !signal?.aborted && start());
    if (!draining) {
      draining = true;
      drain();
    }
  });
}
/** @type {(() => void)[]} */
const queue = [];
let draining = false;
const drain = () =>
  requestAnimationFrame(() =>
    setTimeout(() => {
      const job = queue.shift();
      if (!job) return void (draining = false);
      job();
      drain();
    }),
  );
