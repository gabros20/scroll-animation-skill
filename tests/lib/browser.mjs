// browser.mjs: setup shared by the browser suites (tests/browser/*.test.mjs, run by node --test).
//
//   const env = await open()                  one browser (ENGINE=chromium|webkit|firefox) and one fixture server
//   const page = await env.page(path, opts)   a fresh context with the frame probe installed; opts go to newContext
//   await env.close()
//
// The frame probe records, every animation frame from the very first: each [data-probe] element's opacity (a split
// heading's first word) and whether it is on screen, data-arrived, and whether a view transition is running. flips()
// reads that record for the one bug this layer exists to prevent: something seen, then hidden, then shown again.
import * as playwright from 'playwright'
import { launch } from './harness.mjs'
import { serve } from './server.mjs'

export const probe = () => {
  const P = (window.__probe = { frames: [], vt: null })
  addEventListener('pagereveal', (e) => (P.vt = !!e.viewTransition), { once: true })
  addEventListener('pageshow', (e) => e.persisted && (P.frames = []))
  const vt = () => {
    try {
      return document.documentElement.matches(':active-view-transition')
    } catch {
      return false
    }
  }
  const read = () => {
    const o = {}
    for (const el of document.querySelectorAll('[data-probe]')) {
      const target = el.matches('.split') ? el.querySelector('.word') : el
      const r = el.getBoundingClientRect()
      o[el.dataset.probe] = [Math.round(+getComputedStyle(target).opacity * 1000) / 1000, r.top < innerHeight && r.bottom > 0]
    }
    return { t: Math.round(performance.now()), o, a: document.documentElement.hasAttribute('data-arrived'), vt: vt() }
  }
  const tick = () => {
    if (document.body) P.frames.push(read())
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

/** Every probed element that was fully shown on screen, then hidden, in the recorded frames. */
export function flips(frames) {
  const seen = {}
  const out = []
  for (const f of frames) {
    for (const [key, [opacity, onScreen]] of Object.entries(f.o)) {
      if (onScreen && opacity >= 0.99) seen[key] = true
      else if (seen[key] && opacity < 0.5 && !out.includes(key)) out.push(key)
    }
  }
  return out
}

/** The engine under test: ENGINE=chromium (default) | webkit | firefox. */
export const engine = process.env.ENGINE ?? 'chromium'

export async function open() {
  const [browser, server] = await Promise.all([launch(playwright[engine]), serve()])
  const contexts = []
  return {
    url: server.url,
    async page(path, options = {}) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options })
      contexts.push(context)
      await context.addInitScript(probe)
      const page = await context.newPage()
      page.errors = []
      page.on('pageerror', (e) => page.errors.push(e.message))
      if (path) await page.goto(server.url + path)
      return page
    },
    async close() {
      await Promise.all(contexts.map((c) => c.close()))
      await Promise.all([browser.close(), server.close()])
    }
  }
}

/** The page's recorded frames. */
export const recorded = (page) => page.evaluate(() => window.__probe)

/** Waits for data-arrived. */
export const arrived = (page, timeout = 8000) =>
  page.waitForFunction(() => document.documentElement.hasAttribute('data-arrived'), null, { timeout, polling: 'raf' })
