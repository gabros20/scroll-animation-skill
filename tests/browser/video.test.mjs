// elements/motion-video: loads near the viewport, plays only when seen and after arrival, keeps a sticky pause,
// stays blocked after a refused play() until a tap, never plays under reduced motion.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { open, arrived } from '../lib/browser.mjs'
import { hold } from '../lib/harness.mjs'

let env
before(async () => (env = await open()))
after(() => env.close())
const V = '/tests/fixtures/video.html'
const st = (page, id) => page.evaluate((id) => {
  const el = document.getElementById(id)
  const v = el.querySelector('video')
  return { state: el.dataset.state, src: v.getAttribute('src'), paused: v.paused, preload: v.preload }
}, id)
const waitState = (page, id, state) => page.waitForFunction(([id, s]) => document.getElementById(id).dataset.state === s, [id, state], { timeout: 5000 })

test('loads near the viewport, plays in view, pauses out of view', async () => {
  const page = await env.page(V)
  await arrived(page)
  await waitState(page, 'hero', 'playing')
  assert.equal((await st(page, 'below')).src, null, 'far below: nothing fetched')
  await page.evaluate(() => scrollTo(0, innerHeight * 1.6))
  await page.waitForFunction(() => document.querySelector('#below video').getAttribute('src'))
  assert.equal((await st(page, 'below')).preload, 'auto')
  await page.locator('#below').scrollIntoViewIfNeeded()
  await waitState(page, 'below', 'playing')
  await waitState(page, 'hero', 'paused')
  assert.equal((await st(page, 'hero')).paused, true)
  assert.deepEqual(page.errors, [])
})

test('the pause control is sticky while in view', async () => {
  const page = await env.page(V)
  await waitState(page, 'hero', 'playing')
  await page.click('[data-video-toggle]')
  await waitState(page, 'hero', 'paused')
  assert.equal(await page.getAttribute('[data-video-toggle]', 'aria-pressed'), 'true')
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  // fixed-wait: an observation window in which the paused video must not restart
  await hold(300)
  assert.equal((await st(page, 'hero')).paused, true)
  await page.click('[data-video-toggle]')
  await waitState(page, 'hero', 'playing')
})

test('a refused play() stays blocked until a tap', async () => {
  const page = await env.page(null)
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play
    window.__unblock = () => (HTMLMediaElement.prototype.play = play)
    HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('refused', 'NotAllowedError'))
  })
  await page.goto(env.url + V)
  await waitState(page, 'hero', 'blocked')
  await page.evaluate(() => window.__unblock())
  await page.evaluate(() => scrollBy(0, 10))
  // fixed-wait: a scroll is not a gesture; nothing may retry in this window
  await hold(300)
  assert.equal((await st(page, 'hero')).state, 'blocked')
  await page.click('#hero video')
  await waitState(page, 'hero', 'playing')
})

test('waits for the page to arrive', async () => {
  const page = await env.page(V + '?hold=intro')
  // fixed-wait: an observation window in which the held page must not start the video
  await hold(500)
  assert.notEqual((await st(page, 'hero')).state, 'playing')
  await page.evaluate(() => window.pageMotion.release('intro'))
  await waitState(page, 'hero', 'playing')
})

test('reduced motion: the poster, nothing fetched or played', async () => {
  const page = await env.page(null, { reducedMotion: 'reduce' })
  await page.goto(env.url + V)
  await arrived(page)
  // fixed-wait: an observation window in which nothing may start
  await hold(400)
  const s = await st(page, 'hero')
  assert.equal(s.src, null)
  assert.equal(s.paused, true)
})
