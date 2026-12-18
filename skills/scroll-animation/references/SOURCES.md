# Sources

Purpose: where the pack's rules and numbers come from, so a reader can check one before changing it.
Read when: a rule seems wrong for a case, a number needs re-measuring, or a browser has changed.
Skip when: building; the other references carry the rules.
Inputs: the rule or number in question.
Produces: its origin: a measurement in the skill repository's tests, a survey, or a specification.

## Measured in the skill repository

Every browser number in the references comes from a test or lab script in the skill's repository (`tests/`), run in
Playwright's Chromium, WebKit and Firefox (Chromium 161, WebKit 27.2, Firefox 162, December 2026) unless noted:

| Finding | Where |
|---|---|
| View-transition opt-in: stylesheet 0/12 (Chrome) and 5/12 (Chromium); inline 12/12 | the website starter's navigation test; `tests/stacks/astro.test.mjs` requires a transition on each of 12 links |
| Arrival: no entrance under a transition; history at rest; holds; failsafe | `tests/browser/arrival.test.mjs`, `loading.test.mjs` |
| Prerendered pages arrive once, after activation | `tests/manual/prerender-lab.mjs` (plain Chrome) |
| Pin ruler, acts, rail travel; the rail's dwell (144 px at 800 px tall), sine ease within 0.5% of the travel | `tests/browser/pin.test.mjs` |
| Marquee: loop at data-speed px/s, scroll push, pause, no gap at either end of loop or scroll, nothing wider than an item moving | `tests/browser/marquee.test.mjs` (the gap check mutation-tested) |
| Safari leaving a 30,000 px moving track partly unpainted; the rail and marquee feel (dwell 100–200 px, sine, timer plus scroll push) | a production site in desktop Safari, December 2026, judged by eye; WebKit screenshots re-raster and cannot show it |
| Lenis: ScrollTrigger one frame late without the scroll hook | `tests/browser/smooth.test.mjs` (mutation-tested) |
| Decode stalls per engine, burst versus two in flight versus worker | `tests/manual/decode-measure.mjs` |
| Sequence, video, scene behaviour and fallbacks | `tests/browser/sequence.test.mjs`, `video.test.mjs`, `scene.test.mjs` |
| React runs passive effects after `<ViewTransition>` finishes; the hold is required | `tests/stacks/next.test.mjs` (mutation-tested) |
| Astro CSP covers the gate and opt-in; 12 transitions, no flips | `tests/stacks/astro.test.mjs` |
| CSS scroll-timeline rules (guarding, shorthand order, composition, svh range) | v2's scroll-effects suite (Chromium 153, WebKit 26.6, Firefox 155) |
| iOS video priming (frame 240 ms later on iOS 18.3) | v2 device notes |

## Survey

56 animated Astro sites, December 2026: routing approach, how arrival is owned, gates, failsafes, preloaders. The
sites that informed the arrival rule: tirus.app (cross-fade owns in-site arrivals, gate from `navigation.activation`),
thelonelypixel.co.uk (own transition, arrival promise, 4 s failsafe), madegood.space (entrance right after the
transition), nettiesbees.com (shared element via `pageswap`/`pagereveal`), Shopify Horizon (open source: CSS on
`::view-transition-new`, inline classic `pagereveal` handler), Codrops Interlude (ClientRouter patterns).

## Specifications and documentation

- Cross-document view transitions, `pagereveal`, `pageswap`:
  https://developer.chrome.com/docs/web-platform/view-transitions/cross-document
- `navigation.activation`: https://developer.mozilla.org/en-US/docs/Web/API/Navigation/activation
- Scroll-driven animations: https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_scroll-driven_animations
- WCAG 2.2.2 Pause, Stop, Hide: https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html
- GSAP: https://gsap.com/docs/v3/ (ScrollTrigger, ticker, `gsap.context`, `gsap.matchMedia`)
- Lenis 1.3: https://github.com/darkroomengineering/lenis
- React `<ViewTransition>`: https://react.dev/reference/react/ViewTransition
- Next.js templates: https://nextjs.org/docs/app/api-reference/file-conventions/template
- Astro: https://docs.astro.build (security.csp, `?raw` imports, integrations)
