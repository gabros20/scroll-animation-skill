// A worker whose context can't be made (Safari 16.4–16.6 had no WebGL in workers): the element must fall back.
import { serveScene } from '/skills/scroll-animation/assets/media/scene-worker.js'
serveScene(() => {
  throw new Error('no webgl2 in this worker')
})
