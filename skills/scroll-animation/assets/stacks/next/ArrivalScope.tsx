'use client';
// ArrivalScope: the arrival rule for client navigations. Wrap each route's content in app/template.tsx (it remounts on
// every navigation, a layout doesn't), inside the route's <ViewTransition>.
//
// - The first page is the gate's (core/gate.js): server-rendered without data-held, governed by <html data-arrived>,
//   so its entrances never wait for hydration.
// - A route entered by a link renders data-held: its entrances (data-enter, core/motion.css) are held at their first
//   keyframe through the transition and start when it has finished. Without the hold they play under it.
// - A route entered by back/forward renders data-static: at rest, as the gate does for history. React runs no view
//   transition for those (popstate), so nothing else would stop the entrances replaying.
// CSS: stacks/next/arrival-scope.css. React 19.3's <Activity> keeps hidden routes connected: nothing here relies
// on disconnectedCallback.
import { useEffect, useRef, useState, type ReactNode } from 'react';

let hydrated = false;
let traversing = false;
if (typeof window !== 'undefined') {
  const nav = (window as { navigation?: EventTarget }).navigation;
  if (nav) nav.addEventListener('navigate', (e) => (traversing = (e as Event & { navigationType: string }).navigationType === 'traverse'));
  else addEventListener('popstate', () => (traversing = true));
}

export function ArrivalScope({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state] = useState<'first' | 'held' | 'static'>(() => (!hydrated ? 'first' : traversing ? 'static' : 'held'));
  useEffect(() => {
    hydrated = true;
    traversing = false;
    // Under <ViewTransition>, React runs passive effects once the transition has finished (measured in Chromium,
    // WebKit and Firefox, tests/stacks/next.test.mjs): releasing here starts the entrances right after it. A DOM
    // write, not state: React never rewrites an attribute whose prop hasn't changed, and it saves a render.
    ref.current?.removeAttribute('data-held');
  }, []);
  return (
    <div ref={ref} data-arrival-scope="" data-held={state === 'held' ? '' : undefined} data-static={state === 'static' ? '' : undefined}>
      {children}
    </div>
  );
}
