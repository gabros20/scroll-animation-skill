// elements/motion-pin: sticky pinning, progress measured against the stage (never innerHeight), acts with inert, and
// the rail's choreography (dwell, sine ease, travel, dwell) on a CSS scroll timeline or, under Lenis, from the ticker.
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

/** The rail track's x and the scroll offset into the pin, after scrolling `dy` px past the pin's top. */
async function railAt(page, dy) {
  await page.evaluate((dy) => {
    const el = document.getElementById('rail')
    scrollTo(0, Math.round(el.getBoundingClientRect().top + scrollY + dy))
  }, dy)
  await frames(page, 3)
  return page.evaluate(() => {
    const el = document.getElementById('rail')
    const track = el.querySelector('[data-rail-track]')
    const stage = el.querySelector('[data-pin-stage]')
    return {
      x: new DOMMatrix(getComputedStyle(track).transform).m41 || parseFloat(getComputedStyle(track).translate) || 0,
      travel: -parseFloat(track.style.getPropertyValue('--rail-x')),
      runway: el.offsetHeight - stage.offsetHeight,
      dwell: parseFloat(getComputedStyle(el).getPropertyValue('--rail-dwell')),
      stageTop: Math.round(stage.getBoundingClientRect().top)
    }
  })
}

test('rail: pin, dwell, ease in, travel, ease out, dwell, release; the last panel ends at the stage edge', async () => {
  const page = await env.page(PIN)
  await arrived(page)
  const start = await at(page, 'rail', 0)
  assert.equal(start.timeline, true, 'Chromium, WebKit and Firefox run the CSS scroll timeline')
  const r = await railAt(page, 0)
  assert.equal(r.dwell, 144, 'default dwell: 18lvh of an 800 px viewport')
  assert.ok(Math.abs(r.runway - (r.travel + 2 * r.dwell)) <= 1, `runway ${r.runway} = travel ${r.travel} + two dwells`)
  // Pinned and still through the first dwell: the reader sees the change of direction coming.
  const held = await railAt(page, r.dwell - 8)
  assert.equal(held.stageTop, 0)
  assert.ok(Math.abs(held.x) < 0.5, `still at ${r.dwell - 8} px in: x ${held.x}`)
  // Sine in-out: a quarter of the way through the travel's scroll, 14.6% of the travel; half way, half.
  const run = r.runway - 2 * r.dwell
  const quarter = await railAt(page, r.dwell + run / 4)
  const expected = (0.5 - Math.cos(Math.PI / 4) / 2) * r.travel
  // cubic-bezier(0.37, 0, 0.63, 1) is the CSS stand-in for the sine; it runs 0.18% of the travel behind at a quarter.
  assert.ok(Math.abs(-quarter.x - expected) <= r.travel * 0.005, `quarter: ${-quarter.x} px, eased ${expected.toFixed(1)}`)
  const mid = await railAt(page, r.dwell + run / 2)
  assert.ok(Math.abs(-mid.x - r.travel / 2) <= 2, `middle: ${-mid.x} of ${r.travel}`)
  // At the edge before the second dwell, and still through it.
  const end = await at(page, 'rail', 1)
  assert.equal(end.stageTop, 0)
  assert.ok(Math.abs(end.lastRight - (end.stageRight - 32)) <= 1, `last panel right ${end.lastRight}, stage right ${end.stageRight}`)
  const landed = await railAt(page, r.runway - r.dwell + 8)
  const after = await railAt(page, r.runway - 8)
  assert.ok(Math.abs(landed.x - after.x) < 0.5 && Math.abs(-after.x - r.travel) <= 1, `held at the end: ${landed.x}, ${after.x}`)
})

test('rail: --rail-dwell: 0px and a linear --rail-ease give a plain linear rail', async () => {
  const page = await env.page(PIN)
  await arrived(page)
  await page.evaluate(() => {
    const el = document.getElementById('rail')
    el.style.setProperty('--rail-dwell', '0px')
    el.style.setProperty('--rail-ease', 'linear')
  })
  await page.evaluate(() => dispatchEvent(new Event('pageshow')))
  await frames(page, 3)
  const r = await railAt(page, 0)
  assert.equal(r.dwell, 0)
  assert.ok(Math.abs(r.runway - r.travel) <= 1)
  const quarter = await railAt(page, r.runway / 4)
  assert.ok(Math.abs(-quarter.x - r.travel / 4) <= 2, `linear quarter: ${-quarter.x} of ${r.travel}`)
})

test('rail under Lenis: the ticker writes the translate instead of the timeline', async () => {
  const page = await env.page(PIN)
  await arrived(page)
  await page.evaluate(() => (document.documentElement.dataset.scrollAuthority = 'lenis'))
  const r = await railAt(page, 0)
  const quarter = await railAt(page, r.dwell + (r.runway - 2 * r.dwell) / 4)
  assert.match(quarter.x === 0 ? '' : String(quarter.x), /^-/)
  assert.ok(Math.abs(-quarter.x - (0.5 - Math.cos(Math.PI / 4) / 2) * r.travel) <= 2, `ticker eases the same curve: ${-quarter.x}`)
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
