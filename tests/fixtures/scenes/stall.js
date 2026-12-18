// A main-thread test scene that does all its set-up in one frame: 120 ms of blocking work before the first draw.
// verify-motion --scenes must fail it.
export async function mount(host, { canvas, maxDpr, width, height }) {
  const until = performance.now() + 120
  while (performance.now() < until) { /* a synchronous decode + compile, in miniature */ }
  Object.assign(canvas, { width: Math.round(width * maxDpr), height: Math.round(height * maxDpr) })
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#c33'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  return { play() {}, pause() {}, resize() {}, setReducedMotion() {}, dispose() {} }
}
