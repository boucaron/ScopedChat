import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import App from '../App.vue'

// Fork copies the whole session: hidden (removed-from-context, still
// restorable) turns are carried along with the visible ones, so a fork never
// silently drops history.
vi.mock('../llm.js', () => ({
  streamChat: vi.fn(async (_ep, _msgs, onDelta) => { onDelta('reply') }),
}))

let _store = {}
const mem = {
  getItem: (k) => k in _store ? _store[k] : null,
  setItem: (k, v) => { _store[k] = String(v) },
  removeItem: (k) => { delete _store[k] },
  clear: () => { _store = {} },
  key: (i) => Object.keys(_store)[i] || null,
  length: 0,
}
Object.defineProperty(globalThis, 'localStorage', { value: mem, configurable: true })

const flush = async () => { await Promise.resolve(); await Promise.resolve() }
const clickText = async (w, text) => {
  const node = [...w.findAll('button')].find((b) => b.element.textContent.trim() === text)
  await node.trigger('click'); await flush()
}

describe('fork carries the whole session', () => {
  beforeEach(() => { try { localStorage.clear() } catch {} })

  it('includes hidden (removed-from-context) turns alongside visible ones', async () => {
    const w = mount(App)

    // Two real turns.
    await w.find('textarea[placeholder*="Message"]').setValue('A')
    await clickText(w, 'Send'); await flush()
    await w.find('textarea[placeholder*="Message"]').setValue('B')
    await clickText(w, 'Send'); await flush()

    // Modify turn A -> edit to 'A-edited'. This HIDES A and B (and their replies)
    // from context and appends the fresh 'A-edited' turn.
    await clickText(w, 'Modify')
    await w.find('textarea').setValue('A-edited')
    await clickText(w, 'Save'); await flush()

    // Fork -> the one-time payload must carry BOTH the hidden turns and the
    // visible one.
    await clickText(w, 'Fork')
    const pending = JSON.parse(localStorage.getItem('fcp_fork_pending'))
    const contents = pending.items.map((x) => x.content)

    // The visible edited turn...
    expect(contents).toContain('A-edited')
    // ...plus the turns that were removed from context (still restorable).
    expect(contents).toContain('A')
    expect(contents).toContain('B')
    // The hidden turns keep their hidden flag in the copy.
    const hiddenCopy = pending.items.find((x) => x.content === 'A')
    expect(hiddenCopy.hidden).toBe(true)
  })
})
