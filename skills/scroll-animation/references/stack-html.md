# Stack: plain HTML and HTML + Vite

Purpose: wiring the pack into hand-written pages: one `.html` file, a few pages, or a Vite multi-page build.
Read when: a prototype, a one-page campaign, a report, a small site without a framework, a Vite MPA.
Skip when: Astro ([stack-astro.md](stack-astro.md)) or Next.js ([stack-next.md](stack-next.md)).
Inputs: the pages, whether there is a bundler, the CSP.
Produces: the head every page starts with, the element imports, the CSP lines.

## 1. Copy the pack

Copy `assets/` to the project (`motion/` next to the pages, or `src/motion/` under Vite). Delete `stacks/astro` and
`stacks/next`. Rename the `motion-` element prefix to the project's if it has one (tag names in the `.js`, `.css` and
your markup).

## 2. The head, on every page

```html
<!doctype html>
<html lang="en" data-arrival-mode="leave-enter">
<head>
  <meta charset="utf-8">
  <script src="/motion/core/gate.js"></script>
  <style>@view-transition{navigation:auto}@media (prefers-reduced-motion:reduce){@view-transition{navigation:none}}</style>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="stylesheet" href="/motion/core/motion.css">
  <link rel="stylesheet" href="/motion/elements/motion-reveal.css">
  <script type="module" src="/motion/elements/motion-reveal.js"></script>
</head>
```

- The gate is a **classic** script, first, no `async`/`defer`/`type="module"`. As a `src` it costs one blocking
  request; for production, inline it (paste the file from the line `(() => {` down) and hash it in the CSP.
- The opt-in `<style>` goes before every stylesheet (from a stylesheet, transitions ran 0 to 5 times in 12).
- Elements load as modules: only the ones the page uses.
- One `.html` file without a server: paths relative (`./motion/…`); ES modules need `http://`, not `file://`
  (`npx serve`, `python3 -m http.server`).

## 3. A first screen and a section

```html
<main>
  <h1 class="split" data-enter="words"><span class="word">Brands</span> <span class="word">that</span> <span class="word">start</span> <span class="word">in</span> <span class="word">the</span> <span class="word">workshop</span></h1>
  <p data-enter data-enter-order="2">Intro</p>
  <motion-reveal><figure>…</figure></motion-reveal>
</main>
```

Write the word spans by hand, or generate them with `splitWordsHTML()` in a build script or template
([entrances.md](entrances.md)).

## 4. With Vite

- Multi-page: list each page in `build.rollupOptions.input`; each `.html` keeps the same head.
- Keep `gate.js` out of the bundle: put it in `public/motion/core/gate.js` (copied as is) or inline it with a small
  transform. A bundled gate is a module and runs after the first frame.
- Import CSS and elements from the page's entry module; Vite hashes and splits them per page.
- Scenes and heavy engines: dynamic `import()` only, from the scene registry ([scenes.md](scenes.md)).
- Workers: `new Worker(new URL('./scenes/x.worker.js', import.meta.url), { type: 'module' })` so Vite bundles them.
  `<motion-sequence>` resolves its decode worker the same way.

## 5. CSP

```
script-src 'self' 'sha256-<gate>'; style-src 'self' 'sha256-<opt-in>'; worker-src 'self'; media-src 'self'
```

Hash exactly the inline text (`stacks/inline.ts` shows which part: the gate from `(() => {`, the CSS inside the
`<style>`). Put a `<meta http-equiv="content-security-policy">` first in `<head>`, right after `<meta charset>`: a meta
policy covers only what follows it.

## 6. Page transitions

Separate documents with the cross-document opt-in are the default and need nothing else. Add speculation rules to
prerender likely next pages (Chromium); the gate holds a prerendered page until it is shown. Don't add a client
router (Barba, Swup, Taxi) for transitions: it costs bfcache, prerender, native focus and announcements, and inline
scripts in swapped HTML don't run ([arrival.md](arrival.md)).
