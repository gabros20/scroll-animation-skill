// The Next.js stack fixture: wired exactly as references/stack-next.md says. src/motion/ is a copy of the pack's
// assets/ (tests/stacks/next.test.mjs copies it before each build). No config flag: view transitions work in the App
// Router since 16.3.
import type { NextConfig } from 'next';
import { fileURLToPath } from 'node:url';

// The fixture lives inside the skill repository, which has its own lockfile: pin the root to the fixture.
const config: NextConfig = { turbopack: { root: fileURLToPath(new URL('.', import.meta.url)) } };
export default config;
