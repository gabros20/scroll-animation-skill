# Entrances and reveals

Purpose: content that animates in, in the first screen when the page arrives and below it when scrolled to, plus the
timing that makes it feel composed.
Read when: "fade in on scroll", a heading rising word by word, a hero cascade, reveals that never fire or fire twice,
motion that feels generic.
Skip when: the motion is tied to scroll position (→ [scroll.md](scroll.md)), or it is a timeline of four or more
coordinated parts (→ [gsap.md](gsap.md)).
Inputs: the first screen's content, the order it should read in.
Produces: `data-enter` and `data-enter-order` in the HTML, build-time split headings, `<motion-reveal>` below the
fold, tuned custom properties.

## Contents

1. Two mechanisms, split at the fold
2. First screen: data-enter
3. Headings by word
4. Below the fold: motion-reveal
5. Craft: order, timing, eases
6. What not to do

## 1. Two mechanisms, split at the fold

| Where | Mechanism | Why |
|---|---|---|
| In the first screen | `data-enter` (CSS animation, `core/motion.css`) | must be held from the very first frame, before any script, so a transition's snapshot shows it hidden |
| Below the first screen | `<motion-reveal>` (`elements/motion-reveal.js`) | decided after arrival; hides only what is entirely below the viewport |

Both are CSS animations or transitions, so they run off the main thread and keep running while the browser is busy
with the navigation (JavaScript rAF animation drops frames then). Neither needs GSAP: a page with only entrances and
reveals ships no animation library.

## 2. First screen: data-enter

```html
<p class="eyebrow" data-enter="fade">Studio</p>
<h1 class="split" data-enter="words" data-enter-order="1">…build-time word spans…</h1>
<p data-enter data-enter-order="2">Intro copy</p>
<a class="cta" data-enter="scale" data-enter-order="3" href="/work/">See the work</a>
```

- Values: `rise` (default, opacity plus `translate`), `fade`, `scale`, `words`.
- `data-enter-order` 0–5: each order starts one `--enter-step` (120 ms) after the previous.
- Under `html[data-motion]` they are paused at their first keyframe, and run on `data-arrived`. Without JavaScript or
  under reduced motion nothing is hidden. `data-arrival-static` shows them at rest (history, crossfade links).
- If a module script fails, they still run: only the inline gate is needed.
- Tune on `:root` or a section: `--enter-duration` (900 ms), `--enter-ease`, `--enter-step`, `--enter-word-step`
  (45 ms), `--enter-rise` (1.5rem).

## 3. Headings by word

Split at build time, never in the browser: `splitWordsHTML(text)` (any template), `SplitWords.astro`,
`SplitWords.tsx`. Each word is `<span class="word">` with a real space between, so screen readers and copy-paste read
the heading as written, and line breaks match in every state (`.split` turns off auto-hyphenation, which can't
happen inside inline-block words). Twelve indices are styled; words past the eleventh share the last delay. A
no-break space keeps its neighbours together. For inline markup inside the heading (a link, an `<em>`), split the text
runs yourself or use `data-enter="rise"` on the whole heading. Lines or characters, or a split below the fold →
SplitText ([gsap.md](gsap.md)), after `document.fonts.ready`.

## 4. Below the fold: motion-reveal

```html
<motion-reveal data-reveal="rise"><figure>…</figure></motion-reveal>
```

After arrival, each element checks where it is. On screen or above it: stays as it is. Entirely below the viewport:
hides there (`data-pending`) and reveals once when scrolled to (`data-revealed`). So it never hides anything someone
may have seen, needs no failsafe, and a no-JS visitor sees everything. Near the page end, where an element can never
reach the trigger line, the root margin drops to zero. Its pending state sets `overflow-anchor: none`, so the
browser's scroll anchoring doesn't jump when it moves. Variants: `rise`, `fade`, `scale`; style the rest in
`elements/motion-reveal.css`. Rename the tag to the project's prefix.

A one-shot reveal is not a scroll-driven animation: `view()` timelines run backwards when the reader scrolls back.
Scroll-linked decoration that should follow the scroll is [scroll.md](scroll.md)'s `data-scroll-fx`.

## 5. Craft: order, timing, eases

- **Order follows reading order:** eyebrow, heading, intro, action, image. One cascade per screen; five or fewer
  steps. Everything below the first screen reveals on its own, never as part of the hero's cascade.
- **Durations:** entrances 600–900 ms; a word rise 45 ms apart; a page leave 420 ms; a reveal 600–700 ms. Longer
  reads as slow, shorter as a flicker. A whole hero cascade should finish within about 1.5 s.
- **Distance:** rises of 1–1.5 rem (or 0.45 em for words). Large travel looks cheap and costs layout attention.
- **Eases:** decelerate on entry (`cubic-bezier(0.16, 1, 0.3, 1)`, the default); accelerate on exit
  (`cubic-bezier(0.33, 1, 0.68, 1)` for the leave); symmetric (`0.65, 0, 0.35, 1`) only for wipes. Share eases
  between CSS and GSAP with `cssEase()` ([gsap.md](gsap.md)).
- **One idea per viewport:** one thing moves with intent; the rest settles. If everything animates, nothing does.
- **Images:** fade or a mask, not a rise; large images rising look like layout shift.
- **Replay:** entrances play once per arrival; reveals once per page view. Back/forward never replays.

## 6. What not to do

- No hidden state without the gate (`[data-intro]{opacity:0}` with no `data-motion` condition leaves no-JS visitors a
  blank page).
- No `display: none` or layout-changing hidden states: hide with opacity and `translate`, keep the box.
- No entrance on an element GSAP also animates ([gsap.md](gsap.md) §2).
- No `data-enter` below the first screen: it would play off screen, unseen.
- No reveal on the LCP element. In the first screen it gets at most a short `data-enter`; prefer none on a large
  hero image, and measure LCP with the entrance in place (Lighthouse, [performance.md](performance.md)).
