# Loading: scrims, preload gates and spreading the work

Purpose: load what the first screen needs before it animates, pace a scrim loader's reveal, and keep heavy starts
(decodes, scenes, video) out of the frames the entrances run in.
Read when: a preloader or intro scrim, entrances playing in a fallback font or over a half-decoded image, a jank spike
when the page appears, a lot starting at once on load, decode work to move off the main thread.
Skip when: a reading page whose first screen is text and one image: the gate's defaults already cover it.
Inputs: the first screen's critical assets (fonts, hero image, video first frame, a scene's files), the brand's
appetite for a loader.
Produces: `<html data-hold>`, a `<motion-loader>` or `preloadGate()`, `data-preload` on the assets, `afterArrival()`
around costly starts, workers where they measure better.

## Contents

1. Choose: nothing, a preload gate, or a scrim
2. The preload gate
3. The scrim loader and its hand-off
4. What counts as loaded
5. Spreading the work after arrival
6. Workers: when they pay
7. Fonts

## 1. Choose

| Need | Use | Cost |
|---|---|---|
| Text first screen, system or well-fitted fonts | nothing: the gate alone | none |
| Entrances must not play in a fallback font or over a half-decoded hero | `preloadGate()` | entrances wait up to `maxMs` (1.5 s); the page itself shows at once |
| A branded intro, or a first screen that is meaningless half-loaded (a sequence, a scene) | `<motion-loader>` | the first screen is covered for 0.3–4 s on a fresh visit |

A scrim is a brand decision, never a fix for slow assets: it shows only on a fresh visit (`data-arrival="load"`),
never on a link within the site, back/forward or under reduced motion.

## 2. The preload gate

```html
<html data-hold="preload">
<img src="/hero.avif" data-preload alt="…" fetchpriority="high">
<script type="module">
  import { preloadGate } from '/motion/loading/preload.js';
  preloadGate(); // fonts + every [data-preload]; releases the "preload" hold when ready or after 1.5 s
</script>
```

The page paints at once; only the entrances wait. Use `firstScreenAssets()` plus your own items for anything else
(`preloadGate({ assets: [...firstScreenAssets(), '/scene/model.glb'] })`).

## 3. The scrim loader and its hand-off

```html
<html data-hold="loader">
…
<motion-loader role="progressbar" aria-label="Loading" data-min="300" data-max="4000" data-inert="main"
  data-urls="/seq/0001.webp /seq/0002.webp">
  <svg class="logo">…</svg><span class="bar"></span>
</motion-loader>
```

The sequence:

1. The gate holds arrival (`data-hold="loader"`); the scrim covers the first screen from the first frame (CSS shows it
   only under `html[data-motion][data-arrival="load"]:not([data-arrived])`).
2. It preloads fonts, every `[data-preload]` and `data-urls`, writing `--load-p` (0–1) and `aria-valuenow` for a bar.
   Progress only rises and reaches 1 exactly when the last asset settles.
3. It stays at least `data-min` (300 ms, long enough not to flash) and at most `data-max` (4000 ms, then leaves
   anyway).
4. It leaves with a CSS animation on `[data-state="leaving"]`; when that ends it removes itself and releases the hold.
5. Only then does the page arrive: the entrances run after the scrim has gone, never under it.

The hand-off rules:

- **An opaque scrim leaves one-sided:** it fades or wipes away over the held page. Never cross-fade two opaque layers:
  at the midpoint a quarter of the page shows through, and it reads as a flash.
- **The page under it is already final** and held, so the first frame after the scrim is the entrance's first
  keyframe, not a flash of finished content.
- **Leave on opacity, clip-path or translate** (compositor). Keep the leave 400–700 ms.
- `data-inert` makes the matched elements inert and `aria-busy` while it shows, so focus can't go under the scrim.
- If the gate's failsafe fires first (5 s with holds), `data-arrived` hides the scrim in CSS.

## 4. What counts as loaded

`preload()` settles each asset at the moment it can be shown, not at bytes received:

- `<img>`: at `decode()`. Never list a `loading="lazy"` image: off screen it never loads.
- `document.fonts`: at `ready`.
- A URL: fetched to the end, counted against Content-Length; the response lands in the HTTP cache for the real
  request.
- `<video>`: at its first frame (`loadeddata`). iOS and WebKit stop a never-played muted inline video at its metadata,
  so after 200 ms idle it is primed once with a muted `play()` and `pause()`; primed, iOS 18.3 showed the frame 240 ms
  later.
- Any promise (a scene's `ready`): when it settles.

A failure settles too: a broken asset never holds the page.

## 5. Spreading the work after arrival

Everything costly that starts because the page appeared waits for arrival and goes one per frame:

```js
import { afterArrival } from '/motion/core/arrival.js';
afterArrival(() => video.play(), signal);
afterArrival(() => mountChart(el), signal);
```

`afterArrival` runs each job in its own task after a paint, so none lands in the frame the entrances start in. Not
`requestIdleCallback`: it never fires while the page keeps animating, and Safari lacks it. The pack's elements already
do this: `<motion-video>`, `<motion-sequence>` and `<motion-scene>` start after arrival, fetch early, and decode or
mount late.

**Fetch early, start late.** Network is free to overlap with entrances; decode, compile and first frames are not.
Sequences fetch within 1.5 viewports; videos warm at 800 px; scenes import when near the viewport and idle.

## 6. Workers: when they pay

Move work to a worker only where it measures better, and say what it costs:

| Work | Where | Measured |
|---|---|---|
| Image-sequence decode | `media/sequence-worker.js`, two frames in flight | worst main-thread stall: Chromium 23 ms main → 5 ms worker; WebKit 26 → 9 ms ([media.md](media.md)) |
| A self-driven canvas scene (shader backdrop, simulation) | OffscreenCanvas worker, `media/scene-worker.js` | setup and frames leave the main thread entirely ([scenes.md](scenes.md)) |
| Scroll-coupled rendering | main thread, on the ticker | a worker frame lands a frame late against the scroll |
| JSON parse, data prep for a chart | a plain worker if over ~50 ms | |

Workers need `worker-src 'self'` in the CSP. Every worker path has a main-thread fallback (a CSP block or a hello
timeout), so nothing depends on the worker starting.

## 7. Fonts

Entrances measure and animate text: a late font swap moves every line the reader just watched rise. Self-host,
preload the first screen's font files, fit the fallback (`size-adjust`, `ascent-override`, `descent-override`), and
let `preloadGate()` or the loader wait for `document.fonts.ready` (capped). `verify-motion.mjs --font-swap` holds fonts
back 1.5 s and fails a shift above 0.01.
