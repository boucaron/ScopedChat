import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { Msg } from '../memory'
import type { MsgRole, ReplyState, RequestExtra } from '../types'
import App from '../App.vue'

// Controllable SSE mock. `respond` returns a plan per call; the first reply is
// slow so it is still in-flight when the second (from Modify -> Save) aborts it.
type RespondFn = (
  msgs: Msg[],
  onDelta: (d: string) => void,
  signal: AbortSignal | undefined,
  resolve: () => void,
  reject: (e: unknown) => void
) => { text: string | string[]; delayMs: number }
let respond: RespondFn

vi.mock('../llm', () => ({
  streamChat: vi.fn((ep: string, msgs: Msg[], onDelta: (d: string) => void, key: string, extra: RequestExtra, signal: AbortSignal | undefined) =>
    new Promise<void>((resolve, reject) => {
      const plan = respond(msgs, onDelta, signal, resolve, reject)
      const t = setTimeout(() => { for (const d of plan.text || []) onDelta(d); resolve() }, plan.delayMs || 0)
      if (signal) signal.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')) })
    }))
}))
import { streamChat } from '../llm'
const streamSpy = vi.mocked(streamChat)

let _store: Record<string, string> = {}
const mem = {
  getItem: (k: string) => k in _store ? _store[k] : null,
  setItem: (k: string, v: unknown) => { _store[k] = String(v) },
  removeItem: (k: string) => { delete _store[k] },
  clear: () => { _store = {} },
}
Object.defineProperty(globalThis, 'localStorage', { value: mem, configurable: true })

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))
interface TestW {
  find(sel: string): any
  findAll(sel: string): any[]
  vm: unknown
}
const findBtn = (w: TestW, t: string) => [...w.findAll('button')].find((b: any) => b.element.textContent.trim() === t)
const modifyButtons = (w: TestW) => [...w.findAll('button')].filter((b: any) => b.element.textContent.trim() === 'Modify')
interface AppVm {
  activeId: string | null
  session: { items: Array<{ role: MsgRole; content: string; hidden: boolean; state?: ReplyState }> }
}
const dump = (w: TestW) => (w.vm as unknown as AppVm).session.items.map((i) => `${i.role}:"${i.content}"`)
const emptyAssistants = (w: TestW) =>
  (w.vm as unknown as AppVm).session.items.filter((i) => i.role === 'assistant' && !i.content).length

describe('Modify while a reply is in-flight (stale reply must not stack)', () => {
  beforeEach(() => { _store = {}; streamSpy.mockClear() })

  it('aborts the in-flight reply from its OWN session; branch stays clean', async () => {
    // First reply slow (still streaming) when the second reply aborts it.
    respond = () => ({ text: 'ANS', delayMs: 200 })
    const w = mount(App)
    await w.find('textarea[placeholder*="Message"]').setValue('hello')
    await findBtn(w, 'Send').trigger('click')
    await delay(40) // first reply still in-flight

    await modifyButtons(w)[0].trigger('click') // branch into a new session + edit mode
    await delay(5)
    await w.find('textarea').setValue('hello v2')
    await findBtn(w, 'Save').trigger('click')  // second reply starts, aborts first

    await delay(400) // let both replies settle

    // Exactly two streamChat calls: the aborted first + the completing second.
    expect(streamSpy.mock.calls.length).toBe(2)
    // Active session: the hidden original edited user turn (removed from context,
    // kept for Restore) comes first, then the fresh edited user turn, then its
    // fresh reply. The original reply was dropped as the aborted reply's orphan
    // slot.
    expect(dump(w)).toEqual(['user:"hello"', 'user:"hello v2"', 'assistant:"ANS"'])
    // No orphan empty assistant slot left behind in the branch.
    expect(emptyAssistants(w)).toBe(0)
    // The active id is the newly-created branch session.
    expect((w.vm as unknown as AppVm).activeId).toBeTruthy()
  })

  it('empty server reply on the resend becomes "(empty response)" with no leftover slot', async () => {
    let secondCall = false
    respond = (msgs) => {
      if (msgs.length === 1 && !secondCall) { secondCall = true; return { text: ['I answer #1'], delayMs: 10 } }
      return { text: [], delayMs: 10 } // modified reply returns empty content
    }
    const w = mount(App)
    await w.find('textarea[placeholder*="Message"]').setValue('hello')
    await findBtn(w, 'Send').trigger('click')
    await delay(60) // first reply already completed

    await modifyButtons(w)[0].trigger('click')
    await delay(5)
    await w.find('textarea').setValue('hello v2')
    await findBtn(w, 'Save').trigger('click')
    await delay(120)

    // The resend settled into exactly one visible assistant reply (the empty one
    // is filled with the placeholder, never left empty). The edited turn was
    // removed from context (hidden, restorable), so the original items now sit
    // before the fresh edited turn + reply in the raw item order.
    expect(emptyAssistants(w)).toBe(0)
    expect(dump(w)).toEqual(['user:"hello"', 'assistant:"I answer #1"', 'user:"hello v2"', 'assistant:"(empty response)"'])
  })
})
