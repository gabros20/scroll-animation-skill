#!/usr/bin/env node
// checks/run.mjs: the site checked with the skill's own tools, against the built site (run `pnpm build` first).
//
//   audit-motion  reads the site (pages, src, plugins) for the mistakes that fail silently
//   verify-motion drives a real browser over vite preview: / (arrival, link and back, reveals, pins and the rail)
//                 and /guide/ (arrival, link and back, reveals), at 1440x900 and 390x844
//
//   ENGINES=chromium,webkit,firefox (default all three)   PORT=4179
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const site = fileURLToPath(new URL('..', import.meta.url))
const tools = fileURLToPath(new URL('../../skills/scroll-animation/scripts/tools/', import.meta.url))
const port = Number(process.env.PORT || 4179)
const engines = (process.env.ENGINES || 'chromium,webkit,firefox').split(',')
const base = `http://localhost:${port}`

const run = (cmd, args, opts = {}) =>
  new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: site, stdio: 'inherit', ...opts })
    child.on('exit', (code) => resolve(code ?? 1))
  })

const preview = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { cwd: site, stdio: 'ignore' })
const stop = () => preview.kill()
process.on('exit', stop)

async function ready() {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).ok) return
    } catch {}
    await new Promise((r) => setTimeout(r, 100)) // polling a server start; there is no event to wait on
  }
  throw new Error(`vite preview did not answer on ${base}`)
}

const failures = []
const step = async (name, cmd, args) => {
  console.log(`\n── ${name}`)
  if ((await run(cmd, args)) !== 0) failures.push(name)
}

await step('audit-motion', process.execPath, [`${tools}audit-motion.mjs`, '.'])
await ready()
for (const browser of engines) {
  const out = (page) => ['--browser', browser, '--out', `checks/out/${browser}-${page}`]
  await step(`verify / (${browser})`, process.execPath, [`${tools}verify-motion.mjs`, `${base}/`, '--arrival', '--nav', 'a[href="/guide/"]', '--reveal', '--scenes', ...out('home')])
  await step(`verify /guide/ (${browser})`, process.execPath, [`${tools}verify-motion.mjs`, `${base}/guide/`, '--arrival', '--nav', 'a[href="/"]', '--reveal', ...out('guide')])
}
stop()
console.log(failures.length ? `\nFAILED: ${failures.join(', ')}` : '\nAll checks passed.')
process.exit(failures.length ? 1 : 0)
