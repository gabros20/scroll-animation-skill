// eslint.config.mjs: `npm run test:lint`.
// 1. The runtime pack's JavaScript: ESLint's recommended rules in a browser (and, for media/*-worker.js, a worker).
// 2. stacks/next: the React hooks rules a Next 16 project runs (eslint-config-next spreads eslint-plugin-react-hooks'
//    recommended rules). These files are copied into projects, so a finding here is one every project would inherit.
// 3. The test suites and tools: no fixed waits (tests/lib/eslint-no-fixed-wait.mjs); a wait that is about time itself
//    carries a `fixed-wait: <reason>` comment.
import js from '@eslint/js'
import globals from 'globals'
import tsParser from '@typescript-eslint/parser'
import reactHooks from 'eslint-plugin-react-hooks'

import harness from './lib/eslint-no-fixed-wait.mjs'

const options = { reportUnusedDisableDirectives: 'error' }

export default [
  { ignores: ['**/node_modules/**', 'tests/.scratch/**', 'tests/stacks/*/.next/**', 'tests/stacks/*/dist/**', 'tests/stacks/*/.astro/**', 'tests/stacks/*/src/motion/**'] },
  {
    files: ['skills/scroll-animation/assets/**/*.js'],
    ...js.configs.recommended,
    languageOptions: { sourceType: 'module', ecmaVersion: 'latest', globals: globals.browser },
    linterOptions: options,
  },
  {
    files: ['skills/scroll-animation/assets/media/*-worker.js'],
    languageOptions: { globals: globals.worker },
  },
  {
    files: ['skills/scroll-animation/assets/stacks/next/**/*.{ts,tsx}'],
    languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true }, sourceType: 'module' } },
    linterOptions: options,
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    files: ['tests/**/*.mjs', 'skills/scroll-animation/scripts/**/*.mjs'],
    ignores: ['tests/stacks/*/**', 'tests/.scratch/**'],
    languageOptions: { sourceType: 'module', ecmaVersion: 'latest', globals: { ...globals.node, ...globals.browser } },
    linterOptions: options,
    plugins: { harness },
    rules: { 'harness/no-fixed-wait': 'error' },
  },
]
