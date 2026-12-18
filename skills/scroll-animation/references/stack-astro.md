# Stack: Astro

Purpose: wiring the pack into an Astro site of separate pages (no client router), with its hashed CSP, build-time
split headings and per-page element scripts.
Read when: any Astro project; `<ClientRouter />`; entrances replaying on `astro:page-load`; CSP errors for the gate;
"when is this an Astro component and when a custom element".
Skip when: plain HTML ([stack-html.md](stack-html.md)), Next.js ([stack-next.md](stack-next.md)).
Inputs: the layouts, `astro.config`, whether a CSP is on.
Produces: `MotionHead` in the base layout, the CSP hashes and `cspFirst()`, `SplitWords` for headings, element
imports per component.

## Contents

1. Copy the pack
2. The base layout
3. The CSP
4. Astro component or custom element
5. Sections and elements
6. Page transitions and the ClientRouter
7. Islands

## 1. Copy the pack

Copy `assets/` to `src/motion/` and delete `stacks/next`. Rename the `motion-` prefix to the project's if it has one.

## 2. The base layout

```astro
---
import MotionHead from '../motion/stacks/astro/MotionHead.astro';
import '../motion/core/motion.css';
---
<html lang={lang} data-arrival-mode="leave-enter">
  <head>
    <meta charset="utf-8" />
    <MotionHead />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    …
  </head>
  <body><slot /></body>
</html>
```

`MotionHead` writes the gate as the first script and the view-transition opt-in before any stylesheet, both inline,
both cut from the shipped files through `?raw` imports, so the files stay the one source. Put it right after
`<meta charset>`. The arrival mode can come from site config: `data-arrival-mode={site.motion.arrival}`.

## 3. The CSP

```ts
// astro.config.ts
import { motionHashes, cspFirst } from './src/motion/stacks/astro/csp.ts';
const motion = motionHashes();
export default defineConfig({
  security: { csp: {
    scriptDirective: { hashes: [motion.script] },
    styleDirective: { hashes: [motion.style] },
  } },
  integrations: [cspFirst()],
});
```

- The hashes are computed from the same strings `MotionHead` writes, byte for byte.
- `cspFirst()` moves Astro's CSP `<meta>` to directly after `<meta charset>`. Astro writes it after the head content,
  and a meta policy covers only what follows it, so the gate above it went unchecked.
- Add `worker-src 'self'` (decode and scene workers) and `media-src` where video is used.
- Astro inlines small stylesheets as `<style>`; the hashed CSP covers those too.

## 4. Astro component or custom element

| It must… | Make it |
|---|---|
| be in the HTML before any script runs (the gate, the opt-in, word spans, a poster, a scrim's markup) | an Astro component that renders HTML |
| behave in the browser (observe, measure, play, load, respond) | a custom element (`motion-*`), its script imported by the component that renders it |
| both | an Astro component that renders the custom element and its fallback content |

Never put behaviour in a `<script>` that queries the page on load: it runs once, before arrival, and doesn't
re-initialise. Never use a framework island for motion ([§7](#7-islands)).

`SplitWords.astro` is the model: build-time words, no JavaScript.

```astro
<SplitWords as="h1" text={entry.title} order={1} />
```

## 5. Sections and elements

```astro
---
// src/components/RevealFigure.astro
import '../motion/elements/motion-reveal.css';
---
<motion-reveal data-reveal="rise"><figure><slot /></figure></motion-reveal>
<script>import '../motion/elements/motion-reveal.js';</script>
```

Astro bundles and dedupes the script per page, so a page loads an element only if it renders it. Import element CSS
once per component (or in the layout for site-wide ones). Scenes: register in one module that only the scene
component imports; every scene is a dynamic `import()` ([scenes.md](scenes.md)).

## 6. Page transitions and the ClientRouter

The default is separate pages with the native cross-document transition: it keeps Astro's hashed CSP, bfcache,
prerendering, native focus and announcements, and needs no lifecycle code. Set `prefetch: false` and add speculation
rules (inline, hashed) for prerendering; the gate holds a prerendered page until it is shown.

`<ClientRouter />` is not supported here. It swaps pages in place: entrances replay on `astro:page-load` (which fires
after the new content is visible, so a `gsap.from()` there flashes), every element and timeline needs manual
clean-up on `astro:before-swap`, Astro's CSP stops working, and the arrival rule no longer holds. If a concept truly
needs one persistent stage across pages (continuous audio or 3D), treat it as a separate decision with its own CSP
and tests; the audit flags `<ClientRouter>` so it is never added by accident.

## 7. Islands

React/Svelte/Solid islands are for components with complex state, never for motion: entrances, reveals, pins, video
and scenes are CSS and custom elements on every page. An island that animates itself must still await `arrival()`
before its first animation, and hydrate with `client:visible` or `client:idle`, never in a shared layout.
