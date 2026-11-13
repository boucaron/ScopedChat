import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { useSession } from '../composables/useSession'
import { newSession } from '../session.js'
import { saveSession, setActive } from '../store.js'

let _s = {}
const mem = {
  getItem: (k) => k in _s ? _s[k] : null,
  setItem: (k, v) => { _s[k] = String(v) },
  removeItem: (k) => { delete _s[k] },
  clear: () => { _s = {} },
}
Object.defineProperty(globalThis, 'localStorage', { value: mem, configurable: true })

const flush = async () => { await Promise.resolve(); await Promise.resolve() }

// Mount useSession in a real component so onMounted/watch/computed run.
function mountSession() {
  const C = defineComponent({
    setup() {
      const s = useSession()
      return {
        ...s,
        get session() { return s.session.value },       // unwrap the computed
        get forkSig() { return s.forkSig.value },        // unwrap the ref
        items: () => s.session.value.items,
      }
    },
    template: '<div/>',
  })
  return mount(C)
}

describe('useSession', () => {
  beforeEach(() => { _s = {} })

  it('booted without a fork hash loads the active session from the store', async () => {
    const s = newSession(null, 'sys'); saveSession(s)
    const w = mountSession(); await flush()
    expect(w.vm.session.system).toBe('sys')
  })

  it('booted as a fork window (#fork=1) uses a fresh empty session', async () => {
    try { window.location.hash = '#fork=1' } catch {}
    const w = mountSession(); await flush()
    expect(w.vm.forkMode).toBe(true)
    expect(w.vm.session.items).toEqual([])
  })

  it('sel() and toggle() select then clear an item', async () => {
    const s = newSession(null, ''); s.items = [{ seq: 1, role: 'user', content: 'a', hidden: false }]
    saveSession(s); setActive(s.id)
    const w = mountSession(); await flush()
    expect(w.vm.sel(1)).toBe(false)
    w.vm.toggle(1)
    expect(w.vm.sel(1)).toBe(true)
    w.vm.toggle(1)
    expect(w.vm.sel(1)).toBe(false)
  })

  it('createForkSession() creates + tracks an in-window fork session', async () => {
    const w = mountSession(); await flush()
    const created = w.vm.createForkSession('forksys')
    expect(created.id).toBeTruthy()
    expect(created.system).toBe('forksys')
    // persisted in the isolated fork store
    const store = JSON.parse(_s['fcp_fork_store'])
    expect(store[created.id].system).toBe('forksys')
  })

  it('setForkActive() bumps forkSig so the session computed re-runs', async () => {
    const w = mountSession(); await flush()
    const before = w.vm.forkSig
    w.vm.setForkActive('s_any')
    expect(w.vm.forkSig).toBe(before + 1)
  })

  it('resetEphemeral() clears selected + streamed text', async () => {
    const w = mountSession(); await flush()
    w.vm.toggle(1)
    expect(w.vm.sel(1)).toBe(true)
    w.vm.resetEphemeral()
    expect(w.vm.sel(1)).toBe(false)
  })
})
