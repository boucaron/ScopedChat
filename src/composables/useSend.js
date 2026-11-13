import { nextSeq } from '../session.js'
import { streamChat } from '../llm.js'
import { appendItem } from '../session.js'
import { saveSession } from '../store.js'

// Send / streaming reply with a single in-flight AbortController so a newer edit
// supersedes the previous one (the LATEST edit wins instead of stacking replies).
// Depends on useSession's session/payload/endpoint/keyInput/busy/msgInput and
// useRequestSettings' requestExtra.
export function useSend({ session, payload, requestExtra, endpoint, keyInput, busy, msgInput, streamText } = {}) {
  // One in-flight reply at a time...
  let activeController = null
  // Unique id per reply slot (for identity-safe drop after reactive wrapping).
  let ridN = 0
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
    // The session this reply writes into is fixed at entry. A later Modify can
    // switch the *active* session away before this reply settles, so capture our
    // owning session up front: on abort we must drop the orphan slot from THIS
    // session, not from whichever session is now active.
    const target = session.value
    if (activeController) activeController.abort()
    const controller = new AbortController()
    activeController = controller
    busy.value = true; streamText.value = ''
    // Preserve the order the caller already laid out. saveEdit puts the edited
    // turn at the END of the items (after the now-hidden tail it replaced), so we
    // only append a fresh reply slot here: that keeps the edited entry the last
    // visible/normal item and leaves the hidden tail before it. The resend payload
    // (buildMessages/projection) already excludes hidden items, so the tail never
    // enters the request but stays restorable. Hidden items are not re-derived
    // here (that used to wrongly drag them back below the reply).
    // `__rid` marks this reply's slot so reply()'s finally can drop it by identity
    // even after it is reactively wrapped inside session.value.items (raw ref !=
    // reactive proxy).
    const slot = { seq: nextSeq(target.items), role: 'assistant', content: '', hidden: false, state: 'sending', __rid: rid() }
    target.items = [...target.items, slot]
    // The slot above was wrapped in a reactive proxy inside target.items. Mutating
    // the raw `slot` (as the state/commentary elsewhere do) would NOT trigger Vue,
    // so streamed chunks would never re-render. Grab the proxy and mutate THAT, so
    // each streamed chunk writes the assistant reply live into the list (progressive
    // display) instead of it appearing all at once at stream end.
    const live = target.items[target.items.length - 1]
    let superseded = false
    try {
      live.state = 'receiving'
      await streamChat(endpoint.value, payload.value.messages, d => { live.content += d; streamText.value = live.content }, keyInput.value, requestExtra(), controller.signal)
      if (!live.content) live.content = '(empty response)'
    } catch (e) {
      // Aborted because a newer reply superseded us -> drop the orphan slot.
      if (controller.signal.aborted) superseded = true
      else { live.content = 'error: ' + e.message; live.state = 'error' }
    }
    finally {
      busy.value = false
      // Only clear the in-flight pointer if it is still ours. A newer Save can
      // have replaced this reply (activeController now points elsewhere) by the
      // time we settle; nulling it here would clobber the newer controller and
      // let two replies stack. If the active session switched away from us, the
      // newer reply owns the pointer and must keep it.
      if (activeController === controller) activeController = null
      // Drop our aborted reply's slot from the session it belonged to. We use
      // `target` (captured at entry), never `session.value`, which may already
      // be the branch session a Modify switched to.
      if (!superseded) live.state = 'complete'
      if (superseded) {
        target.items = target.items.filter(x => x.__rid !== slot.__rid)
        // The active-session watch only persists the *current* session; persist
        // this (now abandoned) one so the stale reply never reloads from storage.
        if (target !== session.value) saveSession(target)
      }
    }
  }

  // Send the entire current session to the LLM to regenerate the next response.
  // (No busy() guard here: a rapid edit/save supersedes any in-flight reply via
  // reply()'s AbortController, so the latest edit always resends.)
  async function sendAll() {
    const items = session.value.items
    if (!items.length) return
    reply([...items])
  }

  return { send, sendAll }
}
