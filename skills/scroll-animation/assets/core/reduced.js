// @ts-check
/**
 * reduced.js: the reduced-motion preference, live. A change while the page is open stops motion or settles it.
 * Nothing runs at import, so server renders (Next.js client components render on the server too) can import it.
 */

const query = () => matchMedia('(prefers-reduced-motion: reduce)');

export const prefersReducedMotion = () => query().matches;

/**
 * @param {(reduced: boolean) => void} callback
 * @param {AbortSignal} [signal] removes the listener when aborted
 */
export function onReducedMotionChange(callback, signal) {
  query().addEventListener('change', (event) => callback(event.matches), { signal });
}
