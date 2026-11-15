import { describe, it, expect, beforeEach } from 'vitest'
import { saveSession, listSessions, loadActive, setActive, getSession, importAll } from '../store'
import type { Session } from '../types'

// This jsdom env does not expose localStorage; mirror the manual shim the other
// tests use so store's getItem/setItem/removeItem/clear work.
let _store: Record<string, string> = {}
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => k in _store ? _store[k] : null,
    setItem: (k: string, v: unknown) => { _store[k] = String(v) },
    removeItem: (k: string) => { delete _store[k] },
    clear: () => { _store = {} },
  }, configurable: true,
})

const s1 = (): Session => ({ id: 's1', parent_id: null, system: 'sys', items: [] })
const s2 = (): Session => ({ id: 's2', parent_id: 's1', system: '', items: [] })

beforeEach(() => { localStorage.clear() })

describe('store', () => {
  it('saveSession persists and auto-activates the first saved session', () => {
    saveSession(s1())
    expect(listSessions()).toHaveLength(1)
    expect(loadActive()).toBe('s1')
  })

  it('saveSession does not change the active id once set', () => {
    saveSession(s1()); setActive('s1')
    saveSession(s2())
    expect(loadActive()).toBe('s1')
    expect(listSessions().map((s) => s.id).sort()).toEqual(['s1', 's2'])
  })

  it('getSession returns undefined for a missing/empty id', () => {
    saveSession(s1())
    expect(getSession('nope')).toBeUndefined()
    expect(getSession(null)).toBeUndefined()
  })

  it('importAll loads sessions and activates the first id', () => {
    importAll(JSON.stringify({ sessions: { a: s1(), b: s2() } }))
    expect(listSessions().map((s) => s.id).sort()).toEqual(['s1', 's2'])
    expect(loadActive()).toBe('a')
  })

  it('importAll with no sessions key is a no-op', () => {
    saveSession(s1())
    importAll(JSON.stringify({}))
    expect(listSessions()).toHaveLength(1)
    expect(loadActive()).toBe('s1')
  })
})
