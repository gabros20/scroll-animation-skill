// elements/motion-marquee: a loop on its own (each item moves by one measured row width) and a scroll boost (view
// timeline) on each item's other property; runs only on screen; a pause button; still without motion.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { open, arrived } from '../lib/browser.mjs'
import { frames, hold, until } from '../lib/harness.mjs'

let env
before(async () => (env = await open()))
after(() => env.close())
const M = '/tests/fixtures/marquee.html'
const itemX = (page, id) => page.evaluate((id) => document.querySelector(`#${id} [data-marquee-row] > *`).getBoundingClientRect().x, id)
const timelines = () => CSS.supports('animation-timeline: view()')

test('measures one row and loops on its own, one item at a time, only on screen', async () => {
  const page = await env.page(M)
  await arrived(page)
  const m = await page.evaluate(() => {
    const el = document.getElementById('line')
    const row = el.querySelector('[data-marquee-row]')
    return { shift: parseFloat(el.style.getPropertyValue('--marquee-shift')), duration: parseFloat(el.style.getPropertyValue('--marquee-duration')), width: row.getBoundingClientRect().width }
  })
  assert.ok(Math.abs(m.shift - m.width) < 1, `shift ${m.shift}, row ${m.width}`)
  assert.ok(Math.abs(m.duration - m.width / 80) < 0.02, `duration ${m.duration} s at 80 px/s`)
  const x = await itemX(page, 'line')
  assert.notEqual(await until(page, ([x]) => document.querySelector('#line [data-marquee-row] > *').getBoundingClientRect().x < x - 10, [x]), null, 'the line moves left by itself')
  const back = await itemX(page, 'back')
  assert.notEqual(await until(page, ([x]) => document.querySelector('#back [data-marquee-row] > *').getBoundingClientRect().x > x + 10, [back]), null, 'the reverse line moves right')
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
  assert.notEqual(await until(page, () => !document.getElementById('line').hasAttribute('data-running')), null)
  assert.equal(await page.evaluate(() => document.querySelector('#line [data-marquee-row] > *').getAnimations()[0].playState), 'paused')
  assert.deepEqual(page.errors, [])
})

test('the scroll pushes each item further: loop on translate, boost on transform, nothing added, nothing wide', async (t) => {
  const page = await env.page(M)
  await arrived(page)
  if (!await page.evaluate(timelines)) return t.skip('no view timelines in this engine')
  const anims = await page.evaluate(() => {
    const row = document.querySelector('#line [data-marquee-row]')
    const item = row.firstElementChild
    const cs = getComputedStyle(item)
    return {
      row: row.getAnimations().length,
      item: item.getAnimations().map((a) => `${a.animationName}:${a.timeline?.constructor.name}`),
      composition: cs.animationComposition,
      widest: Math.max(...[...document.querySelectorAll('[data-marquee-row] > *')].map((el) => el.getBoundingClientRect().width))
    }
  })
  assert.equal(anims.row, 0, 'the row itself never moves')
  assert.deepEqual(anims.item, ['motion-marquee-loop:DocumentTimeline', 'motion-marquee-boost:ViewTimeline'])
  assert.match(anims.composition, /^replace(, replace)?$/)
  assert.ok(anims.widest < 1280, `widest moving box ${anims.widest} px`)
  const pushed = () => page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('#line [data-marquee-row] > *')).transform).m41)
  await frames(page, 2)
  const before = await pushed()
  await page.evaluate(() => scrollBy(0, 300))
  await frames(page, 3)
  const after = await pushed()
  assert.ok(after < before - 30, `pushed from ${before} to ${after} on 300 px of scroll`)
})

test('no gap: either way, at the ends of the loop and of the scroll, the items cover the line', async (t) => {
  const page = await env.page(M)
  await arrived(page)
  if (!await page.evaluate(timelines)) return t.skip('no view timelines in this engine')
  const gaps = []
  for (const id of ['line', 'back']) {
    for (const edge of ['enter', 'leave']) {
      await page.evaluate(([id, edge]) => {
        const r = document.getElementById(id).getBoundingClientRect()
        scrollBy(0, edge === 'enter' ? r.top - innerHeight + 2 : r.bottom - 2)
      }, [id, edge])
      await frames(page, 2)
      for (const at of [0, 0.999]) {
        const gap = await page.evaluate(([id, at]) => {
          const items = [...document.querySelectorAll(`#${id} [data-marquee-row] > *`)]
          for (const el of items) {
            const loop = el.getAnimations().find((a) => a.animationName === 'motion-marquee-loop')
            loop.pause()
            loop.currentTime = at * loop.effect.getComputedTiming().duration
          }
          const rects = items.map((el) => el.getBoundingClientRect()).sort((a, b) => a.left - b.left)
          let reach = rects[0].left > 0 ? -Infinity : rects[0].right
          for (const r of rects.slice(1)) if (r.left <= reach + 1) reach = Math.max(reach, r.right)
          return reach >= innerWidth - 1 ? null : `${id} ${edge} loop ${at}: covered to ${Math.round(reach)}`
        }, [id, at])
        if (gap) gaps.push(gap)
      }
      await page.evaluate(() => scrollTo(0, 0))
    }
  }
  assert.deepEqual(gaps, [])
})

test('the pause button stops the loop and says so', async () => {
  const page = await env.page(M)
  await arrived(page)
  const toggle = page.locator('#line [data-marquee-toggle]')
  assert.equal(await toggle.isVisible(), true)
  await toggle.click()
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true')
  assert.equal(await toggle.getAttribute('aria-label'), 'Play')
  assert.equal(await page.evaluate(() => document.querySelector('#line [data-marquee-row] > *').getAnimations()[0].playState), 'paused')
  await frames(page, 2) // a pause holds the time of the next frame (a pending pause task), not of the click
  const x = await itemX(page, 'line')
  // fixed-wait: an observation window in which the paused loop must not move
  await hold(300)
  const drift = Math.abs((await itemX(page, 'line')) - x)
  assert.ok(drift < 0.5, `moved ${drift} px while paused; scrollY ${await page.evaluate(() => scrollY)}`)
  await toggle.click()
  assert.equal(await toggle.getAttribute('aria-label'), 'Pause')
  assert.notEqual(await until(page, ([x]) => document.querySelector('#line [data-marquee-row] > *').getBoundingClientRect().x < x - 10, [x]), null)
})

test('reduced motion: the line stands still and the button stays hidden', async () => {
  const page = await env.page(null, { reducedMotion: 'reduce' })
  await page.goto(env.url + M)
  await arrived(page)
  const r = await page.evaluate(() => ({
    item: document.querySelector('#line [data-marquee-row] > *').getAnimations().length,
    row: document.querySelector('#line [data-marquee-row]').getAnimations().length,
    hidden: document.querySelector('#line [data-marquee-toggle]').hidden
  }))
  assert.deepEqual(r, { item: 0, row: 0, hidden: true })
})

test('no JavaScript: the first row is in place and nothing moves', async () => {
  const page = await env.page(null, { javaScriptEnabled: false })
  await page.goto(env.url + M)
  const r = await page.evaluate(() => ({
    x: document.querySelector('#line [data-marquee-row] > *').getBoundingClientRect().x,
    moving: document.querySelector('#line [data-marquee-row] > *').getAnimations().length
  }))
  assert.equal(Math.round(r.x), 0)
  assert.equal(r.moving, 0)
})
