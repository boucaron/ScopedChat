<script lang="ts" setup>

// Back / forward navigation shown only inside a fork window. Pure presentational
// rendering of the two header chevrons; behavior lives in the parent's handlers.
defineProps<{
  forkMode: boolean
  prevForkSession: () => void
  nextForkSession: () => void
}>()
</script>

<template>
  <button v-if="forkMode" @click="prevForkSession" title="Previous session (back)" aria-label="Previous session">&#8249;</button>
  <button v-if="forkMode" @click="nextForkSession" title="Next session (forward)" aria-label="Next session">&#8250;</button>
</template>
