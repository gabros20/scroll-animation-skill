/**
 * plugins/motion-html.ts: what every page's HTML needs before any script runs, written in at build time and by the dev
 * server. This is the skill's plain HTML + Vite route (references/stack-html.md), wired to the pack in
 * ../skills/scroll-animation/assets, so the site runs exactly what the skill ships.
 *
 * - `<!--motion-head-->`, right after <meta charset>, becomes the gate (core/gate.js, inline and classic, the first
 *   script) and the view-transition opt-in (core/view-transition.html, inline, before every stylesheet). Both are cut
 *   by stacks/inline.ts, the same helper the Astro and Next routes use. A page without the placeholder fails the build.
 * - `<h1 data-split>Plain text</h1>` (h1–h3 or p) gets its words as spans at build time (core/split-words.js), with
 *   class="split" and data-enter="words", so the first frame already holds them. Markup inside fails the build.
 */
import { readFileSync } from 'node:fs'

import type { Plugin } from 'vite'

import { splitWordsHTML } from '../../skills/scroll-animation/assets/core/split-words.js'
import { gateCode, viewTransitionCSS } from '../../skills/scroll-animation/assets/stacks/inline.ts'

const HEAD = '<!--motion-head-->'
const pack = (path: string) => new URL(`../../skills/scroll-animation/assets/${path}`, import.meta.url)
const SPLIT = /<(h[1-3]|p)(\s[^>]*)?\sdata-split(\s[^>]*)?>([\s\S]*?)<\/\1>/g
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }

export function motionHtml(): Plugin {
  return {
    name: 'motion-html',
    transformIndexHtml: {
      order: 'pre',
      handler(html, { path }) {
        if (!html.includes(HEAD)) throw new Error(`motion-html: ${path} has no ${HEAD} after <meta charset>`)
        // Read on every transform, so the dev server follows edits to the pack.
        const gate = gateCode(readFileSync(pack('core/gate.js'), 'utf8'))
        const optIn = viewTransitionCSS(readFileSync(pack('core/view-transition.html'), 'utf8'))
        return html
          .replace(HEAD, () => `<script>${gate}</script>\n    <style>${optIn}</style>`)
          .replace(SPLIT, (_, tag: string, before = '', after = '', text: string) => {
            if (text.includes('<')) throw new Error(`motion-html: <${tag} data-split> in ${path} holds markup; it splits plain text only`)
            const attributes = `${before}${after}`.replace(/\sclass="([^"]*)"/, (_m, c: string) => ` class="split ${c}"`)
            const cls = attributes.includes('class="') ? '' : ' class="split"'
            return `<${tag}${attributes}${cls} data-enter="words">${splitWordsHTML(decode(text.trim().replace(/\s+/g, ' ')))}</${tag}>`
          })
      },
    },
  }
}

function decode(text: string): string {
  return text.replace(/&([#\w]+);/g, (entity, name: string) => {
    const character = ENTITIES[name.toLowerCase()]
    if (character === undefined) throw new Error(`motion-html: write "${entity}" as the character itself`)
    return character
  })
}
