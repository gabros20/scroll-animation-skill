// sequence-worker.js: decodes image-sequence frames off the main thread for elements/motion-sequence.
// A classic worker with no imports. Receives { id, blob, width, height }; replies { id, bitmap } with the bitmap
// transferred (no copy), or { id, error }. Says { hello: true } once it runs, so the page can tell a worker that a CSP
// or a broken path stopped from a slow one.
self.onmessage = async ({ data }) => {
  const { id, blob, width, height } = data;
  try {
    /** @type {ImageBitmapOptions | undefined} */
    const options = width ? { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' } : undefined;
    const bitmap = await createImageBitmap(blob, options);
    self.postMessage({ id, bitmap }, [bitmap]);
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
self.postMessage({ hello: true });
