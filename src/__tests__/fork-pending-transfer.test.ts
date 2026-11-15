import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { Msg } from '../memory'
import type { MsgRole, ReplyState } from '../types'
import App from '../App.vue'

// The fork window reads the one-time payload the parent writes to a shared
// (same-origin) localStorage. The shared fork store must NOT shadow a brand-new
// fork payload — after any prior fork window (or a refresh) the store is already
// populated, and the old branch returned that stale session instead of the new
// fork's content, so new fork windows came up empty of forked items.
const streamSpy = vi.hoisted(() => vi.fn(async (_ep: string, _msgs: Msg[], onDelta: (d: string) => void) => { onDelta('reply') }))
vi.mock('../llm', () => ({ streamChat: streamSpy }))

interface AppVm {
  activeId: string | null
}
interface TestW {
  find(sel: string): any
  findAll(sel: string): any[]
}

let _store: Record<string, string> = {}
const mem = {
  getItem: (k: string) => k in _store ? _store[k] : null,
  setItem: (k: string, v: unknown) => { _store[k] = String(v) },
  removeItem: (k: string) => { delete _store[k] },
  clear: () => { _store = {} },
  key: (i: number) => Object.keys(_store)[i] || null,
  length: 0,
}
Object.defineProperty(globalThis, 'localStorage', { value: mem, configurable: true })

const itemsList = (w: TestW) => w.findAll('[style*="border-radius: 6px"]').map((d: any) => d.element.textContent.trim())
const mountForkWindow = async (hash: string) => {
  try { window.location.hash = hash } catch {}
  const w = mount(App)
  await Promise.resolve(); await Promise.resolve()
  return w
}

describe('Fork payload transfer (shared fork store must not shadow a new fork)', () => {
  beforeEach(() => { _store = {} })

  it('fork child takes the fresh pending payload even when the store is populated', async () => {
    // A prior fork window already persisted a session to the shared store.
    localStorage.setItem('fcp_fork_store', JSON.stringify({
      s_prior: { id: 's_prior', parent_id: null, system: '', items: [{ seq: 1, role: 'user', content: 'STALE', hidden: false }] },
    }))
    localStorage.setItem('fcp_fork_active', 's_prior')
    // Parent writes a brand-new fork payload.
    localStorage.setItem('fcp_fork_pending', JSON.stringify({ system: '', items: [
      { seq: 1, role: 'user', content: 'FRESH', hidden: false },
      { seq: 2, role: 'assistant', content: 'reply', hidden: false },
    ] }))

    const w = await mountForkWindow('#fork=1')
    // Fresh forked content is shown, not the stale persisted session.
    expect(itemsList(w).join('|')).toContain('userFRESH')
    expect(itemsList(w).join('|')).not.toContain('STALE')
  })

  it('a refresh (no pending, populated store) rehydrates the stored fork session', async () => {
    localStorage.setItem('fcp_fork_store', JSON.stringify({
      s_ref: { id: 's_ref', parent_id: null, system: '', items: [{ seq: 1, role: 'user', content: 'REFRESHED', hidden: false }] },
    }))
    localStorage.setItem('fcp_fork_active', 's_ref')
    // No pending -> the one-time payload was already consumed (this is a refresh).

    const w = await mountForkWindow('#fork=1')
    // The persisted fork session survives the refresh.
    expect(itemsList(w).join('|')).toContain('userREFRESHED')
    expect((w.vm as unknown as AppVm).activeId).toBe('s_ref')
  })
})
