// scroll/lenis.js and scroll/gsap.js: one loop (gsap.ticker drives core/ticker.js), Lenis first in it, and ScrollTrigger
// reading the scroll in the same frame Lenis wrote it.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { open, arrived } from '../lib/browser.mjs'

let env
before(async () => (env = await open()))
after(() => env.close())
const S = '/tests/fixtures/smooth.html'

test('one ticker: core/ticker subscribers run inside gsap.ticker', async () => {
  const page = await env.page(S)
  await arrived(page)
  await page.waitForFunction(() => window.__test?.ticks.length > 10)
  const ticks = await page.evaluate(() => __test.ticks.slice(-10))
  for (let i = 1; i < ticks.length; i++) assert.equal(ticks[i], ticks[i - 1] + 1, 'one call per gsap tick')
})

test('Lenis on a fine pointer: authority stamped, wheel scroll eases over frames', async () => {
  const page = await env.page(S)
  await arrived(page)
  assert.equal(await page.evaluate(() => document.documentElement.dataset.scrollAuthority), 'lenis')
  await page.mouse.move(400, 400)
  const sampled = page.evaluate(() => new Promise((resolve) => {
    const ys = []
    const st = __test.tween.scrollTrigger
    const lag = []
    const tick = () => {
      ys.push(scrollY)
      // ScrollTrigger's progress against the scroll this frame: 0 when it read the same frame.
      const expected = Math.min(1, Math.max(0, (scrollY - st.start) / (st.end - st.start)))
      lag.push(Math.abs(expected - st.progress))
      if (ys.length < 90) requestAnimationFrame(tick)
      else resolve({ ys, lag })
    }
    requestAnimationFrame(tick)
  }))
  await page.mouse.wheel(0, 1600)
  const { ys, lag } = await sampled
  const distinct = new Set(ys).size
  assert.ok(distinct > 10, `scroll eased over ${distinct} distinct positions`)
  assert.ok(Math.max(...lag) < 0.005, `ScrollTrigger lag ${Math.max(...lag)}`)
})

test('reduced motion and touch: native scrolling', async () => {
  for (const options of [{ reducedMotion: 'reduce' }, { hasTouch: true, isMobile: true }]) {
    const page = await env.page(null, options)
    await page.goto(env.url + S)
    await page.waitForFunction(() => window.__test)
    assert.equal(await page.evaluate(() => __test.lenis), null, JSON.stringify(options))
    assert.equal(await page.evaluate(() => document.documentElement.dataset.scrollAuthority), undefined)
  }
})

test('switching to reduced motion destroys Lenis', async () => {
  const page = await env.page(S)
  await page.waitForFunction(() => window.__test?.lenis)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForFunction(() => document.documentElement.dataset.scrollAuthority === 'native')
  assert.deepEqual(page.errors, [])
})
