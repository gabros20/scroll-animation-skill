// The Astro stack (assets/stacks/astro): a static MPA built with MotionHead, SplitWords and the CSP helpers. Copies the
// pack's assets into the fixture's src/motion/ (as a project would), builds it, serves dist/ and checks that the
// gate and the opt-in pass the CSP, that every link runs a view transition, and that nothing animates twice.
// Needs `npm install` in tests/stacks/astro (npm run test:stacks does it).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import * as playwright from 'playwright'
import { serve, repo } from '../lib/server.mjs'
import { engine, flips } from '../lib/browser.mjs'

const dir = join(repo, 'tests/stacks/astro')
let server, browser

before(async () => {
  rmSync(join(dir, 'src/motion'), { recursive: true, force: true })
  cpSync(join(repo, 'skills/scroll-animation/assets'), join(dir, 'src/motion'), { recursive: true })
  execFileSync('npx', ['astro', 'build', '--silent'], { cwd: dir, stdio: 'inherit' })
  server = await serve({ root: join(dir, 'dist') })
  browser = await playwright[engine].launch()
})
after(async () => {
  await browser?.close()
  await server?.close()
})

test('built head: CSP meta first, then the gate, then the opt-in as the first style of any kind', () => {
  const html = readFileSync(join(dir, 'dist/index.html'), 'utf8')
  const order = ['<meta charset="utf-8">', 'http-equiv="content-security-policy"', '<script>(() => {', '<style>@view-transition'].map((s) => html.indexOf(s))
  assert.ok(order.every((i) => i >= 0), `all present: ${order}`)
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'in this order')
  const firstStyle = Math.min(...['<style', '<link rel="stylesheet"'].map((s) => html.indexOf(s)).filter((i) => i >= 0))
  assert.equal(firstStyle, order[3], 'no stylesheet before the opt-in')
})

test('12 navigations: no CSP violation, a transition every time, one entrance each', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const { probe } = await import('../lib/browser.mjs')
  await context.addInitScript(probe)
  await context.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => (window.__csp ??= []).push(e.violatedDirective)))
  const page = await context.newPage()
  await page.goto(server.url + '/')
  const settled = () => page.waitForFunction(() => document.documentElement.hasAttribute('data-arrived') && document.getAnimations().every((a) => a.playState !== 'running'))
  await settled()
  let transitions = 0
  for (let i = 0; i < 12; i++) {
    await page.click(i % 2 ? '#a' : '#b')
    await page.waitForURL(i % 2 ? /\/$/ : /\/two\/$/)
    await settled()
    const rec = await page.evaluate(() => window.__probe)
    if (rec.vt) transitions++
    assert.deepEqual(flips(rec.frames), [], `navigation ${i + 1}`)
    for (const f of rec.frames.filter((f) => f.vt)) assert.equal(f.o.h1[0], 0, 'held under the transition')
    assert.equal(await page.evaluate(() => window.__csp), undefined, 'no CSP violation')
  }
  assert.equal(transitions, 12)
  await context.close()
})
