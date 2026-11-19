import { ref, computed, watch, onMounted, reactive } from 'vue'
import { newSession } from '../session'
import { loadActive, setActive, getSession, saveSession } from '../store'
import type { Ref, ComputedRef } from 'vue'
import type { Session, SessionItem } from '../types'

// Session + fork-window state: the foundational composable. Owns the header
// inputs, the reactive `session` computed, fork detection + isolation, and
// persistence + ephemeral resets.
export interface UseSessionReturn {
  endpoint: Ref<string>
  sysInput: Ref<string>
  msgInput: Ref<string>
  busy: Ref<boolean>
  activeId: Ref<string | null>
  selected: Ref<Set<number>>
  keyInput: Ref<string>
  modelInput: Ref<string>
  forkMode: Ref<boolean>
  forkSig: Ref<number>
  session: ComputedRef<Session>
  ensure(): void
  onModelInput(e: Event): void
  onKeyInput(e: Event): void
  clearKey(): void
  clearModel(): void
  loadForkStore(): void
  saveForkStore(): void
  createForkSession(system: string): Session
  forkSessionList(): Session[]
  forkIndex(): number
  setForkActive(id: string): void
  resetEphemeral(): void
  sel(seq: number): boolean
  toggle(seq: number): void
}

export function useSession(): UseSessionReturn {
  // VITE_ENDPOINT is only defined at build time (Vite); at runtime in tests it
  // is undefined, so the fallback default is used. import.meta.env is untyped
  // here (vite/client types not included in tsconfig), hence the cast.
  // Portable endpoint: persisted so the built app can point at whatever llama.cpp
  // you have. Precedence: VITE_ENDPOINT (build-time default) > your last-used
  // endpoint > the localhost default. This keeps build-time config meaningful
  // while remembering the user's connection across runs.
  const ENDPOINT_KEY = 'fcp_endpoint'
  const DEFAULT_ENDPOINT = 'http://localhost:8080/v1'
  const envEndpoint = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_ENDPOINT || '').trim()
  const persistedEndpoint = (localStorage.getItem(ENDPOINT_KEY) || '').trim()
  const endpoint = ref(envEndpoint || persistedEndpoint || DEFAULT_ENDPOINT)
  // Persist the endpoint whenever it changes. Trims it, and refills the default
  // when cleared, so the app always has a usable, whitespace-free connection.
  watch(endpoint, (v) => {
    const trimmed = (v || '').trim()
    const next = trimmed || DEFAULT_ENDPOINT
    if (next !== (v || '')) endpoint.value = next   // normalize whitespace / refill default
    localStorage.setItem(ENDPOINT_KEY, endpoint.value)
  })
  const sysInput = ref('')
  const msgInput = ref('')
  const busy = ref(false)
  const activeId = ref(loadActive())
  const selected = ref(new Set<number>())
  const keyInput = ref((localStorage.getItem('apiKey') || '').trim())
  const modelInput = ref((localStorage.getItem('model') || 'Tiel-Coder-35B-A3B-UD-IQ3_XXS').trim())

  // --- fork window state ----------------------------------------------------
  const forkMode = ref(false)
  // Bumped by setForkActive(); lets the session computed react to forkActiveId,
  // a plain (non-reactive) let.
  const forkSig = ref(0)
  // Isolated per-window session store (separate localStorage namespace), so a
  // window keeps its OWN sessions and never touches the parent's shared store.
  let forkStore: Record<string, Session> | null = null        // { id: sessionObj }
  let forkActiveId: string | null = null     // active session id within THIS window
  const FORK_STORE_KEY = 'fcp_fork_store'
  const FORK_ACTIVE_KEY = 'fcp_fork_active'

  function loadForkStore() {
    try { const raw = localStorage.getItem(FORK_STORE_KEY); if (raw) { forkStore = JSON.parse(raw) as Record<string, Session>; forkActiveId = localStorage.getItem(FORK_ACTIVE_KEY) } } catch {}
  }
  function saveForkStore() {
    try { localStorage.setItem(FORK_STORE_KEY, JSON.stringify(forkStore)); localStorage.setItem(FORK_ACTIVE_KEY, String(forkActiveId)) } catch {}
  }
  // Create + add an empty in-window fork session (drives the back/forward stack).
  function createForkSession(system: string): Session {
    const s = newSession(null, system)
    forkStore = forkStore || {}
    forkStore[s.id] = s
    forkActiveId = s.id
    saveForkStore()
    return s
  }
  function setForkActive(id: string) { forkActiveId = id; forkSig.value++ }
  function forkSessionList(): Session[] { if (!forkStore) return []; return Object.values(forkStore) }
  function forkIndex(): number { return forkSessionList().findIndex(s => s.id === forkActiveId) }
  function resetEphemeral() { selected.value = new Set<number>() }

  // --- header / key / model inputs ------------------------------------------
  function onModelInput(e: Event) {
    const v = (e.target as HTMLInputElement).value
    modelInput.value = v
    if (v) localStorage.setItem('model', v)
    else localStorage.removeItem('model')
  }
  function onKeyInput(e: Event) {
    const v = (e.target as HTMLInputElement).value
    keyInput.value = v
    if (v) localStorage.setItem('apiKey', v)
    else localStorage.removeItem('apiKey')
  }
  // Clear a stored value only if it's already filled in (guard against wiping the default).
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

  const session = computed<Session>(() => {
    // Read `forkSig` so switching the active fork session re-runs this computed.
    forkSig.value
    if (forkMode.value && forkActiveId && forkStore && forkStore[forkActiveId]) {
      return reactive(forkStore[forkActiveId])
    }
    return reactive(getSession(activeId.value) || newSession())
  })
  // item selection helpers (template bindings).
  function sel(seq: number) { return selected.value.has(seq) }
  function toggle(seq: number) { selected.value.has(seq) ? selected.value.delete(seq) : selected.value.add(seq) }

  function ensure() {
    if (!getSession(activeId.value)) { const s = newSession(null, sysInput.value); saveSession(s); setActive(s.id); activeId.value = s.id }
    sysInput.value = session.value.system || ''
  }
  onMounted(() => {
    loadForkStore()

    if (location.hash.includes('fork=1')) {
      // Child reads a one-time cross-tab payload (localStorage, not sessionStorage,
      // which isn't reliably handed to a window.open popup). PENDING wins over the
      // persisted store: a pending payload is a NEW fork (shadow the store); only a
      // refresh (no pending) rehydrates the stored session.
      const pending = localStorage.getItem('fcp_fork_pending')
      let s: Session | null = null
      if (pending) {
        try {
          const d = JSON.parse(pending)
          s = newSession(null, d.system || ''); s.items = (d.items || []) as SessionItem[]
        } catch {}
        localStorage.removeItem('fcp_fork_pending')   // one-time, consumed on mount
      }
      if (s) {
        forkStore = { [s.id]: s }; forkActiveId = s.id
      } else if (forkStore && forkActiveId && forkStore[forkActiveId]) {
        activeId.value = forkActiveId            // refresh: rehydrate persisted
      } else {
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

  // On active-session switch, reset ephemeral UI state (editing reset lives in
  // useEditing, same watch).
  watch(activeId, () => {
    selected.value = new Set<number>(); sysInput.value = session.value.system || ''
  })
  watch(() => session.value.system, v => sysInput.value = v || '')
  watch(sysInput, v => { session.value.system = v })
  watch(session, s => {
    if (!s) return
    // Keep this window's sessions isolated from the parent's store.
    if (forkMode.value) {
      forkStore = forkStore || {}
      forkStore[s.id] = s
      saveForkStore()
    } else {
      saveSession(s)
    }
  }, { deep: true })

  return {
    endpoint, sysInput, msgInput, busy, activeId, selected, keyInput, modelInput,
    forkMode, forkSig, session,
    ensure, onModelInput, onKeyInput, clearKey, clearModel,
    loadForkStore, saveForkStore, createForkSession,
    forkSessionList, forkIndex, setForkActive, resetEphemeral,
    sel, toggle
  }
}
