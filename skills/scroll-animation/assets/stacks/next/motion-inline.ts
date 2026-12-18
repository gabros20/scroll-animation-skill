// motion-inline.ts (server only): the gate and the view-transition opt-in as the exact strings the root layout writes
// inline, read from the copied pack at build time, plus their CSP hashes.
//
//   const { gate, css, hashes } = motionInline();      // hashes.script / hashes.style for a hash-based CSP
//
// The paths are literals on purpose: Next traces file-system reads into the server bundle, and a path built from a
// variable makes it trace the whole project. If the pack is not at src/motion, edit the two paths.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gateCode, viewTransitionCSS } from '../inline';

const sha256 = (s: string) => `sha256-${createHash('sha256').update(s).digest('base64')}`;

export function motionInline() {
  const gate = gateCode(readFileSync(join(process.cwd(), 'src/motion/core/gate.js'), 'utf8'));
  const css = viewTransitionCSS(readFileSync(join(process.cwd(), 'src/motion/core/view-transition.html'), 'utf8'));
  return { gate, css, hashes: { script: sha256(gate), style: sha256(css) } };
}
