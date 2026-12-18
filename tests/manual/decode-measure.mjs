// decode-measure.mjs: what the sequence worker buys, per engine. Loads the 2560×1440 set (tests/setup.mjs builds the
// 1280 one; this needs `media sequence … --width 2560` into tests/.scratch/seq-large), waits until every frame is
// fetched, then scrubs 0 → 1 inside the page, one step per frame, and records the frame gaps: once with the worker,
// once with workers blocked (main-thread createImageBitmap). DPR 2, so frames are resized to the canvas. It also
// records the frame gaps of the first 3 s, while the page loads and the decode window fills.
//   node tests/manual/decode-measure.mjs
// Measured 2026-12-18 (M-series Mac; Chromium 161, WebKit 27.2, Firefox 162): references/media.md, "Frame sequence".
import { chromium, webkit, firefox } from 'playwright'
import { serve } from '../lib/server.mjs'

const server = await serve()
const rows = []
for (const type of [chromium, webkit, firefox]) {
  const browser = await type.launch()
  for (const mode of ['worker', 'main']) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 })
    if (mode === 'main') await context.addInitScript(() => (window.Worker = class { constructor() { throw new DOMException('blocked', 'SecurityError') } }))
    // Frame gaps from the first frame for 3 s: the load, when the decode window fills while the page arrives.
    await context.addInitScript(() => {
      window.__load = []
      let last = 0
      const t = (now) => { if (last) __load.push(now - last); last = now; if (now < 3000) requestAnimationFrame(t) }
      requestAnimationFrame(t)
    })
    const page = await context.newPage()
    await page.goto(`${server.url}/tests/fixtures/sequence.html?seq=seq-large`, { waitUntil: 'networkidle' })
    await page.waitForFunction(() => document.querySelector('motion-sequence').dataset.state === 'ready', null, { timeout: 20000 })
    const gaps = await page.evaluate(() => new Promise((resolve) => {
      const el = document.getElementById('pin')
      const top = el.getBoundingClientRect().top + scrollY
      const range = el.offsetHeight - el.querySelector('[data-pin-stage]').offsetHeight
      const out = []
      let i = 0, last = 0
      const step = (now) => {
        if (last) out.push(now - last)
        last = now
        scrollTo(0, top + (i / 180) * range)
        if (i++ < 180) requestAnimationFrame(step)
        else resolve(out)
      }
      requestAnimationFrame(step)
    }))
    const load = await page.evaluate(() => __load)
    const stats = (g) => {
      g.sort((a, b) => a - b)
      return { p95: Math.round(g[Math.floor(0.95 * (g.length - 1))]), max: Math.round(g.at(-1)), over50: g.filter((x) => x > 50).length }
    }
    const s = stats(gaps), l = stats(load)
    rows.push({ engine: type.name(), mode, 'scrub p95': s.p95, 'scrub max': s.max, 'load p95': l.p95, 'load max': l.max, 'load >50ms': l.over50 })
    await context.close()
  }
  await browser.close()
}
console.table(rows)

// Part 2: the decode call itself. 24 frames, resized to 2432×1368: how long the main thread stalls (the worst
// setTimeout(0) lateness) when they are decoded all at once on the main thread, two in flight on the main thread, and
// all at once through the worker.
const stalls = []
for (const type of [chromium, webkit, firefox]) {
  const browser = await type.launch()
  const page = await browser.newPage()
  await page.goto(`${server.url}/tests/fixtures/base.css`)
  stalls.push({ engine: type.name(), ...(await page.evaluate(async () => {
    const blobs = await Promise.all(Array.from({ length: 24 }, (_, i) => fetch(`/tests/.scratch/seq-large/${String(i * 4 + 1).padStart(4, '0')}.webp`).then((r) => r.blob())))
    const stall = async (fn) => {
      let worst = 0, run = true
      const probe = () => { const t = performance.now(); setTimeout(() => { worst = Math.max(worst, performance.now() - t); if (run) probe() }, 0) }
      probe()
      await fn()
      run = false
      return Math.round(worst)
    }
    const opts = { resizeWidth: 2432, resizeHeight: 1368 }
    const w = new Worker('/skills/scroll-animation/assets/media/sequence-worker.js')
    await new Promise((r) => (w.onmessage = ({ data }) => data.hello && r()))
    const viaWorker = (blob, id) => new Promise((r) => {
      const on = ({ data }) => data.id === id && (w.removeEventListener('message', on), data.bitmap.close(), r())
      w.addEventListener('message', on)
      w.postMessage({ id, blob, width: 2432, height: 1368 })
    })
    return {
      'burst, main (ms)': await stall(() => Promise.all(blobs.map((b) => createImageBitmap(b, opts).then((x) => x.close())))),
      'two in flight, main (ms)': await stall(async () => {
        let i = 0
        const lane = async () => { while (i < blobs.length) (await createImageBitmap(blobs[i++], opts)).close() }
        await Promise.all([lane(), lane()])
      }),
      'burst, worker (ms)': await stall(() => Promise.all(blobs.map((b, i) => viaWorker(b, i + 1))))
    }
  })) })
  await browser.close()
}
console.table(stalls)
await server.close()
