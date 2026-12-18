// elements/motion-sequence + media/sequence-worker.js: frames from `media sequence`, decoded in a worker, drawn by the
// pin's progress; a main-thread fallback when workers are blocked; nothing under reduced motion.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { open, arrived } from '../lib/browser.mjs'
import { frames, hold } from '../lib/harness.mjs'

let env
before(async () => (env = await open()))
after(() => env.close())
const Q = '/tests/fixtures/sequence.html'

const to = (page, p) => page.evaluate((p) => {
  const el = document.getElementById('pin')
  const top = el.getBoundingClientRect().top + scrollY
  scrollTo(0, Math.round(top + p * (el.offsetHeight - el.querySelector('[data-pin-stage]').offsetHeight)))
}, p)
/** Waits until the canvas shows the frame the pin's progress asks for (96 frames). */
const onFrame = (page) => page.waitForFunction(() => {
  const p = Number(document.querySelector('[data-pin-stage]').style.getPropertyValue('--p'))
  return document.querySelector('motion-sequence canvas')?.dataset.frame === String(Math.round(p * 95))
}, null, { timeout: 8000 })

/** Scrubs 0 → 1 over ~2 s and returns the long tasks seen meanwhile. */
async function scrub(page) {
  await page.evaluate(() => {
    window.__long = []
    new PerformanceObserver((list) => __long.push(...list.getEntries().map((e) => Math.round(e.duration)))).observe({ type: 'longtask' })
  })
  for (let i = 0; i <= 120; i++) {
    await to(page, i / 120)
    await frames(page, 1)
  }
  await onFrame(page)
  return page.evaluate(() => __long)
}

const countWorkers = () => {
  const W = window.Worker
  window.__workers = 0
  window.Worker = class extends W { constructor(...a) { super(...a); window.__workers++ } }
}
const blockWorkers = () => {
  window.Worker = class { constructor() { throw new DOMException('blocked by CSP', 'SecurityError') } }
}

test('decodes in one worker and follows the pin', async (t) => {
  const page = await env.page(null)
  await page.addInitScript(countWorkers)
  await page.goto(env.url + Q)
  await arrived(page)
  await page.waitForFunction(() => document.querySelector('motion-sequence').dataset.state === 'ready', null, { timeout: 8000 })
  await to(page, 0.5)
  await onFrame(page)
  const long = await scrub(page)
  t.diagnostic(`worker: long tasks during a 2 s scrub ${JSON.stringify(long)}`)
  const r = await page.evaluate(() => ({ workers: __workers, w: document.querySelector('motion-sequence canvas').width }))
  assert.equal(r.workers, 1)
  assert.ok(r.w <= 1280, `backing store ${r.w}px wide, never finer than the frames`)
  assert.deepEqual(page.errors, [])
})

test('workers blocked: decodes on the main thread', async (t) => {
  const page = await env.page(null)
  await page.addInitScript(blockWorkers)
  await page.goto(env.url + Q)
  await arrived(page)
  await page.waitForFunction(() => document.querySelector('motion-sequence').dataset.state === 'ready', null, { timeout: 8000 })
  const long = await scrub(page)
  t.diagnostic(`main thread: long tasks during a 2 s scrub ${JSON.stringify(long)}`)
  assert.deepEqual(page.errors, [])
})

test('reduced motion: the poster, nothing fetched', async () => {
  const page = await env.page(null, { reducedMotion: 'reduce' })
  let fetched = 0
  page.on('request', (r) => r.url().includes('/seq/') && !r.url().endsWith('0001.webp') && fetched++)
  await page.goto(env.url + Q)
  await arrived(page)
  // fixed-wait: an observation window in which nothing may be fetched
  await hold(500)
  assert.equal(fetched, 0)
  assert.equal(await page.locator('motion-sequence canvas').count(), 0)
})
