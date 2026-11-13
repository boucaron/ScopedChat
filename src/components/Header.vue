<script setup>
import ForkNav from './ForkNav.vue'

// The app header: endpoint / key / model inputs, fork back+forward nav, and the
// session controls (New / Clear / Fork / Remove / Restore / Import / Export).
// Pure presentational — every binding forwards to a prop owned by App.vue's
// composable wiring, so behavior is unchanged from the original App.vue header.
const props = defineProps({
  endpoint: null,          // ref<string>, two-way via v-model in parent
  keyInput: null,          // ref<string>
  modelInput: null,        // ref<string>
  forkMode: null,          // ref<boolean> (forwarded to <ForkNav>)
  prevForkSession: Function,
  nextForkSession: Function,
  onKeyInput: Function,
  clearKey: Function,
  onModelInput: Function,
  clearModel: Function,
  newNow: Function,
  clearSession: Function,
  fork: Function,
  remove: Function,
  restore: Function,
  exportAll: Function,
  onFile: Function
})
</script>

<template>
  <header style="padding:8px;border-bottom:1px solid #ccc;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
    <strong>Forkable Chat POC</strong>
    <input :value="endpoint" @input="$emit('update:endpoint', $event.target.value)" placeholder="llama.cpp endpoint (http://host:8080/v1)" style="flex:1;min-width:240px" />
    <span style="display:flex;align-items:center;gap:4px;min-width:180px">
      <input type="password" :value="keyInput" @input="onKeyInput($event)" placeholder="API key" style="flex:1;min-width:120px" />
      <button :disabled="!keyInput.value" @click="clearKey" title="Clear stored API key">&times;</button>
    </span>
    <span style="display:flex;align-items:center;gap:4px;min-width:220px">
      <input :value="modelInput" @input="onModelInput($event)" placeholder="model (required)" style="flex:1;min-width:160px" />
      <button :disabled="!modelInput.value" @click="clearModel" title="Clear stored model">&times;</button>
    </span>
    <ForkNav :fork-mode="forkMode" :prev-fork-session="prevForkSession" :next-fork-session="nextForkSession" />
    <button @click="newNow">New</button>
    <button @click="clearSession">Clear</button>
    <button @click="fork(false)">Fork</button>
    <button @click="fork(true)">Fork selection</button>
    <button @click="remove">Remove from context</button>
    <button @click="restore">Restore from context</button>
    <button @click="exportAll">Export</button>
    <label style="cursor:pointer">Import<input type="file" accept="application/json" @change="onFile" style="display:none" /></label>
  </header>
</template>
