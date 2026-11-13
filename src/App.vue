<script setup>
import { ref, computed, watch, onMounted, reactive } from 'vue'
import { appendItem, hideItems, nextSeq, newSession, projection } from './session.js'
import { buildMessages } from './memory.js'
import { streamChat } from './llm.js'
import { loadActive, setActive, getSession, saveSession, listSessions, exportAll, importAll } from './store.js'

const endpoint = ref((import.meta.env.VITE_ENDPOINT || '').trim() || 'http://localhost:8080/v1')
const sysInput = ref('')
const msgInput = ref('')
const busy = ref(false)
const activeId = ref(loadActive())
const selected = ref(new Set())
const streamText = ref('')
const keyInput = ref((localStorage.getItem('apiKey') || '').trim())
const modelInput = ref((localStorage.getItem('model') || 'Tiel-Coder-35B-A3B-UD-IQ3_XXS').trim())

// Optional request settings surfaced as header toggles. They default to the
// reference-client's documented-working values and are user-tweakable.
const rpProgress = ref(localStorage.getItem('fcp_return_progress') !== 'false')
// '' means "use default (1)" for the interval input.
const pingInput = ref(localStorage.getItem('fcp_sse_ping_interval') || '1')
const useTools = ref(localStorage.getItem('fcp_use_tools') !== 'false')
const toolsTime = ref(localStorage.getItem('fcp_tool_time') !== 'false')
const toolsInfo = ref(localStorage.getItem('fcp_tool_info') !== 'false')

function persistSetting(k, v) { if (v) localStorage.setItem(k, String(v)); else localStorage.removeItem(k) }

const forkMode = ref(false)
// Bumped by switchForkSession(); lets the session computed depend on the active
// fork session even though forkActiveId is a plain (non-reactive) let.
const forkSig = ref(0)
// Isolated session store for a forked window. Mirrors fcp_sessions / fcp_active
// but in a separate localStorage namespace, so a window (parent or fork) keeps
// its OWN sessions and never touches the parent's shared store.
// Tab type is decided by the per-tab URL hash (#fork=1 / #new=1), not by the
// shared localStorage key, so the parent never mistakes itself for a fork.
let forkStore = null        // { id: sessionObj }
let forkActiveId = null     // active session id within THIS window
const FORK_STORE_KEY = 'fcp_fork_store'
const FORK_ACTIVE_KEY = 'fcp_fork_active'
function loadForkStore() {
  try { const raw = localStorage.getItem(FORK_STORE_KEY); if (raw) { forkStore = JSON.parse(raw); forkActiveId = localStorage.getItem(FORK_ACTIVE_KEY) } } catch {}
}
function saveForkStore() {
  try { localStorage.setItem(FORK_STORE_KEY, JSON.stringify(forkStore)); localStorage.setItem(FORK_ACTIVE_KEY, forkActiveId) } catch {}
}

const editingSeq = ref(null)
const editDraft = ref('')
// Transient signal consumed by the activeId watcher: modify() arms editing here
// AFTER switching sessions, because that watcher resets editing state on switch.
let pendingEditSeq = null
let pendingEditDraft = ''
// Seqs that Modify pulled out of the active context. They are HIDDEN (restorable),
// not deleted: kept here so cancelEdit() can un-hide exactly what the in-progress
// Modify removed, and so they can be restored later via the Restore button.
let editHiddenSeqs = null
// Unique id per reply slot (for identity-safe drop after reactive wrapping).
let ridN = 0
function rid() { return 'rid' + (++ridN) }

function onModelInput(e) {
  const v = e.target.value
  modelInput.value = v
  if (v) localStorage.setItem('model', v)
  else localStorage.removeItem('model')
}

function onKeyInput(e) {
  const v = e.target.value
  keyInput.value = v
  if (v) localStorage.setItem('apiKey', v)
  else localStorage.removeItem('apiKey')
}

// Clear a stored credential/value (with a confirm guard only if something is
// already filled in, to avoid an accidental one-click wipe of the default).
function clearKey() {
  if (keyInput.value && !window.confirm('Clear the stored API key?')) return
  keyInput.value = ''
  localStorage.removeItem('apiKey')
}
function clearModel() {
  if (modelInput.value && !window.confirm('Clear the stored model?')) return
  modelInput.value = ''
  localStorage.removeItem('model')
}
// Restore the optional request settings to the documented default.
function resetRequestSettings() {
  rpProgress.value = true
  useTools.value = true
  toolsTime.value = true
  toolsInfo.value = true
  pingInput.value = '1'
  for (const k of ['fcp_return_progress', 'fcp_use_tools', 'fcp_tool_time',
                   'fcp_tool_info', 'fcp_sse_ping_interval']) {
    localStorage.removeItem(k)
  }
}

const sessions = computed(() => listSessions())
const session = computed(() => {
  // Read `forkSig` so switching the active fork session (forkActiveId, a plain
  // let that reactivity can't see) forces this computed to re-run. See
  // switchForkSession().
  forkSig.value
  if (forkMode.value && forkActiveId && forkStore && forkStore[forkActiveId]) {
    return reactive(forkStore[forkActiveId])
  }
  return reactive(getSession(activeId.value) || newSession())
})

const proj = computed(() => projection(session.value.items))

function requestExtra() {
  const extra = {
    model: modelInput.value,
    reasoning_format: 'auto',
    reasoning_control: true,
    backend_sampling: false,
    timings_per_token: true
  }
  // Optional extras, now user-controllable from the header toggles below.
  if (rpProgress.value) extra.return_progress = true
  const ping = Number(pingInput.value)
  if (Number.isFinite(ping) && ping >= 0) extra.sse_ping_interval = ping
  const tools = []
  if (toolsTime.value) {
    tools.push({ type: 'function', function: {
      name: 'get_datetime',
      description: 'Returns the current local date and time in ISO 8601 format, with the IANA time zone name',
      parameters: { type: 'object', properties: {}, required: [] }
    } })
  }
  if (toolsInfo.value) {
    tools.push({ type: 'function', function: {
      name: 'get_info',
      description: 'Get runtime info (OS name), may call when user asks about local files or shell commands',
      parameters: { type: 'object', properties: {}, required: [] }
    } })
  }
  if (useTools.value && tools.length) extra.tools = tools
  return extra
}

// Exact body the request POSTs, so the working memory always mirrors what's sent.
const payload = computed(() => Object.assign({ messages: buildMessages(session.value), stream: true }, requestExtra()))

function ensure() {
  if (!getSession(activeId.value)) { const s = newSession(null, sysInput.value); saveSession(s); setActive(s.id); activeId.value = s.id }
  sysInput.value = session.value.system || ''
}
onMounted(() => {
  loadForkStore()                 // may already hold persisted fork sessions (e.g. after refresh)

  if (location.hash.includes('fork=1')) {
    // A fork window receives a one-time payload from the parent window. localStorage
    // is shared across same-origin tabs (unlike sessionStorage, which lives per
    // top-level browsing context and is NOT reliably handed to a window.open popup),
    // so the parent writes the payload here and we read it here.
    //
    // PENDING always wins over the persisted store: a pending payload is a NEW fork,
    // so it must shadow the store. Only when there is NO pending — a refresh of a
    // fork window whose payload was already consumed — do we rehydrate the stored
    // session. Without this ordering, a populated fork store (from any prior fork
    // window, since the store is shared) would shadow a brand-new fork payload and
    // the new fork window would silently show the old/empty session.
    const pending = localStorage.getItem('fcp_fork_pending')
    let s = null
    if (pending) {
      try {
        const d = JSON.parse(pending)
        s = newSession(null, d.system || ''); s.items = d.items || []
      } catch {}
      localStorage.removeItem('fcp_fork_pending')   // one-time, consumed on mount
    }
    if (s) {
      // New fork.
      forkStore = { [s.id]: s }; forkActiveId = s.id
    } else if (forkStore && forkActiveId && forkStore[forkActiveId]) {
      // Refresh of an already-created fork window (payload already consumed):
      // rehydrate the persisted session and keep its active id.
      activeId.value = forkActiveId
    } else {
      // No payload and no stored session: an empty fork window.
      s = newSession(null, '')
      forkStore = { [s.id]: s }; forkActiveId = s.id
    }
    forkMode.value = true
    saveForkStore()
    activeId.value = forkActiveId
    return
  }
  if (location.hash.includes('new=1')) {
    const s = newSession(null, '')
    forkStore = { [s.id]: s }; forkActiveId = s.id
    forkMode.value = true
    saveForkStore()
    activeId.value = s.id
    return
  }
  if (!forkMode.value) {
    ensure()
    sysInput.value = session.value.system || ''
  }
})
watch(activeId, () => {
  selected.value = new Set(); streamText.value = ''; sysInput.value = session.value.system || ''
  if (pendingEditSeq != null) { editingSeq.value = pendingEditSeq; editDraft.value = pendingEditDraft; pendingEditSeq = null; pendingEditDraft = '' }
  else { editingSeq.value = null; editDraft.value = '' }
})
watch(() => session.value.system, v => sysInput.value = v || '')
watch(sysInput, v => { session.value.system = v })
watch(session, s => {
  if (!s) return
  if (forkMode.value) {
    // Keep this window's own session(s) isolated from the parent's store.
    forkStore = forkStore || {}
    forkStore[s.id] = s
    saveForkStore()
  } else {
    saveSession(s)
  }
}, { deep: true })

function sel(seq) { return selected.value.has(seq) }
function toggle(seq) { selected.value.has(seq) ? selected.value.delete(seq) : selected.value.add(seq) }

async function send() {
  const text = msgInput.value.trim()
  if (!text) return
  const items = appendItem(session.value.items, 'user', text)
  session.value.items = items
  msgInput.value = ''
  await reply(items)
}

// One in-flight reply at a time. A newer edit/save aborts the previous one so
// the LATEST edit wins instead of stacking concurrent LLM replies. This is what
// lets a second Modify -> edit -> Save actually resend when the first reply is
// still loading (the old sendAll() guard skipped it while busy).
let activeController = null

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
function fork(isSel) {
  const src = session.value
  // Fork copies the whole session — hidden (removed-from-context, but still
  // restorable) turns included alongside the visible ones — so nothing is lost
  // across the branch. Hidden items stay hidden in the fork and are still
  // excluded from its context via projection when it sends.
  const items = src.items.filter(
    it => !isSel || selected.value.has(it.seq)
  ).map(it => ({ ...it }))
  if (isSel && !items.length) { alert('Select items first'); return }
  // Fork ALWAYS opens a NEW window — even from within a fork window, so you can
  // refork the same session. The one-time cross-tab payload shadows any persisted
  // fork store on the child's onMounted, so a refork never resurrects the current
  // in-window session as it did before (that in-window diverge was the bug).
  localStorage.setItem('fcp_fork_pending', JSON.stringify({ system: src.system, items }))
  window.open((window.location.origin || '') + '/#fork=1', '_blank')
}

function remove() {
  if (!selected.value.size) { alert('Select items first') ; return }
  session.value.items = hideItems(session.value.items, [...selected.value])
  selected.value = new Set()
}
// Restore previously removed (hidden) items back into context.
function restore() {
  if (!selected.value.size) { alert('Select items first') ; return }
  session.value.items = session.value.items.map(it =>
    selected.value.has(it.seq) ? { ...it, hidden: false } : it
  )
  selected.value = new Set()
}
// Edit a user turn IN PLACE and drop everything after it from the context.
// Unlike the previous fork-away design, this does NOT create a new session: the
// edited turn stays where it is and the following user/assistant items are
// hidden (excluded from the resend / the model context) but kept for Restore,
// so no divergent history is lost. The Save then resends, giving the edited
// turn a fresh reply built only on the preceding conversation.
function modify(seq) {
  const items = session.value.items
  const idx = items.findIndex(it => it.seq === seq)
  if (idx < 0) return
  // Inline editing only. We defer the remove-from-context + append-at-end to
  // Save (saveEdit): on Save the edited turn and everything after it are HIDDEN,
  // then a fresh copy of the edited turn is appended at the end and the chat is
  // resent, so a fresh assistant reply streams after it. The hidden turns stay
  // restorable (tracked for Cancel) and never leak into the resend.
  // Arm inline editing on the edited turn. Done in place (no activeId switch),
  // so set editing state directly and clear any stale pending signal.
  pendingEditSeq = null
  pendingEditDraft = ''
  editingSeq.value = items[idx].seq
  editDraft.value = items[idx].content
}
function saveEdit(it) {
  // No-op edit: just close the editor without churning the working memory.
  if (it.content === editDraft.value) {
    editingSeq.value = null
    editDraft.value = ''
    return
  }
  // Remove-from-context: hide the edited turn and everything after it, so the
  // resend rebuilds only on the prior conversation. Track the hidden seqs so
  // Cancel can restore them.
  const seq = it.seq
  editHiddenSeqs = session.value.items
    .slice(session.value.items.findIndex(e => e.seq === seq))
    .map(e => e.seq)
  for (const e of session.value.items) if (e.seq >= seq) e.hidden = true
  // Append the edited turn at the END of the window as a fresh user entry, then
  // resend so a fresh assistant reply streams right after it.
  session.value.items = appendItem(session.value.items, 'user', editDraft.value)
  editingSeq.value = null
  editDraft.value = ''
  // Edit committed: resend the chat so the edited turn (now at the end) gets a
  // fresh, consistent assistant reply.
  sendAll()
}
// Send the entire current session to the LLM to regenerate the next response.
// (No busy() guard here: a rapid edit/save supersedes any in-flight reply via
// reply()'s AbortController, so the latest edit always resends.)
function sendAll() {
  const items = session.value.items
  if (!items.length) return
  reply([...items])
}
function cancelEdit() {
  // Undo the context removal done by Modify: bring back the hidden turns.
  if (editHiddenSeqs) {
    session.value.items = session.value.items.map(it =>
      editHiddenSeqs.includes(it.seq) ? { ...it, hidden: false } : it)
    editHiddenSeqs = null
  }
  editingSeq.value = null
  editDraft.value = ''
}

// Fork-session switching (back/forward). The fork window holds multiple sessions
// in its own isolated store (forkStore) and is single-session-at-a-time like the
// parent, but you can step back/forward between the forks it contains.
function forkSessionList() {
  if (!forkStore) return []
  return Object.values(forkStore)
}
function forkIndex() {
  return forkSessionList().findIndex(s => s.id === forkActiveId)
}
function switchForkSession(id) {
  forkActiveId = id
  forkSig.value++    // tell the session computed the active fork session changed
  selected.value = new Set()
  streamText.value = ''
  editingSeq.value = null
  editDraft.value = ''
  editHiddenSeqs = null
}
function prevForkSession() {
  const list = forkSessionList()
  if (list.length < 2) return
  const i = forkIndex()
  if (i < 0) return
  switchForkSession(list[(i - 1 + list.length) % list.length].id)
}
function nextForkSession() {
  const list = forkSessionList()
  if (list.length < 2) return
  const i = forkIndex()
  if (i < 0) return
  switchForkSession(list[(i + 1) % list.length].id)
}

function newNow() {
  // In fork mode a new session is added to THIS window's isolated store and you
  // switch to it — staying in-window is what gives the fork its back/forward
  // stack. Otherwise "New" still opens a brand-new window, like the parent.
  if (forkMode.value) {
    // Switching away from a session that has content is easy to do by accident;
    // the current one stays in the fork store (back/forward), but confirm first.
    if (session.value.items.length && !window.confirm('Start a new empty session? The current one is kept (back/forward).')) return
    const s = newSession(null, '')
    forkStore = forkStore || {}
    forkStore[s.id] = s
    saveForkStore()
    switchForkSession(s.id)
  } else {
    window.open((window.location.origin || '') + '/#new=1', '_blank')
  }
}

function clearSession() {
  if (session.value.items.length && !window.confirm('Clear all messages from the current session?')) return
  session.value.items = []; selected.value = new Set()
}

function onFile(e) {
  const f = e.target.files[0]; if (!f) return
  const r = new FileReader()
  r.onload = () => { importAll(r.result); const ids = Object.keys(listSessions().reduce((m, s) => (m[s.id] = 1, m), {})); if (ids.length) { setActive(ids[0]); activeId.value = ids[0] } }
  r.readAsText(f); e.target.value = ''
}
</script>

<template>
  <header style="padding:8px;border-bottom:1px solid #ccc;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
    <strong>Forkable Chat POC</strong>
    <input :value="endpoint" @input="endpoint = $event.target.value" placeholder="llama.cpp endpoint (http://host:8080/v1)" style="flex:1;min-width:240px" />
    <span style="display:flex;align-items:center;gap:4px;min-width:180px">
      <input type="password" :value="keyInput" @input="onKeyInput($event)" placeholder="API key" style="flex:1;min-width:120px" />
      <button :disabled="!keyInput.value" @click="clearKey" title="Clear stored API key">&times;</button>
    </span>
    <span style="display:flex;align-items:center;gap:4px;min-width:220px">
      <input :value="modelInput" @input="onModelInput($event)" placeholder="model (required)" style="flex:1;min-width:160px" />
      <button :disabled="!modelInput.value" @click="clearModel" title="Clear stored model">&times;</button>
    </span>
    <button v-if="forkMode" @click="prevForkSession" title="Previous session (back)" aria-label="Previous session">&#8249;</button>
    <button v-if="forkMode" @click="nextForkSession" title="Next session (forward)" aria-label="Next session">&#8250;</button>
    <button @click="newNow">New</button>
    <button @click="clearSession">Clear</button>
    <button @click="fork(false)">Fork</button>
    <button @click="fork(true)">Fork selection</button>
    <button @click="remove">Remove from context</button>
    <button @click="restore">Restore from context</button>
    <button @click="exportAll">Export</button>
    <label style="cursor:pointer">Import<input type="file" accept="application/json" @change="onFile" style="display:none" /></label>
  </header>

  <div style="display:flex;gap:14px;padding:6px 8px;border-bottom:1px solid #eee;flex-wrap:wrap;align-items:center;font-size:13px">
    <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" :checked="rpProgress" @change="rpProgress=$event.target.checked; persistSetting('fcp_return_progress', rpProgress.value)" /> <code>return_progress</code></label>
    <label style="display:flex;align-items:center;gap:4px">sse_ping_interval<input type="number" min="0" step="1" :value="pingInput" @input="pingInput=$event.target.value; persistSetting('fcp_sse_ping_interval', pingInput.value)" style="width:56px" /></label>
    <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" :checked="useTools" @change="useTools=$event.target.checked; persistSetting('fcp_use_tools', useTools.value)" /> tools</label>
    <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" :checked="toolsTime" @change="toolsTime=$event.target.checked; persistSetting('fcp_tool_time', toolsTime.value)" /> get_datetime</label>
    <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" :checked="toolsInfo" @change="toolsInfo=$event.target.checked; persistSetting('fcp_tool_info', toolsInfo.value)" /> get_info</label>
    <button @click="resetRequestSettings">Reset settings</button>
    <span style="color:#888">(tweak the optional request body; defaults shown mirror the reference client)</span>
  </div>

  <div style="display:flex;gap:12px;padding:12px">
    <section style="flex:1;display:flex;min-height:0">
      <div style="flex:1;min-width:0;overflow-y:auto;max-height:calc(100vh - 300px);padding-right:4px">
      <div v-for="it in session.items" :key="it.seq" style="border:1px solid #eee;border-radius:6px;padding:6px 8px;margin:4px 0;:hover{background:#fafafa}">
        <div v-if="editingSeq === it.seq">
          <textarea v-model="editDraft" rows="3" style="width:100%;font-size:13px" />
          <div style="display:flex;gap:6px;margin-top:4px">
            <button @click="saveEdit(it)">Save</button>
            <button @click="cancelEdit">Cancel</button>
          </div>
        </div>
        <label v-else style="display:flex;align-items:center;gap:8px">
          <input type="checkbox" :checked="sel(it.seq)" @change="toggle(it.seq)" />
          <strong>{{ it.role === 'assistant' && it.state && it.state !== 'complete' ? it.role + ' (' + it.state + ')' : it.role }}</strong>
          <span :style="{ opacity: it.hidden ? 0.4 : 1 }">{{ it.content }}</span>
          <button v-if="it.role === 'user'" @click="modify(it.seq)">Modify</button>
        </label>
      </div>
      <div v-if="!session.items.length" style="color:#888;padding:8px">No messages yet.</div>
      </div>
    </section>

  
  </div>

  <footer style="position:fixed;bottom:0;left:0;right:0;display:flex;gap:8px;padding:8px;border-top:1px solid #ccc;background:#fff">
    <textarea v-model="msgInput" :rows="3" :disabled="busy" style="flex:1;font-size:14px" placeholder="Message… (Ctrl/Cmd+Enter to send)" />
    <button @click="send" :disabled="busy || !msgInput.trim()" aria-label="Send">{{ busy ? '…' : 'Send' }}</button>
  </footer>
</template>

