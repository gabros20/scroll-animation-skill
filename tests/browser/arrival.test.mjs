// The arrival contract (core/gate.js, core/motion.css, elements/motion-reveal): one thing animates a page's arrival,
// and nothing anyone has seen is hidden again. Each case records every frame from the first and checks for flips.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { open, recorded, flips, arrived } from '../lib/browser.mjs'
import { hold } from '../lib/harness.mjs'

const A = '/tests/fixtures/arrival.html'
let env
before(async () => (env = await open()))
after(() => env.close())

const state = (page) =>
  page.evaluate(() => {
    const r = document.documentElement
    return { motion: r.hasAttribute('data-motion'), arrival: r.dataset.arrival, static: r.hasAttribute('data-arrival-static'), mode: r.dataset.arrivalMode }
  })

/** Navigates A → B by the link and returns B's record once its entrances have finished. */
async function linkToB(query = '') {
  const page = await env.page(A + query)
  await arrived(page)
  await page.click('#next')
  await page.waitForURL(/arrival-2/)
  await arrived(page)
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 5000 })
  return page
}

test('fresh load: entrances run once the page has arrived, and rise only', async () => {
  const page = await env.page(A)
  await arrived(page)
  await page.waitForFunction(() => document.getAnimations().length === 0 || document.getAnimations().every((a) => a.playState === 'finished'))
  const s = await state(page)
  assert.deepEqual(s, { motion: true, arrival: 'load', static: false, mode: 'leave-enter' })
  const rec = await recorded(page)
  assert.deepEqual(flips(rec.frames), [])
  for (const f of rec.frames) if (!f.a) assert.equal(f.o.h1[0], 0, 'held until arrival')
  assert.equal(rec.frames.at(-1).o.h1[0], 1)
  assert.deepEqual(page.errors, [])
})

test('link, leave-enter: the transition runs alone, then the entrances', async () => {
  const page = await linkToB()
  const rec = await recorded(page)
  assert.equal(rec.vt, true, 'a cross-document view transition ran')
  assert.equal((await state(page)).arrival, 'site')
  const during = rec.frames.filter((f) => f.vt)
  assert.ok(during.length > 3, `frames recorded under the transition: ${during.length}`)
  for (const f of during) assert.equal(f.o.h1[0], 0, 'entrances held while the transition runs')
  for (const f of during) assert.equal(f.a, false, 'not arrived under the transition')
  assert.deepEqual(flips(rec.frames), [])
  assert.equal(rec.frames.at(-1).o.h1[0], 1)
  assert.equal(await page.locator('[data-probe="onscreen"]').getAttribute('data-pending'), null)
})

test('link, crossfade: the new page shows at rest from its first frame', async () => {
  const page = await linkToB('?mode=crossfade')
  const rec = await recorded(page)
  assert.equal(rec.vt, true)
  assert.equal((await state(page)).static, true)
  for (const f of rec.frames) assert.equal(f.o.h1[0], 1)
})

test('link, curtain: entrances wait for the wipe', async () => {
  const page = await linkToB('?mode=curtain')
  const rec = await recorded(page)
  assert.equal(rec.vt, true)
  for (const f of rec.frames.filter((f) => f.vt)) assert.equal(f.o.h1[0], 0)
  assert.deepEqual(flips(rec.frames), [])
})

test('back: history arrivals show the page at rest', async () => {
  const page = await linkToB()
  await page.goBack()
  await page.waitForURL(/arrival\.html/)
  await arrived(page)
  const s = await state(page)
  assert.equal(s.arrival, 'history')
  assert.equal(s.static, true)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const rec = await recorded(page)
  for (const f of rec.frames) assert.equal(f.o.h1[0], 1, 'no entrance on back')
})

test('reduced motion: nothing hidden, no transition', async () => {
  const page = await env.page(null, { reducedMotion: 'reduce' })
  await page.goto(env.url + A)
  await arrived(page)
  assert.equal((await state(page)).motion, false)
  await page.click('#next')
  await page.waitForURL(/arrival-2/)
  await arrived(page)
  const rec = await recorded(page)
  assert.equal(rec.vt, false)
  for (const f of rec.frames) for (const [o] of Object.values(f.o)) assert.equal(o, 1)
})

test('no JavaScript: everything visible', async () => {
  const page = await env.page(null, { javaScriptEnabled: false })
  await page.goto(env.url + A)
  for (const sel of ['[data-probe="h1"] .word', '[data-probe="lede"]', '#below', '#end']) {
    assert.equal(await page.locator(sel).first().evaluate((el) => getComputedStyle(el).opacity), '1', sel)
  }
})

test('element modules fail to load: the page still arrives and shows everything', async () => {
  const page = await env.page(null)
  await page.route('**/assets/elements/**/*.js', (route) => route.abort())
  await page.goto(env.url + A)
  await arrived(page)
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState === 'finished'))
  const rec = await recorded(page)
  assert.equal(rec.frames.at(-1).o.below[0], 1, 'a reveal that never upgrades is never hidden')
  assert.deepEqual(flips(rec.frames), [])
})

test('a hold keeps entrances back until it is released', async () => {
  const page = await env.page(A + '?hold=intro')
  // fixed-wait: an observation window in which nothing may arrive
  await hold(400)
  assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-arrived')), false)
  assert.equal(await page.locator('[data-probe="h1"] .word').first().evaluate((el) => getComputedStyle(el).opacity), '0')
  await page.evaluate(() => window.pageMotion.release('intro'))
  await arrived(page, 500)
})

test('failsafe: a hold that never ends releases after 5 s', async () => {
  const page = await env.page(null)
  const t0 = Date.now()
  await page.goto(env.url + A + '?hold=never')
  await arrived(page, 7000)
  const ms = Date.now() - t0
  assert.ok(ms > 4500 && ms < 6500, `arrived after ${ms} ms`)
})

test('reveals: hide only below the fold, after arrival; reveal on scroll; the page end still reveals', async () => {
  const page = await env.page(A)
  await arrived(page)
  await page.waitForFunction(() => document.querySelector('#below')?.hasAttribute('data-pending'))
  assert.equal(await page.locator('[data-probe="onscreen"]').getAttribute('data-pending'), null)
  await page.locator('#below').scrollIntoViewIfNeeded()
  await page.waitForFunction(() => document.querySelector('#below').hasAttribute('data-revealed'))
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForFunction(() => document.querySelector('#end').hasAttribute('data-revealed'))
  assert.equal(await page.locator('#below').evaluate((el) => getComputedStyle(el).overflowAnchor), 'auto')
})
