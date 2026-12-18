// elements/motion-pin: sticky pinning, progress measured against the stage (never innerHeight), acts with inert, and
// the rail's travel on a CSS scroll timeline or, when Lenis owns the scroll, from the ticker.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { open, arrived } from '../lib/browser.mjs'
import { frames } from '../lib/harness.mjs'

let env
before(async () => (env = await open()))
after(() => env.close())
const PIN = '/tests/fixtures/pin.html'

/** Scrolls so that #id is at progress p and reads it back after the next frames. */
async function at(page, id, p) {
  await page.evaluate(([id, p]) => {
    const el = document.getElementById(id)
    const stage = el.querySelector('[data-pin-stage]')
    const top = el.getBoundingClientRect().top + scrollY
    scrollTo(0, Math.round(top + p * (el.offsetHeight - stage.offsetHeight)))
  }, [id, p])
  await frames(page, 3)
  return page.evaluate((id) => {
    const el = document.getElementById(id)
    const stage = el.querySelector('[data-pin-stage]')
    const track = el.querySelector('[data-rail-track]')
    const last = track?.lastElementChild
    return {
      p: Number(stage.style.getPropertyValue('--p')),
      state: el.dataset.state,
      active: el.dataset.active,
      inert: [...stage.querySelectorAll('[data-act]')].map((a) => a.hasAttribute('inert')),
      stageTop: Math.round(stage.getBoundingClientRect().top),
      height: el.offsetHeight,
      stageHeight: stage.offsetHeight,
      lastRight: last ? Math.round(last.getBoundingClientRect().right) : null,
      stageRight: Math.round(stage.getBoundingClientRect().right),
      timeline: track?.hasAttribute('data-rail-timeline'),
      inline: track?.style.translate ?? null
    }
  }, id)
}

test('acts: pinned, progress from the stage, one act active and the rest inert', async () => {
  const page = await env.page(PIN)
  await arrived(page)
  const before = await at(page, 'acts', -0.2)
  assert.equal(before.state, 'before')
  assert.equal(before.height, 3 * 800, 'runway: 3 viewports')
  for (const [p, act] of [[0.1, '0'], [0.5, '1'], [0.9, '2']]) {
    const r = await at(page, 'acts', p)
    assert.ok(Math.abs(r.p - p) < 0.01, `--p ${r.p} at ${p}`)
    assert.equal(r.state, 'active')
    assert.equal(r.stageTop, 0, 'stage pinned')
    assert.equal(r.active, act)
    assert.deepEqual(r.inert, [0, 1, 2].map((i) => String(i) !== act))
  }
  assert.equal((await at(page, 'acts', 1.3)).state, 'after')
  assert.deepEqual(page.errors, [])
})

test('rail: the runway is the travel, and the last panel ends at the stage edge', async () => {
  const page = await env.page(PIN)
  await arrived(page)
  const start = await at(page, 'rail', 0)
  assert.equal(start.timeline, true, 'Chromium runs the CSS scroll timeline')
  const end = await at(page, 'rail', 1)
  assert.equal(end.stageTop, 0)
  assert.ok(Math.abs(end.lastRight - (end.stageRight - 32)) <= 1, `last panel right ${end.lastRight}, stage right ${end.stageRight}`)
  const mid = await at(page, 'rail', 0.5)
  const travel = mid.height - mid.stageHeight
  const x = await page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('#rail [data-rail-track]')).translate.replace(/^(\S+).*$/, 'translateX($1)')).m41)
  assert.ok(Math.abs(x + travel / 2) <= 2, `translate ${x} at half of ${travel}`)
})

test('rail under Lenis: the ticker writes the translate instead of the timeline', async () => {
  const page = await env.page(PIN)
  await arrived(page)
  await page.evaluate(() => (document.documentElement.dataset.scrollAuthority = 'lenis'))
  await at(page, 'rail', 0.2)
  const end = await at(page, 'rail', 1)
  assert.match(end.inline, /^-\d+(\.\d+)?px( 0px)?$/)
  assert.ok(Math.abs(end.lastRight - (end.stageRight - 32)) <= 1)
})

test('reduced motion: no runway, the rail is a native scroller', async () => {
  const page = await env.page(null, { reducedMotion: 'reduce' })
  await page.goto(env.url + PIN)
  await arrived(page)
  const r = await page.evaluate(() => ({
    acts: document.getElementById('acts').offsetHeight,
    overflow: getComputedStyle(document.querySelector('#rail [data-rail-track]')).overflowX,
    translate: getComputedStyle(document.querySelector('#rail [data-rail-track]')).translate
  }))
  assert.ok(r.acts < 1600, `acts height ${r.acts}`)
  assert.equal(r.overflow, 'auto')
  assert.equal(r.translate, 'none')
})

test('no JavaScript: acts in flow, rail scrollable', async () => {
  const page = await env.page(null, { javaScriptEnabled: false })
  await page.goto(env.url + PIN)
  const r = await page.evaluate(() => ({
    acts: document.getElementById('acts').offsetHeight,
    overflow: getComputedStyle(document.querySelector('#rail [data-rail-track]')).overflowX
  }))
  assert.ok(r.acts < 1600)
  assert.equal(r.overflow, 'auto')
})
