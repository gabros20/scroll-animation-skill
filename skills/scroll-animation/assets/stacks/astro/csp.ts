// csp.ts: for astro.config. The CSP hashes of MotionHead's two inline tags, and an integration that moves Astro's CSP
// <meta> to directly after <meta charset> (Astro writes it after the head content, and a <meta> policy covers only
// what follows it, so the gate and the opt-in above it went unchecked).
//
//   import { motionHashes, cspFirst } from './src/motion/stacks/astro/csp.ts';
//   const motion = motionHashes();
//   export default defineConfig({
//     security: { csp: { scriptDirective: { hashes: [motion.script] }, styleDirective: { hashes: [motion.style] } } },
//     integrations: [cspFirst()],
//   });
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { gateCode, viewTransitionCSS } from '../inline.ts';

const sha256 = (source: string) => `sha256-${createHash('sha256').update(source).digest('base64')}` as const;
const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

export function motionHashes() {
  return {
    script: sha256(gateCode(read('../../core/gate.js'))),
    style: sha256(viewTransitionCSS(read('../../core/view-transition.html'))),
  };
}

export function cspFirst(): AstroIntegration {
  const META = /<meta http-equiv="content-security-policy" content="[^"]*">/;
  const CHARSET = '<meta charset="utf-8">';
  return {
    name: 'motion:csp-first',
    hooks: {
      'astro:build:done': ({ dir }) => {
        const root = fileURLToPath(dir);
        for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
          if (!file.endsWith('.html')) continue;
          const path = `${root}/${file}`;
          const html = readFileSync(path, 'utf8');
          const meta = META.exec(html)?.[0];
          if (!meta) continue;
          if (!html.includes(CHARSET)) throw new Error(`motion:csp-first: ${file} has a CSP but no ${CHARSET}`);
          writeFileSync(path, html.replace(meta, '').replace(CHARSET, CHARSET + meta));
        }
      },
    },
  };
}
