<script lang="ts" setup>
import { computed, type ComputedRef } from 'vue'
import { buildMessages, type Msg } from './memory'
import type { RequestExtra } from './types'
import { exportAll, importAll, listSessions, setActive } from './store'
import { useSession } from './composables/useSession'
import { useRequestSettings } from './composables/useRequestSettings'
import { useSend } from './composables/useSend'
import { useEditing } from './composables/useEditing'
import { useFork } from './composables/useFork'
import Header from './components/Header.vue'
import ControlsRow from './components/ControlsRow.vue'
import ChatList from './components/ChatList.vue'
import Composer from './components/Composer.vue'

// --- composition root -------------------------------------------------------
// Each composable owns a slice of the former App.vue logic with no behavior
// change; App.vue only wires them together (thin) and owns the store-layer
// import/export helper. The template is now composed of child SFCs (Header,
// ControlsRow, ChatList, Composer) that forward bindings to these composables.
const st = useSession()
const rt = useRequestSettings(st)

// Exact body the request POSTs, so the working memory always mirrors what's sent.
const payload: ComputedRef<RequestExtra & { messages: Msg[]; stream: boolean }> = computed(() =>
  Object.assign({ messages: buildMessages(st.session.value), stream: true }, rt.requestExtra()))

const sd = useSend({ ...st, payload, requestExtra: rt.requestExtra })
const ed = useEditing({ session: st.session, activeId: st.activeId, sendAll: sd.sendAll })
const fk = useFork({
  session: st.session, forkMode: st.forkMode, selected: st.selected,
  setForkActive: st.setForkActive, createForkSession: st.createForkSession,
  forkSessionList: st.forkSessionList, forkIndex: st.forkIndex,
  resetEphemeral: st.resetEphemeral, clearEditing: ed.resetEditing
})

// --- explicit public bindings (no magic spread) -----------------------------
// Each name is pulled from exactly one composable, so there's no cross-composable
// shadowing and every unqualified template binding is traceable. The template is
// byte-identical to before.
const {
  endpoint, msgInput, busy, activeId, keyInput, modelInput, forkMode,
  session, onModelInput, onKeyInput, clearKey, clearModel, sel, toggle
} = st
const { rpProgress, pingInput, useTools, toolsTime, toolsInfo, openaiMode, persistSetting, resetRequestSettings } = rt
const { send } = sd
const { editingSeq, editDraft, modify, saveEdit, cancelEdit } = ed
const { fork, remove, restore, prevForkSession, nextForkSession, newNow, clearSession } = fk

// Store-layer import helper (kept here: it reads/writes the shared store, not a
// feature concern that belongs in a composable).
function onFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return
  const r = new FileReader()
  r.onload = () => {
    const text = r.result
    if (typeof text !== 'string') return
    importAll(text)
    const ids = Object.keys(listSessions().reduce<Record<string, number>>((m, s) => (m[s.id] = 1, m), {}))
    if (ids.length) { setActive(ids[0]); activeId.value = ids[0] }
  }
  r.readAsText(f); (e.target as HTMLInputElement).value = ''
}
</script>

<template>
  <Header
    :endpoint="endpoint"
    :key-input="keyInput"
    :model-input="modelInput"
    :fork-mode="forkMode"
    :prev-fork-session="prevForkSession"
    :next-fork-session="nextForkSession"
    @update:endpoint="endpoint = $event"
    @update:key-input="keyInput = $event"
    @update:model-input="modelInput = $event"
    :on-key-input="onKeyInput"
    :clear-key="clearKey"
    :on-model-input="onModelInput"
    :clear-model="clearModel"
    :new-now="newNow"
    :clear-session="clearSession"
    :fork="fork"
    :remove="remove"
    :restore="restore"
    :export-all="exportAll"
    :on-file="onFile"
  />
  <ControlsRow
    :rp-progress="rpProgress"
    :ping-input="pingInput"
    :use-tools="useTools"
    :tools-time="toolsTime"
    :tools-info="toolsInfo"
    :openai-mode="openaiMode"
    :persist-setting="persistSetting"
    :reset-request-settings="resetRequestSettings"
    @update:rp-progress="rpProgress = $event"
    @update:ping-input="pingInput = $event"
    @update:use-tools="useTools = $event"
    @update:tools-time="toolsTime = $event"
    @update:tools-info="toolsInfo = $event"
    @update:openai-mode="openaiMode = $event"
  />
  <ChatList
    :session="session"
    :editing-seq="editingSeq"
    :edit-draft="editDraft"
    :sel="sel"
    :toggle="toggle"
    :modify="modify"
    :save-edit="saveEdit"
    :cancel-edit="cancelEdit"
    @update:edit-draft="editDraft = $event"
  />
  <Composer
    :msg-input="msgInput"
    :busy="busy"
    :send="send"
    @update:msg-input="msgInput = $event"
  />
</template>
