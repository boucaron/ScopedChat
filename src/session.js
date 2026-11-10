export function nextSeq(items) {
  return items.reduce((m, it) => Math.max(m, it.seq || 0), 0) + 1
}
export function appendItem(items, role, content) {
  return [...items, { seq: nextSeq(items), role, content, hidden: false }]
}
export function hideItems(items, ids) {
  const set = new Set(ids)
  return items.map(it => set.has(it.seq) ? { ...it, hidden: true } : it)
}
export function projection(items) { return items.filter(it => !it.hidden).slice() }
export function uid() { return 's_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) }
export function newSession(parentId = null, system = '') {
  return { id: uid(), parent_id: parentId, system, items: [] }
}
