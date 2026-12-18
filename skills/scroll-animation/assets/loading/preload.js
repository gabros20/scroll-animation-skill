// @ts-check
/**
 * preload.js: waits for what the first screen needs (fonts, the hero image decoded, a video's first frame, a scene's
 * files), with real progress and a cap. Used by elements/motion-loader (a visible scrim) and by `preloadGate()` (no
 * scrim: the page shows at once, its entrances wait until the assets are ready so they never play in a fallback font
 * or over a half-decoded image). references/loading.md.
 *
 *   const result = await preload([document.fonts, heroImg, '/scene/model.glb', scene.ready], {
 *     maxMs: 4000, onProgress: (p) => bar.style.setProperty('--load-p', p),
 *   }); // 'loaded' | 'timeout'
 *
 * - An <img> settles at decode() (never list a loading="lazy" one: off screen it never loads). document.fonts at
 *   `ready`. A URL is fetched to the end, counting bytes against Content-Length; the response lands in the HTTP cache
 *   for the real request. A <video> at its first frame (loadeddata); a never-played muted inline video that idles at
 *   its metadata for 200 ms is primed once with a muted play() and pause() (iOS and WebKit stop at readyState 1
 *   otherwise; primed, iOS 18.3 showed the frame 240 ms later). Any promise when it settles.
 * - A failure settles too: a broken asset never holds the page. Progress only rises, and reaches 1 exactly when the
 *   last asset settles.
 */

/** @typedef {HTMLImageElement | HTMLVideoElement | FontFaceSet | string | PromiseLike<unknown>} Asset */
/** @typedef {{ maxMs?: number, onProgress?: (p: number) => void, signal?: AbortSignal }} PreloadOptions */

const PRIME_AFTER_MS = 200;

/**
 * @param {Asset[]} assets
 * @param {PreloadOptions} [options]
 * @returns {Promise<'loaded' | 'timeout'>}
 */
export function preload(assets, { maxMs = 4000, onProgress, signal } = {}) {
  return new Promise((resolve) => {
    const fractions = assets.map(() => 0);
    const settled = assets.map(() => false);
    /** @type {(() => void)[]} */
    const cleanups = [];
    let p = 0;
    let open = true;
    const end = (/** @type {'loaded' | 'timeout'} */ result) => {
      if (!open) return;
      open = false;
      clearTimeout(timer);
      cleanups.forEach((fn) => fn());
      resolve(result);
    };
    const update = () => {
      const all = settled.every(Boolean);
      const mean = fractions.length ? fractions.reduce((a, b) => a + b, 0) / fractions.length : 1;
      const next = all ? 1 : Math.max(p, Math.min(mean, 0.999));
      if (next !== p) onProgress?.((p = next));
      if (all) end('loaded');
    };
    const timer = setTimeout(() => end('timeout'), maxMs);
    signal?.addEventListener('abort', () => end('timeout'), { once: true });
    assets.forEach((asset, i) => {
      cleanups.push(track(asset, (f) => {
        if (!open || settled[i]) return;
        fractions[i] = Math.max(fractions[i], Math.min(f, 0.999));
        update();
      }, () => {
        if (!open || settled[i]) return;
        settled[i] = true;
        fractions[i] = 1;
        update();
      }, signal));
    });
    if (!assets.length) update();
  });
}

/**
 * What the first screen needs, by default: the fonts, and every <img> or <video> marked data-preload.
 * @param {ParentNode} [root]
 * @returns {Asset[]}
 */
export function firstScreenAssets(root = document) {
  return [document.fonts, .../** @type {NodeListOf<HTMLImageElement | HTMLVideoElement>} */ (root.querySelectorAll('img[data-preload], video[data-preload]'))];
}

/**
 * A preload gate without a scrim: holds the page's arrival (<html data-hold="preload">) until the first screen's
 * assets are ready or `maxMs` passes, then releases it. 1–1.5 s is the usual cap for fonts and a hero image.
 * @param {{ assets?: Asset[], hold?: string, maxMs?: number }} [options]
 */
export async function preloadGate({ assets = firstScreenAssets(), hold = 'preload', maxMs = 1500 } = {}) {
  const result = await preload(assets, { maxMs });
  window.pageMotion?.release(hold);
  return result;
}

/**
 * @param {Asset} asset
 * @param {(fraction: number) => void} progress
 * @param {() => void} done
 * @param {AbortSignal} [signal]
 * @returns {() => void} cleanup
 */
function track(asset, progress, done, signal) {
  if (typeof asset === 'string') {
    const abort = new AbortController();
    signal?.addEventListener('abort', () => abort.abort(), { once: true });
    fetchBytes(asset, abort.signal, progress).then(done, done);
    return () => abort.abort();
  }
  if (asset instanceof HTMLVideoElement) return trackVideo(asset, progress, done);
  const pending = asset instanceof HTMLImageElement ? asset.decode()
    : typeof FontFaceSet !== 'undefined' && asset instanceof FontFaceSet ? asset.ready
    : asset;
  Promise.resolve(pending).then(done, done);
  return () => {};
}

/**
 * @param {HTMLVideoElement} video
 * @param {(fraction: number) => void} progress
 * @param {() => void} done
 */
function trackVideo(video, progress, done) {
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    queueMicrotask(done);
    return () => {};
  }
  let primed = false;
  let wait = 0;
  const onProgress = () => {
    const { buffered, duration } = video;
    if (buffered.length && Number.isFinite(duration) && duration > 0) progress(buffered.end(buffered.length - 1) / duration);
  };
  // Metadata, no frame, the network idle: iOS's never-played video (and WebKit's preload="metadata") stops here.
  const prime = () => {
    if (primed || !video.paused || !video.muted || !video.playsInline) return;
    if (video.readyState < HTMLMediaElement.HAVE_METADATA || video.networkState !== HTMLMediaElement.NETWORK_IDLE) return;
    primed = true;
    const at = video.currentTime;
    video.play().then(() => {
      if (video.autoplay) return;
      // Put back once the pause has landed: the playhead it stops at is final only then (iOS: 8 ms on).
      video.addEventListener('pause', () => video.currentTime !== at && (video.currentTime = at), { once: true });
      video.pause();
    }, () => {});
  };
  const later = () => {
    clearTimeout(wait);
    wait = setTimeout(prime, PRIME_AFTER_MS);
  };
  video.addEventListener('progress', onProgress);
  video.addEventListener('loadeddata', done);
  video.addEventListener('error', done);
  video.addEventListener('loadedmetadata', later);
  video.addEventListener('suspend', later);
  later();
  return () => {
    clearTimeout(wait);
    video.removeEventListener('progress', onProgress);
    video.removeEventListener('loadeddata', done);
    video.removeEventListener('error', done);
    video.removeEventListener('loadedmetadata', later);
    video.removeEventListener('suspend', later);
  };
}

/**
 * @param {string} url
 * @param {AbortSignal} signal
 * @param {(fraction: number) => void} progress
 */
async function fetchBytes(url, signal, progress) {
  const response = await fetch(url, { signal });
  const total = Number(response.headers.get('content-length')) || 0;
  if (!response.body || !total) return void (await response.arrayBuffer());
  const reader = response.body.getReader();
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    received += value.byteLength;
    progress(received / total);
  }
}
