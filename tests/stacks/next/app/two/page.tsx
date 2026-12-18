import { SplitWords } from '../../src/motion/stacks/next/SplitWords';

export default function Page() {
  return (
    <>
      <SplitWords text="Next page two" data-probe="h1-b" />
      <p data-enter="" data-enter-order={1} data-probe="lede-b">A lede that rises after the heading.</p>
      <div className="tall" />
      <motion-reveal id="below" data-probe="below-b"><div className="block" /></motion-reveal>
    </>
  );
}
