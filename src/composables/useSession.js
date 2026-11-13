import { ref, computed, watch, onMounted, reactive } from 'vue'
import { nextSeq, newSession, projection } from '../session.js'
import { buildMessages } from '../memory.js'
import { loadActive, setActive, getSession, saveSession, listSessions } from '../store.js'

// Session + fork-window state: the foundational composable. Owns the header
// inputs (endpoint / key / model / system), the reactive `session` computed,
// fork-window detection + isolation, and all persistence + ephemeral resets.
export function useSession() {
  const endpoint = ref((import.meta.env.VITE_ENDPOINT || '').trim() || 'http://localhost:8080/v1')
  const sysInput = ref('')
  const msgInput = ref('')
  const busy = ref(false)
  const activeId = ref(loadActive())
  const selected = ref(new Set())
  const streamText = ref('')
  const keyInput = ref((localStorage.getItem('apiKey') || '').trim())
  const modelInput = ref((localStorage.getItem('model') || 'Tiel-Coder-35B-A3B-UD-IQ3_XXS').trim())

  // --- fork window state ----------------------------------------------------
  const forkMode = ref(false)
  // Bumped by setForkActive(); lets the session computed depend on the active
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
  // Create + add an empty in-window fork session (drives the back/forward stack).
  function createForkSession(system) {
    const s = newSession(null, system)
    forkStore = forkStore || {}
    forkStore[s.id] = s
    forkActiveId = s.id
    saveForkStore()
    return s
  }
  function setForkActive(id) { forkActiveId = id; forkSig.value++ }
  function forkSessionList() { if (!forkStore) return []; return Object.values(forkStore) }
  function forkIndex() { return forkSessionList().findIndex(s => s.id === forkActiveId) }
  function resetEphemeral() { selected.value = new Set(); streamText.value = '' }

  // --- header / key / model inputs ------------------------------------------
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

  const sessions = computed(() => listSessions())
  const session = computed(() => {
    // Read `forkSig` so switching the active fork session (forkActiveId, a plain
    // let that reactivity can't see) forces this computed to re-run. See
    // setForkActive().
    forkSig.value
    if (forkMode.value && forkActiveId && forkStore && forkStore[forkActiveId]) {
      return reactive(forkStore[forkActiveId])
    }
    return reactive(getSession(activeId.value) || newSession())
  })
  const proj = computed(() => projection(session.value.items))

  // item selection helpers (template bindings).
  function sel(seq) { return selected.value.has(seq) }
  function toggle(seq) { selected.value.has(seq) ? selected.value.delete(seq) : selected.value.add(seq) }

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

  // On active-session switch, reset the ephemeral UI state (selected / streamed
  // text / system). The editing-state reset lives in useEditing (same watch).
  watch(activeId, () => {
    selected.value = new Set(); streamText.value = ''; sysInput.value = session.value.system || ''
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

  return {
    endpoint, sysInput, msgInput, busy, activeId, selected, streamText, keyInput, modelInput,
    forkMode, forkSig, sessions, session, proj,
    ensure, onModelInput, onKeyInput, clearKey, clearModel,
    loadForkStore, saveForkStore, createForkSession,
    forkSessionList, forkIndex, setForkActive, resetEphemeral,
    sel, toggle
  }
}
