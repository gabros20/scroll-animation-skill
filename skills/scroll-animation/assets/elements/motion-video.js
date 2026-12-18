// @ts-check
/**
 * <motion-video>
 *   <video muted playsinline loop preload="none" poster="/clip-poster.webp" data-src="/clip.mp4"></video>
 *   <button type="button" data-video-toggle aria-pressed="false">Pause</button>
 * </motion-video>
 *
 * A decorative background loop that plays only when it can be seen. Encode it with `scroll-animation media loop`
 * (one GOP, a seamless wrap) and cut the poster from the encoded file (`media poster`).
 *
 * - Warm at 800 px from the viewport: the source is attached (data-src → src) and preload raised to auto; never
 *   load() here, which on phones aborts a play() in flight. Plays at 20% visible, after the page has arrived
 *   (core/arrival.js) and one start per task; pauses below that and in hidden tabs.
 * - A refused play() (Low Power Mode refuses even muted autoplay outside a gesture) sets data-state="blocked" and stays
 *   refused until the reader taps: a tap on the element plays it. Never a retry timer: a scroll never unlocks media.
 * - WCAG 2.2.2: anything moving by itself for more than 5 s needs a pause control. The button toggles a sticky pause
 *   (aria-pressed); its label is yours.
 * - State: data-state = idle | playing | paused | blocked. Reduced motion: the poster, never played; switching to it
 *   pauses. The server must answer Range requests with 206, or Safari won't play the file.
 */
import { afterArrival } from '../core/arrival.js';
import { prefersReducedMotion, onReducedMotionChange } from '../core/reduced.js';

export class MotionVideo extends HTMLElement {
  /** @type {AbortController | null} */ #life = null;
  #inView = false; #arrived = false; #userPaused = false;

  get #video() { return /** @type {HTMLVideoElement | null} */ (this.querySelector('video')); }

  connectedCallback() {
    const video = this.#video;
    if (!video) return;
    this.#life = new AbortController();
    const { signal } = this.#life;
    this.dataset.state = 'idle';
    const warm = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || prefersReducedMotion()) return;
      warm.disconnect();
      if (!video.getAttribute('src') && video.dataset.src) video.src = video.dataset.src;
      video.preload = 'auto';
    }, { rootMargin: '800px 0px' });
    const seen = new IntersectionObserver(([e]) => { this.#inView = e.intersectionRatio >= 0.2; this.#sync(); }, { threshold: [0, 0.2] });
    warm.observe(this);
    seen.observe(this);
    signal.addEventListener('abort', () => { warm.disconnect(); seen.disconnect(); });
    afterArrival(() => { this.#arrived = true; this.#sync(); }, signal);
    document.addEventListener('visibilitychange', () => this.#sync(), { signal });
    onReducedMotionChange(() => this.#sync(), signal);

    const toggle = this.querySelector('[data-video-toggle]');
    toggle?.addEventListener('click', (event) => {
      event.stopPropagation();
      this.#userPaused = !this.#userPaused;
      toggle.setAttribute('aria-pressed', String(this.#userPaused));
      this.#sync();
    }, { signal });
    // A tap is a gesture: the one thing that unlocks a refused play().
    this.addEventListener('click', () => {
      if (this.dataset.state !== 'blocked') return;
      if (!video.getAttribute('src') && video.dataset.src) video.src = video.dataset.src;
      this.#play(video);
    }, { signal });
  }

  disconnectedCallback() {
    this.#life?.abort();
    this.#life = null;
    this.#video?.pause();
  }

  #sync() {
    const video = this.#video;
    if (!video || this.dataset.state === 'blocked') return;
    const play = this.#arrived && this.#inView && !this.#userPaused && document.visibilityState === 'visible' && !prefersReducedMotion();
    if (play) this.#play(video);
    else if (!video.paused || this.dataset.state === 'playing') {
      video.pause();
      this.dataset.state = 'paused';
    }
  }

  /** @param {HTMLVideoElement} video */
  #play(video) {
    if (!video.getAttribute('src') && video.dataset.src) video.src = video.dataset.src;
    video.play().then(
      () => (this.dataset.state = 'playing'),
      (/** @type {Error} */ error) => { if (error.name === 'NotAllowedError') this.dataset.state = 'blocked'; },
    );
  }
}

if (!customElements.get('motion-video')) customElements.define('motion-video', MotionVideo);
