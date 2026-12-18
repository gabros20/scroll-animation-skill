// prerender-lab.mjs: the one arrival case Playwright cannot see. Chrome turns prerendering off whenever DevTools is
// attached (PrerenderingDisabledByDevTools), so this runs plain headless Chrome with no automation.
//
// Page A (tests/fixtures/arrival.html) clicks its link to page B after 2.5 s. Run twice: once with a speculation rule
// that prerenders B at once, once with none. A probe, first in B's <head>, records every frame for 2.5 s after
// activation (the heading's opacity, data-arrival, data-arrived, whether a view transition runs) and posts it back.
//
// Passes when, with and without prerender: a view transition ran, the arrival is "site", the heading is hidden in
// every frame of the transition, data-arrived comes only after it, and the heading's opacity only rises.
//
//   node tests/manual/prerender-lab.mjs        (CHROME=/path/to/chrome to choose the browser)
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { serve } from '../lib/server.mjs'

const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const A = '/tests/fixtures/arrival.html'
const B = '/tests/fixtures/arrival-2.html'

const probe = `<script>(() => {
  if (location.pathname !== '${B}') {
    if (location.search === '?go') setTimeout(() => document.getElementById('next').click(), 2500)
    return
  }
  const nav = () => performance.getEntriesByType('navigation')[0]
  const R = { prerenderingAtStart: !!document.prerendering, vt: null, frames: [] }
  addEventListener('pagereveal', (e) => (R.vt = !!e.viewTransition))
  const state = () => {
    const w = document.querySelector('h1 .word'), r = document.documentElement
    return w && [+getComputedStyle(w).opacity, r.dataset.arrival ?? '', r.hasAttribute('data-arrived') ? 'A' : '-', r.matches(':active-view-transition') ? 'VT' : '']
  }
  let last = '', sent = false
  const tick = () => {
    const s = state(), k = JSON.stringify(s)
    if (s && k !== last) R.frames.push([Math.round(performance.now()), s])
    last = k
    if (performance.now() - (nav().activationStart || 0) < 2500) return requestAnimationFrame(tick)
    if (!sent) (sent = true), (R.activationStart = Math.round(nav().activationStart)), navigator.sendBeacon('/__report', JSON.stringify(R))
  }
  requestAnimationFrame(tick)
})()</script>`

async function run(prerender) {
  let report
  const rules = `<script type="speculationrules">{"prerender":[{"source":"list","urls":["${B}"],"eagerness":"immediate"}]}</script>`
  const server = await serve({
    // The probe goes first, before the gate, so it sees the first frame. The link drops the ?go query.
    transform: (html, url) => html.replace('<meta charset="utf-8">', `<meta charset="utf-8">${probe}`).replace('</head>', `${prerender && url.pathname === A ? rules : ''}</head>`).replace('a.href += location.search', ''),
    onPost: (_url, body) => (report = JSON.parse(body))
  })
  const profile = mkdtempSync(join(tmpdir(), 'prlab-'))
  const browser = spawn(chrome, ['--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1280,800', `${server.url}${A}?go`], { stdio: 'ignore' })
  // fixed-wait: polls for a report from a browser this script cannot attach to
  for (let waited = 0; !report && waited < 15000; waited += 250) await new Promise((r) => setTimeout(r, 250))
  browser.kill()
  await once(browser, 'exit')
  await server.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  if (!report) throw new Error(`no report from page B (is Chrome at ${chrome}?)`)
  return report
}

function check(label, r, wantPrerender) {
  const problems = []
  const f = r.frames
  if (r.prerenderingAtStart !== wantPrerender) problems.push(`prerendered: ${r.prerenderingAtStart}, expected ${wantPrerender}`)
  if (!r.vt) problems.push('no view transition ran')
  if (f.some(([, s]) => s[1] !== 'site')) problems.push('arrival not classified as site')
  if (f.some(([, s]) => s[3] === 'VT' && s[0] > 0)) problems.push('heading visible during the transition')
  if (f.some(([, s]) => s[3] === 'VT' && s[2] === 'A')) problems.push('arrived before the transition finished')
  if (f.some(([, s], i) => i > 0 && s[0] < f[i - 1][1][0] - 0.01)) problems.push('heading opacity went down: it animated twice')
  if (f.at(-1)?.[1][0] !== 1) problems.push('heading not fully shown at the end')
  console.log(`${label}: prerendered ${r.prerenderingAtStart}, activationStart ${r.activationStart} ms, transition ${r.vt}, ${f.length} frames`)
  return problems.map((p) => `${label}: ${p}`)
}

const problems = [...check('with prerender', await run(true), true), ...check('without prerender', await run(false), false)]
for (const p of problems) console.error(`✖ ${p}`)
console.log(problems.length ? `✖ prerender lab: ${problems.length} problem(s)` : '✔ prerender lab: one entrance, after the transition, with and without prerender')
process.exit(problems.length ? 1 : 0)
