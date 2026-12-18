// @ts-check
/**
 * scene-worker.js: the worker side of elements/motion-scene. A scene running in a worker imports this and hands it a
 * setup function; this file owns the protocol, the loop and the context's end.
 *
 *   // scenes/noise.worker.js (new Worker(url, { type: 'module' }))
 *   import { serveScene } from '../media/scene-worker.js';
 *   serveScene(({ canvas, width, height, dpr, reducedMotion, assets }) => {
 *     const gl = canvas.getContext('webgl2');
 *     if (!gl) throw new Error('no webgl2 in this worker');   // the element falls back to the main-thread module
 *     return { frame(time) { … }, resize(w, h, dpr) { … }, dispose() { … } };
 *   });
 *
 * - `ready` is posted after the first frame is drawn, so the canvas never fades in empty; a throw or a rejected setup
 *   posts `error`. Detect WebGL here, in the worker: a main-thread check can pass where worker WebGL fails (Safari
 *   16.4–16.6 shipped OffscreenCanvas with 2D only).
 * - The loop is the worker's requestAnimationFrame where it exists, else a 16 ms timer; it runs only while playing
 *   and the page asked for motion. Reduced motion draws one still frame.
 * - On dispose the scene's dispose() loses its WebGL context (WEBGL_lose_context) here and the worker closes itself:
 *   the main thread never blocks on tearing down a context.
 */

/** @typedef {{ frame(time: number): void, resize?(w: number, h: number, dpr: number): void, dispose?(): void }} WorkerScene */

/** @param {(init: { canvas: OffscreenCanvas, width: number, height: number, dpr: number, reducedMotion: boolean, assets: Record<string, string> }) => WorkerScene | Promise<WorkerScene>} setup */
export function serveScene(setup) {
  /** @type {WorkerScene | null} */ let scene = null;
  /** @type {OffscreenCanvas | null} */ let canvas = null;
  let playing = false, reduced = false, handle = 0;
  const raf = /** @type {any} */ (self).requestAnimationFrame?.bind(self);
  const caf = /** @type {any} */ (self).cancelAnimationFrame?.bind(self);
  const loop = (/** @type {number} */ now) => {
    if (!playing || !scene) return;
    scene.frame(now / 1000);
    handle = raf ? raf(loop) : setTimeout(() => loop(performance.now()), 16);
  };
  const stop = () => { playing = false; raf ? caf(handle) : clearTimeout(handle); };
  const size = (/** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ dpr) => {
    if (!canvas) return;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    scene?.resize?.(w, h, dpr);
  };

  self.onmessage = async ({ data }) => {
    try {
      if (data.type === 'init') {
        canvas = data.canvas;
        reduced = data.reducedMotion;
        const c = /** @type {OffscreenCanvas} */ (canvas);
        c.width = Math.max(1, Math.round(data.width * data.dpr));
        c.height = Math.max(1, Math.round(data.height * data.dpr));
        scene = await setup({ canvas: c, width: data.width, height: data.height, dpr: data.dpr, reducedMotion: reduced, assets: data.assets });
        scene.frame(performance.now() / 1000);
        self.postMessage({ type: 'ready' });
      } else if (data.type === 'play') {
        if (!playing && !reduced) { playing = true; loop(performance.now()); }
      } else if (data.type === 'pause') {
        stop();
      } else if (data.type === 'resize') {
        size(data.width, data.height, data.dpr);
        if (!playing) scene?.frame(performance.now() / 1000);
      } else if (data.type === 'reduced') {
        reduced = data.reducedMotion;
        if (reduced) stop();
      } else if (data.type === 'dispose') {
        stop();
        scene?.dispose?.(); // the scene loses its own context: gl.getExtension('WEBGL_lose_context')?.loseContext()
        self.close();
      }
    } catch (error) {
      self.postMessage({ type: 'error', message: String(error) });
    }
  };
}
