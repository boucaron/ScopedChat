import type { MsgRole, Session, SessionItem } from './types'

/** Next 1-based sequence number across a set of items. */
export function nextSeq(items: SessionItem[]): number {
  return items.reduce((m, it) => Math.max(m, it.seq || 0), 0) + 1
}

/** Append a role/content item with an auto seq and `hidden: false`. */
export function appendItem(
  items: SessionItem[],
  role: MsgRole,
  content: string
): SessionItem[] {
  return [...items, { seq: nextSeq(items), role, content, hidden: false }]
}

/** Return a copy with every item whose seq is in `ids` marked `hidden`. */
export function hideItems(items: SessionItem[], ids: number[]): SessionItem[] {
  const set = new Set<number>(ids)
  return items.map(it => (set.has(it.seq) ? { ...it, hidden: true } : it))
}

/** Visible copy of `items` (non-hidden), detached from the source array. */
export function projection(items: SessionItem[]): SessionItem[] {
  return items.filter(it => !it.hidden).slice()
}

/** Unique per-session id (`s_<ts36>_<rand>`). */
export function uid(): string {
  return 's_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

/** Fresh empty session; `parentId` is `null` for a root (non-fork) session. */
export function newSession(
  parentId: string | null = null,
  system: string = ''
): Session {
  return { id: uid(), parent_id: parentId, system, items: [] }
}
