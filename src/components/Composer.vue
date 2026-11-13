<script setup>
// The footer composer: a message textarea bound to msgInput and the Send button.
// Pure presentational — forwards to App.vue's composable refs (msgInput, busy)
// and the send handler, byte-identical to the original App.vue footer.
const props = defineProps({
  msgInput: null,      // ref<string>
  busy: null,          // ref<boolean>
  send: Function
})
const emit = defineEmits(['update:msgInput'])

function onInput(e) {
  emit('update:msgInput', e.target.value)
}
</script>

<template>
  <footer style="position:fixed;bottom:0;left:0;right:0;display:flex;gap:8px;padding:8px;border-top:1px solid #ccc;background:#fff">
    <textarea :value="msgInput" @input="onInput" :rows="3" :disabled="busy" style="flex:1;font-size:14px" placeholder="Message… (Ctrl/Cmd+Enter to send)" />
    <button @click="send" :disabled="busy || !msgInput.trim()" aria-label="Send">{{ busy ? '…' : 'Send' }}</button>
  </footer>
</template>
