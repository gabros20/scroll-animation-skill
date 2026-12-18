// JSX types for the pack's custom elements in a React 19 project. Include this file in tsconfig. (Never name the
// props type Element: inside namespace JSX that name is JSX.Element.)
import type { DetailedHTMLProps, HTMLAttributes } from 'react';

type MotionProps = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & Record<`data-${string}`, string | number | boolean | undefined>;

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'motion-reveal': MotionProps;
      'motion-pin': MotionProps;
      'motion-marquee': MotionProps;
      'motion-video': MotionProps;
      'motion-sequence': MotionProps;
      'motion-scene': MotionProps & { scene?: string; load?: 'visible' | 'interaction' };
      'motion-loader': MotionProps;
    }
  }
}
