# Task: Fork in a new window

**Current:** `fork(isSel)` in `App.vue` creates a new session in the SAME window
and switches `activeId` to it.

**Goal:** "Fork" and "Fork selection" open a NEW browser window that shows the
projected (forked) items as an independent session. The current window is left
untouched.

## Why isolation is required

`localStorage` is shared across same-origin tabs. If the forked window set
`activeId` / called `saveSession`, it would clobber the parent's active session.
Solution: the forked window keeps its own session under a dedicated key + its own
`forkId`, so the two windows never interfere. The payload is transferred to the
child via a **one-time `localStorage` key (`fcp_fork_pending`)** — shared across
same-origin tabs — to avoid URL length limits. Note that `sessionStorage` is per
top-level browsing context and is NOT reliably handed to a `window.open`
popup, so it can't be used for this cross-tab transfer.

## Files

- `src/App.vue` only. No other files.

## Changes

### 1) Add state near the other refs

```js
const forkMode = ref(false)
let forkId = null
const FORK_SESSION_KEY = 'fcp_fork_session'
```

### 2) `fork()` — replace the body

```js
function fork(isSel) {
  const src = session.value
  const items = src.items.filter(
    it => !it.hidden && (!isSel || selected.value.has(it.seq))
  ).map(it => ({ ...it }))
  if (isSel && !items.length) { alert('Select items first'); return }
  localStorage.setItem('fcp_fork_pending', JSON.stringify({ system: src.system, items }))
  window.open((window.location.origin || '') + '/#fork=1', '_blank')
}
```

Both `fork(false)` and `fork(true)` now open a new window. (Optional: clear
`selected.value` after forking.)

### 3) `session` computed — fork-aware

```js
const session = computed(() => {
  if (forkMode.value && forkId) {
    const raw = localStorage.getItem(FORK_SESSION_KEY) || sessionStorage.getItem('fcp_fork')
    if (raw) {
      try { const s = JSON.parse(raw); if (s.id === forkId) return reactive(s) } catch {}
    }
  }
  return reactive(getSession(activeId.value) || newSession())
})
```

### 4) Persistence watch — fork-aware

```js
watch(session, s => {
  if (!s) return
  if (forkMode.value) localStorage.setItem(FORK_SESSION_KEY, JSON.stringify(s))
  else saveSession(s)
}, { deep: true })
```

### 5) `onMounted` — seed + isolate

```js
onMounted(() => {
  const pending = localStorage.getItem('fcp_fork_pending')
  if (pending) {
    try {
      const d = JSON.parse(pending)
      const s = newSession(null, d.system || ''); s.items = d.items || []
      forkId = s.id; activeId.value = s.id; forkMode.value = true
      localStorage.setItem(FORK_SESSION_KEY, JSON.stringify(s))
    } catch {}
    localStorage.removeItem('fcp_fork_pending')   // one-time transfer
  } else if (!forkMode.value) {
    ensure()
    sysInput.value = session.value.system || ''
  }
})
```

## Notes / caveats

- `ensure()` must NOT run in fork mode — it would create a normal session under a
  fresh id and clobber. Handled by the `else if` above.
- The one-time `localStorage` payload is read + deleted on child mount; the
  forked session persists in the per-window `fcp_fork_store` (localStorage), so
  refreshing the fork window survives (its own `fcp_fork_active` id is reloaded).
- No model/api-key transfer needed: the forked window reads the same localStorage
  values already present.
- Optional later: compress the payload (pako) if forks grow large.

## Verify

1. `npm run dev`.
2. Send a couple of messages.
3. Select a turn → "Fork selection": a new window opens showing only the selected
   turn as a new session; the parent window is unchanged.
4. "Fork" (no selection): all projected turns open in a new window.
5. Refresh the fork window: its session is intact.
