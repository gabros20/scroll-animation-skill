// The page-level motion state core/gate.js puts on window. Read it through core/arrival.js.
interface PageMotion {
  /** Resolves once the page is shown, any view transition has finished and every hold is released. */
  arrival: Promise<void>;
  /** load: fresh visit or reload · site: a link on this site · history: back, forward or a bfcache restore. */
  kind: 'load' | 'site' | 'history';
  /** The <html data-arrival-mode> value: leave-enter (default), crossfade, or a mode your CSS defines. */
  mode: string;
  /** false under reduced motion: nothing is hidden and nothing waits. */
  motion: boolean;
  /** Releases a hold declared in <html data-hold>. */
  release(name: string): void;
}

interface Window {
  pageMotion?: PageMotion;
}
