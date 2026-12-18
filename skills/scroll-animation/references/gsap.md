# GSAP for choreography

Purpose: where GSAP earns its weight on a vanilla page, how it shares the loop, waits for arrival, and never fights
CSS for the same property.
Read when: a section timeline of four or more coordinated parts, a scrubbed timeline, SplitText lines or characters,
Flip, ScrollTrigger triggers that fire early or stack up, GSAP and CSS animating the same thing.
Skip when: entrances, reveals or scroll decoration: CSS does them ([entrances.md](entrances.md),
[scroll.md](scroll.md)). A page that needs only those ships no GSAP.
Inputs: the section, its beats, whether scroll drives it.
Produces: `setupGsap()` once, a `gsap.context()` per element, timelines that await `arrival()`.

## Contents

1. When GSAP
2. One writer per property
3. Setup
4. A choreographed element
5. Scroll-driven timelines
6. Refresh and page order
7. Mistakes

## 1. When GSAP

Climb to GSAP only for: a timeline with four or more coordinated spans; a scrubbed timeline; SplitText (lines,
characters, below the fold); Flip (layout changes within a page); MorphSVG, DrawSVG and other plugins. Core is about
25 KB brotli, with ScrollTrigger and SplitText 43 KB: load it in the tier of the section that needs it, never in the
shared layout. The official GSAP skills cover API detail; this file covers how it fits the pack.

## 2. One writer per property

The bugs that look like "GSAP and CSS collide" are two writers on one property:

- **No CSS `transition` on a property GSAP tweens.** GSAP writes an inline style every tick and the transition
  re-eases each write: the tween lags and smears. Remove the transition, or animate a wrapper.
- **No `data-enter`, `<motion-reveal>` or `data-scroll-fx` on an element GSAP animates.** Two animations on opacity
  or translate: one wins per frame, and the loser shows as a jump. Put GSAP on a child or a wrapper.
- **`transform` versus `translate`/`scale`/`rotate`:** the pack's CSS uses the individual properties; GSAP writes
  `transform`. Both apply, so offsets add up. Keep GSAP off elements the CSS moves, or animate GSAP's `x`/`y` on a
  wrapper.
- **One engine per element and per scene.** A pin's stage driven by CSS `--p` isn't also scrubbed by ScrollTrigger.

## 3. Setup

```js
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { setupGsap } from '/motion/scroll/gsap.js';
setupGsap(gsap, { ScrollTrigger });   // once per page, before anything subscribes to the ticker
```

`setupGsap` hands `core/ticker.js` to `gsap.ticker`, so GSAP, ScrollTrigger, Lenis and render loops share one tick
(a second rAF loop on a coupled path is exactly one frame late). It sets `ignoreMobileResize` (an iOS toolbar resize
is not a layout change) and refreshes after `document.fonts.ready` and 150 ms after the last body resize.

Shared eases: with CustomEase registered (`setupGsap(gsap, { ScrollTrigger, plugins: [CustomEase] })`),
`cssEase(CustomEase, 'enter', [0.16, 1, 0.3, 1])` creates the CSS bezier as a GSAP ease, so GSAP and CSS entrances
move alike.

## 4. A choreographed element

```js
import { arrival, arrivesAtRest } from '/motion/core/arrival.js';
import { prefersReducedMotion } from '/motion/core/reduced.js';

class StudioIntro extends HTMLElement {
  #ctx; #abort = new AbortController();
  async connectedCallback() {
    await arrival();                                  // never under a transition, a loader or a prerender
    if (this.#abort.signal.aborted || !this.isConnected) return;
    this.#ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'enter', duration: 0.8 } })
        .from('[data-part="mark"]', { autoAlpha: 0, y: 24 })
        .from('[data-part="line"]', { scaleX: 0, transformOrigin: '0 50%' }, '<0.15');
      if (arrivesAtRest() || prefersReducedMotion()) tl.progress(1);   // history, crossfade links, reduced motion
    }, this);
  }
  disconnectedCallback() { this.#abort.abort(); this.#ctx?.revert(); }
}
customElements.define('studio-intro', StudioIntro);
```

- Hidden starting states come from the timeline's `from()` after arrival, or from CSS under `html[data-motion]` only,
  never unconditionally (no-JS visitors would see a blank).
- If the parts are in the first screen, hold them in CSS from the first frame
  (`html[data-motion]:not([data-arrived]) studio-intro [data-part] { opacity: 0 }`), or the first frame shows them
  and the `from()` hides them again.
- `gsap.context().revert()` on disconnect; set-up is idempotent, so a removed and re-added element starts clean.
- Reduced motion through `gsap.matchMedia()` for setups that differ, or a jump to the end as above.

## 5. Scroll-driven timelines

Prefer driving a paused timeline from a `<motion-pin>` ([scroll.md](scroll.md) §6): no second pin, no ScrollTrigger
measurement.

```js
const tl = gsap.timeline({ paused: true }) /* … */;
pin.onProgress((p) => tl.progress(p));
```

With ScrollTrigger: `scrub: true` under Lenis (Lenis already smooths; a numeric scrub smooths twice), never `pin` on an
element inside a CSS sticky stage, and never `markers` in shipped code.

## 6. Refresh and page order

ScrollTrigger measures once. Anything that moves layout later (fonts, images without dimensions, a late mount) leaves
triggers stale: 300 px off, measured. `setupGsap`'s body ResizeObserver refreshes after changes settle; custom
elements upgrade per `define()` call, not in page order, so each new trigger calls `queueRefresh()` for one sorted
refresh. Give images `width` and `height`.

## 7. Mistakes

1. Starting on `DOMContentLoaded`, `load` or `astro:page-load`: plays under the transition.
2. A CSS `transition` on a tweened property.
3. GSAP on an element that also has `data-enter` or `data-scroll-fx`.
4. A second rAF loop (a hand-rolled `requestAnimationFrame` next to `gsap.ticker`).
5. `ScrollTrigger.matchMedia()` (deprecated): use `gsap.matchMedia()`.
6. A numeric `scrub` under Lenis.
7. `markers: true` shipped.
8. No `revert()` on disconnect: bfcache and re-mounts double the triggers.
9. CSS `scroll-behavior: smooth` with ScrollTrigger: every `scrollTo` animates.
