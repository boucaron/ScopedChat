import { projection } from './session.js'

export function buildMessages(session) {
  const msgs = []
  if (session.system) msgs.push({ role: 'system', content: session.system })
  for (const it of projection(session.items)) {
    if ((it.role === 'user' || it.role === 'assistant') && it.content) msgs.push({ role: it.role, content: it.content })
  }
  return msgs
}
