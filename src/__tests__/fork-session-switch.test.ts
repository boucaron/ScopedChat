import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import type { Msg } from '../memory'
import App from '../App.vue'

// Fork window mode is decided by the per-tab URL hash (#fork=1). jsdom lets us
// set window.location.hash before mounting so the app boots as a fork window.
beforeEach(() => {
  try { window.location.hash = '#fork=1' } catch {}
})

vi.mock('../llm', () => ({
  streamChat: vi.fn(async (_ep: string, _msgs: Msg[], onDelta: (d: string) => void) => { onDelta('reply') }),
}))
import { streamChat } from '../llm'
const streamSpy = vi.mocked(streamChat)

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
// The message list renders one top-level div per item; textContent holds the
// role + content. We key on the content text to track what the active session shows.
// mount() reformats inline styles (e.g. "border:1px solid #eee" -> "border: 1px
// solid rgb(238, 238, 238)"), so match on the shared substring.
const items = (w: TestW) =>
  w.findAll('[style*="border-radius: 6px"]').map((d: any) => d.element.textContent.trim())
interface TestW {
  find(sel: string): any
  findAll(sel: string): any[]
}
// Match by aria-label, else by exact rendered text (New/Clear/Fork have neither).
const click = async (w: TestW, label: string) => {
  const buttons = [...w.findAll('button')]
  const node = buttons.find((b: any) => b.element.getAttribute('aria-label') === label)
    || buttons.find((b: any) => b.element.textContent.trim() === label)
  await node.trigger('click')
  await flush()
}

// New() in fork mode now asks for confirmation when the session has content;
// jsdom's default window.confirm returns false, so the back/forward tests stub it.
const confirmOrig = window.confirm

describe('Fork window session switching (back/forward)', () => {
  beforeEach(async () => {
    try { localStorage.clear() } catch {}
    streamSpy.mockClear()
    window.confirm = () => true
  })
  afterEach(() => { window.confirm = confirmOrig })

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

  it('Fork in a fork window reforks into a NEW window instead of diverging in-window', async () => {
    const w = mount(App)

    // A source message in the current (fork-window) session.
    await w.find('textarea[placeholder*="Message"]').setValue('source message')
    await click(w, 'Send')
    await flush()
    expect(items(w).join('|')).toContain('source message')

    // Refork opens a new window; the current (fork-window) session is left untouched.
    await click(w, 'Fork')
    await flush()
    expect(items(w).join('|')).toContain('source message')
    // ...and a fresh one-time payload was written for the (new) window to consume.
    const pending = JSON.parse(localStorage.getItem('fcp_fork_pending') as string) as { items: Array<{ content: string }> }
    expect(pending.items.map((x) => x.content)).toContain('source message')
  })
})
