import { chromium } from 'playwright'
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = path.resolve(fileURLToPath(new URL('.', import.meta.url)), 'dist')
const PORT = 5577

const ct = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.map': 'application/json',
}
const server = http.createServer(async (req, res) => {
  let url = decodeURIComponent(req.url.split('?')[0])
  if (url === '/') url = '/index.html'
  const file = path.join(dist, url)
  try {
    const data = await readFile(file)
    res.writeHead(200, { 'Content-Type': ct[path.extname(file)] || 'application/octet-stream' })
    res.end(data)
  } catch { res.writeHead(404); res.end('not found') }
})

// --- Edit this to customize your showcase ---
// NOTE: fcp_sessions is keyed by id (Record<string, Session>), not an array.
const example = {
  'demo-session': {
    id: 'demo-session', parent_id: null,
    system: 'You are Tiel-Coder, a small demo assistant.',
    items: [
      { seq: 1, role: 'user', content: 'How do I try this without a backend?', hidden: false },
      { seq: 2, role: 'assistant', content: 'The UI works offline — just point the header endpoint at an OpenAI-compatible server: llama.cpp, vLLM, LM Studio, or a cloud API. Add your API key and send. Sessions live in localStorage, and forks are first-class.', hidden: false },
    ],
  },
}
// -------------------------------------------

const app = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
})
const page = await app.newPage({ viewport: { width: 1100, height: 780 } })
await server.listen(PORT)

await page.goto(`http://localhost:${PORT}/`)
await page.evaluate((s) => {
  localStorage.setItem('fcp_sessions', JSON.stringify(s))
  localStorage.setItem('fcp_active', Object.keys(s)[0])
}, example)
await page.reload()
await page.waitForFunction(() => document.body.innerText.length > 10)
await page.screenshot({ path: 'example-chat.png' })

await app.close()
server.close()
console.log('wrote example-chat.png')
