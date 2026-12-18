# Performance and iOS Safari

Purpose: what motion costs, where the budget goes, and the iOS Safari behaviours that break scroll motion.
Read when: jank, a dropped frame when the page appears, LCP or CLS regressions from motion, choosing an engine, an
effect that works on desktop and fails on iPhone.
Skip when: a quick single effect already on the CSS rung.
Inputs: the page's motion inventory, the weakest target device.
Produces: a cost-ordered choice per effect, a frame budget, device checks.

## Contents

1. Cost order
2. Budgets
3. Loading tiers
4. iOS Safari
5. Measuring

## 1. Cost order

Cheapest first; climb only with a named need:

1. CSS animations and transitions on `opacity`, `translate`, `scale`, `clip-path` (compositor).
2. CSS scroll timelines (`data-scroll-fx`): compositor in Chromium and Safari 26.4+.
3. Custom elements setting one attribute (IntersectionObserver reveals): no per-frame work.
4. Per-frame JavaScript on the one ticker, only while on screen (`<motion-pin>` reads, rails under Lenis).
5. GSAP timelines (25–43 KB, per-frame tweens).
6. Canvas: 2D, then OGL (13 KB scene), then Three.js (108 KB+); workers for self-driven scenes.
7. Video decode and image-sequence decode: budgeted, two in flight, after arrival.

Animating `width`, `height`, `top`, `filter: blur()` on large areas, or `box-shadow` on scroll costs layout or paint
every frame: budget it or don't.

**Many small moving boxes, never one very wide one.** Safari left parts of a 30,000 px marquee track unpainted while
it moved (desktop, real device; a screenshot re-rasters and hides it). Move each item, as `<motion-marquee>` and the
rail's panels allow; a moving box wider than a few screens is a bug.

## 2. Budgets

- **A frame is 16.7 ms at 60 Hz, 8.3 ms at 120 Hz.** Per-frame JavaScript for all motion together: under 4 ms on a
  mid-range phone.
- **Arrival frame:** nothing costly starts in the frame the entrances start; `afterArrival()` puts each start in its
  own task ([loading.md](loading.md)).
- **One ticker:** every loop subscribes to `core/ticker.js`; it stops when nothing is subscribed.
- **Off screen, hidden tabs, hidden routes:** per-frame work stops. Pins read only while intersecting; video and scenes
  pause.
- **DPR caps:** canvases ≤ 2 (1.5 on small screens); sequences ≤ 2 and ≤ 4096².
- **Memory:** sequence windows sized by `navigator.deviceMemory`; closed bitmaps; lost WebGL contexts on dispose.
- **CLS:** hidden states keep their box (opacity, translate), images carry dimensions, fallbacks are fitted so a font
  swap moves nothing (`--font-swap` check, ≤ 0.01).
- **LCP:** the LCP element is in the HTML and never waits for a script; posters are the LCP for scenes and sequences.
  A motion-heavy starter still scored Lighthouse performance 1.00 with all of the above.

## 3. Loading tiers

| Tier | What | Rule |
|---|---|---|
| Shell | gate (inline), `motion.css`, shared element CSS | no scene or engine code, no engine `modulepreload` |
| Page | element scripts the page uses | first view complete without them |
| Near viewport | sequences (1.5 viewports), videos (800 px), `visible` scenes (idle, near) | never before first paint or while prerendered |
| On interaction | `interaction` scenes | zero engine bytes until pressed |

Bundlers hoist shared chunks and add `modulepreload` hints: import scenes and engines only through dynamic `import()`,
never from a barrel or a shared layout.

## 4. iOS Safari

- **Toolbar:** the visible height changes while scrolling. Pins use `lvh`; progress uses the pin's own box, never
  `innerHeight`; scroll-timeline ranges end at `svh`. `ignoreMobileResize` in GSAP.
- **Lenis** is capped at 60 Hz in Safari (30 in Low Power Mode) where native scroll runs at 120: keep it off touch.
- **Video:** `muted playsinline` or it won't play inline; Low Power Mode refuses autoplay even muted, so a refused play
  waits for a tap; Range requests must answer 206; a never-played video stops at metadata (prime it to show the first
  frame).
- **CSS scroll timelines:** run off the main thread from Safari 26.4; additive composition flicked on iOS 26 (use
  `replace`); under Lenis they read the previous frame.
- **OffscreenCanvas:** WebGL in workers from Safari 17; 16.4–16.6 had 2D only (detect in the worker).
- **Device check:** a real iPhone in Low Power Mode, scrolled fast through every pin, and a back navigation. Headless
  WebKit doesn't reproduce the toolbar or Low Power Mode.

## 5. Measuring

- Chrome Performance panel with 4× CPU throttling: long tasks over 50 ms at arrival, frames over budget while
  scrolling.
- `PerformanceObserver` for `long-animation-frame` on a real device page for numbers to report.
- Lighthouse (or LHCI) on the built page for LCP, CLS and TBT after every motion change.
- [verification.md](verification.md) for the automated checks.
