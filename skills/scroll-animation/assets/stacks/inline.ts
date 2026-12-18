// stacks/inline.ts: the exact strings a page writes inline in <head>, cut from the shipped files, so the files stay the one
// source and the CSP hashes in astro.config match byte for byte. Used by astro/MotionHead.astro (through Vite ?raw imports),
// astro/csp.ts (through the file system, for the config) and next/motion-inline.ts.

/** core/gate.js from the line that opens its script: the header comment stays in the file, out of every page. */
export function gateCode(source: string): string {
  const start = source.search(/^\(\(\) => \{$/m);
  if (start < 0) throw new Error('core/gate.js: expected a line "(() => {" opening the script after its header comment');
  return source.slice(start).trim();
}

/** The CSS inside core/view-transition.html's <style>. */
export function viewTransitionCSS(html: string): string {
  const css = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1];
  if (!css) throw new Error('core/view-transition.html: no <style>');
  return css.trim();
}
