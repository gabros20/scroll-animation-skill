# Accessibility

Purpose: what every motion path does under reduced motion, without JavaScript, with a keyboard and a screen reader,
and when printed.
Read when: building any section's reduced-motion alternative, a pause control, focus around a scrim or pin, a
review before shipping.
Skip when: never for a shipped page; skim §1 at least.
Inputs: the sections and what each animates.
Produces: a reduced-motion alternative per section, pause controls, checks.

## 1. What the pack already does

| Path | Reduced motion | No JavaScript |
|---|---|---|
| Gate | no `data-motion`: nothing hidden, no opt-in transition | entrances never hidden |
| `data-enter`, `<motion-reveal>` | visible at once; a live switch reveals at once | visible |
| `data-scroll-fx` | off (the static style is the finished state) | finished state |
| `<motion-pin>` | stage in normal flow; a rail becomes a native snapping scroller | same |
| `<motion-marquee>` | the first row stands still; the pause button stays hidden | same |
| `<motion-video>` | poster, never fetched or played; a live switch pauses | poster |
| `<motion-sequence>` | poster only, nothing fetched | poster |
| `<motion-scene>` | poster; an interaction scene renders one still | poster |
| `<motion-loader>` | never shows | never shows |
| Lenis | never starts; a live switch destroys it | native |
| View transitions | opt-in off (the inline `@media` guard) | n/a |

A live change of `prefers-reduced-motion` while the page is open stops or settles motion (`core/reduced.js`).

## 2. What you still owe

- **A reduced-motion alternative per section** in the scene ledger: what the reader sees instead (the end state, a
  poster, a static diagram), never just "no animation" over content that only makes sense moving.
- **Pause controls** for anything moving by itself for more than 5 s (WCAG 2.2.2): `<motion-video>`'s
  `[data-video-toggle]`, `<motion-marquee>`'s `[data-marquee-toggle]`, a button for a playing scene. Visible,
  labelled, keyboard reachable.
- **GSAP and scenes** you write: check `prefersReducedMotion()` or `gsap.matchMedia()`, jump to the end state.
- **No flashing** above three times a second; no large-area parallax under reduced motion (vestibular triggers).

## 3. Keyboard, focus and screen readers

- Inactive acts in a pin are `inert`, so tabbing never lands on hidden copy; the active act is a normal section with
  its heading.
- A scrim marks `data-inert` targets inert and `aria-busy` while it shows; `role="progressbar"` with
  `aria-valuenow`.
- Split headings read as written: real spaces between word spans, no `aria-label` needed (don't add one; it hides the
  text from translation tools).
- Decorative canvases and posters behind real content: `aria-hidden` / empty `alt`. A meaningful poster has real
  `alt`.
- Anchors land under the sticky header: `scroll-margin-top` / `scroll-padding-top` from the header height. With Lenis,
  `anchors: true` keeps them working; test them.
- Focus moves on a separate-documents site are native; no announcement code needed.

## 4. Print

The pack's print rules collapse pins to flow with every act shown, show pending reveals, and hide canvases so posters
print. A rail's track stays one row: give it `flex-wrap: wrap` in print if its panels matter on paper. Check a
printed long page once.

## 5. Check

- Run the page with reduced motion emulated (`verify-motion` sets nothing; use DevTools or
  `page.emulateMedia({ reducedMotion: 'reduce' })`) and read it top to bottom.
- Disable JavaScript and read it again.
- Tab through a pinned scene and past a scrim.
- Axe or Lighthouse accessibility on the built page.
