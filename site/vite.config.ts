import { existsSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { fileURLToPath } from 'node:url'

import { defineConfig, type Plugin } from 'vite'

import { motionHtml } from './plugins/motion-html.ts'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

/**
 * `/guide` → 301 → `/guide/`, in dev and in `vite preview`, as a static host with directory indexes does. Without it
 * a page folder typed without its slash is a 404 locally.
 */
function trailingSlash(): Plugin {
  const redirect = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const [path, query] = (req.url ?? '/').split('?')
    const folder = path !== '/' && !path.endsWith('/') && !path.split('/').pop()!.includes('.')
    if (folder && existsSync(here(`.${path}/index.html`))) {
      res.statusCode = 301
      res.setHeader('Location', `${path}/${query ? `?${query}` : ''}`)
      res.end()
      return
    }
    next()
  }
  return {
    name: 'trailing-slash',
    configureServer: (server) => void server.middlewares.use(redirect),
    configurePreviewServer: (server) => void server.middlewares.use(redirect),
  }
}

export default defineConfig({
  // Two real pages: the browser navigates between documents, and the cross-document view transition hands over.
  appType: 'mpa',
  plugins: [motionHtml(), trailingSlash()],
  resolve: {
    // The skill's pack, imported where it ships rather than copied: the site runs what the skill installs.
    alias: { '@motion': here('../skills/scroll-animation/assets') },
  },
  server: { fs: { allow: [here('..')] } },
  build: {
    // Modern targets. For Vite's default targets Lightning CSS rewrites the pack's CSS as it minifies (:dir(rtl) into
    // a :lang() list).
    cssTarget: ['chrome120', 'edge120', 'safari17', 'firefox120'],
    rolldownOptions: {
      input: { home: here('./index.html'), guide: here('./guide/index.html') },
    },
  },
})
