# Media: loops, image sequences and the media CLI

Purpose: video that loops in the background, moves scrubbed by scroll, and the commands that prepare both.
Read when: a background loop, a product turn or camera move tied to scroll, "the scrub is stuck on frame one",
decode jank, a video that won't play on iPhone, encoding or poster questions.
Skip when: a real-time canvas or 3D (→ [scenes.md](scenes.md)).
Inputs: the source footage, where it sits (loop or scrub), the weakest device.
Produces: encoded files and posters from `scroll-animation media`, `<motion-video>` or `<motion-sequence>` markup.

## Contents

1. Choose the format
2. Background loops: motion-video
3. Scrubbed moves: motion-sequence
4. Decode: what was measured
5. The media CLI
6. Serving

## 1. Choose the format

| Job | Use | Why |
|---|---|---|
| Ambient loop, plays by itself | `<motion-video>` + `media loop` | small, hardware-decoded; one GOP for a seamless wrap |
| A move scrubbed by scroll (turn, camera path, assembly), up to ~150 frames | `<motion-sequence>` + `media sequence` | exact frame at any speed; no `play()` that Low Power Mode can refuse |
| A long scrubbed film | all-intra video scrubbed by `currentTime` (`media scrub`), on your own element | bytes; expect seek lag on phones |
| Real-time interaction | a scene ([scenes.md](scenes.md)) | |

## 2. Background loops: motion-video

```html
<motion-video>
  <video muted playsinline loop preload="none" poster="/clip-poster.webp" data-src="/clip.mp4"></video>
  <button type="button" data-video-toggle aria-pressed="false">Pause</button>
</motion-video>
```

- Warms at 800 px from the viewport (`data-src` → `src`, `preload="auto"`); never calls `load()`, which on phones
  aborts a `play()` in flight.
- Plays at 20% visible, after arrival, one start per frame; pauses below that and in hidden tabs.
- A refused `play()` (Low Power Mode refuses even muted autoplay) sets `data-state="blocked"` until the reader taps it.
  Never a retry timer: a scroll never unlocks media.
- The pause button is sticky (`aria-pressed`): WCAG 2.2.2 requires one for motion over 5 s.
- Reduced motion: the poster, never fetched or played.
- `muted playsinline` always: iOS plays inline only then.

## 3. Scrubbed moves: motion-sequence

```html
<motion-pin style="--runway: 3"><div data-pin-stage>
  <motion-sequence data-manifest="/seq/manifest.json">
    <img src="/seq/0001.webp" alt="…" width="1600" height="900">
  </motion-sequence>
</div></motion-pin>
```

- Frames from `media sequence` (WebP plus `manifest.json`: count, width, height, frames). The poster `<img>` is frame
  one, always in the HTML (LCP, no-JS, reduced motion).
- Fetches within 1.5 viewports, as compressed blobs: frame one, the next 12, the last, then coarse to fine (4 lanes),
  so any scroll position soon has a near frame.
- Draws only after arrival; the canvas shows over the poster from `data-state="ready"` (`clip-path: inset(1px)` hides
  a sub-pixel seam).
- Decodes two frames at a time, resized to the canvas, in one shared worker; main-thread fallback if the worker is
  blocked (CSP) or silent for 2 s.
- Keeps a window of decoded frames sized by memory (24 MiB per GB of `navigator.deviceMemory`, 24–192 MiB, 64 MiB
  unknown), mostly ahead of the direction of travel; evicted bitmaps are closed.
- Backing store: CSS size × min(DPR, 2), never finer than the frames, never above 4096².
- Budget: `media sequence` prints the total bytes; set the frame count and width from that, and add
  `--mobile-width 800` for phones. Fewer frames over a short runway read as smooth as many: the reader's scroll speed,
  not the frame count, sets how fluid it feels.

## 4. Decode: what was measured

24 frames at 2432×1368, M-series Mac (Chromium 161, WebKit 27.2, Firefox 162), worst main-thread stall:

| Engine | Burst of 24, main thread | 2 in flight, main | 2 in flight, worker |
|---|---|---|---|
| Chromium | 149 ms | 23 ms | 5 ms |
| WebKit | 31 ms | 26 ms | 9 ms |
| Firefox | 1 ms | 49 ms | 570 ms (burst) |

- The synchronous part of `createImageBitmap(blob)` is ~0 ms in all three: "Safari and Firefox decode on the main
  thread" is outdated; the stalls are the bitmaps landing and being resized.
- Never decode in a burst. Two in flight is the rule; through the worker it keeps every engine under a frame.
- Firefox's worker stalls only under a burst, which the two-in-flight limit prevents.
- Element-level frame gaps barely differ on desktop (WebKit's worst scrub frame 28 ms on the main thread, 19 ms
  through the worker): the worker is for phones and busy pages.

## 5. The media CLI

`node <skill>/bin/scroll-animation media <command> <input> [flags]` (needs ffmpeg and ffprobe):

| Command | Writes |
|---|---|
| `probe <in>` | codec, profile, resolution, fps, keyframes, max GOP, faststart, audio; verdicts scrub-ready, web-safe |
| `loop <in> [--width] [--fps] [--crf 23]` | one-GOP H.264 (qcomp=1, faststart, no audio) + a poster from the encoded file |
| `sequence <in> --out <dir> [--frames 24] [--width] [--quality 80] [--mobile-width]` | `0001.webp…` + `manifest.json` (+ `mobile/`) |
| `scrub <in> [--width] [--mobile <w>]` | all-intra H.264 for `currentTime` scrubbing + a poster |
| `poster <in> [--out x.webp\|x.jpg] [--at 0]` | one frame |

Cut posters from the encoded output, never the master: colour and crop must match the first decoded frame. Run
`probe` on anything you didn't encode yourself.

## 6. Serving

- Range requests must answer `206`, or Safari won't play the file.
- `Cache-Control: immutable` with hashed names; sequences are many small files: HTTP/2 or 3, same origin.
- A CSP needs `media-src` for video and `worker-src 'self'` for the decode worker.
