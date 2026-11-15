import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import type { Msg } from '../memory'
import App from '../App.vue'
import { streamChat } from '../llm'

// Mock the SSE fetch so we never hit a real server and can assert the body.
vi.mock('../llm', () => ({
  streamChat: vi.fn(async (_ep: string, _msgs: Msg[], onDelta: (d: string) => void) => { onDelta('reply') }),
}))
const streamSpy = vi.mocked(streamChat)

// vitest jsdom env doesn't expose a usable global localStorage unless the
// --localstorage-file flag is set; the app reads/writes it at setup time.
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
const btns = (w: TestW) => [...w.findAll('button')].map((b: any) => b.element.textContent.trim())
const clickText = async (w: TestW, text: string) => {
  const b = btns(w).findIndex((t) => t === text)
  // locate the actual node
  const node = [...w.findAll('button')].find((b: any) => b.element.textContent.trim() === text)
  await node.trigger('click')
  await flush()
}

describe('Modify -> edit -> Save sends the edited turn', () => {
  beforeEach(async () => {
    try { localStorage.clear() } catch {}
    streamSpy.mockClear()
  })

  it('posts the edited content through reply() when Save is clicked', async () => {
    const w = mount(App)

    // 1. Send an initial user message (send() -> reply() -> streamChat).
    await w.find('textarea[placeholder*="Message"]').setValue('original message')
    await clickText(w, 'Send')
    await flush()
    expect(streamSpy).toHaveBeenCalledTimes(1)

    // 2. Open Modify on the user turn.
    await clickText(w, 'Modify')
    await flush()

    // 3. Edit the inline draft and Save.
    await w.find('textarea').setValue('edited message')
    await clickText(w, 'Save')
    await flush()

    // The second streamChat call must carry the edited turn as a user message.
    expect(streamSpy).toHaveBeenCalledTimes(2)
    const messages = streamSpy.mock.calls[1][1]
    const lastUser = [...messages].reverse().find((m) => m.role === 'user')
    expect(lastUser!.content).toBe('edited message')
  })
})
