import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import type { Msg } from '../memory'
import App from '../App.vue'

// Fork window mode is decided by the per-tab URL hash (#fork=1).
beforeEach(() => { try { window.location.hash = '#fork=1' } catch {} })

vi.mock('../llm', () => ({
  streamChat: vi.fn(async (_ep: string, _msgs: Msg[], onDelta: (d: string) => void) => { onDelta('reply') }),
}))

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

const flush = async () => { await Promise.resolve(); await Promise.resolve() }
interface TestW {
  find(sel: string): any
  findAll(sel: string): any[]
}
const items = (w: TestW) => w.findAll('[style*="border-radius: 6px"]').map((d: any) => d.element.textContent.trim())
const clickText = async (w: TestW, text: string) => {
  const node = [...w.findAll('button')].find((b: any) => b.element.textContent.trim() === text)
  await node.trigger('click'); await flush()
}

describe('New in a fork window asks for confirmation when there is content', () => {
  let confirm0 = window.confirm as () => boolean
  beforeEach(() => { try { localStorage.clear() } catch {} })
  beforeEach(() => { confirm0 = window.confirm; window.confirm = vi.fn(() => true) })
  afterEach(() => { window.confirm = confirm0 })

  it('does NOT switch when the user declines', async () => {
    const w = mount(App)
    await w.find('textarea[placeholder*="Message"]').setValue('hello')
    await clickText(w, 'Send'); await flush()
    expect(items(w).join('|')).toContain('hello')

    window.confirm = vi.fn(() => false)
    await clickText(w, 'New')
    await flush()
    expect(window.confirm).toHaveBeenCalled()
    // Unchanged: still showing the current session.
    expect(items(w).join('|')).toContain('hello')
  })

  it('switches to a fresh empty session when the user confirms', async () => {
    const w = mount(App)
    await w.find('textarea[placeholder*="Message"]').setValue('hello')
    await clickText(w, 'Send'); await flush()
    expect(items(w).join('|')).toContain('hello')

    window.confirm = vi.fn(() => true)
    await clickText(w, 'New')
    await flush()
    // Switched away to the empty session...
    expect(items(w).join('|')).not.toContain('hello')
    // ...and the current one is kept in the fork store (back/forward).
    const store = JSON.parse(localStorage.getItem('fcp_fork_store') as string) as Record<string, { items: Array<{ content: string }> }>
    const kept = Object.values(store).some((s) => s.items.some((it) => it.content === 'hello'))
    expect(kept).toBe(true)
  })
})
