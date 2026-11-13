import { ref, watch } from 'vue'
import { appendItem } from '../session.js'

// Inline editing / modify semantics. Owns editing state and the modify ->
// saveEdit -> cancelEdit lifecycle. Depends on useSession's `session` +
// `activeId` (to reset editing on session switch) and on useSend's `sendAll`.
export function useEditing({ session, activeId, sendAll } = {}) {
  const editingSeq = ref(null)
  const editDraft = ref('')
  // Transient signal consumed by the activeId watcher: modify() arms editing here
  // AFTER switching sessions, because that watcher resets editing state on switch.
  let pendingEditSeq = null
  let pendingEditDraft = ''
  // Seqs that Modify pulled out of the active context. They are HIDDEN (restorable),
  // not deleted; kept here so cancelEdit() can un-hide exactly what the in-progress
  // Modify removed, and so they can be restored later via the Restore button.
  let editHiddenSeqs = null

  // Reset editing state on active-session switch (paired with useSession's own
  // activeId watcher, which resets the ephemeral session/UI state).
  watch(activeId, () => {
    if (pendingEditSeq != null) {
      editingSeq.value = pendingEditSeq
      editDraft.value = pendingEditDraft
      pendingEditSeq = null
      pendingEditDraft = ''
    } else {
      editingSeq.value = null
      editDraft.value = ''
    }
  })

  // Edit a user turn IN PLACE and drop everything after it from the context.
  // Unlike the previous fork-away design, this does NOT create a new session: the
  // edited turn stays where it is and the following user/assistant items are
  // hidden (excluded from the resend / the model context) but kept for Restore,
  // so no divergent history is lost. The Save then resends, giving the edited
  // turn a fresh reply built only on the preceding conversation.
  function modify(seq) {
    const items = session.value.items
    const idx = items.findIndex(it => it.seq === seq)
    if (idx < 0) return
    // Inline editing only. We defer the remove-from-context + append-at-end to
    // Save (saveEdit): on Save the edited turn and everything after it are HIDDEN,
    // then a fresh copy of the edited turn is appended at the end and the chat is
    // resent, so a fresh assistant reply streams after it. The hidden turns stay
    // restorable (tracked for Cancel) and never leak into the resend.
    // Arm inline editing on the edited turn. Done in place (no activeId switch),
    // so set editing state directly and clear any stale pending signal.
    pendingEditSeq = null
    pendingEditDraft = ''
    editingSeq.value = items[idx].seq
    editDraft.value = items[idx].content
  }
  function saveEdit(it) {
    // No-op edit: just close the editor without churning the working memory.
    if (it.content === editDraft.value) {
      editingSeq.value = null
      editDraft.value = ''
      return
    }
    // Remove-from-context: hide the edited turn and everything after it, so the
    // resend rebuilds only on the prior conversation. Track the hidden seqs so
    // Cancel can restore them.
    const seq = it.seq
    editHiddenSeqs = session.value.items
      .slice(session.value.items.findIndex(e => e.seq === seq))
      .map(e => e.seq)
    for (const e of session.value.items) if (e.seq >= seq) e.hidden = true
    // Append the edited turn at the END of the window as a fresh user entry, then
    // resend so a fresh assistant reply streams right after it.
    session.value.items = appendItem(session.value.items, 'user', editDraft.value)
    editingSeq.value = null
    editDraft.value = ''
    // Edit committed: resend the chat so the edited turn (now at the end) gets a
    // fresh, consistent assistant reply.
    sendAll()
  }
  function cancelEdit() {
    // Undo the context removal done by Modify: bring back the hidden turns.
    if (editHiddenSeqs) {
      session.value.items = session.value.items.map(it =>
        editHiddenSeqs.includes(it.seq) ? { ...it, hidden: false } : it)
      editHiddenSeqs = null
    }
    editingSeq.value = null
    editDraft.value = ''
  }
  // Reset inline-edit state without restoring context (used when the active
  // session changes, e.g. a fork switch). Cancelled edits keep their hidden tail
  // via cancelEdit(); this just clears the in-progress editor markers.
  function resetEditing() {
    editingSeq.value = null
    editDraft.value = ''
    editHiddenSeqs = null
  }

  return { editingSeq, editDraft, modify, saveEdit, cancelEdit, resetEditing }
}
