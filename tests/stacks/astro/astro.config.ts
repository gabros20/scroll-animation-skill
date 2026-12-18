// The Astro stack fixture: a static MPA wired exactly as references/stack-astro.md says. src/motion/ is a copy of the
// pack's assets/ (tests/stacks/astro.test.mjs copies it before each build), as a project would copy it.
import { defineConfig } from 'astro/config';
import { motionHashes, cspFirst } from './src/motion/stacks/astro/csp.ts';

const motion = motionHashes();

export default defineConfig({
  output: 'static',
  trailingSlash: 'always',
  prefetch: false,
  devToolbar: { enabled: false },
  security: {
    csp: {
      directives: ["default-src 'self'", "img-src 'self' data:", "object-src 'none'", "base-uri 'self'"],
      scriptDirective: { hashes: [motion.script] },
      styleDirective: { hashes: [motion.style] },
    },
  },
  integrations: [cspFirst()],
});
