---
name: scroll-animation
description: 'Build, fix and review scroll and page motion for websites in plain HTML, Astro or Next.js, with a tested vanilla pack: an arrival gate so nothing animates twice, cross-document view transitions, CSS entrances and reveals, scroll effects, pinned scenes and rails, scrim loaders and preload gates, video loops, image sequences, canvas scenes in workers, GSAP choreography and Lenis. Use for "fade in on scroll", "it animates twice", "pin this section", "page transitions", "scrub on scroll", GSAP, ScrollTrigger or Lenis questions, or scroll jank. Not for app UI micro-interactions or 3D modelling.'
---

# Scroll animation

## Mission and boundary

Motion for websites (not apps): how a page arrives, how content enters, what follows the scroll, and how heavy media
loads without stealing frames. The pack in `assets/` is plain JavaScript and CSS on browser APIs: one inline gate,
light-DOM custom elements, one ticker. It runs unchanged in a single `.html` file, an Astro site and a Next.js app;
only a thin adapter per stack differs. Every path in it is covered by a browser test in Chromium, WebKit and Firefox.
Copy it; never rewrite it from memory.

Not this skill: UI micro-interactions and component motion in apps (`frontend`), 3D modelling and materials (`3d`),
layout sizing (`fluid-design`: size with its tokens; `data-fluid-fit` on a pin stage fits its content to the screen).

## Context check

Look first: the repo, `digital-product/LEDGER.md` if present, this conversation. Ask only what the owner alone knows,
one round, at most four, each with a recommended answer:

1. What should the page's motion say, in order? (Otherwise propose beats from the content.)
2. Which assets exist: video, image sequences, 3D, stills? (Detect first.)
3. How much motion: calm reading, expressive, or immersive? (Recommended: calm, unless the brief names pinned
   storytelling, inertia or 3D.)
4. The weakest device it must run well on? (Recommended: a mid-range phone in iOS Safari.)

Stack, router and existing motion are detected, never asked. No answers: decide, record the assumption, prefer the
reversible option.

## The ladder

Start on the lowest rung that does the job; climb only with a named need.

1. **CSS** in the HTML: `data-enter` entrances, `data-scroll-fx` scroll decoration, view transitions.
2. **Custom elements** (`motion-*`): behaviour that needs the browser: reveals, pins, rails, marquees, video, sequences,
   scenes, the loader. Light DOM, attributes in, `data-state` out, cleaned up on disconnect.
3. **GSAP**: choreography only (four or more coordinated parts, scrubbed timelines, SplitText, Flip), awaiting
   arrival, on the shared ticker.

Lenis is off by default, on per page only where inertia is the concept. Workers and OffscreenCanvas only where they
measure better.

## Route by stack

| Stack | Read |
|---|---|
| One `.html` file, a few pages, HTML + Vite | [stack-html.md](references/stack-html.md) |
| Astro (separate pages, hashed CSP; ClientRouter, islands) | [stack-astro.md](references/stack-astro.md) |
| Next.js App Router (`<ViewTransition>`, `template.tsx`, React 19) | [stack-next.md](references/stack-next.md) |

## Route by job

| Job or symptom | Read | Pack |
|---|---|---|
| How a page appears; page transitions; "it animates twice"; entrances under a transition or replaying on back | [arrival.md](references/arrival.md) | `core/gate.js`, `core/arrival.js`, `core/view-transition.html`, `core/motion.css` |
| First-screen entrances, headings by word, reveals on scroll; timing and taste | [entrances.md](references/entrances.md) | `data-enter`, `core/split-words.js`, `elements/motion-reveal` |
| A preloader or scrim, a preload gate, fonts, a lot starting at load, moving work to workers | [loading.md](references/loading.md) | `loading/motion-loader`, `loading/preload.js`, `afterArrival()` |
| Parallax, scroll fades, progress bars; pinned scenes, acts, horizontal rails, marquees; Lenis | [scroll.md](references/scroll.md) | `scroll/scroll-fx.css`, `elements/motion-pin`, `elements/motion-marquee`, `scroll/lenis.js` |
| A timeline of many parts, SplitText, Flip, ScrollTrigger; GSAP fighting CSS | [gsap.md](references/gsap.md) | `scroll/gsap.js`, `core/ticker.js` |
| Background loops, scrubbed image sequences, decode jank, encoding | [media.md](references/media.md) | `elements/motion-video`, `elements/motion-sequence`, `media/sequence-worker.js`, the media CLI |
| WebGL or canvas sections, OffscreenCanvas, poster hand-off | [scenes.md](references/scenes.md) | `elements/motion-scene`, `media/scene-worker.js` |
| Reduced motion, pause controls, focus, no-JS, print | [accessibility.md](references/accessibility.md) | |
| Jank, budgets, loading tiers, iOS Safari | [performance.md](references/performance.md) | |
| Proving it works; debugging | [verification.md](references/verification.md) | `scripts/tools/audit-motion.mjs`, `verify-motion.mjs` |
| Where a rule or number came from | [SOURCES.md](references/SOURCES.md) | |

## Invariants

1. **One thing animates a page's arrival:** the view transition, or the entrances after it has finished.
2. **Decided before the first frame:** the gate is a classic inline script, first in `<head>`; the view-transition
   opt-in is inline, before any stylesheet.
3. **Nothing is hidden without the gate,** and nothing someone may have seen is hidden again.
4. **Anything that starts because the page appeared awaits `arrival()`;** costly starts go one per frame
   (`afterArrival`). Fetch early, start late.
5. **One writer per property:** never GSAP and a CSS animation or transition on the same element and property.
6. **One loop** (`core/ticker.js`, driven by `gsap.ticker` when GSAP is present), producer first; **one scroll
   authority** (native by default, or Lenis).
7. **Pins are CSS sticky in `lvh`, measured by their own box;** no `overflow: hidden` or animated transform above
   them.
8. **Scroll and entrance paths write `opacity`, `translate`, `scale`, `clip-path`;** anything else is budgeted.
9. **Reduced motion and no JavaScript show the finished page;** motion over 5 s has a pause control.
10. **Per-frame work stops off screen and in hidden tabs;** media is prepared with the CLI and probed, never assumed.

## Workflow

1. **Detect** the stack, router, existing motion and assets. On a site that already animates (GSAP, AOS, Lenis,
   scroll-animation 2.x blocks), keep one owner per element: replace hidden-state CSS without a gate first, then
   entrances, then the rest ([arrival.md](references/arrival.md) §7).
2. **Copy the pack:** `assets/` → `src/motion/` (or `motion/`), delete the stack folders you don't use, rename the
   `motion-` prefix to the project's. Wire the head per the stack reference.
3. **Ledger:** per section, its rung, element and reduced-motion alternative; in `ANIMATION.md` for anything beyond a
   page or two.
4. **Build by rung:** entrances and reveals, then scroll effects and pins, then media and scenes, then GSAP where the
   ledger names it. Media goes through `node <skill>/bin/scroll-animation media probe|loop|sequence|scrub|poster`.
5. **Accessibility:** each alternative, pause controls, focus.
6. **Verify:** `audit-motion.mjs src`, then `verify-motion.mjs <url> --arrival --nav --reveal --scenes` on the built
   site, in three engines, at desktop and phone widths.

## Artifact contract

| Artifact | Where | Owner |
|---|---|---|
| The pack | `src/motion/` (copied from `assets/`, same layout) | the project; edit freely, keep the header comments |
| The gate and opt-in | inline in every page's `<head>`, hashed in the CSP | the stack adapter (`MotionHead`) |
| Arrival mode and holds | `<html data-arrival-mode>`, `<html data-hold>` | the layout |
| Runtime state | `<html data-motion data-arrival data-arrival-static data-arrived data-scroll-authority>`, elements' `data-state` | the pack; never authored |
| Tuning | custom properties (`--enter-*`, `--leave-duration`, `--fx-*`, `--runway`) | the project's CSS |
| Decisions | `ANIMATION.md` (ledger) | this skill |

## Done

The audit reports no errors; `verify-motion` passes `--arrival`, `--nav`, `--reveal` and `--scenes` at the ledger's
viewports in Chromium, WebKit and Firefox; the reduced-motion and no-JS reads show every alternative; the ledger
matches what shipped. Report which checks ran and which remain (a real iPhone, a real Android, prerender).
