// Static server for the e2e fixture site (e2e/site/). Local only, no external requests.
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '../site')
const PORT = Number(process.env.FIXTURE_PORT ?? 4310)
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.vtt': 'text/vtt; charset=utf-8',
  '.webm': 'video/webm',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
}

createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://x')
  let path = decodeURIComponent(url.pathname)
  // YouTube-like timed text route of the YouTube fixture (e2e/site/youtube/).
  if (path === '/api/timedtext') {
    const video = url.searchParams.get('v') ?? ''
    const lang = url.searchParams.get('lang') ?? ''
    path =
      /^[a-z0-9]+$/.test(video) && /^[a-z]{2}$/.test(lang)
        ? `/youtube/timedtext.${video}.${lang}.json`
        : '/none'
  }
  const file = normalize(join(ROOT, path === '/' ? 'index.html' : path))
  if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404).end('Not found')
    return
  }
  const size = statSync(file).size
  const type = TYPES[extname(file)] ?? 'application/octet-stream'
  // Media seeking needs byte ranges.
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '')
  if (range) {
    const start = range[1] ? Number(range[1]) : 0
    const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
    response.writeHead(206, {
      'content-type': type,
      'content-length': end - start + 1,
      'content-range': `bytes ${start}-${end}/${size}`,
      'accept-ranges': 'bytes'
    })
    createReadStream(file, { start, end }).pipe(response)
    return
  }
  response.writeHead(200, {
    'content-type': type,
    'content-length': size,
    'accept-ranges': 'bytes'
  })
  createReadStream(file).pipe(response)
}).listen(PORT, '127.0.0.1', () => {
  console.log(`fixture site on http://127.0.0.1:${PORT}/`)
})
