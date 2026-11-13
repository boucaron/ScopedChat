import { appendItem, hideItems } from '../session.js'
import { newSession } from '../session.js'

// Fork / remove-restore / fork-window navigation (back/forward) / New / Clear.
// Depends on useSession's session + fork state + a few encapsulated helpers
// (setForkActive / createForkSession / forkSessionList / forkIndex /
// resetEphemeral) and on useEditing's clearEditing (a fork switch clears the
// in-progress inline edit).
export function useFork({ session, forkMode, selected, setForkActive, createForkSession,
                          forkSessionList, forkIndex, resetEphemeral, clearEditing } = {}) {
  function fork(isSel) {
    const src = session.value
    // Fork copies the whole session — hidden (removed-from-context, but still
    // restorable) turns included alongside the visible ones — so nothing is lost
    // across the branch. Hidden items stay hidden in the fork and are still
    // excluded from its context via projection when it sends.
    const items = src.items.filter(
      it => !isSel || selected.value.has(it.seq)
    ).map(it => ({ ...it }))
    if (isSel && !items.length) { alert('Select items first'); return }
    // Fork ALWAYS opens a NEW window — even from within a fork window, so you can
    // refork the same session. The one-time cross-tab payload shadows any persisted
    // fork store on the child's onMounted, so a refork never resurrects the current
    // in-window session as it did before (that in-window diverge was the bug).
    localStorage.setItem('fcp_fork_pending', JSON.stringify({ system: src.system, items }))
    window.open((window.location.origin || '') + '/#fork=1', '_blank')
  }

  function remove() {
    if (!selected.value.size) { alert('Select items first') ; return }
    session.value.items = hideItems(session.value.items, [...selected.value])
    selected.value = new Set()
  }
  // Restore previously removed (hidden) items back into context.
  function restore() {
    if (!selected.value.size) { alert('Select items first') ; return }
    session.value.items = session.value.items.map(it =>
      selected.value.has(it.seq) ? { ...it, hidden: false } : it
    )
    selected.value = new Set()
  }
  // Fork-session switching (back/forward). The fork window holds multiple sessions
  // in its own isolated store (forkStore) and is single-session-at-a-time like the
  // parent, but you can step back/forward between the forks it contains.
  function switchForkSession(id) {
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
    // In fork mode a new session is added to THIS window's isolated store and you
    // switch to it — staying in-window is what gives the fork its back/forward
    // stack. Otherwise "New" still opens a brand-new window, like the parent.
    if (forkMode.value) {
      // Switching away from a session that has content is easy to do by accident;
      // the current one stays in the fork store (back/forward), but confirm first.
      if (session.value.items.length && !window.confirm('Start a new empty session? The current one is kept (back/forward).')) return
      const s = createForkSession('')
      switchForkSession(s.id)
    } else {
      window.open((window.location.origin || '') + '/#new=1', '_blank')
    }
  }

  function clearSession() {
    if (session.value.items.length && !window.confirm('Clear all messages from the current session?')) return
    session.value.items = []; selected.value = new Set()
  }

  return { fork, remove, restore, switchForkSession, prevForkSession, nextForkSession, newNow, clearSession }
}
