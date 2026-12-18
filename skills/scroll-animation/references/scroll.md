# Scroll: CSS effects, pinned scenes, rails and smooth scroll

Purpose: motion that follows the reader's scroll position: decoration in CSS, pinned scenes and horizontal rails with
`<motion-pin>`, marquees with `<motion-marquee>`, and when (rarely) to add Lenis.
Read when: parallax, scroll fades, a reading-progress bar, "pin this section", stacked acts, a horizontal rail, a
marquee or ticker line, a section that stops pinning, Lenis or "smooth scroll", a scrub one frame behind.
Skip when: the motion plays once when content arrives (→ [entrances.md](entrances.md)); a timeline with many
coordinated parts (→ [gsap.md](gsap.md), built on a pin from here).
Inputs: the sections that scroll-link, the runway each needs, whether inertia is part of the concept.
Produces: `data-scroll-fx` attributes, `<motion-pin>` markup with acts or a rail, `<motion-marquee>` markup, optional
`enableLenis()`.

## Contents

1. The ladder for scroll
2. CSS decoration: data-scroll-fx
3. Pinned scenes: motion-pin
4. Acts
5. Rails
6. Marquees
7. Driving things from a pin
8. Smooth scroll: Lenis, off by default
9. Rules that keep pins pinning

## 1. The ladder for scroll

1. **CSS scroll timelines** (`data-scroll-fx`): decoration. No JavaScript, compositor-driven, guarded.
2. **`<motion-pin>`**: a pinned stage and its progress 0–1. CSS sticky does the pinning; the element only measures.
   Acts, rails, sequences and scenes hang off it.
3. **GSAP ScrollTrigger**: only for a scrubbed timeline of many coordinated parts, or pinning sticky can't express
   ([gsap.md](gsap.md)). Usually on top of a `<motion-pin>`, reading its progress, not pinning again.

One scroll authority per page: the native scroller (default) or Lenis. Never ScrollSmoother (it moves the content
with a transform, which breaks sticky, CSS scroll timelines and anchors).

## 2. CSS decoration: data-scroll-fx

```html
<img data-scroll-fx="parallax" style="--fx-parallax: 80px" alt="…">
<figure data-scroll-fx="fade-in scale-in">…</figure>
<div data-scroll-fx="progress" aria-hidden="true" class="reading-bar"></div>
```

Effects compose: `parallax`, `fade-in`, `exit-fade`, `scale-in`, `progress`. Tune per element with `--fx-parallax`
(60px), `--fx-fade-from`, `--fx-scale-from`, `--fx-range-start`/`--fx-range-end`. The rules behind
`scroll/scroll-fx.css`, measured in Chromium, WebKit and Firefox:

- The static style is the finished state; every rule is inside `@supports (animation-timeline: view())` and a
  reduced-motion guard. Unguarded, Firefox ran the keyframes on the document timeline: the effects played once at load,
  far below the fold.
- `animation-timeline` and `animation-range` come **after** the `animation` shorthand, which resets them.
- Only `translate`, `scale`, `opacity` (off the main thread in Chromium and Safari 26.4+). Never `transform` in the
  same rule: Lightning CSS (Vite, Astro) merges them and loses the resets.
- `animation-composition: replace`: on iOS 26 an additive parallax flicked at every change of scroll direction.
- The range ends at the small viewport (`100% - 100svh` inset): iOS measures `view()` against the visible height,
  which the toolbar changes, and a fade skipped at every turn.
- Under Lenis, decoration only: Safari reads the previous frame's scroll for CSS timelines. Anything registered to
  moving content is driven from the ticker instead.

## 3. Pinned scenes: motion-pin

```html
<motion-pin style="--runway: 3">
  <div data-pin-stage>…what stays on screen…</div>
</motion-pin>
```

- The stage is `position: sticky; top: 0; height: 100lvh`. `lvh`, not `svh` or `dvh`: a scene is read while
  scrolling, when iOS collapses its toolbars; an `svh` stage falls short and `dvh` resizes on every toolbar animation.
- The runway is `--runway` viewports, or the height of a `[data-pin-content]` layer of copy that scrolls over the
  stage.
- **Progress = (scrollY − top) / (element height − stage height)**: the stage's own box is the ruler, never
  `innerHeight`, which follows the iOS toolbar. Measured by a ResizeObserver, never per frame; read per frame only
  while on screen, on the one ticker.
- Writes `--p` (0–1) on the stage and `data-state` = `before | active | after` on the element.
- Without JavaScript or under reduced motion, the stage is in normal flow: the content reads top to bottom.

## 4. Acts

```html
<motion-pin style="--runway: 4">
  <div data-pin-stage>
    <section data-act>Act one</section>
    <section data-act>Act two</section>
    <section data-act>Act three</section>
  </div>
</motion-pin>
```

Acts stack in the stage; `data-active` holds the index and every act but the active one is `inert` (switching 0.1
past each midpoint, so it never flickers at a boundary). Copy swaps out fast (300 ms) and in late (400 ms after
300 ms), so two texts never cross-fade. Hidden by opacity, never `display`, so a reload mid-scene is right on its first
paint.

## 5. Rails

```html
<motion-pin data-rail>
  <div data-pin-stage><ul data-rail-track tabindex="0" aria-label="…">…panels…</ul></div>
</motion-pin>
```

A rail turns the reader's vertical scroll sideways and back. **Change direction only from rest**, so the turn is
noticed and never jolts:

1. **Pin.** The stage sticks; nothing moves yet.
2. **Dwell.** `--rail-dwell` of scroll (`clamp(6rem, 18lvh, 12.5rem)`, 100–200 px) with the stage still: the reader
   sees the scene settle before it turns.
3. **Ease in, travel, ease out.** `--rail-ease`, sine in-out `cubic-bezier(0.37, 0, 0.63, 1)`: it peaks near 1.6
   times the mean speed. A steep in-out such as `cubic-bezier(0.65, 0, 0.35, 1)` peaks near 2.4 times and lurches in
   the middle of a scroll; linear starts and stops dead.
4. **Dwell** on the last panel, at the stage's edge.
5. **Release.** The page scrolls on.

The element sizes its own height to the track's exact travel (last panel's far edge plus margin plus the track's end
padding, minus the stage width) plus two dwells. Where CSS scroll timelines run and the native scroller owns the
page, the move is a `scroll(root)` timeline with px offsets between the dwells (compositor, in the scroll's own frame);
under Lenis or without timelines the ticker writes `translate` on the same sine. `--p` stays the raw progress through
the whole pin. `--rail-dwell: 0px` with a linear `--rail-ease` is the plain rail. Give the stage's own copy (a heading,
a counter, a progress bar) the same range and ease so everything turns together. Reduced motion and no JavaScript: a
native horizontal scroller with snapping, focusable for the keyboard.

## 6. Marquees

```html
<motion-marquee data-speed="80">
  <div data-marquee-track>
    <ul data-marquee-row><li>…</li><li>…</li></ul>
    <ul data-marquee-row aria-hidden="true"><li>…</li><li>…</li></ul>
  </div>
  <button type="button" data-marquee-toggle hidden data-pause="Pause" data-play="Play" aria-label="Pause">…</button>
</motion-marquee>
```

The default marquee runs on its own and runs further while the page scrolls past it, then settles back to its own
pace: alive when nobody scrolls, answering when somebody does.

- **Its own loop:** every item moves one row width (measured by a ResizeObserver and again after fonts) at
  `data-speed` px/s, default 80, on the document timeline; only while on screen (`data-running`).
- **A scroll push:** every item also moves `--marquee-boost` (default `-45vw`) over the marquee's view timeline
  (`cover`): scrolling down pushes the line on, scrolling up holds it back. CSS only; no script while scrolling.
- **Both on each item, each on its own property:** the loop on `translate`, the push on `transform`; the browser
  applies one after the other. Nothing wider than an item moves (Safari left parts of a 30,000 px moving track
  unpainted) and nothing needs `animation-composition: add` (an additive scroll animation flicked on iOS 26).
- **Rows:** two copies of the list; the second `aria-hidden`. Each row at least the screen plus the boost wide (1.45
  screens by default): repeat the items, and hide the repeats from screen readers. `data-reverse` runs it the other
  way, both motions reversed.
- **Pause:** anything moving by itself for more than 5 s needs one (WCAG 2.2.2). The button toggles `data-paused`,
  `aria-pressed` and its label; the scroll push still follows the reader's own scroll.
- Reduced motion and no JavaScript: the first row stands still, the button stays hidden.

## 7. Driving things from a pin

- CSS: read `--p` on the stage (`opacity: calc(var(--p) * 2)`, a `clip-path` from it).
- JavaScript: `pin.onProgress((p) => …)` returns an unsubscribe; `pin.progress` reads the latest. Called on the
  ticker, in the scroll's frame.
- `<motion-sequence>` and `<motion-scene>` inside a stage read their pin automatically ([media.md](media.md),
  [scenes.md](scenes.md)).
- GSAP: a paused timeline whose `progress()` you set from `onProgress`, so ScrollTrigger isn't needed at all.

## 8. Smooth scroll: Lenis, off by default

Native scrolling runs at 120 Hz where Safari caps Lenis at 60 (30 in Low Power Mode), keeps scroll-snap and wheel
over iframes, and CSS timelines read the current frame. Turn Lenis on per page only where weighted inertia is part
of the concept and a real device shows it helps:

```js
import Lenis from 'lenis';
import { gsap } from 'gsap'; import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { setupGsap } from '/motion/scroll/gsap.js';
import { enableLenis } from '/motion/scroll/lenis.js';
setupGsap(gsap, { ScrollTrigger });                       // first: the ticker becomes gsap.ticker
const lenis = enableLenis(Lenis, { signal, gsap, ScrollTrigger }); // null on touch or reduced motion
```

What `enableLenis` sets, and why:

- Fine pointers only (`syncTouch: false`: touch keeps native momentum). Never under reduced motion; switching to it
  destroys Lenis live.
- `autoRaf: false`, stepped first in the one ticker (scroll is the producer). With GSAP:
  `lenis.on('scroll', ScrollTrigger.update)` and `lagSmoothing(0)`. Measured: without the scroll hook ScrollTrigger
  ran one frame behind (0.04 progress at speed); with it, 0.
- `lerp` only. In Lenis 1.3 a numeric `duration` silently overrides `lerp`.
- `anchors: true`, `stopInertiaOnNavigate: true`; starts where the browser restored the scroll.
- Stamps `<html data-scroll-authority="lenis">`; `<motion-pin>` then moves rails from the ticker.
- Never with CSS `scroll-behavior: smooth` (a second smoothing). Nested scrollers: `data-lenis-prevent`. Modals:
  `lenis.stop()` / `start()`.

## 9. Rules that keep pins pinning

- No `overflow: hidden` or `auto` on any ancestor of a pin or a `view()` element: it becomes the scroll container and
  sticky stops (use `overflow: clip`). Not on `html` or `body` either: `overflow-x: hidden` there freezes scroll
  timelines too.
- No animated `transform` on a pin, its stage or an ancestor (it doesn't break sticky by itself, but it moves the
  ruler under the measurement); no `content-visibility: auto` above it.
- Pins in page order; nothing changes a pin's height after it is measured without a ResizeObserver seeing it.
- `verify-motion.mjs --scenes` scrolls each pin to progress 0.1, 0.5, 0.9 and 1 by its own ruler and checks the stage
  sits at the top and `--p` matches.
