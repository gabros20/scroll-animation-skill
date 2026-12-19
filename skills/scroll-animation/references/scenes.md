# Canvas scenes: WebGL, 2D and OffscreenCanvas

Purpose: one contract for any canvas experience (a shader backdrop, a 3D object, a simulation), loaded by tier after
arrival, handed off from its poster, and moved to a worker when it runs on its own.
Read when: a WebGL or canvas section, a scene that flashes, develops from the wrong state, leaks contexts, loads too
early, or blocks the main thread on start.
Skip when: a video or image sequence does the job (→ [media.md](media.md)). Modelling, materials and the 3D itself are
the 3d skill's; this file is the page side.
Inputs: the scene's poster, its engine, whether it couples to scroll.
Produces: a registered scene module (and optional worker), `<motion-scene>` markup.

## Contents

1. The element
2. Main-thread scenes
3. Worker scenes (OffscreenCanvas)
4. Tiers and loading
5. The poster hand-off and activation
6. Rules

## 1. The element

```html
<motion-scene scene="ink" load="visible" data-assets='{"image":"/media/ink.avif"}'>
  <img src="/media/ink-poster.avif" alt="…" width="1600" height="900">
  <button type="button" data-scene-start hidden>Play</button>
</motion-scene>
```

```js
import { MotionScene } from '/motion/elements/motion-scene.js';
MotionScene.register('ink', { main: () => import('./scenes/ink.js') });
MotionScene.register('noise', {
  worker: () => new Worker(new URL('./scenes/noise.worker.js', import.meta.url), { type: 'module' }),
  main: () => import('./scenes/noise.js'),                  // fallback where worker WebGL fails
});
```

Register where the bundler sees the `import()`s, so each scene is its own lazy chunk; no barrel that imports several
scenes or engines statically. State: `data-state` = `loading | ready | error`, `data-playing`, `data-thread` =
`main | worker`.

## 2. Main-thread scenes

```js
// scenes/ink.js
export async function mount(host, { canvas, assets, ticker, signal, reducedMotion, maxDpr }) {
  const gl = canvas.getContext('webgl2');
  // … set up, then draw the first frame before resolving
  const off = ticker.add((t) => draw(t));
  return { play() {…}, pause() {…}, resize(w, h, dpr) {…}, setReducedMotion(r) {…}, dispose() { off(); /* lose context */ } };
}
```

`mount` resolves only after the first valid frame. Render on the passed `ticker`, never your own rAF: scroll-coupled
scenes then stay in the scroll's frame (the pin's `onProgress` and the scene's draw run in one tick). Anything that
reads scroll or the pin stays on the main thread.

## 3. Worker scenes (OffscreenCanvas)

For self-driven scenes (a shader backdrop, a particle field, a simulation) whose setup or frames would otherwise block
the main thread. The element transfers the canvas (`transferControlToOffscreen`) and speaks the protocol in
`media/scene-worker.js`:

```js
// scenes/noise.worker.js
import { serveScene } from '../motion/media/scene-worker.js';
serveScene(({ canvas, width, height, dpr, reducedMotion, assets }) => {
  const gl = canvas.getContext('webgl2');
  if (!gl) throw new Error('no webgl2 in this worker');   // → the element falls back to the main module
  return { frame(time) {…}, resize(w, h, dpr) {…}, dispose() {…} };
});
```

- `ready` is posted after the first frame is drawn; the element then waits for it to be presented before the fade
  (§5). A throw posts `error`.
- Detect WebGL in the worker: a main-thread check can pass where worker WebGL fails (Safari 16.4–16.6 shipped
  OffscreenCanvas with 2D only).
- On fallback the element replaces the transferred canvas with a fresh one (a transferred canvas can't get a
  main-thread context).
- On dispose the worker loses its own context and closes: the main thread never blocks on tearing down a context.
- The loop is the worker's rAF where it exists, else a 16 ms timer, running only while playing.

## 4. Tiers and loading

| `load` | When it imports | Use for |
|---|---|---|
| `visible` (default) | when idle after it nears the viewport, after arrival | decorative and narrative scenes |
| `interaction` | after the `[data-scene-start]` button | heavy or optional experiences (configurators, big models) |

Never before first paint, under a view transition, or while prerendered. Until it loads, only the poster and the
button exist: zero engine bytes. At most one scene plays at a time; others pause. Off screen and in hidden tabs they
pause; a bfcache restore resumes without mounting twice.

## 5. The poster hand-off and activation

The poster is the LCP and stays painted; never fade the poster itself in or out. The canvas fades in over it only
after its first frame, and **the first frame must match the poster**. A scene that "develops" from another state
(starting at progress 0.35 over a finished poster) visibly un-develops what the reader was already looking at. Render
the poster from the scene at the state it starts in. Any error or lost context leaves the poster; an interactive
scene offers a retry.

**Crop like the poster.** A poster with `object-fit: cover` and an `object-position` (a focal point) shows a
different part of the photograph than a shader that covers around the centre, and the canvas slides sideways as it
fades in. Read the poster's computed position once at mount and anchor the cover sampling there; it is
`object-position`'s own maths (offset = (1 − visible) × focus), so every frame shape matches:

```js
const [fx, fy] = getComputedStyle(poster).objectPosition.split(' ').map((v) => (v.endsWith('%') ? parseFloat(v) / 100 : 0.5))
gl.uniform2f(uFocus, fx, 1 - fy) // GL's y points up
```
```glsl
vec2 cover(vec2 uv) {
  float ra = uRes.x / uRes.y, ri = uImg.x / uImg.y;
  vec2 s = ra > ri ? vec2(1.0, ri / ra) : vec2(ra / ri, 1.0);
  return (uv - uFocus) * s + uFocus;
}
```

A worker scene can't read styles: read the position on the main thread and send it with the canvas. Set the focal
point in CSS with a rule per value (`img[data-focus-x="37"] { --focus-x: 37%; }`, then
`object-position: var(--focus-x, 50%) var(--focus-y, 50%)`), not typed `attr()`: that reached every engine only in
December 2026, and the browsers before it centre the poster while the canvas follows the attribute.

**Drawn is not shown.** A frame drawn inside a long task reaches the screen a frame or more later; a canvas faded in
before that flashes empty (seen as the hero going grey for ~3 frames between poster and scene). `mount` resolves after
the first draw, and `<motion-scene>` waits two animation frames, until that frame is presented, before
`data-state="ready"` starts the fade.

**Activation.** No frame of a scene's set-up may run over 50 ms. Measured on a hero shader: decode for `texImage2D`,
mipmaps and a synchronous compile in one frame made a 54 ms long animation frame ending exactly at `ready`; spread
over frames, none. Spread it:

```js
// decode off the main thread, from the poster's URL (the HTTP cache already has it)
const res = await fetch(poster.currentSrc, { signal })
const bitmap = await createImageBitmap(await res.blob(), { imageOrientation: 'flipY' }) // WebGL ignores UNPACK_FLIP_Y for ImageBitmap
// compile without blocking where the extension exists, a frame at a time
const ext = gl.getExtension('KHR_parallel_shader_compile')
gl.linkProgram(program)
while (ext && !gl.getProgramParameter(program, ext.COMPLETION_STATUS_KHR)) await frame()
// upload in a frame of its own; mipmaps only for a texture drawn smaller than it is
await frame(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)
await frame(); draw()           // the first frame, matching the poster; then resolve mount
```

An engine that compiles synchronously (OGL, Three.js) still benefits: link the same source once through the
extension first and its own compile hits the driver's cache. If set-up can't be split, run the scene in a worker
(§3). Start the scene's own motion after the canvas has faded in, from the state the poster shows, so nothing jumps
during the cross-fade. `verify-motion --scenes` fails a long frame during activation (Chromium).

## 6. Rules

- DPR capped at 2 (1.5 on small screens): at 1440×900, DPR 2 draws 5.18 M pixels a pass, 1.5 draws 2.92 M (44%
  fewer).
- Decorative canvases are `aria-hidden`; an interactive scene provides equivalent DOM content and real controls.
- Reduced motion: the poster; an interaction scene renders one still.
- Engine sizes (brotli): OGL whole small scene 13 KB, Three.js minimal 108 KB, Rive canvas-lite 356 KB, Spline
  1.7 MB. Start low ([performance.md](performance.md)).
- Set-up restores the initial interactive state (button enabled, poster shown): a removed and re-added element must
  start again.
