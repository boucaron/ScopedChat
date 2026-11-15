import { describe, it, expect, beforeEach, vi } from 'vitest'
import { ref, reactive, type Ref } from 'vue'
import type { Session, SessionItem } from '../types'
import { useEditing } from '../composables/useEditing'
import type { UseEditingDeps } from '../composables/useEditing'

const mkSession = (items: SessionItem[], system = 'sys'): Ref<Session> =>
  ref(reactive({ id: 's1', items, system })) as Ref<Session>

describe('useEditing', () => {
  it('modify() arms inline editing on the matched user turn', () => {
    const session = mkSession([
      { seq: 1, role: 'user', content: 'hi', hidden: false },
      { seq: 2, role: 'assistant', content: 'yo', hidden: false },
    ])
    const e = useEditing({ session, activeId: ref('s1'), sendAll: vi.fn() } as unknown as UseEditingDeps)
    e.modify(1)
    expect(e.editingSeq.value).toBe(1)
    expect(e.editDraft.value).toBe('hi')
  })

  it('modify() with an unknown seq is a no-op', () => {
    const session = mkSession([{ seq: 1, role: 'user', content: 'hi', hidden: false }])
    const e = useEditing({ session, activeId: ref('s1'), sendAll: vi.fn() } as unknown as UseEditingDeps)
    e.modify(99)
    expect(e.editingSeq.value).toBe(null)
  })

  it('saveEdit() hides following turns, appends the edited turn, calls sendAll', () => {
    const session = mkSession([
      { seq: 1, role: 'user', content: 'hi', hidden: false },
      { seq: 2, role: 'assistant', content: 'yo', hidden: false },
    ])
    const sendAll = vi.fn()
    const e = useEditing({ session, activeId: ref('s1'), sendAll } as unknown as UseEditingDeps)
    e.modify(1)
    e.editDraft.value = 'edited'
    e.saveEdit(session.value.items[0])
    expect(sendAll).toHaveBeenCalledTimes(1)
    // edited turn hidden, tail hidden, fresh edited user appended at the end
    const dump = session.value.items.map((i) => `${i.role}:${i.content}:${i.hidden ? 'H' : 'v'}`)
    expect(dump).toEqual(['user:hi:H', 'assistant:yo:H', 'user:edited:v'])
    expect(e.editingSeq.value).toBe(null)
  })

  it('saveEdit() with unchanged text is a no-op (no sendAll)', () => {
    const session = mkSession([{ seq: 1, role: 'user', content: 'hi', hidden: false }])
    const sendAll = vi.fn()
    const e = useEditing({ session, activeId: ref('s1'), sendAll } as unknown as UseEditingDeps)
    e.modify(1)                       // editDraft = 'hi'
    e.saveEdit(session.value.items[0]) // unchanged
    expect(sendAll).not.toHaveBeenCalled()
    expect(e.editingSeq.value).toBe(null)
  })

  it('cancelEdit() restores exactly the hidden turns tracked by saveEdit', () => {
    const session = mkSession([
      { seq: 1, role: 'user', content: 'hi', hidden: false },
      { seq: 2, role: 'assistant', content: 'yo', hidden: false },
    ])
    const e = useEditing({ session, activeId: ref('s1'), sendAll: vi.fn() } as unknown as UseEditingDeps)
    e.modify(1)                          // arm edit on seq 1
    e.editDraft.value = 'x'
    e.saveEdit(session.value.items[0])  // hide tail, track editHiddenSeqs
    expect(session.value.items[1].hidden).toBe(true)
    e.cancelEdit()                       // restore tracked hidden turns
    expect(session.value.items[1].hidden).toBe(false)
    expect(e.editingSeq.value).toBe(null)
  })

  it('resetEditing() clears editing markers without touching context', () => {
    const session = mkSession([{ seq: 1, role: 'user', content: 'hi', hidden: true }])
    const e = useEditing({ session, activeId: ref('s1'), sendAll: vi.fn() } as unknown as UseEditingDeps)
    e.editingSeq.value = 1
    e.editDraft.value = 'x'
    e.resetEditing()
    expect(e.editingSeq.value).toBe(null)
    expect(e.editDraft.value).toBe('')
    expect(session.value.items[0].hidden).toBe(true)   // context untouched
  })

  it('switching activeId resets the inline edit (activeId watcher)', async () => {
    const session = mkSession([{ seq: 1, role: 'user', content: 'hi', hidden: false }])
    const activeId = ref<string>('s1')
    const e = useEditing({ session, activeId, sendAll: vi.fn() } as unknown as UseEditingDeps)
    e.modify(1)
    expect(e.editingSeq.value).toBe(1)
    activeId.value = 's2'                       // session switch
    await Promise.resolve(); await Promise.resolve()
    expect(e.editingSeq.value).toBe(null)
  })
})
