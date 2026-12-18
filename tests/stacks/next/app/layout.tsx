import type { ReactNode } from 'react';
import Link from 'next/link';
import { MotionHead } from '../src/motion/stacks/next/MotionHead';
import { MotionElements } from '../src/motion/stacks/next/MotionElements';
import '../src/motion/core/motion.css';
import '../src/motion/elements/motion-reveal.css';
import '../src/motion/stacks/next/arrival-scope.css';
import './fixture.css';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-arrival-mode="leave-enter" suppressHydrationWarning>
      <head>
        <MotionHead />
      </head>
      <body>
        <header>
          <Link href="/" id="a">Page A</Link> <Link href="/two" id="b">Page B</Link>
        </header>
        <main>{children}</main>
        <MotionElements />
      </body>
    </html>
  );
}
