# Verification

Purpose: prove the motion works in a real browser, because the bugs that matter are invisible in source: something
animating twice, a pin that stops pinning, a reveal stuck hidden, a transition that runs only sometimes.
Read when: before calling any motion work done; debugging "it animates twice", "doesn't fire", "stops pinning";
reviewing a site's motion.
Skip when: never; at least run the audit and `--arrival`.
Inputs: the source folder, a built page URL (a preview or `localhost`), Playwright in the project.
Produces: audit findings, a `verify-motion` report, the manual device checks that remain.

## Contents

1. Order of work
2. audit-motion: the static scan
3. verify-motion: the browser checks
4. What automation can't see
5. Debugging tips

## 1. Order of work

1. `node <skill>/scripts/tools/audit-motion.mjs src` until it reports no errors.
2. Build, serve the output (not the dev server: dev injects styles late and skews every check).
3. `node <skill>/scripts/tools/verify-motion.mjs <url> --arrival --nav --reveal --scenes` at desktop and phone widths,
   in Chromium, then `--browser webkit` and `--browser firefox`.
4. The manual checks in §4.

Before debugging any scroll effect, rule out a stale stylesheet: hard-reload, or check the served CSS contains the
rule you just wrote.

## 2. audit-motion: the static scan

`audit-motion.mjs <srcDir> [--json]`; `--selftest` runs every rule on its own samples. Exit 1 on any error.

| Rule | Severity | Catches |
|---|---|---|
| `vt-optin-in-stylesheet` | error | `@view-transition` in a `.css` file (runs at random) |
| `gate-deferred` | error | the gate as a module, `async`, `defer` or a bundled import |
| `entrances-without-gate` | warn | `data-enter` or `<motion-reveal>` with no gate anywhere |
| `astro-client-router` | warn | `<ClientRouter>`, `astro:page-load`, `astro:after-swap` |
| `next-experimental-view-transition` | error | the flag removed in Next 16.3 |
| `timeline-before-shorthand` | error | `animation-timeline`/`range` reset by a later `animation` shorthand |
| `timeline-unguarded` | warn | a scroll timeline outside `@supports` |
| `transform-beside-translate` | error | `transform` with `translate`/`scale`/`rotate` in one rule (Lightning CSS merges them) |
| `overflow-x-hidden-root` | warn | `overflow(-x): hidden` on `html`/`body` |
| `smooth-scroll-with-lenis` | warn | `scroll-behavior: smooth` where Lenis is imported |
| `lenis-duration` | warn | a numeric `duration` in `new Lenis()` (overrides lerp) |
| `scrolltrigger-markers` | error | `markers: true` |
| `scrolltrigger-matchmedia` | warn | the deprecated `ScrollTrigger.matchMedia()` |
| `video-autoplay-attrs` | warn | `autoplay` without `muted playsinline` |

It skips `node_modules`, build output and the pack's own copy (any folder holding `core/gate.js`).

## 3. verify-motion: the browser checks

`verify-motion.mjs <url> [checks] [--viewports 1440x900,390x844] [--browser chromium|webkit|firefox] [--watch sel]
[--out dir]`. Every frame from the first is recorded for the watched elements (default: `h1, h2, [data-enter],
.split > .word, motion-reveal, [data-watch]`): opacity, on screen, `data-arrived`, view transition running.

| Check | Passes when |
|---|---|
| `--arrival` | the page arrives within 5 s; over at least a second of frames nothing watched is seen, hidden and shown again; every entrance ends opaque |
| `--nav [selector]` | after a link: arrival `site`, no entrance part-way while the transition runs, nothing flips; after back: arrival `history`, nothing part-way |
| `--reveal` | no reveal on screen at arrival was hidden; step-scrolled to the bottom, every `<motion-reveal>` is revealed and opaque |
| `--scenes` | each `<motion-pin>` at progress 0.1/0.5/0.9/1 by its own ruler: stage at top 0, `--p` within 0.02, a rail's last panel at the stage edge at 1; each visible-tier `<motion-scene>` brought on screen until ready, with no frame over 50 ms while it activates (Chromium; headless draws WebGL in software, so confirm a failure in a real browser) |
| `--font-swap` | with fonts held back 1.5 s, the swap shifts layout ≤ 0.01 (Chromium) |

`report.json` holds every check per viewport. Exit 0 all passed (or nothing to check: `SKIP`), 1 a failure, 2 usage.
Playwright is resolved from the project you run it in. Run it from the project folder.

## 4. What automation can't see

- **Prerender:** Playwright never prerenders (DevTools disables it). Use plain headless Chrome
  (`--headless=new --user-data-dir=<tmp>`) on the built output with speculation rules `eagerness: "immediate"` and a
  probe script first in `<head>` that samples frames and posts them back; require one entrance after the transition.
- **A real iPhone:** toolbar collapse during pins, Low Power Mode (video refused, Lenis at 30 Hz), fast flicks
  through sequences, back navigation from a deep scroll.
- **A real mid-range Android:** decode stalls, scene start-up, frame pacing.
- **Taste:** does the cascade read in order, does one idea lead per viewport ([entrances.md](entrances.md) §5).

## 5. Debugging tips

- Record frames yourself: an init script that pushes each frame's computed opacity of the suspect element; a value
  of 1, then low, then 1 is the double animation, and the frame times say what started it.
- `document.getAnimations()` lists every running CSS and WAAPI animation with its target; two on one element is two
  writers ([gsap.md](gsap.md) §2).
- A pin that stops pinning: walk up from the stage checking `getComputedStyle(el).overflow` for `hidden`/`auto`.
- A scroll effect that never moves: check the element isn't inside a scroll container, and that the shorthand comes
  before `animation-timeline`.
- A transition that runs only sometimes: the opt-in isn't inline, or a stylesheet arrives after first paint.
- Mutation testing pays: remove the hold, the gate's transition wait or the Lenis scroll hook, and confirm a test
  fails. If none does, the test isn't testing it.
