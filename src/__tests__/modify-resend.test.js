import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import App from '../App.vue'

// Delayed reply that honours the AbortSignal, so we can reproduce the real
// browser case where a second edit/save happens while the first reply is still
// loading (busy). Without reply()'s AbortController supersede, sendAll()'s old
// `busy` guard would silently skip the second edit and it would never resend.
vi.mock('../llm.js', () => ({
  streamChat: vi.fn((_ep, _msgs, onDelta, _key, _extra, signal) =>
    new Promise((resolve, reject) => {
      const t = setTimeout(() => { onDelta('reply'); resolve() }, 30)
      if (signal) signal.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')) })
    }))
}))
import { streamChat } from '../llm.js'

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

const delay = (ms) => new Promise((r) => setTimeout(r, ms))
const findBtn = (w, t) => [...w.findAll('button')].find((b) => b.element.textContent.trim() === t)
const userTurns = (calls) => calls[calls.length - 1][1]
const lastUserContent = (calls) => [...userTurns(calls)].reverse().find((m) => m.role === 'user').content
const modifyButtons = (w) => [...w.findAll('button')].filter((b) => b.element.textContent.trim() === 'Modify')

describe('Modify -> edit -> Save', () => {
  beforeEach(() => { _store = {}; streamChat.mockClear() })

  it('resends the edited turn (single modify)', async () => {
    const w = mount(App)
    await w.find('textarea[placeholder*="Message"]').setValue('original')
    await findBtn(w, 'Send').trigger('click')
    await delay(50)
    expect(streamChat.mock.calls.length).toBe(1)

    const mb = modifyButtons(w)[0]
    expect(!!mb).toBe(true)
    await mb.trigger('click')
    await delay(5)
    await w.find('textarea').setValue('edited message')
    await findBtn(w, 'Save').trigger('click')
    await delay(50)

    // 2nd streamChat call carries the edited user turn
    expect(streamChat.mock.calls.length).toBe(2)
    expect(lastUserContent(streamChat.mock.calls)).toBe('edited message')
  })

  it('second modify resends the LATEST edit when a reply is still in-flight', async () => {
    const w = mount(App)
    const U = w.find('textarea[placeholder*="Message"]')
    await U.setValue('A'); await findBtn(w, 'Send').trigger('click'); await delay(60)
    await U.setValue('B'); await findBtn(w, 'Send').trigger('click'); await delay(60)
    expect(streamChat.mock.calls.length).toBe(2)

    // 1st edit -> B1, reply starts and stays in-flight (30ms)
    await modifyButtons(w)[1].trigger('click'); await delay(5)
    await w.find('textarea').setValue('B1'); await findBtn(w, 'Save').trigger('click')
    await delay(5)

    // 2nd edit of the SAME item -> B2 must supersede and resend
    await modifyButtons(w)[1].trigger('click'); await delay(5)
    await w.find('textarea').setValue('B2'); await findBtn(w, 'Save').trigger('click')
    await delay(90)

    const calls = streamChat.mock.calls
    expect(calls.length).toBe(4)
    // latest edit wins
    expect(lastUserContent(calls)).toBe('B2')
    // no orphan empty assistant slot left behind by the aborted reply
    const emptyAssistant = w.vm.session.items.filter((i) => i.role === 'assistant' && !i.content)
    expect(emptyAssistant.length).toBe(0)
  })
})
