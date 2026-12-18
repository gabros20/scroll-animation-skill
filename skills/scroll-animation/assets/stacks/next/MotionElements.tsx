'use client';
// MotionElements: defines the custom elements the site uses, on the client, once. Render it once in the root layout
// and keep only the imports you use. The elements are plain light-DOM custom elements: React 19 passes their
// attributes through, and they upgrade whenever a route renders them. Their JSX types: stacks/next/elements.d.ts.
import { useEffect } from 'react';

export function MotionElements() {
  useEffect(() => {
    void import('../../elements/motion-reveal.js');
    // void import('../../elements/motion-pin.js');
    // void import('../../elements/motion-marquee.js');
    // void import('../../elements/motion-video.js');
    // void import('../../loading/motion-loader.js');
  }, []);
  return null;
}
