import { ref, watch, type Ref } from 'vue'
import type { Session, SessionItem } from '../types'
import { appendItem } from '../session'

/** Inline editing / modify lifecycle deps (session + activeId + sendAll). */
export interface UseEditingDeps {
  session: Ref<Session>
  activeId: Ref<string | null>
  sendAll: () => void | Promise<void>
}

export interface UseEditingReturn {
  editingSeq: Ref<number | null>
  editDraft: Ref<string>
  modify(seq: number): void
  saveEdit(it: SessionItem): void
  cancelEdit(): void
  resetEditing(): void
}

export function useEditing(deps: UseEditingDeps): UseEditingReturn {
  const { session, activeId, sendAll } = deps
  const editingSeq = ref<number | null>(null)
  const editDraft = ref('')
  // Pending edit armed by modify() AFTER an activeId switch (that watcher resets
  // editing state, so we defer re-arming here).
  let pendingEditSeq: number | null = null
  let pendingEditDraft = ''
  // Seqs Modify hid from context (restorable, not deleted); tracked so cancelEdit
  // can un-hide exactly what was removed and Restore can bring them back.
  let editHiddenSeqs: number[] | null = null

  // Reset editing on active-session switch; honor any edit armed mid-switch.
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

  // Edit a user turn IN PLACE: defer remove-from-context + append to Save, arm
  // editing on the turn directly (no activeId switch), clear any stale pending.
  function modify(seq: number) {
    const items = session.value.items
    const idx = items.findIndex(it => it.seq === seq)
    if (idx < 0) return
    pendingEditSeq = null
    pendingEditDraft = ''
    editingSeq.value = items[idx].seq
    editDraft.value = items[idx].content
  }
  function saveEdit(it: SessionItem) {
    // No-op edit: just close the editor.
    if (it.content === editDraft.value) {
      editingSeq.value = null
      editDraft.value = ''
      return
    }
    // Hide the edited turn and everything after it so resend rebuilds only on the
    // prior conversation; track the hidden seqs for Cancel/Restore.
    const seq = it.seq
    editHiddenSeqs = session.value.items
      .slice(session.value.items.findIndex(e => e.seq === seq))
      .map(e => e.seq)
    for (const e of session.value.items) if (e.seq >= seq) e.hidden = true
    // Append the edited turn at the END, then resend for a fresh reply after it.
    session.value.items = appendItem(session.value.items, 'user', editDraft.value)
    editingSeq.value = null
    editDraft.value = ''
    sendAll()
  }
  function cancelEdit() {
    // Restore the turns Modify had hidden.
    const hidden = editHiddenSeqs
    if (hidden) {
      session.value.items = session.value.items.map(it =>
        hidden.includes(it.seq) ? { ...it, hidden: false } : it)
      editHiddenSeqs = null
    }
    editingSeq.value = null
    editDraft.value = ''
  }
  // Clear editing markers without restoring context (used on a fork switch).
  function resetEditing() {
    editingSeq.value = null
    editDraft.value = ''
    editHiddenSeqs = null
  }

  return { editingSeq, editDraft, modify, saveEdit, cancelEdit, resetEditing }
}
