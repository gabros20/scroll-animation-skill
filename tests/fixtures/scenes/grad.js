// A main-thread test scene: a 2D canvas whose colour turns with time. Implements the motion-scene module contract.
export async function mount(host, { canvas, ticker, maxDpr, width, height }) {
  const ctx = canvas.getContext('2d')
  const size = (w, h, dpr) => Object.assign(canvas, { width: Math.round(w * dpr), height: Math.round(h * dpr) })
  const draw = (t) => {
    ctx.fillStyle = `hsl(${Math.round(t * 120) % 360} 70% 50%)`
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  size(width, height, maxDpr)
  draw(0)
  // For the hand-off test: how many frames passed between this first draw and data-state="ready".
  let frames = 0
  const count = () => { frames++; if (frames < 10) requestAnimationFrame(count) }
  requestAnimationFrame(count)
  new MutationObserver((_, mo) => {
    if (host.dataset.state !== 'ready') return
    host.dataset.readyAfterFrames = String(frames)
    mo.disconnect()
  }).observe(host, { attributes: true, attributeFilter: ['data-state'] })
  let off = null
  return {
    play: () => (off ??= ticker.add((t) => draw(t))),
    pause: () => { off?.(); off = null },
    resize: (w, h, dpr) => { size(w, h, dpr); draw(0) },
    setReducedMotion: () => {},
    dispose: () => { off?.(); off = null }
  }
}
