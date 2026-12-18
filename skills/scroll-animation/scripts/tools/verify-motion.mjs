#!/usr/bin/env node
// verify-motion.mjs: drive a real browser over a built page and check what fails silently (references/verification.md).
//
//   node verify-motion.mjs <url> [--arrival] [--nav [selector]] [--reveal] [--scenes] [--font-swap]
//     [--viewports 1440x900,390x844] [--browser chromium|webkit|firefox] [--watch <selector>] [--out dir]
//   node verify-motion.mjs --help
//
// With no check named, --arrival, --reveal and --scenes run. --nav and --font-swap are asked for by name.
// Exit codes: 0 every check passed (or had nothing to check), 1 a check failed, 2 usage (or no playwright).
// Playwright is resolved from the project you run it in (process.cwd()), then from the skill.
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const USAGE = `verify-motion.mjs: drive a real browser and check a page's motion.

  node verify-motion.mjs <url> [checks] [options]

Checks (none named: --arrival --reveal --scenes):
  --arrival           a fresh load, recorded every frame from the first: the page arrives (data-arrived) within
                      5 s, nothing watched is seen, hidden and shown again ("animates twice"), and every entrance
                      ends opaque
  --nav [selector]    a link (the first visible same-site link to another path, or the selector), then back:
                      under the link's view transition the new page's entrances are held, nothing flips, the
                      arrival is "site"; back arrives as "history" and at rest
  --reveal            step-scrolls to the bottom: every <motion-reveal> ends revealed and opaque, and none that
                      was on screen when the page arrived was ever hidden
  --scenes            for each <motion-pin>, scrolls to progress .1, .5 and .9 by the stage's own ruler: the stage
                      is pinned (top 0) and --p matches; a rail's last panel ends at the stage edge at progress 1.
                      Each visible-tier <motion-scene> is brought on screen until ready: no frame over 50 ms while
                      it activates (Chromium)
  --font-swap         a fresh load with every font held back 1.5 s: the layout shift when they land (Chromium;
                      fails above 0.01)

Options:
  --viewports <list>  WxH pairs (default 1440x900,390x844); a width <= 480 is emulated as touch
  --browser <name>    chromium (default), webkit or firefox
  --watch <selector>  what --arrival and --nav watch (default: h1, h2, [data-enter], .split > .word,
                      motion-reveal, [data-watch])
  --out <dir>         where report.json goes (default verify-motion-out)`

const WATCH = 'h1, h2, [data-enter], .split > .word, motion-reveal, [data-watch]'

function parseArgs(argv) {
  const out = { _: [], viewports: '1440x900,390x844', browser: 'chromium', watch: WATCH, out: 'verify-motion-out', checks: new Set() }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const value = () => {
      const v = argv[++i]
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value`)
      return v
    }
    if (a === '--help' || a === '-h') out.help = true
    else if (a === '--viewports') out.viewports = value()
    else if (a === '--browser') out.browser = value()
    else if (a === '--watch') out.watch = value()
    else if (a === '--out') out.out = value()
    else if (a === '--nav') {
      out.checks.add('nav')
      if (argv[i + 1] && !argv[i + 1].startsWith('--')) out.navSelector = argv[++i]
    } else if (['--arrival', '--reveal', '--scenes', '--font-swap'].includes(a)) out.checks.add(a.slice(2))
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`)
    else out._.push(a)
  }
  if (!out.checks.size) for (const c of ['arrival', 'reveal', 'scenes']) out.checks.add(c)
  if (!['chromium', 'webkit', 'firefox'].includes(out.browser)) throw new Error(`--browser: chromium, webkit or firefox, not ${out.browser}`)
  out.viewportList = out.viewports.split(',').map((pair) => {
    const m = /^(\d+)x(\d+)$/.exec(pair.trim())
    if (!m) throw new Error(`--viewports: "${pair}" is not WxH`)
    const width = Number(m[1])
    return { viewport: { width, height: Number(m[2]) }, isMobile: width <= 480, hasTouch: width <= 480 }
  })
  return out
}

async function playwright() {
  const tries = [pathToFileURL(join(process.cwd(), 'package.json')), import.meta.url]
  for (const from of tries) {
    try {
      const mod = await import(pathToFileURL(createRequire(from).resolve('playwright')).href)
      return mod.chromium ? mod : mod.default
    } catch {}
  }
  throw new Error('[verify-motion] playwright not found: install it in the project (npm i -D playwright && npx playwright install chromium)')
}

// The frame recorder, installed before any page script: every frame, each watched element's opacity and whether it
// is on screen, data-arrived, and whether a view transition is running.
const recorder = (watch) => {
  const R = (window.__verify = { frames: [], vt: null })
  addEventListener('pagereveal', (e) => (R.vt = !!e.viewTransition), { once: true })
  addEventListener('pageshow', (e) => e.persisted && (R.frames = []))
  const vt = () => {
    try {
      return document.documentElement.matches(':active-view-transition')
    } catch {
      return false
    }
  }
  const tick = () => {
    if (document.body) {
      const o = []
      for (const el of document.querySelectorAll(watch)) {
        const r = el.getBoundingClientRect()
        o.push([Math.round(+getComputedStyle(el).opacity * 100) / 100, r.top < innerHeight && r.bottom > 0 && r.width > 0])
      }
      R.frames.push({ t: Math.round(performance.now()), o, a: document.documentElement.hasAttribute('data-arrived'), vt: vt() })
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

/** Watched elements (by index) that were fully shown on screen, then hidden. */
function flips(frames) {
  const seen = new Set()
  const out = new Set()
  for (const f of frames) {
    f.o.forEach(([opacity, onScreen], i) => {
      if (onScreen && opacity >= 0.99) seen.add(i)
      else if (seen.has(i) && opacity < 0.5) out.add(i)
    })
  }
  return [...out]
}

const describe = (page, watch, indices) =>
  page.evaluate(([watch, indices]) => {
    const all = [...document.querySelectorAll(watch)]
    return indices.map((i) => {
      const el = all[i]
      if (!el) return `#${i}`
      return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : ''} "${el.textContent.trim().slice(0, 30)}"`
    })
  }, [watch, indices])

// Watch a second of frames after arrival before asking whether anything still runs: a late animation (GSAP after
// fonts, a module after load) has not started yet when the page arrives.
const watchFrames = (page, n = 60) => page.waitForFunction((n) => (window.__verify?.frames.length ?? 0) >= n, n, { timeout: 10000 }).catch(() => {})

const settled = (page) =>
  page.waitForFunction(() => document.getAnimations().every((a) => a.playState === 'finished' || a.playState === 'idle' || a.effect?.getTiming().iterations === Infinity), null, { timeout: 8000 }).catch(() => {})

async function checkArrival(page, url, opts) {
  const problems = []
  await page.goto(url)
  const arrived = await page.waitForFunction(() => document.documentElement.hasAttribute('data-arrived'), null, { timeout: 5500 }).then(() => true, () => false)
  const gate = await page.evaluate(() => !!window.pageMotion)
  if (!gate) problems.push('no gate: window.pageMotion is missing (core/gate.js inline, first in <head>)')
  else if (!arrived) problems.push('never arrived: data-arrived missing after 5 s (a hold never released?)')
  await watchFrames(page)
  await settled(page)
  const { frames } = await page.evaluate(() => window.__verify)
  const flipped = flips(frames)
  if (flipped.length) problems.push(`seen, hidden, shown again: ${(await describe(page, opts.watch, flipped)).join(', ')}`)
  const transparent = await page.evaluate(() => [...document.querySelectorAll('[data-enter]')].filter((el) => +getComputedStyle(el).opacity < 0.99).length)
  if (transparent) problems.push(`${transparent} entrance(s) still transparent after settling`)
  return { verdict: problems.length ? 'fail' : 'pass', problems, frames: frames.length }
}

async function checkNav(page, url, opts) {
  const problems = []
  await page.goto(url)
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-arrived'), null, { timeout: 5500 }).catch(() => {})
  await settled(page)
  const href = await page.evaluate((sel) => {
    const links = [...document.querySelectorAll(sel ?? 'a[href]')].filter((a) => {
      const r = a.getBoundingClientRect()
      return a.origin === location.origin && a.pathname !== location.pathname && r.width && r.height
    })
    return links[0]?.getAttribute('href') ?? null
  }, opts.navSelector ?? null)
  if (!href) return { verdict: 'skip', reason: 'no visible link to another page', problems }
  await page.locator(`a[href="${href}"]`).first().click()
  await page.waitForLoadState('load')
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-arrived'), null, { timeout: 5500 }).catch(() => problems.push('link: never arrived'))
  await watchFrames(page)
  await settled(page)
  const link = await page.evaluate(() => ({ ...window.__verify, kind: document.documentElement.dataset.arrival }))
  if (link.kind !== 'site') problems.push(`link: arrival "${link.kind}", expected "site"`)
  const under = link.frames.filter((f) => f.vt)
  const moving = under.filter((f) => f.o.some(([o], i) => o > 0.01 && o < 0.99 && link.frames.at(-1).o[i]?.[0] >= 0.99))
  if (moving.length) problems.push(`link: ${moving.length} frame(s) with an entrance part-way while the view transition runs`)
  const flipped = flips(link.frames)
  if (flipped.length) problems.push(`link: seen, hidden, shown again: ${(await describe(page, opts.watch, flipped)).join(', ')}`)
  await page.goBack()
  await page.waitForFunction(() => document.documentElement.dataset.arrival === 'history', null, { timeout: 5000 }).catch(() => problems.push('back: arrival is not "history"'))
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const back = await page.evaluate(() => window.__verify)
  const replays = back.frames.filter((f) => f.o.some(([o, on]) => on && o > 0.01 && o < 0.99))
  if (replays.length) problems.push(`back: ${replays.length} frame(s) with something part-way: history should arrive at rest`)
  return { verdict: problems.length ? 'fail' : 'pass', problems, href, transition: link.vt }
}

async function checkReveal(page, url) {
  await page.goto(url)
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-arrived'), null, { timeout: 5500 }).catch(() => {})
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const count = await page.evaluate(() => document.querySelectorAll('motion-reveal').length)
  if (!count) return { verdict: 'skip', reason: 'no <motion-reveal> on the page', problems: [] }
  const problems = []
  const hiddenOnScreen = await page.evaluate(() => [...document.querySelectorAll('motion-reveal[data-pending]')].filter((el) => el.getBoundingClientRect().top < innerHeight).length)
  if (hiddenOnScreen) problems.push(`${hiddenOnScreen} reveal(s) on screen at arrival were hidden`)
  await page.addStyleTag({ content: 'html { scroll-behavior: auto !important }' })
  for (let y = 0; ; ) {
    const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)
    if (y >= max) break
    y = Math.min(max, y + Math.round((await page.evaluate(() => innerHeight)) * 0.6))
    // fixed-wait: paced like a reader; a faster scroll outruns IntersectionObserver and reads as a stuck reveal
    await page.evaluate((y) => new Promise((r) => (scrollTo(0, y), requestAnimationFrame(() => setTimeout(r, 150)))), y)
  }
  await settled(page)
  const stuck = await page.evaluate(() => [...document.querySelectorAll('motion-reveal')].filter((el) => !el.hasAttribute('data-revealed') || +getComputedStyle(el).opacity < 0.99).map((el, i) => el.id || `#${i}`))
  if (stuck.length) problems.push(`never revealed or still transparent: ${stuck.join(', ')}`)
  return { verdict: problems.length ? 'fail' : 'pass', problems, count }
}

/** In the page before it loads: long animation frames, and when each <motion-scene> starts loading and is ready. */
function activationRecorder() {
  const w = /** @type {any} */ (window)
  w.__vmLoaf = []
  w.__vmScene = {}
  w.__vmLoafOn = !!PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')
  if (w.__vmLoafOn) new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__vmLoaf.push([e.startTime, e.duration]) }).observe({ type: 'long-animation-frame', buffered: true })
  new MutationObserver((list) => {
    for (const m of list) {
      const el = /** @type {HTMLElement} */ (m.target)
      if (el.localName !== 'motion-scene' || !el.dataset.state) continue
      const key = el.id || `motion-scene[scene="${el.getAttribute('scene')}"] #${[...document.querySelectorAll('motion-scene')].indexOf(el)}`
      ;(w.__vmScene[key] ??= {})[el.dataset.state] ??= performance.now()
    }
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-state'] })
}

/** Each visible-tier <motion-scene> is brought on screen until it is ready; no frame over 50 ms while it activates. */
async function checkActivation(page) {
  const count = await page.evaluate(() => document.querySelectorAll('motion-scene:not([load="interaction"])').length)
  if (!count) return { count: 0, problems: [] }
  for (let i = 0; i < count; i++) {
    await page.evaluate((i) => document.querySelectorAll('motion-scene:not([load="interaction"])')[i].scrollIntoView({ block: 'center' }), i)
    await page.waitForFunction((i) => /ready|error/.test(document.querySelectorAll('motion-scene:not([load="interaction"])')[i].dataset.state ?? ''), i, { timeout: 8000 }).catch(() => {})
  }
  const { loaf, on, scene } = await page.evaluate(() => ({ loaf: /** @type {any} */ (window).__vmLoaf, on: /** @type {any} */ (window).__vmLoafOn, scene: /** @type {any} */ (window).__vmScene }))
  if (!on) return { count, problems: [], note: 'activation frames are measured in Chromium only (long-animation-frame)' }
  const problems = []
  for (const [id, t] of Object.entries(scene)) {
    if (t.loading === undefined || t.ready === undefined) continue
    for (const [start, duration] of loaf) {
      if (duration > 50 && start < t.ready && start + duration > t.loading) {
        problems.push(`${id}: a ${Math.round(duration)} ms frame while it activated: decode off the main thread (createImageBitmap), compile with KHR_parallel_shader_compile, upload in a frame of its own (headless Chromium draws WebGL in software: confirm in a real browser)`)
      }
    }
  }
  return { count, problems }
}

async function checkScenes(page, url) {
  await page.addInitScript(activationRecorder)
  await page.goto(url)
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-arrived'), null, { timeout: 5500 }).catch(() => {})
  const activation = await checkActivation(page)
  const count = await page.evaluate(() => document.querySelectorAll('motion-pin').length)
  if (!count && !activation.count) return { verdict: 'skip', reason: 'no <motion-pin> or <motion-scene> on the page', problems: [] }
  const problems = [...activation.problems]
  const extra = { scenes: activation.count, ...(activation.note && { reason: activation.note }) }
  if (!count) return { verdict: problems.length ? 'fail' : 'pass', problems, ...extra }
  for (let i = 0; i < count; i++) {
    for (const p of [0.1, 0.5, 0.9, 1]) {
      const r = await page.evaluate(([i, p]) => new Promise((resolve) => {
        const el = document.querySelectorAll('motion-pin')[i]
        const stage = el.querySelector(':scope > [data-pin-stage]')
        const top = el.getBoundingClientRect().top + scrollY
        scrollTo(0, Math.round(top + p * (el.offsetHeight - stage.offsetHeight)))
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => {
          const track = el.querySelector('[data-rail-track]')
          const last = track?.lastElementChild
          resolve({
            id: el.id || `motion-pin #${i}`,
            stageTop: stage.getBoundingClientRect().top,
            p: Number(stage.style.getPropertyValue('--p')),
            runway: el.offsetHeight - stage.offsetHeight,
            railGap: last ? stage.getBoundingClientRect().right - parseFloat(getComputedStyle(track).paddingRight) - last.getBoundingClientRect().right : null
          })
        })))
      }), [i, p])
      if (r.runway < 2) {
        problems.push(`${r.id}: no runway (height equals the stage): nothing to scroll through`)
        break
      }
      if (p < 1 && Math.abs(r.stageTop) > 1) problems.push(`${r.id} at ${p}: stage top ${Math.round(r.stageTop)} px, not pinned (overflow: hidden or auto on an ancestor? use clip)`)
      if (Math.abs(r.p - p) > 0.02) problems.push(`${r.id} at ${p}: --p ${r.p}`)
      if (p === 1 && r.railGap !== null && Math.abs(r.railGap) > 1) problems.push(`${r.id}: the last panel ends ${Math.round(r.railGap)} px from the stage edge at progress 1`)
    }
  }
  return { verdict: problems.length ? 'fail' : 'pass', problems, count, ...extra }
}

async function checkFontSwap(context, url) {
  const page = await context.newPage()
  let fonts = 0
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'font') return route.continue()
    fonts++
    // fixed-wait: holding the font back is the test
    await new Promise((r) => setTimeout(r, 1500))
    await route.continue().catch(() => {})
  })
  await page.addInitScript(() => {
    if (!PerformanceObserver.supportedEntryTypes?.includes('layout-shift')) return void (window.__shifts = null)
    window.__shifts = []
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shifts.push({ t: e.startTime, value: e.value, node: e.sources?.[0]?.node?.nodeName ?? null })
    }).observe({ type: 'layout-shift', buffered: true })
  })
  await page.goto(url, { waitUntil: 'load' })
  // fixed-wait: the swap's own layout, and the layout-shift entries it reports
  await page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 500))))
  const shifts = await page.evaluate(() => window.__shifts)
  await page.close()
  if (shifts === null) return { verdict: 'skip', reason: 'no Layout Instability API in this browser', problems: [] }
  if (!fonts) return { verdict: 'skip', reason: 'the page requested no font', problems: [] }
  const swap = shifts.filter((s) => s.t >= 1400)
  const total = swap.reduce((sum, s) => sum + s.value, 0)
  const worst = swap.sort((a, b) => b.value - a.value)[0]
  const problems = total > 0.01 ? [`layout shifted ${total.toFixed(4)} as ${fonts} font(s) landed late${worst?.node ? ` (largest: ${worst.node.toLowerCase()})` : ''}: fit the fallback (size-adjust, ascent-override)`] : []
  return { verdict: problems.length ? 'fail' : 'pass', problems, shift: Number(total.toFixed(4)) }
}

async function main() {
  let opts
  try {
    opts = parseArgs(process.argv.slice(2))
  } catch (err) {
    console.error(`[verify-motion] ${err.message}\n\n${USAGE}`)
    process.exit(2)
  }
  if (opts.help) return void console.log(USAGE)
  const url = opts._[0]
  if (!url) {
    console.error(USAGE)
    process.exit(2)
  }
  let pw
  try {
    pw = await playwright()
  } catch (err) {
    console.error(err.message)
    process.exit(2)
  }
  const browser = await pw[opts.browser].launch()
  const results = []
  try {
    for (const vp of opts.viewportList) {
      const row = { viewport: `${vp.viewport.width}x${vp.viewport.height}`, checks: {} }
      for (const check of opts.checks) {
        // Playwright has no isMobile in Firefox: touch only there.
        const context = await browser.newContext(opts.browser === 'firefox' ? { ...vp, isMobile: false } : vp)
        await context.addInitScript(recorder, opts.watch)
        const page = await context.newPage()
        const run = { arrival: () => checkArrival(page, url, opts), nav: () => checkNav(page, url, opts), reveal: () => checkReveal(page, url), scenes: () => checkScenes(page, url), 'font-swap': () => checkFontSwap(context, url) }[check]
        row.checks[check] = await run().catch((err) => ({ verdict: 'fail', problems: [`error: ${err.message.split('\n')[0]}`] }))
        await context.close()
      }
      results.push(row)
    }
  } finally {
    await browser.close()
  }
  mkdirSync(opts.out, { recursive: true })
  writeFileSync(join(opts.out, 'report.json'), JSON.stringify({ url, browser: opts.browser, generatedAt: new Date().toISOString(), results }, null, 2))
  let failed = false
  for (const row of results) {
    for (const [check, r] of Object.entries(row.checks)) {
      failed ||= r.verdict === 'fail'
      console.log(`${row.viewport.padEnd(10)} ${check.padEnd(10)} ${r.verdict.toUpperCase()}${r.reason ? `: ${r.reason}` : ''}`)
      for (const p of r.problems) console.log(`    ${p}`)
    }
  }
  console.log(`report: ${join(opts.out, 'report.json')}`)
  process.exit(failed ? 1 : 0)
}

main().catch((err) => {
  console.error(err)
  process.exit(2)
})
