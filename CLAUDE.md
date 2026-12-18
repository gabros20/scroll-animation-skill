# Claude Code repository guide

Read [AGENTS.md](AGENTS.md) before changing runtime behaviour and
[CONTRIBUTING.md](CONTRIBUTING.md) before preparing a release. Keep `scroll-animation` focused on
motion for websites in plain HTML, Astro and Next.js, vanilla first; UI micro-interactions in apps (the `frontend`
skill's) and layout scaling are out of scope.

The runtime pack is `skills/scroll-animation/`; everything else is repository tooling. Run
`npm run verify` (`scripts/check-sync`, then `npm test`) after every runtime, routing, metadata,
documentation or evaluation change, and `npm run test:engines` and `npm run test:stacks` after runtime
changes. Keep `package.json`, `.codex-plugin/plugin.json` and the newest `CHANGELOG.md` release in step. Commit only the paths you changed, with conventional
messages; never push or tag unless asked.
