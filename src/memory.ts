import { projection } from './session'
import type { MsgRole, Session } from './types'

/** Non-empty chat message body. */
export type Msg = { role: MsgRole; content: string }

/**
 * Build the request message list from a session: optional system line, then
 * every visible user/assistant item with non-empty content (projection excludes
 * hidden tail).
 */
export function buildMessages(session: Session): Msg[] {
  const msgs: Msg[] = []
  if (session.system) msgs.push({ role: 'system', content: session.system })
  for (const it of projection(session.items)) {
    if ((it.role === 'user' || it.role === 'assistant') && it.content) {
      msgs.push({ role: it.role, content: it.content })
    }
  }
  return msgs
}
