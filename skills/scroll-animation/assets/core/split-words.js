// @ts-check
/**
 * split-words.js: a heading's words as HTML, at build time, so the first frame already has them and nothing waits for
 * JavaScript (core/motion.css, data-enter="words"). Runs anywhere: an Astro component, a Next.js Server Component, a
 * static-site build step or a template. Words are ordinary text with real spaces between them, so screen readers and
 * copy-paste read the heading as written, and without motion they are plain inline text.
 *
 *   splitWordsHTML('Arculatok, amelyek a műhelyből indulnak')
 *   → '<span class="word">Arculatok,</span> <span class="word">amelyek</span> …'
 *   <h1 class="split" data-enter="words">${splitWordsHTML(title)}</h1>
 *
 * Splits only on ordinary spaces, tabs and line breaks: a no-break space (U+00A0) or narrow no-break space (U+202F)
 * keeps its neighbours in one word, as the typography intends. Plain text in; for inline markup (a link, an <em>),
 * split the text runs yourself or animate the heading as a whole (data-enter="rise").
 */

/** @param {string} text */
export function splitWords(text) {
  return text.split(/[ \t\r\n]+/).filter(Boolean);
}

/** @param {string} text */
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** @param {string} text */
export function splitWordsHTML(text) {
  return splitWords(text).map((word) => `<span class="word">${escape(word)}</span>`).join(' ');
}
