#!/usr/bin/env node
// audit-motion.mjs: a static scan of a project's source for the motion mistakes that pass a build and fail in a
// browser (references/verification.md). Each finding names the rule, file:line, why and the fix.
//
//   node audit-motion.mjs <srcDir> [--json]
//   node audit-motion.mjs --selftest
//
// Scans .html .astro .css .scss .js .mjs .ts .tsx .jsx, skipping node_modules, .git, dist, build, .next, .astro and
// the pack's own copy (any folder holding core/gate.js). Exit codes: 0 no errors, 1 an error-severity finding,
// 2 usage. --selftest runs every rule over its own positive and negative samples (below) and exits 0 or 1.
import { readFileSync, readdirSync, statSync, mkdtempSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs'
import { join, relative, extname, dirname } from 'node:path'
import { tmpdir } from 'node:os'

const EXT = new Set(['.html', '.astro', '.css', '.scss', '.js', '.mjs', '.ts', '.tsx', '.jsx'])
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.astro', '.vercel', 'coverage'])
const isStyle = (f) => ['.css', '.scss'].includes(extname(f))
const isMarkup = (f) => ['.html', '.astro', '.tsx', '.jsx'].includes(extname(f))

/** CSS rule blocks with their at-rule context: [{ selector, body, line, context: ['@supports …', '@media …'] }]. */
function cssBlocks(src) {
  const out = []
  const stack = []
  let start = 0
  const clean = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
  for (let i = 0; i < clean.length; i++) {
    if (clean[i] === '{') {
      const head = clean.slice(start, i).trim()
      stack.push({ head, open: i, line: clean.slice(0, i).split('\n').length })
      start = i + 1
    } else if (clean[i] === '}') {
      const top = stack.pop()
      if (top && !top.head.startsWith('@')) {
        out.push({ selector: top.head, body: clean.slice(top.open + 1, i), line: top.line, context: stack.map((s) => s.head) })
      }
      start = i + 1
    } else if (clean[i] === ';' && stack.length === 0) start = i + 1
  }
  return out
}

/** The CSS of a file: a stylesheet whole, or the <style> blocks of a markup file. */
function cssOf(file, src) {
  if (isStyle(file)) return [{ css: src, offset: 0 }]
  const out = []
  for (const m of src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) out.push({ css: m[1], offset: src.slice(0, m.index).split('\n').length - 1 })
  return out
}

const lineOf = (src, index) => src.slice(0, index).split('\n').length

const RULES = [
  {
    id: 'vt-optin-in-stylesheet',
    severity: 'error',
    why: 'the cross-document view-transition opt-in in a linked stylesheet runs at random (Chrome 0 of 12, Chromium 5 of 12)',
    fix: 'write it inline in <head>, before any stylesheet (core/view-transition.html, MotionHead)',
    file: (f, src) => (isStyle(f) ? [...src.matchAll(/@view-transition\s*\{/g)].map((m) => lineOf(src, m.index)) : []),
  },
  {
    id: 'gate-deferred',
    severity: 'error',
    why: 'the gate must run before the first frame; as a module, async or deferred script, the first frame (and a view transition\'s snapshot) is painted before it decides',
    fix: 'inline core/gate.js as a classic script, first in <head> (MotionHead does it)',
    file: (f, src) => [
      ...src.matchAll(/<script[^>]*(type=["']module["']|\basync\b|\bdefer\b)[^>]*src=["'][^"']*gate\.js["']/g),
      ...src.matchAll(/<script[^>]*src=["'][^"']*gate\.js["'][^>]*(type=["']module["']|\basync\b|\bdefer\b)/g),
      ...src.matchAll(/^\s*import\s+(?:[^'"]+from\s+)?['"][^'"]*core\/gate\.js['"]/gm),
    ].map((m) => lineOf(src, m.index)),
  },
  {
    id: 'entrances-without-gate',
    severity: 'warn',
    why: 'data-enter and <motion-reveal> wait for the gate\'s data-motion and data-arrived; without the gate nothing ever animates',
    fix: 'add the gate inline, first in <head> (core/gate.js; stacks/astro/MotionHead.astro; stacks/next/MotionHead.tsx)',
    project: (files) => {
      const gate = files.some(({ src }) => /pageMotion|MotionHead|gate\.js/.test(src))
      if (gate) return []
      const using = files.find(({ file, src }) => isMarkup(file) && /data-enter\b|<motion-reveal\b/.test(src))
      return using ? [{ file: using.file, line: lineOf(using.src, using.src.search(/data-enter\b|<motion-reveal\b/)) }] : []
    },
  },
  {
    id: 'astro-client-router',
    severity: 'warn',
    why: 'the ClientRouter swaps pages in place: scripts and elements re-run on astro:page-load, entrances replay under its transition, and the arrival rule no longer holds',
    fix: 'real page loads with the cross-document opt-in (references/stack-astro.md)',
    file: (f, src) => [...src.matchAll(/<ClientRouter\b|<ViewTransitions\b|astro:page-load|astro:after-swap/g)].map((m) => lineOf(src, m.index)),
  },
  {
    id: 'next-experimental-view-transition',
    severity: 'error',
    why: 'experimental.viewTransition was removed in Next.js 16.3; view transitions work in the App Router without it',
    fix: 'remove the flag; use React\'s <ViewTransition> (references/stack-next.md)',
    file: (f, src) => (/next\.config\.[cm]?[jt]s$/.test(f) ? [...src.matchAll(/viewTransition\s*:/g)].map((m) => lineOf(src, m.index)) : []),
  },
  {
    id: 'timeline-before-shorthand',
    severity: 'error',
    why: 'the animation shorthand resets animation-timeline and animation-range: declared before it, they are lost',
    fix: 'declare animation-timeline and animation-range after the animation shorthand',
    css: (b) => {
      const t = b.body.search(/animation-(timeline|range)\s*:/)
      const s = b.body.search(/(^|[;\s])animation\s*:/)
      return t >= 0 && s > t
    },
  },
  {
    id: 'timeline-unguarded',
    severity: 'warn',
    why: 'outside @supports a browser without scroll timelines runs the keyframes on the document timeline: the effect plays once at load, wherever the element is',
    fix: 'wrap it in @supports (animation-timeline: view()) and @media (prefers-reduced-motion: no-preference)',
    css: (b) => /animation-timeline\s*:\s*(view|scroll|--)/.test(b.body) && !b.context.some((c) => c.startsWith('@supports')),
  },
  {
    id: 'transform-beside-translate',
    severity: 'error',
    why: 'Lightning CSS (Vite, Astro) merges transform with translate/scale/rotate in one rule, and the individual properties are lost',
    fix: 'use translate, scale and rotate only, or move transform to a wrapper',
    css: (b) => /(^|[;\s{])transform\s*:/.test(b.body) && /(^|[;\s{])(translate|scale|rotate)\s*:/.test(b.body),
  },
  {
    id: 'overflow-x-hidden-root',
    severity: 'warn',
    why: 'overflow-x: hidden on html or body makes it a scroll container: scroll timelines freeze and sticky pins stop pinning',
    fix: 'overflow-x: clip',
    css: (b) => /(^|,)\s*(html|body|:root)\s*($|,)/.test(b.selector) && /overflow(-x)?\s*:\s*hidden/.test(b.body),
  },
  {
    id: 'smooth-scroll-with-lenis',
    severity: 'warn',
    why: 'scroll-behavior: smooth animates every scroll Lenis writes, a second smoothing on top of its own',
    fix: 'leave scroll-behavior at auto where Lenis runs (scroll/lenis.js)',
    project: (files) => {
      if (!files.some(({ src }) => /from\s+['"]lenis['"]/.test(src))) return []
      const hit = files.find(({ file, src }) => (isStyle(file) || isMarkup(file)) && /scroll-behavior\s*:\s*smooth/.test(src))
      return hit ? [{ file: hit.file, line: lineOf(hit.src, hit.src.search(/scroll-behavior\s*:\s*smooth/)) }] : []
    },
  },
  {
    id: 'lenis-duration',
    severity: 'warn',
    why: 'in Lenis 1.3 a numeric duration overrides lerp: the scroll eases on a fixed clock, whatever the wheel does',
    fix: 'lerp only (scroll/lenis.js)',
    file: (f, src) => [...src.matchAll(/new\s+Lenis\s*\(\s*\{[^}]*\bduration\s*:/g)].map((m) => lineOf(src, m.index)),
  },
  {
    id: 'scrolltrigger-markers',
    severity: 'error',
    why: 'ScrollTrigger markers ship to readers',
    fix: 'remove markers: true',
    file: (f, src) => [...src.matchAll(/\bmarkers\s*:\s*true/g)].map((m) => lineOf(src, m.index)),
  },
  {
    id: 'scrolltrigger-matchmedia',
    severity: 'warn',
    why: 'ScrollTrigger.matchMedia() is deprecated',
    fix: 'gsap.matchMedia()',
    file: (f, src) => [...src.matchAll(/ScrollTrigger\.matchMedia\s*\(/g)].map((m) => lineOf(src, m.index)),
  },
  {
    id: 'video-autoplay-attrs',
    severity: 'warn',
    why: 'iOS plays an autoplaying video inline only when it is muted and playsinline; otherwise it never starts, or goes full screen',
    fix: 'muted playsinline (or use <motion-video>, which plays it in view only)',
    file: (f, src) =>
      isMarkup(f)
        ? [...src.matchAll(/<video\b[^>]*>/g)].filter((m) => /\bautoplay\b/i.test(m[0]) && !(/\bmuted\b/i.test(m[0]) && /\bplaysinline\b|playsInline/.test(m[0]))).map((m) => lineOf(src, m.index))
        : [],
  },
]

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue
    const path = join(dir, name)
    const st = statSync(path)
    if (st.isDirectory()) {
      if (existsSync(join(path, 'core/gate.js'))) continue // the pack's own copy
      walk(path, out)
    } else if (EXT.has(extname(name))) out.push(path)
  }
  return out
}

export function audit(root) {
  const files = walk(root).map((path) => ({ file: relative(root, path), src: readFileSync(path, 'utf8') }))
  const findings = []
  for (const rule of RULES) {
    const add = (file, line) => findings.push({ rule: rule.id, severity: rule.severity, file, line, why: rule.why, fix: rule.fix })
    if (rule.project) for (const hit of rule.project(files)) add(hit.file, hit.line)
    for (const { file, src } of files) {
      if (rule.file) for (const line of rule.file(file, src)) add(file, line)
      if (rule.css) for (const { css, offset } of cssOf(file, src)) for (const b of cssBlocks(css)) if (rule.css(b)) add(file, b.line + offset)
    }
  }
  return findings
}

// Each rule's samples: positive trips it, negative doesn't. { file: source }
const SAMPLES = {
  'vt-optin-in-stylesheet': [{ 'a.css': '@view-transition { navigation: auto; }' }, { 'a.html': '<style>@view-transition{navigation:auto}</style>' }],
  'gate-deferred': [{ 'a.html': '<script type="module" src="/motion/core/gate.js"></script>' }, { 'a.html': '<script src="/motion/core/gate.js"></script>' }],
  'entrances-without-gate': [{ 'a.html': '<h1 data-enter>Hi</h1>' }, { 'a.html': '<script>window.pageMotion</script><h1 data-enter>Hi</h1>' }],
  'astro-client-router': [{ 'L.astro': '<ClientRouter />' }, { 'L.astro': '<MotionHead />' }],
  'next-experimental-view-transition': [{ 'next.config.ts': 'export default { experimental: { viewTransition: true } }' }, { 'next.config.ts': 'export default {}' }],
  'timeline-before-shorthand': [
    { 'a.css': '@supports (animation-timeline: view()) { .a { animation-timeline: view(); animation: x linear both; } }' },
    { 'a.css': '@supports (animation-timeline: view()) { .a { animation: x linear both; animation-timeline: view(); } }' },
  ],
  'timeline-unguarded': [{ 'a.css': '.a { animation: x linear both; animation-timeline: view(); }' }, { 'a.css': '@supports (animation-timeline: view()) { .a { animation: x linear both; animation-timeline: view(); } }' }],
  'transform-beside-translate': [{ 'a.css': '.a { transform: rotate(2deg); translate: 0 1rem; }' }, { 'a.css': '.a { translate: 0 1rem; scale: 1.1; }' }],
  'overflow-x-hidden-root': [{ 'a.css': 'html, body { overflow-x: hidden; }' }, { 'a.css': 'body { overflow-x: clip; } .card { overflow: hidden; }' }],
  'smooth-scroll-with-lenis': [{ 'a.js': "import Lenis from 'lenis'", 'a.css': 'html { scroll-behavior: smooth; }' }, { 'a.css': 'html { scroll-behavior: smooth; }' }],
  'lenis-duration': [{ 'a.js': 'new Lenis({ duration: 1.2, lerp: 0.1 })' }, { 'a.js': 'new Lenis({ lerp: 0.1 })' }],
  'scrolltrigger-markers': [{ 'a.js': 'ScrollTrigger.create({ markers: true })' }, { 'a.js': 'ScrollTrigger.create({ markers: false })' }],
  'scrolltrigger-matchmedia': [{ 'a.js': 'ScrollTrigger.matchMedia({})' }, { 'a.js': 'gsap.matchMedia()' }],
  'video-autoplay-attrs': [{ 'a.html': '<video autoplay loop src="a.mp4"></video>' }, { 'a.html': '<video autoplay muted playsinline loop src="a.mp4"></video>' }],
}

function selftest() {
  let failed = 0
  for (const rule of RULES) {
    const samples = SAMPLES[rule.id]
    if (!samples) {
      console.log(`✖ ${rule.id}: no samples`)
      failed++
      continue
    }
    samples.forEach((files, i) => {
      const dir = mkdtempSync(join(tmpdir(), 'audit-'))
      for (const [name, src] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, name)), { recursive: true })
        writeFileSync(join(dir, name), src)
      }
      const hit = audit(dir).some((f) => f.rule === rule.id)
      rmSync(dir, { recursive: true, force: true })
      const want = i === 0
      if (hit !== want) {
        console.log(`✖ ${rule.id}: ${want ? 'positive sample not caught' : 'negative sample flagged'}`)
        failed++
      }
    })
  }
  console.log(failed ? `✖ audit-motion selftest: ${failed} problem(s)` : `✔ audit-motion selftest: ${RULES.length} rules`)
  process.exit(failed ? 1 : 0)
}

const args = process.argv.slice(2)
if (args.includes('--selftest')) selftest()
else if (!args[0] || args.includes('--help') || args.includes('-h')) {
  console.log(`audit-motion.mjs <srcDir> [--json]\naudit-motion.mjs --selftest\n\nRules:\n${RULES.map((r) => `  ${r.id} (${r.severity}): ${r.why}`).join('\n')}`)
  process.exit(args[0] ? 0 : 2)
} else {
  const root = args.find((a) => !a.startsWith('--'))
  const findings = audit(root)
  if (args.includes('--json')) console.log(JSON.stringify({ root, findings }, null, 2))
  else {
    for (const f of findings) console.log(`${f.severity.toUpperCase().padEnd(5)} ${f.rule}  ${f.file}:${f.line}\n      why: ${f.why}\n      fix: ${f.fix}`)
    console.log(findings.length ? `${findings.length} finding(s)` : 'no findings')
  }
  process.exit(findings.some((f) => f.severity === 'error') ? 1 : 0)
}
