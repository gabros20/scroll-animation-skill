# Stack: Next.js (App Router)

Purpose: the same vanilla pack in a Next.js site, through a thin adapter: the gate in the root layout, the arrival
rule for client navigations under React's `<ViewTransition>`, and the custom elements defined on the client.
Read when: a Next.js App Router project; entrances playing under a route transition or replaying on back; hydration
warnings on `<html>`; "should this be a React component or a custom element".
Skip when: Astro or plain HTML. A Next.js app behind a login with UI motion only is the frontend skill's.
Inputs: `app/layout.tsx`, whether a CSP (nonce) is used, the routes that animate.
Produces: `MotionHead` in the root layout, `app/template.tsx` with `<ViewTransition>` and `<ArrivalScope>`,
`MotionElements` once, JSX types for the elements.

## Contents

1. Copy the pack
2. The root layout
3. Route transitions: template.tsx
4. What React measured
5. React component or custom element
6. Rules

## 1. Copy the pack

Copy `assets/` to `src/motion/` and delete `stacks/astro`. `motion-inline.ts` reads `src/motion/core/gate.js` and
`view-transition.html` with literal paths (Next traces file reads into the server bundle; a computed path traced the
whole project): edit the two paths if the pack lives elsewhere. Add `stacks/next/elements.d.ts` to `tsconfig`.

## 2. The root layout

```tsx
import { MotionHead } from '@/motion/stacks/next/MotionHead';
import { MotionElements } from '@/motion/stacks/next/MotionElements';
import '@/motion/core/motion.css';
import '@/motion/stacks/next/arrival-scope.css';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-arrival-mode="leave-enter" suppressHydrationWarning>
      <head><MotionHead /></head>
      <body>{children}<MotionElements /></body>
    </html>
  );
}
```

- `MotionHead` (server component) writes the gate first and the cross-document opt-in (used for full page loads).
  With a nonce CSP from `proxy.ts`, pass `nonce`; with a hash CSP, `motionInline().hashes`.
- `suppressHydrationWarning` on `<html>`: the gate writes attributes there before React hydrates.
- `MotionElements` (client) imports the element modules in an effect; keep only the ones the site uses.

## 3. Route transitions: template.tsx

```tsx
import { ViewTransition } from 'react';
import { ArrivalScope } from '@/motion/stacks/next/ArrivalScope';

export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition exit="route-leave" enter="none" default="none">
      <ArrivalScope>{children}</ArrivalScope>
    </ViewTransition>
  );
}
```

- **In `template.tsx`, never the layout:** a template remounts on every navigation; a layout persists, so its
  transition and scope would never run again.
- The old route leaves (`route-leave`, 420 ms) over the new one, which is in place with its entrances held
  (`data-held`); they start when the transition has finished: the same `leave-enter` arrival as separate documents.
- Back and forward never animate in Next (React runs no view transition for `popstate`), so `ArrivalScope` renders
  them `data-static`: at rest, as the gate does for history.
- The first page is the gate's: server-rendered, governed by `data-arrived`, never waiting for hydration.
- No config flag is needed: `experimental.viewTransition` was removed in Next 16.3; `<Link transitionTypes>` and the
  `enter`/`exit`/`default` props select animations by type.

## 4. What React measured

- Under `<ViewTransition>`, React runs passive effects (`useEffect`) after the transition has finished, in Chromium,
  WebKit and Firefox. `ArrivalScope` releases the hold in an effect, so entrances start right after the transition.
- Without the hold, the new route's entrances play under the transition (a test with it removed fails).
- The release is a DOM attribute write, not state: React never rewrites an attribute whose prop didn't change.

## 5. React component or custom element

| It must… | Make it |
|---|---|
| be in the server HTML (word spans, a poster, the gate) | a server component (`SplitWords.tsx`: keyed fragments, so `.word` spans stay direct children) |
| animate in when the route appears | `data-enter` in the markup (CSS), not a client component |
| observe, measure, play or load | the pack's custom element, rendered as JSX (`<motion-reveal>`, `<motion-pin>`) |
| hold app state and render UI | a client component, with any motion awaiting `arrival()` |

Custom elements survive React: React 19 passes their attributes, they upgrade whenever a route renders them, and they
clean up in `disconnectedCallback`. React 19.3's `<Activity>` keeps hidden routes connected, so nothing in the pack
relies on disconnect for correctness. No Motion (motion.dev) or React animation library is needed for any of the
pack's jobs.

## 6. Rules

- Never animate entrances from `useEffect` or `useLayoutEffect`: they run before the transition has finished on the
  first load and under it on client navigations.
- One `ArrivalScope` per route, inside the route's `<ViewTransition>`.
- GSAP in a client component: `useGSAP` or `gsap.context()` with `await arrival()` first ([gsap.md](gsap.md)).
- Lenis: the vanilla `enableLenis()` in a client component's effect, aborted on unmount; never `lenis/react`'s own
  loop next to GSAP's ticker ([scroll.md](scroll.md)).
- A working minimal app (Next 16.5, React 19.3) is in the skill repository under `tests/stacks/next/`, with its browser test.
