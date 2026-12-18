# site

The scroll-animation skill's storefront, built on the skill's own plain HTML + Vite route
(`skills/scroll-animation/references/stack-html.md`). It imports the pack where it ships
(`@motion` → `../skills/scroll-animation/assets`), so the site runs exactly what the skill installs. No framework,
no GSAP, no smooth scroll.

| Page | What moves | Pack parts |
| --- | --- | --- |
| `/` (`index.html`) | the first screen enters word by word once the page has arrived; the hero's orbs drift; sections reveal once; the ladder is a pinned scene of three acts with a progress line; the stack routes are a horizontal rail | `core/gate.js`, `core/motion.css`, `motion-reveal`, `motion-pin` (acts and `data-rail`), `scroll/scroll-fx.css` |
| `/guide/` (`guide/index.html`) | the first screen enters; a reading-progress line under the header; sections reveal once; a parallax figure | `core/gate.js`, `core/motion.css`, `motion-reveal`, `scroll/scroll-fx.css` |

Navigating between the pages is a cross-document view transition in `leave-enter` mode: the old page fades out
over the new one, whose entrances start when the transition has finished. Back and forward show the page at rest.

## How the head is built

`plugins/motion-html.ts` replaces `<!--motion-head-->` (right after `<meta charset>`) with the gate, inline and
classic, and the view-transition opt-in `<style>`, both cut from the shipped files by `stacks/inline.ts`. It also
splits `<h1 data-split>` (h1–h3, p) into word spans at build time. `build.cssTarget` is modern: for Vite's
default targets Lightning CSS rewrites the pack's `:dir(rtl)` into a `:lang()` list.

## Commands

```bash
pnpm install
pnpm dev      # http://localhost:5173
pnpm build    # tsc, then vite build into dist/
pnpm check    # after pnpm build: audit-motion, then verify-motion on / and /guide/ in Chromium, WebKit and Firefox
```

`pnpm check` uses the repository's Playwright (`npm ci` and `npx playwright install` at the root). `ENGINES=chromium`
runs one engine; reports go to `checks/out/`.
