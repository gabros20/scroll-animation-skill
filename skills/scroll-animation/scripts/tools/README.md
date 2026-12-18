# scroll-animation tools

Node 22+, ESM, no dependencies except `playwright` for `verify-motion.mjs`, resolved from the project you run it in
(then from the skill). Rules and reasoning: `references/verification.md`.

## audit-motion.mjs: the static scan

```
node audit-motion.mjs <srcDir> [--json]
node audit-motion.mjs --selftest
```

Scans `.html .astro .css .scss .js .mjs .ts .tsx .jsx` under `<srcDir>`, skipping `node_modules`, build output and the
pack's own copy (any folder holding `core/gate.js`). Each finding: rule, `file:line`, why, fix. 14 rules on the
arrival (opt-in in a stylesheet, a deferred gate, entrances without a gate, the Astro ClientRouter, Next's removed
flag), CSS scroll timelines (shorthand order, guards, `transform` beside `translate`, `overflow-x: hidden` on the root),
Lenis and GSAP (smooth scroll with Lenis, `duration`, markers, `ScrollTrigger.matchMedia`) and video attributes.
`--selftest` runs every rule over its own positive and negative samples, in the file. Exit 0 no errors, 1 an error,
2 usage.

## verify-motion.mjs: the browser checks

```
node verify-motion.mjs <url> [--arrival] [--nav [selector]] [--reveal] [--scenes] [--font-swap]
  [--viewports 1440x900,390x844] [--browser chromium|webkit|firefox] [--watch <selector>] [--out dir]
```

Records every frame from the first for the watched elements, then checks: arrival within 5 s and nothing seen,
hidden and shown again (`--arrival`); a link arriving as `site` with nothing moving under its transition, and back
arriving at rest (`--nav`); reveals never hiding what was on screen and all revealed by the bottom (`--reveal`); each
`<motion-pin>` pinned with `--p` matching at progress 0.1, 0.5, 0.9 and 1 (`--scenes`); the layout shift of a late
font swap (`--font-swap`, Chromium). With no check named: `--arrival --reveal --scenes`. Writes
`<out>/report.json`. Exit 0 passed or nothing to check, 1 a failure, 2 usage or no Playwright.

Run it against built output, not a dev server. Both tools are tested in the skill repository's
`tests/tools.test.mjs`, which also runs `verify-motion` against a page broken on purpose.
