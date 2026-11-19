import type { Msg } from './memory'
import type { RequestExtra } from './types'

/**
 * Resolve the endpoint to the URL the fetch should hit.
 *
 * In the Vite dev server requests must be same-origin so the dev proxy (see
 * `vite.config.ts`) can forward them to the configured target — otherwise a
 * cross-origin `Authorization`-authored request would fail its CORS preflight.
 * Only the path is kept; the host/port is supplied by the proxy target. In
 * production (build/preview) keep the full endpoint, which the server must
 * allow CORS for (or be served from the same origin).
 */
function resolveEndpoint(endpoint: string): string {
  const dev = (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV
  if (!dev) return endpoint
  try {
    return new URL(endpoint).pathname.replace(/\/$/, '')
  } catch {
    return endpoint
  }
}

/**
 * Stream a chat completion: POST `/chat/completions`, parse the SSE stream,
 * and call `onDelta(content)` for each assistant chunk. `extra` carries the
 * optional server fields (model, reasoning flags, tools, ...).
 */
export async function streamChat(
  endpoint: string,
  messages: Msg[],
  onDelta: (d: string) => void,
  apiKey?: string,
  extra: RequestExtra = {},
  signal?: AbortSignal
): Promise<void> {
  const url = `${resolveEndpoint(endpoint).replace(/\/$/, '')}/chat/completions`
  const res = await fetch(url, {
    method: 'POST',
    // Build headers explicitly so `Authorization` stays `string` (not
    // `string | undefined`) for the RequestInit type.
    headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
    // extra carries server-specific fields (model, reasoning flags, ...)
    body: JSON.stringify(Object.assign({ messages, stream: true }, extra)),
    // signal lets a newer reply abort an in-flight one (see App.vue reply)
    signal
  })
  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    let detail = ''
    try { const parsed = JSON.parse(errText); detail = parsed?.error?.message || errText } catch { detail = errText }
    throw new Error(`HTTP ${res.status}${detail ? ': ' + detail : ''}`)
  }
  // `res.body` is nullable by the DOM types; fail closed rather than assert.
  if (!res.body) throw new Error('Response has no body')
  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim()
      buf = buf.slice(i + 1)
      if (!line.startsWith('data:')) continue
      const payload = line.slice(5).trim()
      if (payload === '[DONE]') return
      // A streaming chunk: `JSON.parse` yields `any`; narrow it to the shape we read.
      try { const chunk = JSON.parse(payload) as { choices?: Array<{ delta?: { content?: string } }> }
        const d = chunk.choices?.[0]?.delta?.content
        if (d) onDelta(d) } catch {}
    }
  }
}
