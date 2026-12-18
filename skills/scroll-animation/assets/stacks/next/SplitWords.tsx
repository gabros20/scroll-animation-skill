// SplitWords (server component): a heading whose words rise in when the route arrives (core/motion.css,
// data-enter="words"), split at render time so the first frame already has the words in place. Real spaces between
// the word spans, which are the heading's direct children (core/motion.css selects .split > .word): without motion
// it is plain text.
import { Fragment, type HTMLAttributes } from 'react';
import { splitWords } from '../../core/split-words.js';

type Props = { text: string; as?: 'h1' | 'h2' | 'h3' | 'p'; order?: number } & HTMLAttributes<HTMLElement>;

export function SplitWords({ text, as: Tag = 'h1', order, className, ...rest }: Props) {
  const words = splitWords(text);
  return (
    <Tag {...rest} className={['split', className].filter(Boolean).join(' ')} data-enter="words" data-enter-order={order}>
      {words.map((word, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span className="word">{word}</span>
        </Fragment>
      ))}
    </Tag>
  );
}
