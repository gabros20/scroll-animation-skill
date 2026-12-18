// The Next.js stack (assets/stacks/next): MotionHead in the root layout, ArrivalScope + React's <ViewTransition> in
// app/template.tsx. Copies the pack into the fixture's src/motion/, builds, runs `next start`, and checks: the first
// load is the gate's; a link runs a view transition alone and the new route's entrances start after it; back shows
// the route at rest; nothing animates twice; no hydration errors. Needs `npm install` in tests/stacks/next.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import * as playwright from 'playwright'
import { repo } from '../lib/server.mjs'
import { engine, flips, probe } from '../lib/browser.mjs'

const dir = join(repo, 'tests/stacks/next')
let next, browser, url

const freePort = () => new Promise((resolve) => {
  const s = createServer().listen(0, () => {
    const { port } = s.address()
    s.close(() => resolve(port))
  })
})

before(async () => {
  rmSync(join(dir, 'src/motion'), { recursive: true, force: true })
  cpSync(join(repo, 'skills/scroll-animation/assets'), join(dir, 'src/motion'), { recursive: true })
  execFileSync('npx', ['next', 'build'], { cwd: dir, stdio: 'ignore' })
  const port = await freePort()
  url = `http://127.0.0.1:${port}`
  next = spawn('npx', ['next', 'start', '-p', String(port), '-H', '127.0.0.1'], { cwd: dir, stdio: 'ignore', detached: true })
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(url)).ok) break
    } catch {}
    // fixed-wait: polls until `next start` answers
    await new Promise((r) => setTimeout(r, 200))
  }
  browser = await playwright[engine].launch()
})
after(async () => {
  await browser?.close()
  if (next) process.kill(-next.pid)
})

async function newPage(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options })
  await context.addInitScript(probe)
  const page = await context.newPage()
  page.problems = []
  page.on('pageerror', (e) => page.problems.push(e.message))
  page.on('console', (m) => m.type() === 'error' && page.problems.push(m.text()))
  return page
}
// Done: arrived, and every animation finished (a held entrance is paused, not done).
const quiet = (page) => page.waitForFunction(() => document.documentElement.hasAttribute('data-arrived') && document.getAnimations({ subtree: true }).every((a) => a.playState === 'finished' || a.playState === 'idle'))
const record = (page) => page.evaluate(() => window.__probe.frames)
const reset = (page) => page.evaluate(() => (window.__probe.frames = []))

test('first load: the gate holds the entrances, then they rise once', async () => {
  const page = await newPage()
  await page.goto(url + '/')
  await quiet(page)
  const frames = await record(page)
  assert.equal(await page.evaluate(() => document.documentElement.dataset.arrival), 'load')
  for (const f of frames) if (!f.a && f.o['h1-a']) assert.equal(f.o['h1-a'][0], 0)
  assert.deepEqual(flips(frames), [])
  assert.equal(frames.at(-1).o['h1-a'][0], 1)
  assert.deepEqual(page.problems, [], 'no hydration or runtime errors')
})

test('links: the transition runs alone, then the new route enters; six in a row', async () => {
  const page = await newPage()
  await page.goto(url + '/')
  await quiet(page)
  for (let i = 0; i < 6; i++) {
    const to = i % 2 ? 'a' : 'b'
    await reset(page)
    await page.click('#' + to)
    await page.waitForSelector(`[data-probe="h1-${to}"]`)
    await quiet(page)
    const frames = await record(page)
    const during = frames.filter((f) => f.vt && f.o[`h1-${to}`])
    assert.ok(during.length > 3, `navigation ${i + 1}: ${during.length} frames of the new route under a transition`)
    for (const f of during) assert.equal(f.o[`h1-${to}`][0], 0, 'held under the transition')
    const after = frames.filter((f) => !f.vt && f.o[`h1-${to}`]).map((f) => f.o[`h1-${to}`][0])
    assert.ok(after.some((o) => o > 0 && o < 1), 'then it rises (an entrance, not a jump)')
    assert.deepEqual(flips(frames), [])
  }
  assert.deepEqual(page.problems, [])
})

test('back: the route shows at rest', async () => {
  const page = await newPage()
  await page.goto(url + '/')
  await quiet(page)
  await page.click('#b')
  await page.waitForSelector('[data-probe="h1-b"]')
  await quiet(page)
  await reset(page)
  await page.goBack()
  await page.waitForSelector('[data-probe="h1-a"]')
  await quiet(page)
  for (const f of await record(page)) if (f.o['h1-a']) assert.equal(f.o['h1-a'][0], 1, 'no entrance on back')
})

test('reduced motion: nothing hidden on load or on links', async () => {
  const page = await newPage({ reducedMotion: 'reduce' })
  await page.goto(url + '/')
  await quiet(page)
  await page.click('#b')
  await page.waitForSelector('[data-probe="h1-b"]')
  await quiet(page)
  for (const f of await record(page)) for (const [k, [o]] of Object.entries(f.o)) if (k.startsWith('h1')) assert.equal(o, 1)
})
