// The same scene in a worker, on the canvas's OffscreenCanvas, through media/scene-worker.js.
import { serveScene } from '/skills/scroll-animation/assets/media/scene-worker.js'
serveScene(({ canvas }) => {
  const ctx = canvas.getContext('2d')
  return {
    frame(t) {
      ctx.fillStyle = `hsl(${Math.round(t * 120) % 360} 70% 50%)`
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
  }
})
