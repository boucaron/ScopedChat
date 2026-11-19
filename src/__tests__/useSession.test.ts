import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import type { MsgRole, ReplyState, Session } from '../types'
import { useSession } from '../composables/useSession'
import { newSession } from '../session'
import { saveSession, setActive } from '../store'

let _s: Record<string, string> = {}
const mem = {
  getItem: (k: string) => k in _s ? _s[k] : null,
  setItem: (k: string, v: unknown) => { _s[k] = String(v) },
  removeItem: (k: string) => { delete _s[k] },
  clear: () => { _s = {} },
}
Object.defineProperty(globalThis, 'localStorage', { value: mem, configurable: true })

const flush = async () => { await Promise.resolve(); await Promise.resolve() }

interface SessionVm {
  session: { system: string; items: SessionItem[] }
  getEndpoint(): string
  setEndpoint(v: string): void
  forkMode: boolean
  forkSig: number
  sel(seq: number): boolean
  toggle(seq: number): void
  createForkSession(system: string): Session
  setForkActive(id: string): void
  resetEphemeral(): void
}
type SessionItem = { seq: number; role: MsgRole; content: string; hidden: boolean; state?: ReplyState }

// Mount useSession in a real component so onMounted/watch/computed run.
function mountSession(): SessionVm {
  const C = defineComponent({
    setup() {
      const s = useSession()
      return {
        ...s,
        get session() { return s.session.value },       // unwrap the computed
        getEndpoint: () => s.endpoint.value,            // read the ref
        setEndpoint: (v: string) => { s.endpoint.value = v }, // write the ref
        get forkSig() { return s.forkSig.value },       // unwrap the ref
        items: () => s.session.value.items,
      }
    },
    template: '<div/>',
  })
  return mount(C).vm as unknown as SessionVm
}

describe('useSession', () => {
  beforeEach(() => { _s = {} })

  it('booted without a fork hash loads the active session from the store', async () => {
    const s = newSession(null, 'sys'); saveSession(s)
    const w = mountSession(); await flush()
    expect(w.session.system).toBe('sys')
  })

  it('booted as a fork window (#fork=1) uses a fresh empty session', async () => {
    try { window.location.hash = '#fork=1' } catch {}
    const w = mountSession(); await flush()
    expect(w.forkMode).toBe(true)
    expect(w.session.items).toEqual([])
  })

  it('sel() and toggle() select then clear an item', async () => {
    const s = newSession(null, ''); s.items = [{ seq: 1, role: 'user', content: 'a', hidden: false }]
    saveSession(s); setActive(s.id)
    const w = mountSession(); await flush()
    expect(w.sel(1)).toBe(false)
    w.toggle(1)
    expect(w.sel(1)).toBe(true)
    w.toggle(1)
    expect(w.sel(1)).toBe(false)
  })

  it('createForkSession() creates + tracks an in-window fork session', async () => {
    const w = mountSession(); await flush()
    const created = w.createForkSession('forksys')
    expect(created.id).toBeTruthy()
    expect(created.system).toBe('forksys')
    // persisted in the isolated fork store
    const store = JSON.parse(_s['fcp_fork_store'])
    expect(store[created.id].system).toBe('forksys')
  })

  it('setForkActive() bumps forkSig so the session computed re-runs', async () => {
    const w = mountSession(); await flush()
    const before = w.forkSig
    w.setForkActive('s_any')
    expect(w.forkSig).toBe(before + 1)
  })

  it('endpoint defaults to localhost when nothing is persisted', async () => {
    const w = mountSession(); await flush()
    expect(w.getEndpoint()).toBe('http://localhost:8080/v1')
  })

  it('persists the endpoint on change and reloads it on next boot', async () => {
    const w = mountSession(); await flush()
    w.setEndpoint('http://host:9090/v1')
    // Vue watchers flush on the next microtask; wait for the persist side-effect.
    await flush()
    expect(_s['fcp_endpoint']).toBe('http://host:9090/v1')
    // A fresh mount (simulating a reload) reads the persisted value back in.
    const w2 = mountSession(); await flush()
    expect(w2.getEndpoint()).toBe('http://host:9090/v1')
  })

  it('endpoint trims whitespace and never stays empty (falls back to default)', async () => {
    const w = mountSession(); await flush()
    w.setEndpoint('   http://host:9091/v1   ')
    await flush()
    expect(w.getEndpoint()).toBe('http://host:9091/v1')
    expect(_s['fcp_endpoint']).toBe('http://host:9091/v1')
    // Clearing it (spaces -> empty) refills + persists the default.
    w.setEndpoint('   ')
    await flush()
    expect(w.getEndpoint()).toBe('http://localhost:8080/v1')
    expect(_s['fcp_endpoint']).toBe('http://localhost:8080/v1')
  })

  it('resetEphemeral() clears selected + streamed text', async () => {
    const w = mountSession(); await flush()
    w.toggle(1)
    expect(w.sel(1)).toBe(true)
    w.resetEphemeral()
    expect(w.sel(1)).toBe(false)
  })
})
