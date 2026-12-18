import { SplitWords } from '../src/motion/stacks/next/SplitWords';

export default function Page() {
  return (
    <>
      <SplitWords text="Next page one" data-probe="h1-a" />
      <p data-enter="" data-enter-order={1} data-probe="lede-a">A lede that rises after the heading.</p>
      <div className="tall" />
      <motion-reveal id="below" data-probe="below-a"><div className="block" /></motion-reveal>
    </>
  );
}
