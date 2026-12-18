// @ts-check
/**
 * <motion-reveal [data-reveal="rise|fade|scale"]>…</motion-reveal>
 *
 * Scroll reveal, once. It never hides anything someone may have seen: after the page has arrived (core/arrival.js)
 * it checks where it is. On screen or above it: it stays as it is. Entirely below the viewport: it hides there
 * (data-pending) and reveals the first time it scrolls into view (data-revealed). Content that animates when the page
 * appears uses data-enter (core/motion.css), not this element.
 *
 * Why after arrival: decided earlier, a block visible in a view transition's snapshot would vanish and fade up again
 * ("it animates twice"); decided before the first frame, a no-JS or failed-script visitor would see a blank page.
 *
 * State: data-pending, data-revealed. CSS: elements/motion-reveal.css. Rename the tag to your project's prefix.
 * Reduced motion and no JavaScript: always visible; switching to reduced motion reveals at once.
 */
import { arrival } from '../core/arrival.js';
import { prefersReducedMotion, onReducedMotionChange } from '../core/reduced.js';

export class MotionReveal extends HTMLElement {
  /** @type {AbortController | null} */ #life = null;
  /** @type {IntersectionObserver | null} */ #io = null;

  async connectedCallback() {
    if (this.hasAttribute('data-revealed')) return;
    this.#life = new AbortController();
    const { signal } = this.#life;
    await arrival();
    if (signal.aborted) return;
    if (prefersReducedMotion() || this.getBoundingClientRect().top < innerHeight) return this.#show();

    this.setAttribute('data-pending', '');
    // Reveal once it is 8% of the viewport in, unless the page ends before it can get that far (a footer line).
    const top = this.getBoundingClientRect().top + scrollY;
    const maxScroll = document.documentElement.scrollHeight - innerHeight;
    const margin = top - maxScroll < innerHeight * 0.9 ? '0px 0px -8% 0px' : '0px';
    this.#io = new IntersectionObserver(([entry]) => entry.isIntersecting && this.#show(), { rootMargin: margin });
    this.#io.observe(this);
    onReducedMotionChange((reduced) => reduced && this.#show(), signal);
  }

  disconnectedCallback() {
    this.#life?.abort();
    this.#life = null;
    this.#io?.disconnect();
    this.#io = null;
  }

  #show() {
    this.#io?.disconnect();
    this.#io = null;
    this.removeAttribute('data-pending');
    this.setAttribute('data-revealed', '');
  }
}

if (!customElements.get('motion-reveal')) customElements.define('motion-reveal', MotionReveal);
