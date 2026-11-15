import { describe, it, expect, beforeEach, vi } from 'vitest'
import { ref, reactive } from 'vue'
import type { UseForkDeps } from '../composables/useFork'
import { useFork } from '../composables/useFork'

let _s: Record<string, string> = {}
const mem = {
  getItem: (k: string) => k in _s ? _s[k] : null,
  setItem: (k: string, v: unknown) => { _s[k] = String(v) },
  removeItem: (k: string) => { delete _s[k] },
  clear: () => { _s = {} },
}
Object.defineProperty(globalThis, 'localStorage', { value: mem, configurable: true })

const deps = (): UseForkDeps => ({
  session: ref(reactive({ id: 's1', items: [{ seq: 1, role: 'user', content: 'a', hidden: false }], system: 'sys' })),
  forkMode: ref(false),
  selected: ref(new Set<number>()),
  setForkActive: vi.fn(),
  createForkSession: vi.fn(() => ({ id: 'new', items: [], system: '' })),
  forkSessionList: () => [{ id: 'a', parent_id: null, system: '' }, { id: 'b', parent_id: null, system: '' }],
  forkIndex: () => 0,
  resetEphemeral: vi.fn(),
  clearEditing: vi.fn(),
}) as unknown as UseForkDeps

describe('useFork', () => {
  beforeEach(() => { _s = {} })

  it('fork(false) opens a new window and writes a one-time pending payload', () => {
    const open = vi.fn((_url: string) => ({}))
    window.open = open as unknown as typeof window.open
    const d = deps()
    const fk = useFork(d)
    fk.fork(false)
    expect(open).toHaveBeenCalledTimes(1)
    const target = open.mock.calls[0][0]
    expect(target).toContain('#fork=1')
    const pending = JSON.parse(_s['fcp_fork_pending'])
    expect(pending.system).toBe('sys')
    expect(pending.items[0].content).toBe('a')
  })

  it('fork(true) with an empty selection alerts and does not open a window', () => {
    const open = vi.fn((_url: string) => ({}))
    window.open = open as unknown as typeof window.open
    const alertSpy = vi.fn()
    const origAlert = globalThis.alert
    globalThis.alert = alertSpy
    const d = deps()
    d.selected.value = new Set<number>()          // nothing selected
    const fk = useFork(d)
    fk.fork(true)
    expect(alertSpy).toHaveBeenCalledWith('Select items first')
    expect(open).not.toHaveBeenCalled()
    expect(_s['fcp_fork_pending']).toBeUndefined()
    globalThis.alert = origAlert
  })

  it('remove() hides the selected items and clears selection', () => {
    const d = deps()
    d.selected.value = new Set([1])
    const fk = useFork(d)
    fk.remove()
    expect(d.session.value.items[0].hidden).toBe(true)
    expect([...d.selected.value]).toEqual([])
  })

  it('restore() un-hides the selected items', () => {
    const d = deps()
    d.session.value.items[0].hidden = true
    d.selected.value = new Set([1])
    const fk = useFork(d)
    fk.restore()
    expect(d.session.value.items[0].hidden).toBe(false)
  })

  it('switchForkSession() calls setForkActive + resets ephemeral/editing', () => {
    const d = deps()
    const fk = useFork(d)
    fk.switchForkSession('b')
    expect(d.setForkActive).toHaveBeenCalledWith('b')
    expect(d.resetEphemeral).toHaveBeenCalledTimes(1)
    expect(d.clearEditing).toHaveBeenCalledTimes(1)
  })

  it('prevForkSession()/nextForkSession() step cyclically', () => {
    let cur = 0
    const setForkActive = vi.fn((id: string) => { cur = id === 'a' ? 0 : 1 })
    const d = {
      session: ref(reactive({ id: 's1', items: [], system: 'sys' })),
      forkMode: ref(true), selected: ref(new Set<number>()),
      setForkActive, createForkSession: vi.fn(),
      forkSessionList: () => [{ id: 'a', parent_id: null, system: '' }, { id: 'b', parent_id: null, system: '' }],
      forkIndex: () => cur, resetEphemeral: vi.fn(), clearEditing: vi.fn(),
    } as unknown as UseForkDeps
    const fk = useFork(d)
    fk.nextForkSession()             // from index 0 -> 1 ('b')
    expect(d.setForkActive).toHaveBeenCalledWith('b')
    fk.prevForkSession()             // from index 1 -> 0 ('a')
    expect(d.setForkActive).toHaveBeenCalledWith('a')
    fk.prevForkSession()             // wrap: from 0 -> 1 ('b')
    expect(d.setForkActive).toHaveBeenCalledWith('b')
  })

  it('newNow() in fork mode adds an in-window session and switches to it', () => {
    const confirmSpy = vi.fn(() => true)
    const origConfirm = globalThis.confirm
    globalThis.confirm = confirmSpy
    const d = deps()
    d.forkMode.value = true
    const fk = useFork(d)
    fk.newNow()
    expect(d.createForkSession).toHaveBeenCalledWith('')
    expect(d.setForkActive).toHaveBeenCalledWith('new')
    globalThis.confirm = origConfirm
  })

  it('newNow() in fork mode confirms before wiping a session with content', () => {
    const confirmSpy = vi.fn(() => false)
    const origConfirm = globalThis.confirm
    globalThis.confirm = confirmSpy
    const d = deps()
    d.forkMode.value = true
    const fk = useFork(d)
    fk.newNow()
    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(d.createForkSession).not.toHaveBeenCalled()
    globalThis.confirm = origConfirm
  })

  it('newNow() outside fork mode opens a brand-new window', () => {
    const open = vi.fn((_url: string) => ({}))
    window.open = open as unknown as typeof window.open
    const d = deps()
    d.forkMode.value = false
    const fk = useFork(d)
    fk.newNow()
    expect(open).toHaveBeenCalledTimes(1)
    expect(open.mock.calls[0][0]).toContain('#new=1')
  })

  it('clearSession() wipes items; confirms first when there is content', () => {
    const confirmSpy = vi.fn(() => true)
    const origConfirm = globalThis.confirm
    globalThis.confirm = confirmSpy
    const d = deps()
    const fk = useFork(d)
    fk.clearSession()
    expect(d.session.value.items).toEqual([])
    expect(confirmSpy).toHaveBeenCalledTimes(1)
    globalThis.confirm = origConfirm
  })
})
