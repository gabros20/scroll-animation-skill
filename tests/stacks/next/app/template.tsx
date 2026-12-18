import { ViewTransition, type ReactNode } from 'react';
import { ArrivalScope } from '../src/motion/stacks/next/ArrivalScope';

// Remounts on every navigation: the old route leaves (exit), the new one is already in place with its entrances held.
export default function Template({ children }: { children: ReactNode }) {
  return (
    <ViewTransition exit="route-leave" enter="none" default="none">
      <ArrivalScope>{children}</ArrivalScope>
    </ViewTransition>
  );
}
