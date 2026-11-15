import { describe, it, expect, beforeEach, vi } from 'vitest'
import { ref, computed, reactive, type Ref } from 'vue'
import type { UseSendDeps } from '../composables/useSend'
import { useSend } from '../composables/useSend'
import { buildMessages, type Msg } from '../memory'
import type { RequestExtra, Session } from '../types'

// Controllable SSE mock: `respond` returns a plan per call.
type RespondFn = (
  msgs: Msg[],
  onDelta: (d: string) => void,
  signal: AbortSignal | undefined,
  resolve: () => void,
  reject: (e: unknown) => void
) => { text: string[]; delayMs: number }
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

// Build a minimal dependency bundle (what useSession/useRequestSettings provide),
// cast to UseSendDeps since the hand-built object omits `parent_id` etc.
const mkDeps = () => {
  const session = ref(reactive({ id: 's1', items: [], system: 'sys' })) as unknown as Ref<Session>
  return {
    session,
    // Mirror App.vue: the request body is built by the shared buildMessages.
    payload: computed(() => ({ messages: buildMessages(session.value), stream: true })),
    requestExtra: () => ({ model: 'M' }),
    endpoint: ref('http://localhost:8080/v1'),
    keyInput: ref('K'),
    busy: ref(false),
    msgInput: ref(''),
  } as unknown as UseSendDeps
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('useSend', () => {
  beforeEach(() => { respond = () => ({ text: ['reply'], delayMs: 0 }); streamSpy.mockClear() })

  it('send posts the composer text and streams one reply', async () => {
    const deps = mkDeps()
    const sd = useSend(deps)
    deps.msgInput.value = 'hello'
    await sd.send()
    expect(streamSpy).toHaveBeenCalledTimes(1)
    const [ep, msgs, , key, extra] = streamSpy.mock.calls[0]
    expect(ep).toBe('http://localhost:8080/v1')
    expect(key).toBe('K')
    expect((extra as RequestExtra).model).toBe('M')
    expect(msgs).toEqual([{ role: 'system', content: 'sys' }, { role: 'user', content: 'hello' }])
    expect(deps.busy.value).toBe(false)          // settled
    expect(deps.msgInput.value).toBe('')          // cleared after send
  })

  it('a newer reply aborts and supersedes the previous one (latest wins)', async () => {
    respond = () => ({ text: ['A'], delayMs: 60 })   // first reply is slow
    const deps = mkDeps()
    const sd = useSend(deps)
    deps.msgInput.value = 'a'; await sd.send()
    await delay(15)                                    // first still in-flight
    respond = () => ({ text: ['B'], delayMs: 0 })     // second aborts first
    deps.msgInput.value = 'b'; await sd.send()
    await delay(80)
    expect(streamSpy).toHaveBeenCalledTimes(2)
    // Only the completing reply produced content; the aborted one left no slot.
    const assistants = deps.session.value.items.filter((i) => i.role === 'assistant' && !i.content)
    expect(assistants).toHaveLength(0)
  })

  it('empty server reply becomes "(empty response)" with no leftover empty slot', async () => {
    respond = () => ({ text: [], delayMs: 0 })
    const deps = mkDeps()
    const sd = useSend(deps)
    deps.msgInput.value = 'x'; await sd.send()
    const item = deps.session.value.items.find((i) => i.role === 'assistant')
    expect(item!.content).toBe('(empty response)')
    expect(item!.state).toBe('complete')
  })

  it('sendAll resends the whole session; empty session is a no-op', async () => {
    const deps = mkDeps()
    deps.session.value.items = [
      { seq: 1, role: 'user', content: 'u', hidden: false },
      { seq: 2, role: 'assistant', content: 'a', hidden: false },
    ]
    const sd = useSend(deps)
    await sd.sendAll()
    expect(streamSpy).toHaveBeenCalledTimes(1)
    expect(streamSpy.mock.calls[0][1]).toEqual([
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'u' }, { role: 'assistant', content: 'a' },
    ])
    // empty session -> no call
    streamSpy.mockClear()
    deps.session.value.items = []
    await sd.sendAll()
    expect(streamSpy).not.toHaveBeenCalled()
  })

  it('a failed stream marks the slot error (not superseded) and clears busy', async () => {
    respond = (_m, _d, _s, _r, reject) => { reject(new Error('boom')); return { text: [], delayMs: 0 } }
    const deps = mkDeps()
    const sd = useSend(deps)
    deps.msgInput.value = 'x'; await sd.send()
    const item = deps.session.value.items.find((i) => i.role === 'assistant')
    expect(item!.content).toBe('error: boom')        // surfaced, not silently dropped
    expect(item!.state).toBe('error')
    expect(deps.busy.value).toBe(false)              // busy() settled
  })
})
