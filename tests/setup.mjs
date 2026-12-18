// setup.mjs: builds the browser suites' media into tests/.scratch (git-ignored), with ffmpeg and the pack's own media
// CLI, so the sequence suite runs on exactly what `scroll-animation media sequence` writes. Skips what exists.
//   source.mp4   4 s 1280×720 H.264 test pattern (the CLI's input)
//   clip.webm    the loop for motion-video (VP9: Playwright's Chromium has no H.264)
//   hero.jpg     a large image for the loader and preload gate
//   seq/         96 frames + manifest.json from `media sequence`
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = fileURLToPath(new URL('..', import.meta.url))
const out = join(repo, 'tests/.scratch')
mkdirSync(out, { recursive: true })
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' })
const at = (name) => join(out, name)

if (!existsSync(at('source.mp4'))) ff('-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', at('source.mp4'))
if (!existsSync(at('clip.webm'))) ff('-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=6', '-c:v', 'libvpx-vp9', '-b:v', '400k', at('clip.webm'))
if (!existsSync(at('hero.jpg'))) ff('-f', 'lavfi', '-i', 'testsrc2=size=2400x1350', '-frames:v', '1', at('hero.jpg'))
if (!existsSync(at('seq/manifest.json'))) {
  execFileSync('node', [join(repo, 'skills/scroll-animation/bin/scroll-animation'), 'media', 'sequence', at('source.mp4'), '--out', at('seq'), '--frames', '96', '--width', '1280'], { stdio: 'inherit' })
}
