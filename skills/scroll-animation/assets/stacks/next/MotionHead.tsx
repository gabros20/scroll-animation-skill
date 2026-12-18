// MotionHead (server component): first in the root layout's <head>. The gate as the first script, before the first
// frame; the cross-document opt-in for full page loads between routes (client navigations use React's
// <ViewTransition>). The gate writes attributes on <html> before React hydrates: put suppressHydrationWarning on it.
//
//   <html lang="en" data-arrival-mode="leave-enter" suppressHydrationWarning>
//     <head><MotionHead /></head>
// Under a nonce-based CSP (proxy.ts), pass the request's nonce: <MotionHead nonce={nonce} />.
import { motionInline } from './motion-inline';

export function MotionHead({ nonce }: { nonce?: string }) {
  const { gate, css } = motionInline();
  return (
    <>
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: gate }} />
      <style nonce={nonce} dangerouslySetInnerHTML={{ __html: css }} />
    </>
  );
}
