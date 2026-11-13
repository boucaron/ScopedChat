<script setup>
// Optional request-body toggles (return_progress / sse_ping_interval / tools).
// Pure presentational — each control forwards its change to the parent's reactive
// refs (via v-model in App.vue) and persists the new value, exactly as the
// original App.vue controls row did.
const props = defineProps({
  rpProgress: null,      // ref<boolean>
  pingInput: null,       // ref<string>
  useTools: null,        // ref<boolean>
  toolsTime: null,       // ref<boolean>
  toolsInfo: null,       // ref<boolean>
  persistSetting: Function,
  resetRequestSettings: Function
})
const emit = defineEmits([
  'update:rpProgress', 'update:pingInput', 'update:useTools',
  'update:toolsTime', 'update:toolsInfo'
])

function setRp(e) {
  emit('update:rpProgress', e.target.checked)
  persistSetting('fcp_return_progress', e.target.checked)
}
function setPing(e) {
  emit('update:pingInput', e.target.value)
  persistSetting('fcp_sse_ping_interval', e.target.value)
}
function setUseTools(e) {
  emit('update:useTools', e.target.checked)
  persistSetting('fcp_use_tools', e.target.checked)
}
function setToolsTime(e) {
  emit('update:toolsTime', e.target.checked)
  persistSetting('fcp_tool_time', e.target.checked)
}
function setToolsInfo(e) {
  emit('update:toolsInfo', e.target.checked)
  persistSetting('fcp_tool_info', e.target.checked)
}
</script>

<template>
  <div style="display:flex;gap:14px;padding:6px 8px;border-bottom:1px solid #eee;flex-wrap:wrap;align-items:center;font-size:13px">
    <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" :checked="rpProgress" @change="setRp" /> <code>return_progress</code></label>
    <label style="display:flex;align-items:center;gap:4px">sse_ping_interval<input type="number" min="0" step="1" :value="pingInput" @input="setPing" style="width:56px" /></label>
    <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" :checked="useTools" @change="setUseTools" /> tools</label>
    <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" :checked="toolsTime" @change="setToolsTime" /> get_datetime</label>
    <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" :checked="toolsInfo" @change="setToolsInfo" /> get_info</label>
    <button @click="resetRequestSettings">Reset settings</button>
    <span style="color:#888">(tweak the optional request body; defaults shown mirror the reference client)</span>
  </div>
</template>
