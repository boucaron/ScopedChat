<script setup>
import { ref, computed, watch, onMounted, reactive } from 'vue'
import { appendItem, hideItems, newSession, projection } from './session.js'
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

const forkMode = ref(false)
let forkId = null
const FORK_SESSION_KEY = 'fcp_fork_session'

const editingSeq = ref(null)
const editDraft = ref('')
// Transient signal consumed by the activeId watcher: modify() arms editing here
// AFTER switching sessions, because that watcher resets editing state on switch.
let pendingEditSeq = null
let pendingEditDraft = ''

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

const sessions = computed(() => listSessions())
const session = computed(() => {
  if (forkMode.value && forkId) {
    const raw = localStorage.getItem(FORK_SESSION_KEY) || sessionStorage.getItem('fcp_fork')
    if (raw) {
      try { const s = JSON.parse(raw); if (s.id === forkId) return reactive(s) } catch {}
    }
  }
  return reactive(getSession(activeId.value) || newSession())
})

const proj = computed(() => projection(session.value.items))

function requestExtra() {
  return { model: modelInput.value, reasoning_format: 'auto', reasoning_control: true, backend_sampling: false, timings_per_token: true }
}

// Exact body the request POSTs, so the working memory always mirrors what's sent.
const payload = computed(() => Object.assign({ messages: buildMessages(session.value), stream: true }, requestExtra()))

function ensure() {
  if (!getSession(activeId.value)) { const s = newSession(null, sysInput.value); saveSession(s); setActive(s.id); activeId.value = s.id }
  sysInput.value = session.value.system || ''
}
onMounted(() => {
  const raw = sessionStorage.getItem('fcp_fork')
  if (raw) {
    try {
      const d = JSON.parse(raw)
      const s = newSession(null, d.system || ''); s.items = d.items || []
      forkId = s.id; activeId.value = s.id; forkMode.value = true
      localStorage.setItem(FORK_SESSION_KEY, JSON.stringify(s))
    } catch {}
    sessionStorage.removeItem('fcp_fork')   // one-time transfer
  } else if (location.hash.includes('new=1')) {
    const s = newSession(null, '')
    forkId = s.id; activeId.value = s.id; forkMode.value = true
    localStorage.setItem(FORK_SESSION_KEY, JSON.stringify(s))
  } else if (!forkMode.value) {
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
  if (forkMode.value) localStorage.setItem(FORK_SESSION_KEY, JSON.stringify(s))
  else saveSession(s)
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

async function reply(userItems) {
  busy.value = true; streamText.value = ''
  const items = [...userItems]
  const slot = { seq: items.length + 1, role: 'assistant', content: '', hidden: false }
  items.push(slot)
  session.value.items = items
  try {
    console.log('PAYLOAD_TO_MODEL', payload.value)
    await streamChat(endpoint.value, payload.value.messages, d => { slot.content += d; streamText.value = slot.content }, keyInput.value, requestExtra())
    if (!slot.content) slot.content = '(empty response)'
  } catch (e) { slot.content = 'error: ' + e.message }
  finally { busy.value = false }
}
function fork(isSel) {
  const src = session.value
  const items = src.items.filter(
    it => !it.hidden && (!isSel || selected.value.has(it.seq))
  ).map(it => ({ ...it }))
  if (isSel && !items.length) { alert('Select items first'); return }
  sessionStorage.setItem('fcp_fork', JSON.stringify({ system: src.system, items }))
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
// Branch at a user turn into a new session (fork-like), then edit that turn.
// Only available in a normal session (not inside an isolated fork/new window).
function modify(seq) {
  if (forkMode.value) { alert('Modify is not available in a forked session'); return }
  const items = session.value.items
  const idx = items.findIndex(it => it.seq === seq)
  if (idx < 0) return
  const s = newSession(session.value.id, session.value.system)
  s.items = items.slice(0, idx + 1)          // up to and including the target turn
  saveSession(s); setActive(s.id); activeId.value = s.id
  const last = s.items[s.items.length - 1]
  pendingEditSeq = last.seq
  pendingEditDraft = last.content
}
function saveEdit(it) {
  it.content = editDraft.value
  editingSeq.value = null
  editDraft.value = ''
  // Edit committed: resend the whole chat so the edited turn gets a fresh,
  // consistent assistant reply (replacing any reply that predated the edit).
  sendAll()
}
// Send the entire current session to the LLM to regenerate the next response.
function sendAll() {
  const items = session.value.items
  if (!items.length || busy.value) return
  reply([...items])
}
function cancelEdit() {
  editingSeq.value = null
  editDraft.value = ''
}

function newNow() {
  window.open((window.location.origin || '') + '/#new=1', '_blank')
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
    <input type="password" :value="keyInput" @input="onKeyInput($event)" placeholder="API key" style="min-width:180px" />
    <input :value="modelInput" @input="onModelInput($event)" placeholder="model (required)" style="min-width:220px" />
    <button @click="newNow">New</button>
    <button @click="clearSession">Clear</button>
    <button @click="fork(false)">Fork</button>
    <button @click="fork(true)">Fork selection</button>
    <button @click="remove">Remove from context</button>
    <button @click="restore">Restore from context</button>
    <button @click="exportAll">Export</button>
    <label style="cursor:pointer">Import<input type="file" accept="application/json" @change="onFile" style="display:none" /></label>
  </header>

  <div style="display:flex;gap:12px;padding:12px">
    <section style="flex:1">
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
          <strong>{{ it.role }}</strong>
          <span :style="{ opacity: it.hidden ? 0.4 : 1 }">{{ it.content }}</span>
          <button v-if="it.role === 'user'" @click="modify(it.seq)">Modify</button>
        </label>
      </div>
      <div v-if="!session.items.length" style="color:#888;padding:8px">No messages yet.</div>
    </section>

    <aside style="width:320px;border-left:1px solid #eee;padding-left:12px">
      <h3>Working memory (sent to model)</h3>
      <textarea :value="JSON.stringify(payload.value, null, 2)" readonly rows="16" style="width:100%;font-family:monospace;font-size:12px" />
      <p v-if="streamText" style="white-space:pre-wrap">{{ streamText }}</p>
    </aside>
  </div>

  <footer style="position:fixed;bottom:0;left:0;right:0;display:flex;gap:8px;padding:8px;border-top:1px solid #ccc;background:#fff">
    <textarea v-model="msgInput" :rows="3" :disabled="busy" style="flex:1;font-size:14px" placeholder="Message… (Ctrl/Cmd+Enter to send)" />
    <button @click="send" :disabled="busy || !msgInput.trim()">{{ busy ? '…' : 'Send' }}</button>
  </footer>
</template>

