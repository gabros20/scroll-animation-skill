#!/usr/bin/env node
// cli/index.mjs: the `scroll-animation` command. One command group: media (ffmpeg recipes for the web).
// bin/scroll-animation runs this.
//
//   commands/media.mjs    scroll-animation media probe|scrub|loop|sequence|poster
//   ui.mjs · args.mjs     what the command shares
//
// Exit codes: 0 ok · 1 problems (ffmpeg missing, an encode failure) · 2 usage (an unknown command, a bad flag).

import { resolve as resolvePath } from 'node:path'
import { pathToFileURL } from 'node:url'
import { CliError, fail } from './ui.mjs'
import { parse, wantsHelp } from './args.mjs'
import { cmdMedia, MEDIA_USAGE } from './commands/media.mjs'

const HELP = `scroll-animation: media for scroll-driven pages

  scroll-animation media probe|scrub|loop|sequence|poster <input> [--out] [flags]
      ffmpeg/ffprobe recipes: scroll-animation media --help lists all five

  The runtime pack is copied, not installed: see SKILL.md.`

export async function main(argv = process.argv.slice(2)) {
  const [cmd, ...rest] = argv
  if (cmd === 'media' && wantsHelp(rest)) return void console.log(MEDIA_USAGE)
  const { _, flags } = parse(rest)
  switch (cmd) {
    case 'media':
      return cmdMedia(flags, _)
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      console.log(HELP)
      return
    default:
      fail(`unknown command "${cmd}"\n\n${HELP}`, 2)
  }
}

/** main() with the CLI's error handling: a CliError is a message and an exit code, not a stack. */
export function run(argv) {
  return main(argv).catch((err) => {
    if (err instanceof CliError) {
      console.error(err.message)
      process.exitCode = err.code
    } else {
      console.error(err.stack ?? String(err))
      process.exitCode = 1
    }
  })
}

const isMain = process.argv[1] && pathToFileURL(resolvePath(process.argv[1])).href === import.meta.url
if (isMain) run()
