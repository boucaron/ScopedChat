import { nextSeq } from '../session.js'
import { streamChat } from '../llm.js'
import { appendItem } from '../session.js'
import { saveSession } from '../store.js'

// Streaming reply with one in-flight AbortController so a newer edit supersedes
// the previous one (latest edit wins). Depends on useSession's session/payload/
// endpoint/keyInput/busy/msgInput and useRequestSettings' requestExtra.
export function useSend({ session, payload, requestExtra, endpoint, keyInput, busy, msgInput } = {}) {
  let activeController = null          // one in-flight reply at a time
  let ridN = 0                         // reply-slot counter (identity-safe drop)
  function rid() { return 'rid' + (++ridN) }

  async function send() {
    const text = msgInput.value.trim()
    if (!text) return
    const items = appendItem(session.value.items, 'user', text)
    session.value.items = items
    msgInput.value = ''
    await reply(items)
  }

  async function reply(userItems) {
    // Capture owning session at entry: a later Modify can switch the active
    // session away, so the orphan slot must be dropped from THIS session.
    const target = session.value
    if (activeController) activeController.abort()
    const controller = new AbortController()
    activeController = controller
    busy.value = true
    // Append a fresh reply slot at the END so the edited entry stays the last
    // visible item; hidden tail is excluded from resend (projection) but kept.
    const slot = { seq: nextSeq(target.items), role: 'assistant', content: '', hidden: false, state: 'sending', __rid: rid() }
    target.items = [...target.items, slot]
    // Mutate the reactive proxy (not the raw slot) so each streamed chunk
    // re-renders live instead of all-at-once at stream end.
    const live = target.items[target.items.length - 1]
    let superseded = false
    try {
      live.state = 'receiving'
      await streamChat(endpoint.value, payload.value.messages, d => { live.content += d }, keyInput.value, requestExtra(), controller.signal)
      if (!live.content) live.content = '(empty response)'
    } catch (e) {
      // Superseded by a newer reply -> drop our orphan slot (no error shown).
      if (controller.signal.aborted) superseded = true
      else { live.content = 'error: ' + e.message; live.state = 'error' }
    }
    finally {
      busy.value = false
      // Only clear the pointer if it's still ours; a newer reply owns it.
      if (activeController === controller) activeController = null
      // Drop the aborted slot from its owning session; if we've been
      // superseded and the active session changed, persist so it never reloads.
      if (!superseded) live.state = 'complete'
      if (superseded) {
        target.items = target.items.filter(x => x.__rid !== slot.__rid)
        if (target !== session.value) saveSession(target)
      }
    }
  }

  // Resend the whole session to regenerate. No busy() guard: a rapid
  // edit/save supersedes any in-flight reply via the AbortController.
  async function sendAll() {
    const items = session.value.items
    if (!items.length) return
    reply([...items])
  }

  return { send, sendAll }
}
