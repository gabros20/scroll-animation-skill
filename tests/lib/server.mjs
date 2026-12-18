// server.mjs: the browser suites' static server, rooted at the repository. It behaves like a production host where it
// matters to the primitives, and assembles fixture pages the way a real site's <head> is assembled.
//
//   /tests/fixtures/<page>.html   a fixture: `<!--head-->` becomes the gate (inline, first) and the view-transition
//                                 opt-in (inline), as stacks/astro/MotionHead.astro writes them. Query:
//                                   mode=<name>    <html data-arrival-mode>
//                                   hold=<names>   <html data-hold>
//                                   gate=0         no gate (a page that skipped it)
//                                   vt=0           no view-transition opt-in
//   /slow/<ms>/<path>             the same file, answered after <ms>: a slow asset for loader and preload tests
//   any file                      Content-Length, and 206 for a Range request (Safari plays no video without it)
//
// The gate is inlined from the line that opens its IIFE: a header comment can't leak into the page, and the
// slice starts at the code (an `indexOf('(() => {')` once matched inside the comment).
import { createServer } from 'node:http'
import { readFileSync, statSync, createReadStream } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

export const repo = fileURLToPath(new URL('../..', import.meta.url))
const assets = join(repo, 'skills/scroll-animation/assets')

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff2': 'font/woff2'
}

/** The gate's code, without its header comment. */
export function gateSource() {
  const src = readFileSync(join(assets, 'core/gate.js'), 'utf8')
  const start = src.search(/^\(\(\) => \{$/m)
  if (start < 0) throw new Error('gate.js: no line opens its IIFE')
  return src.slice(start)
}

/** The view-transition opt-in's <style>, without its comment. */
export function viewTransitionTag() {
  return readFileSync(join(assets, 'core/view-transition.html'), 'utf8').replace(/<!--[\s\S]*?-->\s*/, '').trim()
}

function fixture(path, query) {
  let html = readFileSync(path, 'utf8')
  const head = [query.get('gate') === '0' ? '' : `<script>${gateSource()}</script>`, query.get('vt') === '0' ? '' : viewTransitionTag()]
  html = html.replace('<!--head-->', head.join('\n'))
  const attrs = []
  if (query.get('mode')) attrs.push(`data-arrival-mode="${query.get('mode')}"`)
  if (query.get('hold')) attrs.push(`data-hold="${query.get('hold')}"`)
  if (attrs.length) html = html.replace(/<html([^>]*)>/, `<html$1 ${attrs.join(' ')}>`)
  return html
}

/**
 * Starts the server on a free port. `transform(html, url)` rewrites each assembled fixture page (the prerender lab
 * adds its probe and speculation rules); `onPost(url, body)` receives POSTs (its reports).
 * `root` serves another folder instead of the repository (a built stack fixture's dist/).
 * @param {{ transform?: (html: string, url: URL) => string, onPost?: (url: URL, body: string) => void, root?: string }} [hooks]
 * @returns {Promise<{ url: string, close: () => Promise<void> }>}
 */
export function serve({ transform = (html) => html, onPost, root = repo } = {}) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x')
    if (req.method === 'POST') {
      let body = ''
      req.on('data', (c) => (body += c)).on('end', () => (onPost?.(url, body), res.writeHead(204).end()))
      return
    }
    let pathname = decodeURIComponent(url.pathname)
    const slow = pathname.match(/^\/slow\/(\d+)(\/.*)$/)
    if (slow) {
      // fixed-wait: a slow asset is the point of the route
      await new Promise((r) => setTimeout(r, Number(slow[1])))
      pathname = slow[2]
    }
    let file = normalize(join(root, pathname))
    if (!file.startsWith(root)) return void res.writeHead(403).end()
    if (pathname.endsWith('/')) file = join(file, 'index.html') // a built site's directory routes
    let stat
    try {
      stat = statSync(file)
      if (!stat.isFile()) throw new Error('not a file')
    } catch {
      return void res.writeHead(404).end()
    }
    const type = types[extname(file)] ?? 'application/octet-stream'
    const headers = { 'content-type': type, 'cache-control': 'no-store', 'accept-ranges': 'bytes' }
    if (pathname.startsWith('/tests/fixtures/') && file.endsWith('.html')) {
      const body = Buffer.from(transform(fixture(file, url.searchParams), url))
      return void res.writeHead(200, { ...headers, 'content-length': body.length }).end(body)
    }
    const range = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/)
    if (range) {
      const start = range[1] ? Number(range[1]) : stat.size - Number(range[2])
      const end = range[1] && range[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1
      res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${stat.size}`, 'content-length': end - start + 1 })
      return void createReadStream(file, { start, end }).pipe(res)
    }
    res.writeHead(200, { ...headers, 'content-length': stat.size })
    createReadStream(file).pipe(res)
  })
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = /** @type {import('node:net').AddressInfo} */ (server.address())
      resolve({ url: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(() => r())) })
    })
  })
}

// `node tests/lib/server.mjs` serves the fixtures for a look in a real browser.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await serve()
  console.log(`${url}/tests/fixtures/`)
}
