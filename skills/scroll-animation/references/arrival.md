# Arrival and page transitions

Purpose: how a page appears, on a fresh visit, a link within the site and back/forward, without anything animating
twice.
Read when: wiring any site with entrances or page transitions; "the heading animates twice"; entrances that play under
a transition, off screen or again on back; a transition that runs only sometimes.
Skip when: a single effect deep in the page with no arrival involved (→ [scroll.md](scroll.md),
[media.md](media.md)).
Inputs: the routing (separate documents or a client router), the arrival mode, any loader or preload gate.
Produces: the gate first in `<head>`, the opt-in inline, `data-enter` on the first screen, choreography awaiting
`arrival()`.

## Contents

1. The rule
2. The gate
3. Modes
4. Holds and the failsafe
5. Kinds of arrival: load, site, history, prerender, bfcache
6. What waits for arrival
7. Diagnosing "it animates twice"

## 1. The rule

**One thing animates a page's arrival:** the view transition, or the page's entrances after it has finished, never
both at once. The classic bug: a heading fades up underneath the 250 ms root cross-fade on every link, while a refresh
shows only the fade-up. Every element animated once; the overlap is what reads as twice. In a survey of 56 animated
Astro sites, every one that looked right obeyed this rule, and the one that didn't showed exactly this bug.

**The decision is made before the first frame**, because whatever the first frame shows is what a view transition's
snapshot shows. A module, `DOMContentLoaded`, `astro:page-load` or a React effect is too late: the content is
already visible, and a `gsap.from()` there is a guaranteed flash.

## 2. The gate

`core/gate.js` is a classic script with no imports. Write it inline as the **first script in `<head>`** (after a CSP
`<meta>`, hashed in the policy), or as `<script src>` without `async`, `defer` or `type="module"`. Never bundle it.
The stack adapters write it for you: [stack-html.md](stack-html.md), [stack-astro.md](stack-astro.md),
[stack-next.md](stack-next.md).

It sets on `<html>`:

| Attribute | Meaning |
|---|---|
| `data-motion` | motion allowed; absent under reduced motion, so nothing is ever hidden then |
| `data-arrival` | `load` (fresh visit, reload), `site` (a link on this site), `history` (back, forward, restore) |
| `data-arrival-static` | this arrival shows the page at rest: history always, site in crossfade mode |
| `data-arrived` | shown, any view transition finished, every hold released: held entrances run now |

and `window.pageMotion`, read through `core/arrival.js` (`arrival()`, `arrivesAtRest()`, `release(name)`,
`afterArrival(start, signal)`). The kind comes from `navigation.activation` with a navigation-timing fallback;
`pagereveal` tells whether a view transition runs, and `viewTransition.finished` is when it ends.

**The cross-document opt-in is inline too**, before any stylesheet (`core/view-transition.html`):

```html
<style>@view-transition{navigation:auto}@media (prefers-reduced-motion:reduce){@view-transition{navigation:none}}</style>
```

Measured: with the opt-in in a linked stylesheet, 12 header-link navigations ran a transition 0 times in Chrome and 5
in Playwright's Chromium, at random; inline, 12 of 12. A transition that runs only sometimes makes the entrances look
different on every click. The reduced-motion guard has to be here: a global `animation-duration: .01ms` doesn't reach
`::view-transition-*`. Cross-document transitions run in Chromium, Safari and Firefox 162+; older browsers just load
the page.

## 3. Modes

`<html data-arrival-mode>`, default `leave-enter` (the gate writes it back so CSS can select on it):

| Mode | A link within the site | Use when |
|---|---|---|
| `leave-enter` | the old page fades out over the new one (420 ms), which is in place with its entrances held; they run when the transition ends | the default: one exit, then one entrance |
| `crossfade` | the browser's cross-fade alone; the new page shows at rest | quiet sites; entrances only on a fresh visit |
| `curtain` | a wipe uncovers the new page; entrances start after it | a branded hand-off |

Back and forward always show the page at rest, in every mode. A custom mode is a name plus your own
`::view-transition-*` rules in `core/motion.css`; keep the new page's root without its own fade under `leave-enter`
(two fades read as a flash). Shared elements (`view-transition-name` on a card image and the detail hero) work in all
modes; name them per page, only on the element that moves, never on many at once.

## 4. Holds and the failsafe

`<html data-hold="loader preload">` declares what the arrival waits for besides the transition. Each name is released
by `pageMotion.release(name)` (or `release()` from `core/arrival.js`); `<motion-loader>` and `preloadGate()` do it for
you ([loading.md](loading.md)). The failsafe arrives anyway 3 s after the page is shown, 5 s when holds exist, so no
hidden state can stick. A prerendered page is shown only on activation, so its clock starts then.

## 5. Kinds of arrival

- **load**: a fresh visit or reload. Entrances play; a loader may show.
- **site**: a link within the site. Entrances play after the transition in `leave-enter` and `curtain`; at rest in
  `crossfade`. A loader never shows.
- **history**: back, forward or a bfcache restore. At rest. On `pageshow` with `persisted`, the gate re-arrives at rest
  and clears transitional state, so a restored page is never frozen mid-exit.
- **prerender** (speculation rules): the gate waits for `prerenderingchange`; nothing plays, fetches heavy media or
  starts a scene while nobody sees the page. Playwright never prerenders (DevTools turns it off): test it in plain
  headless Chrome ([verification.md](verification.md)).

## 6. What waits for arrival

| Thing | How it waits |
|---|---|
| First-screen entrances | `data-enter` (CSS): paused from the first frame, run on `data-arrived` ([entrances.md](entrances.md)) |
| Reveals below the fold | `<motion-reveal>` decides after arrival which ones to hide |
| GSAP choreography | `await arrival()`; if `arrivesAtRest()`, jump to the end state ([gsap.md](gsap.md)) |
| Video, sequences, scenes | `afterArrival(start)`: after arrival, one start per frame, so none lands in the entrances' frame |

Never start any of these on `DOMContentLoaded`, `load`, `astro:page-load` or a framework mount.

## 7. Diagnosing "it animates twice"

1. Run `verify-motion.mjs <url> --arrival --nav` ([verification.md](verification.md)): it records every frame and
   names what was seen, hidden and shown again.
2. Common causes, in order:
   - an entrance runs under the transition (no gate, or a JS entrance that doesn't await `arrival()`);
   - the opt-in is in a stylesheet, so the transition runs only sometimes;
   - a reveal hid something already on screen (a JS reveal decided before arrival);
   - GSAP and CSS both animate the element ([gsap.md](gsap.md) §2);
   - a client router replays the page's entrance on `astro:page-load` or a mount ([stack-astro.md](stack-astro.md),
     [stack-next.md](stack-next.md)).
