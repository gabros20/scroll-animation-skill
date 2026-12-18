# Agent guide — scroll-animation-skill

This repository packages one independently versioned runtime skill: `scroll-animation`. The GitHub
and plugin package name is `scroll-animation-skill`; the runtime identifier and Codex invocation
are `scroll-animation` and `$scroll-animation`. The same source ships the media CLI as the private
npm package `scroll-animation-cli`.

## Ownership boundary

`scroll-animation` owns motion on websites (not apps): how a page arrives (view transitions and
entrances), reveals, CSS scroll effects, pinned scenes and rails, scrim loaders and preload gates,
video loops, image sequences, canvas scenes, GSAP choreography and Lenis, in plain HTML, Astro and
Next.js, with the performance, accessibility and verification work that motion needs.

It does not own UI micro-interactions or component motion in apps (`frontend`), 3D modelling and
materials (`3d`), layout scaling or viewport-unit sizing (`fluid-design`), colour systems, or
component libraries.

## Layout: runtime vs repository tooling

| Path | What | Ships in |
|---|---|---|
| `skills/scroll-animation/` | the runtime pack: `SKILL.md` (the router), `references/`, `agents/openai.yaml`, `assets/` (the vanilla pack projects copy to `src/motion/`), `bin/` (media CLI), `scripts/tools/` (audit, verify) | `install.sh`, `npx skills add` |
| `scripts/` | the skill-family gate: `check-sync`, `lint-skill`, `count-skill-tokens`, `init`, `test-init` | nothing |
| `tests/` | browser suites and fixtures, the Astro and Next stack fixtures, the tools suite, manual labs | nothing |
| `evals/` | activation, traversal, output and compression-ablation fixtures | nothing |
| `docs/` | history, research and design records | nothing |
| `site/` | the storefront, plain HTML + Vite, importing the pack from `skills/scroll-animation/assets` | nothing |

## Invariants

- **The runtime pack is self-contained.** Nothing under `skills/scroll-animation/` imports from
  `scripts/`, `tests/`, `evals/` or `docs/`, and no link in `SKILL.md` or a reference escapes the
  skill root.
- **`SKILL.md` is the router.** Frontmatter is `name` and `description` only. Every reference is
  linked directly from it and opens with `Purpose`, `Read when`, `Skip when`, `Inputs`,
  `Produces`, with an early `## Contents` past 100 lines.
- **Only tested paths ship.** A new element, option or stack route lands with a browser test that
  passes in Chromium, WebKit and Firefox; a measured number in a reference names its test in
  `references/SOURCES.md`.
- **Vanilla first.** Assets are plain JavaScript (`// @ts-check`, JSDoc) and CSS; React and Astro code
  lives only in `assets/stacks/`. No Shadow DOM.
- **Versions agree.** `package.json`, `.codex-plugin/plugin.json` and the newest released
  `CHANGELOG.md` heading carry the same version. No version in `SKILL.md`.
- **Every command, flag, attribute and path in docs exists.** Check the code before writing one.

## Commands

```bash
npm ci
npm run verify          # scripts/check-sync, then types, lint, unit, browser (Chromium), tools
npm run test:engines    # browser suites in WebKit and Firefox
npm run test:stacks     # the Astro and Next fixtures
./install.sh claude     # install the runtime pack for Claude Code
```
