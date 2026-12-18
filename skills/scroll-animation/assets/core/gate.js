// @ts-check
/**
 * gate.js: decides, before the first frame, whether and how this page animates in. One thing animates a page's
 * arrival: the view transition, or the page's entrances after it has finished, never both at once
 * (references/arrival.md).
 *
 * A classic script with no imports. Put it inline as the FIRST script in <head> (after a CSP <meta>, hashed in the
 * CSP), or as <script src="…/gate.js"> with no async/defer/type=module. Never in a bundle: modules run after the
 * first frame may already be painted, and whatever the first frame shows is what a view transition snapshots.
 * Inlining tools strip everything above the line that opens the script, so keep this header comment above it.
 *
 * Reads on <html>:
 *   data-arrival-mode  leave-enter (default) | crossfade | any name your CSS gives a meaning (core/motion.css)
 *   data-hold          space-separated names this page waits for before it arrives (a loader, a preload gate).
 *                      Each is released by window.pageMotion.release(name); the failsafe releases them all.
 * Sets on <html>:
 *   data-motion          motion allowed. Absent under reduced motion, so nothing is ever hidden then
 *   data-arrival         load (fresh visit or reload) | site (a link on this site) | history (back, forward, restore)
 *   data-arrival-static  this arrival shows the page at rest: history always, site in crossfade mode
 *   data-arrived         shown, any view transition finished, every hold released: held entrances start now
 * window.pageMotion = { arrival, kind, mode, motion, release(name) }; read it through core/arrival.js.
 *
 * Failsafe: 3 s after the page is shown (5 s when holds are declared) it arrives anyway. A prerendered page is shown
 * only on activation, so its clock starts then.
 */
(() => {
  if (window.pageMotion) return;
  const root = document.documentElement;
  const mode = (root.dataset.arrivalMode ||= 'leave-enter'); // written back: the transition's CSS selects on it
  const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const holds = new Set((root.dataset.hold || '').split(/\s+/).filter(Boolean));
  /** @type {() => void} */
  let resolve = () => {};
  /** @type {Promise<void>} */
  const arrival = new Promise((r) => (resolve = r));

  // How the visitor got here: the Navigation API where it exists, navigation timing and the referrer otherwise.
  const activation = /** @type {any} */ (window).navigation?.activation;
  const timing = /** @type {PerformanceNavigationTiming | undefined} */ (performance.getEntriesByType('navigation')[0]);
  const type = activation?.navigationType ?? timing?.type;
  const fromSite = activation ? !!activation.from : document.referrer.startsWith(location.origin + '/');
  /** @type {PageMotion['kind']} */
  let kind = type === 'reload' ? 'load' : type === 'traverse' || type === 'back_forward' ? 'history' : fromSite ? 'site' : 'load';
  let shown = false;

  const done = () => {
    if (root.hasAttribute('data-arrived')) return;
    holds.clear();
    root.setAttribute('data-arrived', '');
    resolve();
  };
  const check = () => shown && holds.size === 0 && done();
  const classify = () => {
    root.dataset.arrival = kind;
    root.toggleAttribute('data-arrival-static', kind === 'history' || (mode === 'crossfade' && kind === 'site'));
  };

  /** @type {PageMotion} */
  const api = {
    arrival, kind, mode, motion,
    release(name) {
      holds.delete(name);
      check();
    },
  };
  window.pageMotion = api;

  // Restored from the back/forward cache: whatever was mid-way (a loader, an exit) shows at rest.
  addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    kind = api.kind = 'history';
    if (motion) classify();
    done();
  });

  if (!motion) return done();
  root.setAttribute('data-motion', '');
  classify();

  const show = () => {
    shown = true;
    check();
  };
  if ('onpagereveal' in window) {
    // Fires before the first frame of a shown page (for a prerendered page, on activation).
    addEventListener('pagereveal', (event) => {
      const transition = /** @type {Event & { viewTransition: ViewTransition | null }} */ (event).viewTransition;
      if (!transition) return show();
      if (kind === 'load') {
        kind = api.kind = 'site'; // a cross-document transition only runs between pages of one origin
        classify();
      }
      transition.finished.then(show, show);
    }, { once: true });
  } else {
    show(); // no pagereveal, no cross-document transitions: shown from the first frame
  }

  // A lost event or a hold that never ends must not leave entrances held.
  const failsafe = () => setTimeout(done, holds.size ? 5000 : 3000);
  if (/** @type {Document & { prerendering?: boolean }} */ (document).prerendering) {
    document.addEventListener('prerenderingchange', failsafe, { once: true });
  } else {
    failsafe();
  }
})();
