export async function streamChat(endpoint, messages, onDelta, apiKey, extra = {}, signal) {
  const res = await fetch(`${endpoint.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' },
      apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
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
      try { const d = JSON.parse(payload).choices?.[0]?.delta?.content; if (d) onDelta(d) } catch {}
    }
  }
}
