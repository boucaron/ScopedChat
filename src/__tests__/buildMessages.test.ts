import { describe, it, expect } from 'vitest'
import { buildMessages } from '../memory'
import type { Session, SessionItem } from '../types'

const sess = (items: Partial<SessionItem>[], system = 'sys'): Session =>
  ({ id: 's', parent_id: null, system, items: items.map((it, i) => ({ seq: i + 1, role: 'user', content: '', hidden: false, ...it })) }) as Session

describe('buildMessages', () => {
  it('includes the system line only when non-empty', () => {
    expect(buildMessages(sess([{ role: 'user', content: 'hi' }], ''))).toEqual([{ role: 'user', content: 'hi' }])
    expect(buildMessages(sess([{ role: 'user', content: 'hi' }], 'sys'))).toEqual([
      { role: 'system', content: 'sys' }, { role: 'user', content: 'hi' },
    ])
  })

  it('drops items with empty content (e.g. a sending assistant slot)', () => {
    expect(buildMessages(sess([
      { role: 'user', content: 'u' },
      { role: 'assistant', content: '', hidden: false },
    ], ''))).toEqual([{ role: 'user', content: 'u' }])
  })

  it('excludes hidden items', () => {
    expect(buildMessages(sess([
      { role: 'user', content: 'u', hidden: true },
      { role: 'assistant', content: 'a' },
    ], ''))).toEqual([{ role: 'assistant', content: 'a' }])
  })

  it('is order preserving (system first, then item order)', () => {
    expect(buildMessages(sess([
      { role: 'assistant', content: 'a' },
      { role: 'user', content: 'u' },
    ]))).toEqual([
      { role: 'system', content: 'sys' },
      { role: 'assistant', content: 'a' }, { role: 'user', content: 'u' },
    ])
  })
})
