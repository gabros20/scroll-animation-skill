// The shipped tools end to end: audit-motion's selftest and a clean scan of the stack fixtures; verify-motion against a
// fixture that works (passes) and one broken on purpose (fails, naming why); the media CLI against a generated clip.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'

import { serve } from './lib/server.mjs'

const TOOLS = 'skills/scroll-animation/scripts/tools'
const CLI = 'skills/scroll-animation/bin/scroll-animation'
const node = (args) => spawnSync(process.execPath, args, { encoding: 'utf8' })
// verify-motion drives a browser against our server: it runs in its own process, so this one keeps serving.
const nodeAsync = (args) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, args)
    let out = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (out += d))
    child.on('close', (status) => resolve({ status, out }))
  })

let server
const out = mkdtempSync(join(tmpdir(), 'tools-'))
before(async () => (server = await serve()))
after(async () => {
  await server.close()
  rmSync(out, { recursive: true, force: true })
})

test('audit-motion: every rule trips on its positive sample and not on its negative', () => {
  const r = node([`${TOOLS}/audit-motion.mjs`, '--selftest'])
  assert.equal(r.status, 0, r.stdout + r.stderr)
})

test('audit-motion: the Astro and Next fixtures scan clean', () => {
  for (const dir of ['tests/stacks/astro/src', 'tests/stacks/next/app']) {
    const r = node([`${TOOLS}/audit-motion.mjs`, dir, '--json'])
    assert.equal(r.status, 0, r.stdout)
    assert.deepEqual(JSON.parse(r.stdout).findings, [], dir)
  }
})

const verify = (path, ...checks) => nodeAsync([`${TOOLS}/verify-motion.mjs`, `${server.url}/tests/fixtures/${path}`, ...checks, '--viewports', '1280x800', '--out', out, '--browser', process.env.ENGINE ?? 'chromium'])

test('verify-motion: arrival, a link and back, and reveals pass on a working page', async () => {
  const r = await verify('arrival.html', '--arrival', '--nav', '--reveal')
  assert.equal(r.status, 0, r.out)
  const report = JSON.parse(readFileSync(join(out, 'report.json'), 'utf8'))
  assert.deepEqual(Object.values(report.results[0].checks).map((c) => c.verdict), ['pass', 'pass', 'pass'])
})

test('verify-motion: a pin passes by its own ruler', async () => {
  const r = await verify('pin.html', '--scenes')
  assert.equal(r.status, 0, r.out)
})

test('verify-motion: canvas scenes that activate within a frame pass; one that blocks 120 ms on set-up fails', async () => {
  const good = await verify('scene.html', '--scenes')
  assert.equal(good.status, 0, good.out)
  const bad = await verify('scene-stall.html', '--scenes')
  assert.equal(bad.status, 1, bad.out)
  assert.match(bad.out, /#?stall: a \d+ ms frame while it activated/)
})

test('verify-motion: fails a heading animated in after it was shown, and a pin under overflow: hidden', async () => {
  const r = await verify('broken.html', '--arrival', '--scenes')
  assert.equal(r.status, 1, r.out)
  assert.match(r.out, /seen, hidden, shown again: h1/)
  assert.match(r.out, /unpinned at 0\.1: stage top -\d+ px, not pinned/)
})

const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0
test('media CLI: probe, loop, scrub, sequence and poster', { skip: !ffmpeg && 'no ffmpeg on PATH' }, () => {
  const src = 'tests/.scratch/source.mp4'
  assert.ok(existsSync(src), 'run node tests/setup.mjs first')
  let r = node([CLI, 'media', 'loop', src, '--out', join(out, 'loop.mp4'), '--width', '320'])
  assert.equal(r.status, 0, r.stdout + r.stderr)
  r = node([CLI, 'media', 'probe', join(out, 'loop.mp4')])
  assert.match(r.stdout, /web-safe/)
  assert.match(r.stdout, /keyframes\s+1\//)
  r = node([CLI, 'media', 'scrub', src, '--out', join(out, 'scrub.mp4'), '--width', '320'])
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(node([CLI, 'media', 'probe', join(out, 'scrub.mp4')]).stdout, /scrub-ready/)
  r = node([CLI, 'media', 'sequence', src, '--out', join(out, 'seq'), '--frames', '6', '--width', '320'])
  assert.equal(r.status, 0, r.stdout + r.stderr)
  const manifest = JSON.parse(readFileSync(join(out, 'seq/manifest.json'), 'utf8'))
  assert.equal(manifest.count, 6)
  r = node([CLI, 'media', 'poster', src, '--out', join(out, 'poster.jpg')])
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.ok(existsSync(join(out, 'poster.jpg')))
})

test('media CLI: usage errors exit 2', () => {
  assert.equal(node([CLI, 'nope']).status, 2)
  assert.equal(node([CLI, 'media', 'warp', 'x.mp4']).status, 2)
  assert.equal(node([CLI, 'media', 'probe', 'missing.mp4']).status, 2)
})
