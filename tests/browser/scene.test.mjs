// elements/motion-scene + media/scene-worker.js: loads after arrival, fades in over its poster only once its first
// frame is presented, renders in an OffscreenCanvas worker where it can and on the main thread where it can't, plays
// one at a time, falls back to the poster on error, and stays a poster under reduced motion.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { open, arrived } from '../lib/browser.mjs'
import { hold } from '../lib/harness.mjs'

let env
before(async () => (env = await open()))
after(() => env.close())
const SC = '/tests/fixtures/scene.html'
const ready = (page, id, state = 'ready') => page.waitForFunction(([id, s]) => document.getElementById(id).dataset.state === s, [id, state], { timeout: 8000 })
const info = (page, id) => page.evaluate((id) => {
  const el = document.getElementById(id)
  const c = el.querySelector('canvas')
  return { thread: el.dataset.thread, playing: el.hasAttribute('data-playing'), canvas: !!c, opacity: c && getComputedStyle(c).opacity }
}, id)
/** True when the element's pixels change over 300 ms: the scene is animating. */
async function animates(page, id) {
  const box = page.locator('#' + id)
  const a = await box.screenshot()
  // fixed-wait: two pictures some frames apart
  await hold(300)
  return !a.equals(await box.screenshot())
}

test('waits for arrival', async () => {
  const page = await env.page(SC + '?hold=intro')
  // fixed-wait: an observation window in which a held page may not load a scene
  await hold(800)
  assert.equal((await info(page, 'main')).canvas, false)
  await page.evaluate(() => window.pageMotion.release('intro'))
  await ready(page, 'main')
})

test('main-thread and worker scenes: ready, shown over the poster, one playing at a time', async () => {
  const page = await env.page(SC)
  await arrived(page)
  await ready(page, 'main')
  await ready(page, 'off')
  const [m, o] = [await info(page, 'main'), await info(page, 'off')]
  assert.equal(m.thread, 'main')
  assert.equal(o.thread, 'worker')
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#main canvas')).opacity === '1')
  assert.equal([m.playing, o.playing].filter(Boolean).length, 1, 'one scene plays at a time')
  await page.evaluate(() => document.getElementById('main').scrollIntoView({ block: 'end' }))
  await page.evaluate(() => scrollBy(0, document.getElementById('main').getBoundingClientRect().bottom + 1))
  await page.waitForFunction(() => document.getElementById('off').hasAttribute('data-playing'))
  assert.equal(await animates(page, 'off'), true, 'the worker scene animates')
  assert.deepEqual(page.errors, [])
})

test('the canvas is shown only after its first frame has been presented, not just drawn', async () => {
  const page = await env.page(SC)
  await arrived(page)
  await ready(page, 'main')
  const frames = Number(await page.evaluate(() => document.getElementById('main').dataset.readyAfterFrames))
  assert.ok(frames >= 2, `ready came ${frames} frame(s) after the first draw; it must wait until that frame is presented`)
})

test('a worker that cannot get a context falls back to the main thread; an unknown scene keeps its poster', async () => {
  const page = await env.page(SC)
  await arrived(page)
  await page.locator('#fallback').scrollIntoViewIfNeeded()
  await ready(page, 'fallback')
  assert.equal((await info(page, 'fallback')).thread, 'main')
  await ready(page, 'bad', 'error')
  const bad = await info(page, 'bad')
  assert.equal(bad.canvas, false)
  assert.equal(await page.locator('#bad img').isVisible(), true)
})

test('load="interaction": nothing until the button', async () => {
  const page = await env.page(SC)
  await arrived(page)
  await page.locator('#tap').scrollIntoViewIfNeeded()
  // fixed-wait: an observation window in which an interaction scene must not load
  await hold(600)
  assert.equal((await info(page, 'tap')).canvas, false)
  await page.click('#tap [data-scene-start]')
  await ready(page, 'tap')
  assert.equal(await page.locator('#tap [data-scene-start]').isHidden(), true)
  assert.equal(await animates(page, 'tap'), true)
})

test('reduced motion: posters only', async () => {
  const page = await env.page(null, { reducedMotion: 'reduce' })
  await page.goto(env.url + SC)
  await arrived(page)
  // fixed-wait: an observation window in which nothing may load
  await hold(1000)
  assert.equal((await info(page, 'main')).canvas, false)
  assert.equal((await info(page, 'off')).canvas, false)
})
