// @ts-check
/**
 * <motion-loader role="progressbar" aria-label="Loading" [data-min="300"] [data-max="4000"] [data-inert="main"]>
 *   …your scrim: a logo, a bar reading --load-p (0–1)…
 * </motion-loader>
 * with <html data-hold="loader"> (core/gate.js).
 *
 * A scrim that covers the first screen on a fresh visit until what it needs has loaded (loading/preload.js), leaves,
 * and only then lets the page arrive: the entrances run after the scrim has gone, never under it. On a link within
 * the site, back/forward or reduced motion it never shows and releases at once.
 *
 * Assets: the fonts and every img[data-preload] / video[data-preload] in the page, plus URLs in data-urls
 * (space-separated: a model, a sequence's first frames). Pacing: it stays at least data-min ms (default 300: long
 * enough not to flash, never a timer for its own sake) and at most data-max ms (default 4000), then leaves anyway.
 *
 * State on the element: data-state = loading | leaving. --load-p (0–1) and aria-valuenow (0–100) for the bar. The
 * leave is a CSS animation on [data-state="leaving"] (loading/motion-loader.css); when it ends the element removes
 * itself and releases the hold. If the gate's failsafe fires first, data-arrived hides the scrim in CSS.
 * Elements matched by data-inert are inert and aria-busy while it shows, so focus cannot go under the scrim.
 */
import { preload, firstScreenAssets } from './preload.js';

export class MotionLoader extends HTMLElement {
  /** @type {AbortController | null} */ #life = null;

  async connectedCallback() {
    const root = document.documentElement;
    const done = () => {
      this.remove();
      window.pageMotion?.release('loader');
    };
    const showing = root.hasAttribute('data-motion') && root.dataset.arrival === 'load' && !root.hasAttribute('data-arrived');
    if (!showing) return done();

    this.#life = new AbortController();
    const { signal } = this.#life;
    const started = performance.now();
    const min = Number(this.dataset.min ?? 300);
    const held = this.dataset.inert ? [...document.querySelectorAll(this.dataset.inert)].filter((el) => !el.hasAttribute('inert')) : [];
    for (const el of held) {
      el.setAttribute('inert', '');
      el.setAttribute('aria-busy', 'true');
    }
    this.dataset.state = 'loading';

    const urls = (this.dataset.urls ?? '').split(/\s+/).filter(Boolean);
    await preload([...firstScreenAssets(), ...urls], {
      maxMs: Number(this.dataset.max ?? 4000),
      signal,
      onProgress: (p) => {
        this.style.setProperty('--load-p', String(Math.round(p * 1000) / 1000));
        this.setAttribute('aria-valuenow', String(Math.round(p * 100)));
      },
    });
    const wait = min - (performance.now() - started);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (signal.aborted) return;

    const release = () => {
      for (const el of held) {
        el.removeAttribute('inert');
        el.removeAttribute('aria-busy');
      }
      done();
    };
    this.dataset.state = 'leaving';
    if (getComputedStyle(this).animationName === 'none') return release();
    this.addEventListener('animationend', (event) => event.target === this && release(), { signal });
    this.addEventListener('animationcancel', (event) => event.target === this && release(), { signal });
  }

  disconnectedCallback() {
    this.#life?.abort();
    this.#life = null;
  }
}

if (!customElements.get('motion-loader')) customElements.define('motion-loader', MotionLoader);
