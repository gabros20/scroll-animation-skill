# Contributing

## Setup

```bash
npm ci
npx playwright install chromium webkit firefox
brew install ffmpeg   # or your platform's package; tests/setup.mjs encodes the test media
```

## Checks

| Command | What it runs |
|---|---|
| `npm run check-sync` | the skill-family gate: pack lint (frontmatter, routes, reference headers, evals, metadata, versions) |
| `npm test` | types (both tsconfigs), lint, unit, the browser suites in Chromium, the tools suite |
| `npm run verify` | both, in that order |
| `npm run test:engines` | the browser suites in WebKit and Firefox (`ENGINE=webkit`, `ENGINE=firefox`) |
| `npm run test:stacks` | installs the Astro and Next fixtures, builds them and tests the built sites |
| `node tests/manual/prerender-lab.mjs` | plain Chrome with and without speculation-rules prerender (needs Google Chrome) |
| `node tests/manual/decode-measure.mjs` | decode stalls per engine (needs `tests/.scratch/seq-large`) |
| `scripts/count-skill-tokens` | token estimates per runtime file |

## Browser suites

- Fixtures in `tests/fixtures/` are served by `tests/lib/server.mjs`, which writes the inline gate and opt-in where a
  fixture has `<!--head-->` (query: `mode`, `hold`, `gate=0`, `vt=0`). `node tests/lib/server.mjs` serves them for a
  look in a real browser.
- Wait on a condition (`tests/lib/harness.mjs`: `settle`, `until`, `scrollToProgress`, `frames`), never a guess:
  `npm run test:lint` rejects `waitForTimeout`, `sleep`/`wait`/`hold` and hand-built `setTimeout` sleeps. A wait about
  time itself takes a `fixed-wait: <reason>` comment.
- Mutation-test a new check: remove the thing it guards and confirm it fails.

## Changing the pack

- Files under `skills/scroll-animation/assets/` are copied into projects as-is. Keep each self-explanatory: the
  header states what it does, the markup it expects and the reasons for its numbers.
- A new path ships only with a browser test passing in all three engines.
- A new audit rule needs a positive and a negative sample in `audit-motion.mjs`'s `SAMPLES`.
- Rename a reference and you must update `SKILL.md`'s route tables and `evals/traversal/cases.json`.

## Releasing

The version lives in `package.json`, `.codex-plugin/plugin.json` and the newest `CHANGELOG.md`
heading; they must agree. Tag `v<version>` on `main` after the checks pass.
