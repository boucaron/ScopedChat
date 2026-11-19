<script lang="ts" setup>

// Optional request-body toggles (return_progress / sse_ping_interval / tools).
// Pure presentational — each control forwards its change to the parent's reactive
// refs (via v-model in App.vue) and persists the new value, exactly as the
// original App.vue controls row did.
const props = defineProps<{
  rpProgress: boolean
  pingInput: string
  useTools: boolean
  toolsTime: boolean
  toolsInfo: boolean
  openaiMode: boolean
  persistSetting: (k: string, v: unknown) => void
  resetRequestSettings: () => void
}>()
const emit = defineEmits<{
  (e: 'update:rpProgress', value: boolean): void
  (e: 'update:pingInput', value: string): void
  (e: 'update:useTools', value: boolean): void
  (e: 'update:toolsTime', value: boolean): void
  (e: 'update:toolsInfo', value: boolean): void
  (e: 'update:openaiMode', value: boolean): void
}>()

function setRp(e: Event) {
  const checked = (e.target as HTMLInputElement).checked
  emit('update:rpProgress', checked)
  props.persistSetting('fcp_return_progress', checked)
}
function setPing(e: Event) {
  const value = (e.target as HTMLInputElement).value
  emit('update:pingInput', value)
  props.persistSetting('fcp_sse_ping_interval', value)
}
function setUseTools(e: Event) {
  const checked = (e.target as HTMLInputElement).checked
  emit('update:useTools', checked)
  props.persistSetting('fcp_use_tools', checked)
}
function setToolsTime(e: Event) {
  const checked = (e.target as HTMLInputElement).checked
  emit('update:toolsTime', checked)
  props.persistSetting('fcp_tool_time', checked)
}
function setToolsInfo(e: Event) {
  const checked = (e.target as HTMLInputElement).checked
  emit('update:toolsInfo', checked)
  props.persistSetting('fcp_tool_info', checked)
}
function setOpenAI(e: Event) {
  const checked = (e.target as HTMLInputElement).checked
  emit('update:openaiMode', checked)
  props.persistSetting('fcp_openai_mode', checked)
}
</script>

<template>
  <div style="display:flex;gap:14px;padding:6px 8px;border-bottom:1px solid #eee;flex-wrap:wrap;align-items:center;font-size:13px">
    <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" :checked="openaiMode" @change="setOpenAI" title="Omit llama.cpp custom request fields; send a plain OpenAI-compatible request" /> <code>OpenAI mode</code></label>
    <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" :checked="rpProgress" @change="setRp" /> <code>return_progress</code></label>
    <label style="display:flex;align-items:center;gap:4px">sse_ping_interval<input type="number" min="0" step="1" :value="pingInput" @input="setPing" style="width:56px" /></label>
    <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" :checked="useTools" @change="setUseTools" /> tools</label>
    <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" :checked="toolsTime" @change="setToolsTime" /> get_datetime</label>
    <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" :checked="toolsInfo" @change="setToolsInfo" /> get_info</label>
    <button @click="resetRequestSettings">Reset settings</button>
    <span style="color:#888">(tweak the optional request body; defaults shown mirror the reference client)</span>
  </div>
</template>
