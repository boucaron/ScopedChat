import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import App from '../App.vue'

// Fork window mode is decided by the per-tab URL hash (#fork=1). jsdom lets us
// set window.location.hash before mounting so the app boots as a fork window.
beforeEach(() => {
  try { window.location.hash = '#fork=1' } catch {}
})

const streamSpy = vi.hoisted(() => vi.fn(async (_ep, _msgs, onDelta) => { onDelta('reply') }))
vi.mock('../llm.js', () => ({ streamChat: streamSpy }))

const _store = {}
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
// The message list renders one top-level div per item; textContent holds the
// role + content. We key on the content text to track what the active session shows.
// mount() reformats inline styles (e.g. "border:1px solid #eee" -> "border: 1px
// solid rgb(238, 238, 238)"), so match on the shared substring.
const items = (w) =>
  w.findAll('[style*="border-radius: 6px"]').map((d) => d.element.textContent.trim())
// Match by aria-label, else by exact rendered text (New/Clear/Fork have neither).
const click = async (w, label) => {
  const buttons = [...w.findAll('button')]
  const node = buttons.find((b) => b.element.getAttribute('aria-label') === label)
    || buttons.find((b) => b.element.textContent.trim() === label)
  await node.trigger('click')
  await flush()
}

describe('Fork window session switching (back/forward)', () => {
  beforeEach(async () => {
    try { localStorage.clear() } catch {}
    streamSpy.mockClear()
  })

  it('steps back/forward between sessions it contains', async () => {
    const w = mount(App)

    // Session 0: put a message into the initial fork session.
    await w.find('textarea[placeholder*="Message"]').setValue('session A')
    await click(w, 'Send')
    await flush()
    expect(items(w).join('|')).toContain('session A')

    // New: in fork mode this adds a fresh empty session and switches to it.
    await click(w, 'New')
    await flush()
    expect(items(w).join('|')).not.toContain('session A')

    // Back (back/forward = previous): the initial session is restored.
    await click(w, 'Previous session')
    await flush()
    expect(items(w).join('|')).toContain('session A')

    // Forward: back to the fresh session.
    await click(w, 'Next session')
    await flush()
    expect(items(w).join('|')).not.toContain('session A')
  })

  it('Fork-in-window creates a divergent session and back steps to it', async () => {
    const w = mount(App)

    // Session 1: a source message.
    await w.find('textarea[placeholder*="Message"]').setValue('source message')
    await click(w, 'Send')
    await flush()
    expect(items(w).join('|')).toContain('source message')

    // Fork-in-window: clones the current session into a new one and switches.
    await click(w, 'Fork')
    await flush()
    // Now on the fork (session 2), which still carries the source content.
    expect(items(w).join('|')).toContain('source message')

    // The fork diverges with its own message.
    await w.find('textarea[placeholder*="Message"]').setValue('fork message')
    await click(w, 'Send')
    await flush()
    expect(items(w).join('|')).toContain('fork message')

    // Back: the source session has no 'fork message' -> discriminating check.
    await click(w, 'Previous session')
    await flush()
    expect(items(w).join('|')).not.toContain('fork message')
    expect(items(w).join('|')).toContain('source message')

    // Forward: the fork is restored with its divergent content.
    await click(w, 'Next session')
    await flush()
    expect(items(w).join('|')).toContain('fork message')
  })
})
