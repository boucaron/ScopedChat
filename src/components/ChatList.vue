<script lang="ts" setup>
import type { Session, SessionItem } from '../types'

// The message list. Pure presentational over the reactive session items. Each
// binding forwards to a prop owned by App.vue's composable wiring (session,
// editing state, and the sel/toggle/modify/saveEdit/cancelEdit handlers), so the
// rendered DOM and its behavior are unchanged from the original App.vue list.
const props = defineProps<{
  session: Session
  editingSeq: number | null
  editDraft: string
  sel: (seq: number) => boolean
  toggle: (seq: number) => void
  modify: (seq: number) => void
  saveEdit: (it: SessionItem) => void
  cancelEdit: () => void
}>()
const emit = defineEmits<{
  (e: 'update:editDraft', value: string): void
}>()

function onEditInput(e: Event) {
  emit('update:editDraft', (e.target as HTMLTextAreaElement).value)
}
</script>

<template>
  <div style="display:flex;gap:12px;padding:12px">
    <section style="flex:1;display:flex;min-height:0">
    <div style="flex:1;min-width:0;overflow-y:auto;max-height:calc(100vh - 300px);padding-right:4px">
    <div v-for="it in session.items" :key="it.seq" style="border:1px solid #eee;border-radius:6px;padding:6px 8px;margin:4px 0;:hover{background:#fafafa}">
      <div v-if="editingSeq === it.seq">
        <textarea :value="editDraft" @input="onEditInput" rows="3" style="width:100%;font-size:13px" />
        <div style="display:flex;gap:6px;margin-top:4px">
          <button @click="saveEdit(it)">Save</button>
          <button @click="cancelEdit">Cancel</button>
        </div>
      </div>
      <label v-else style="display:flex;align-items:center;gap:8px">
        <input type="checkbox" :checked="sel(it.seq)" @change="toggle(it.seq)" />
        <strong>{{ it.role === 'assistant' && it.state && it.state !== 'complete' ? it.role + ' (' + it.state + ')' : it.role }}</strong>
        <span :style="{ opacity: it.hidden ? 0.4 : 1 }">{{ it.content }}</span>
        <button v-if="it.role === 'user'" @click="modify(it.seq)">Modify</button>
      </label>
    </div>
    <div v-if="!session.items.length" style="color:#888;padding:8px">No messages yet.</div>
    </div>
  </section>
  </div>
</template>
