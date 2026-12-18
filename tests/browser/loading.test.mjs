// The scrim loader (loading/motion-loader) and the preload gate (loading/preload.js): the page arrives after what the
// first screen needs, its entrances run after the scrim has gone and never under it, and a link never shows a scrim.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { open, recorded, flips, arrived } from '../lib/browser.mjs'

let env
before(async () => (env = await open()))
after(() => env.close())

const L = '/tests/fixtures/loader.html'
const P = '/tests/fixtures/preload.html'
const settled = (page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 5000 })

test('loader, fresh visit: shows, reports progress, leaves, then the page arrives', async () => {
  const page = await env.page(null)
  // Times are taken in the page: a selector wait from Node can notice "leaving" hundreds of ms late and shrink the wipe.
  await page.addInitScript(() => {
    const t = (/** @type {any} */ (window).__loaderTimes = {})
    new MutationObserver(() => {
      if (document.querySelector('motion-loader')?.getAttribute('data-state') === 'leaving') t.leaving ??= performance.now()
      if (document.documentElement.hasAttribute('data-arrived')) t.arrived ??= performance.now()
    }).observe(document, { subtree: true, childList: true, attributes: true })
  })
  await page.goto(env.url + L, { waitUntil: 'commit' })
  await page.waitForSelector('main[inert]', { state: 'attached' }) // a selector wait survives the document swap at commit
  assert.equal(await page.locator('main').getAttribute('aria-busy'), 'true')
  await page.waitForSelector('motion-loader[data-state="leaving"]', { state: 'attached', timeout: 5000 })
  assert.equal(await page.locator('motion-loader').getAttribute('aria-valuenow'), '100')
  await arrived(page)
  const { leaving, arrived: at } = await page.evaluate(() => /** @type {any} */ (window).__loaderTimes)
  assert.ok(leaving >= 750, `left after ${Math.round(leaving)} ms (the image takes 800)`)
  assert.ok(at - leaving >= 450, `arrived ${Math.round(at - leaving)} ms after the leave began (600 ms wipe)`)
  assert.equal(await page.locator('motion-loader').count(), 0)
  assert.equal(await page.locator('main').getAttribute('inert'), null)
  await settled(page)
  const rec = await recorded(page)
  for (const f of rec.frames) if (!f.a) assert.equal(f.o.h1[0], 0, 'entrances held behind the scrim')
  assert.ok(rec.frames.some((f) => f.o.loader[1]), 'the scrim was on screen')
  assert.deepEqual(flips(rec.frames), [])
  assert.deepEqual(page.errors, [])
})

test('loader, link within the site: never shows', async () => {
  const page = await env.page(L)
  await arrived(page)
  await page.click('#next')
  await page.waitForFunction(() => performance.getEntriesByType('navigation')[0]?.name.endsWith('loader.html') && document.documentElement.dataset.arrival === 'site')
  await arrived(page)
  const rec = await recorded(page)
  for (const f of rec.frames) assert.equal(f.o.loader?.[1] ?? false, false, 'scrim never on screen')
})

test('loader: an asset that never arrives is capped at data-max', async () => {
  const page = await env.page(null)
  await page.route('**/hero.jpg', () => {}) // never answered
  const t0 = Date.now()
  await page.goto(env.url + L, { waitUntil: 'commit' })
  await page.waitForSelector('motion-loader[data-state="leaving"]', { state: 'attached', timeout: 6000 })
  const ms = Date.now() - t0
  assert.ok(ms > 3800 && ms < 4800, `left after ${ms} ms (data-max 4000)`)
})

test('loader, reduced motion: never shows, the page arrives at once', async () => {
  const page = await env.page(null, { reducedMotion: 'reduce' })
  await page.goto(env.url + L)
  await arrived(page, 1000)
  const rec = await recorded(page)
  for (const f of rec.frames) assert.equal(f.o.loader?.[1] ?? false, false)
})

test('preload gate: the page shows at once, its entrances wait for the image', async () => {
  const page = await env.page(null)
  const t0 = Date.now()
  await page.goto(env.url + P, { waitUntil: 'commit' })
  await arrived(page)
  const ms = Date.now() - t0
  assert.ok(ms >= 650 && ms < 1500, `arrived after ${ms} ms (image 700, cap 1500)`)
  await settled(page)
  const rec = await recorded(page)
  assert.equal(rec.frames[0].o.body[0], 1, 'content painted in the first frame')
  for (const f of rec.frames) if (!f.a) assert.equal(f.o.h1[0], 0)
  assert.deepEqual(flips(rec.frames), [])
})

test('preload gate: capped when the image never arrives', async () => {
  const page = await env.page(null)
  await page.route('**/hero.jpg', () => {})
  const t0 = Date.now()
  await page.goto(env.url + P, { waitUntil: 'commit' })
  await arrived(page)
  const ms = Date.now() - t0
  assert.ok(ms >= 1400 && ms < 2300, `arrived after ${ms} ms (cap 1500)`)
})
