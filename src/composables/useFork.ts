import type { Ref } from 'vue'
import type { Session } from '../types'
import { appendItem, hideItems } from '../session'
import { newSession } from '../session'

/** Fork / remove-restore / fork-window navigation / New / Clear deps. */
export interface UseForkDeps {
  session: Ref<Session>
  forkMode: Ref<boolean>
  selected: Ref<Set<number>>
  setForkActive: (id: string) => void
  createForkSession: (system: string) => Session
  forkSessionList: () => Session[]
  forkIndex: () => number
  resetEphemeral: () => void
  clearEditing: () => void
}

export interface UseForkReturn {
  fork(isSel?: boolean): void
  remove(): void
  restore(): void
  switchForkSession(id: string): void
  prevForkSession(): void
  nextForkSession(): void
  newNow(): void
  clearSession(): void
}

export function useFork(deps: UseForkDeps): UseForkReturn {
  const { session, forkMode, selected, setForkActive, createForkSession,
           forkSessionList, forkIndex, resetEphemeral, clearEditing } = deps

  function fork(isSel: boolean = false) {
    const src = session.value
    // Fork copies the whole session (hidden/restorable turns included) so nothing
    // is lost across the branch; hidden stay hidden, excluded via projection.
    const items = src.items.filter(
      it => !isSel || selected.value.has(it.seq)
    ).map(it => ({ ...it }))
    if (isSel && !items.length) { alert('Select items first'); return }
    // Fork ALWAYS opens a NEW window (so you can refork); the one-time cross-tab
    // payload shadows any persisted store, so a refork never resurrects in-window.
    localStorage.setItem('fcp_fork_pending', JSON.stringify({ system: src.system, items }))
    window.open((window.location.origin || '') + '/#fork=1', '_blank')
  }

  function remove() {
    if (!selected.value.size) { alert('Select items first') ; return }
    session.value.items = hideItems(session.value.items, [...selected.value])
    selected.value = new Set<number>()
  }
  // Restore previously removed (hidden) items back into context.
  function restore() {
    if (!selected.value.size) { alert('Select items first') ; return }
    session.value.items = session.value.items.map(it =>
      selected.value.has(it.seq) ? { ...it, hidden: false } : it
    )
    selected.value = new Set<number>()
  }
  // Fork-session switching (back/forward). The fork window holds multiple sessions
  // in its own isolated store (forkStore) and is single-session-at-a-time like the
  // parent, but you can step back/forward between the forks it contains.
  function switchForkSession(id: string) {
    setForkActive(id)
    resetEphemeral()
    clearEditing()
  }
  function prevForkSession() {
    const list = forkSessionList()
    if (list.length < 2) return
    const i = forkIndex()
    if (i < 0) return
    switchForkSession(list[(i - 1 + list.length) % list.length].id)
  }
  function nextForkSession() {
    const list = forkSessionList()
    if (list.length < 2) return
    const i = forkIndex()
    if (i < 0) return
    switchForkSession(list[(i + 1) % list.length].id)
  }

  function newNow() {
    // In fork mode "New" adds a session to THIS window's store and switches to it
    // (that's what drives the back/forward stack); otherwise it opens a new window.
    if (forkMode.value) {
      // Switching away from a session with content is easy to do by accident; the
      // current one stays in the fork store, but confirm first.
      if (session.value.items.length && !window.confirm('Start a new empty session? The current one is kept (back/forward).')) return
      const s = createForkSession('')
      switchForkSession(s.id)
    } else {
      window.open((window.location.origin || '') + '/#new=1', '_blank')
    }
  }

  function clearSession() {
    if (session.value.items.length && !window.confirm('Clear all messages from the current session?')) return
    session.value.items = []; selected.value = new Set<number>()
  }

  return { fork, remove, restore, switchForkSession, prevForkSession, nextForkSession, newNow, clearSession }
}
