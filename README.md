# scroll-animation, a Claude skill

A skill that teaches a coding agent to build and debug motion for websites: **how a page arrives** (view transitions
and entrances that never run at once), **reveals**, **scroll effects**, **pinned scenes and rails**, **scrim loaders
and preload gates**, **video loops**, **scrubbed image sequences** and **canvas scenes**, with GSAP for choreography
and Lenis only where inertia is the concept.

It ships a small vanilla pack (plain JavaScript and CSS on browser APIs: one inline gate, light-DOM custom elements,
one ticker) that runs unchanged in a single `.html` file, an Astro site and a Next.js app, plus the references that
explain every decision and the tools that prove it works in a real browser. Every path in the pack is covered by
browser tests in Chromium, WebKit and Firefox.

## What's new in 3.0

- **Vanilla first, routed by stack.** No React blocks, no Motion, no block CLI: copy `assets/` into `src/motion/`.
  Plain HTML, Astro and Next.js each get a short route and a thin adapter.
- **The arrival rule.** One thing animates a page's arrival: the view transition, or the entrances after it has
  finished. An inline gate decides before the first frame; the opt-in is inline too (from a stylesheet, transitions
  ran at random).
- **Loading done properly.** A scrim loader with a one-sided hand-off, a preload gate, `afterArrival()` for costly
  starts, image-sequence decoding in a worker (measured per engine), canvas scenes in OffscreenCanvas workers.
- **New checks.** `verify-motion --arrival` records every frame and names anything seen, hidden and shown again;
  `audit-motion` has 14 rules for the new stack.

Upgrading from 2.x: see the migration note in [CHANGELOG.md](CHANGELOG.md).

## What's inside

```
skills/scroll-animation/           the skill: ./install.sh copies this folder into your skills directory
  SKILL.md                         the router: the ladder, routes by stack and by job, 10 invariants, the workflow
  references/                      arrival, entrances, loading, scroll, gsap, media, scenes, accessibility,
                                   performance, verification, stack-html, stack-astro, stack-next, sources
  assets/                          the pack, copied into a project as src/motion/
    core/                          gate.js (inline), arrival.js, ticker.js, motion.css, view-transition.html,
                                   split-words.js, reduced.js
    elements/                      motion-reveal, motion-pin, motion-marquee, motion-video, motion-sequence,
                                   motion-scene
    loading/                       motion-loader (scrim), preload.js (preload gate)
    media/                         sequence-worker.js, scene-worker.js
    scroll/                        scroll-fx.css, lenis.js, gsap.js
    stacks/                        astro/ (MotionHead, SplitWords, CSP), next/ (MotionHead, ArrivalScope, …)
  bin/scroll-animation             the media CLI: probe, loop, sequence, scrub, poster (ffmpeg)
  scripts/tools/                   audit-motion.mjs (static scan), verify-motion.mjs (Playwright checks)
tests/                             browser suites, Astro and Next stack fixtures, tools tests, manual labs
evals/                             activation, traversal, output and compression-ablation cases
site/                              the storefront: plain HTML + Vite on the pack itself (the stack-html route)
```

## Install

```bash
./install.sh claude            # or: codex, cursor, agents, all
# or project-level
cp -r skills/scroll-animation .claude/skills/scroll-animation
```

Then ask for what you want: "fade these sections in as they scroll into view", "add page transitions without the
heading animating twice", "pin the hero and scrub the product turn", "add a logo preloader". The skill detects the
stack, copies the pack and wires it per its stack route.

## Run the checks

```bash
npm ci
npm run verify          # check-sync, types, lint, unit, browser suites (Chromium), tools
npm run test:engines    # the browser suites in WebKit and Firefox
npm run test:stacks     # installs and builds the Astro and Next fixtures, then tests them
```

ffmpeg and Playwright's browsers (`npx playwright install chromium webkit firefox`) are prerequisites.

## Companion skill: fluid-design

[`fluid-design`](https://github.com/gabros20/fluid-design-skill) makes a composition scale as one drawing from the
viewport. It owns layout, type and units; this skill owns what moves. They meet only at the header height and units.

## Credits and licence

MIT licensed (see `LICENSE`). The arrival rule comes from a survey of 56 animated Astro sites and the measurements in
this repository's tests (`skills/scroll-animation/references/SOURCES.md`). GSAP is free to use under its own licence;
Lenis is MIT.
