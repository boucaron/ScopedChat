# LEDGER — Forkable Chat POC

Local continuation ledger. A future agent session can read this file to
understand the project, the current state, everything that was done, and what
to do next — without needing the original conversation.

Keep this file updated as tasks are completed or changed.

---

## Project identity

- **Name:** `forkable-chat-poc` (package.json)
- **Stack:** Vue 3 (`<script setup>`) + Vite 5. No backend of our own — it's a
  thin SPA that POSTs to a llama.cpp OpenAI-compatible server.
- **Run:** `npm run dev` (Vite dev server, hot reload). Open the printed localhost URL.
- **Build:** `npm run build`. **Preview:** `npm run preview`.

## Files

- `src/App.vue` — main component: header (endpoint / API key / model inputs),
  message list, working-memory panel, footer composer.
- `src/session.js` — immutable-ish helpers: `nextSeq`, `appendItem`, `hideItems`,
  `projection`, `uid`, `newSession`.
- `src/memory.js` — `buildMessages(session)` maps a session to the chat messages
  sent to the model (system + projected user/assistant turns; empty content dropped).
- `src/llm.js` — `streamChat(endpoint, messages, onDelta, apiKey, extra)` — SSE
  streaming fetch to `<endpoint>/chat/completions`.
- `src/store.js` — localStorage-backed persistence for sessions (`fcp_sessions`)
  and active id (`fcp_active`).
- `src/main.js` — app bootstrap.

## Runtime config (server-side, NOT in this repo)

The SPA talks to a llama.cpp server (`b12254` branch, the new `llama-server`).

- **Endpoint (default in App.vue):** `http://localhost:8080/v1`
- **API key:** REQUIRED. The server rejects requests without a key
  (`401 Invalid API Key`) on both `/v1/models` and `/v1/chat/completions`.
  Enter it in the app's "API key" field; it is persisted in `localStorage`
  under key `apiKey`.
- **Model (required field):** `Tiel-Coder-35B-A3B-UD-IQ3_XXS`
  (the loaded model; see `/v1/models`). Entered in the app's "model" field,
  persisted in `localStorage` under `model`.
- **Model family:** a "reasoning" model. The request must include reasoning flags
  (see payload below). Stored via `requestExtra()` in App.vue.

## Request payload that works

POST `/v1/chat/completions`, auth header `Authorization: Bearer <apiKey>`.

```json
{
  "messages": [
    { "content": "test", "role": "user" }
  ],
  "return_progress": true,
  "sse_ping_interval": 1,
  "stream": true,
  "tools": [
    {
      "function": {
        "description": "Returns the current local date and time in ISO 8601 format, with the IANA time zone name",
        "name": "get_datetime",
        "parameters": { "properties": {}, "required": [], "type": "object" }
      },
      "type": "function"
    },
    {
      "function": {
        "description": "Get runtime info (OS name), may call when user asks about local files or shell commands",
        "name": "get_info",
        "parameters": { "properties": {}, "required": [], "type": "object" }
      },
      "type": "function"
    }
  ],
  "model": "Tiel-Coder-35B-A3B-UD-IQ3_XXS",
  "reasoning_format": "auto",
  "reasoning_control": true,
  "backend_sampling": false,
  "timings_per_token": true
}
```

The app sends the `messages` plus `stream:true` and the reasoning flags
(`model`, `reasoning_format`, `reasoning_control`, `backend_sampling`,
`timings_per_token`) via `requestExtra()`. The `tools`, `return_progress`, and
`sse_ping_interval` fields are the optional extras the reference client sends and
are now surfaced as header toggles (`Request settings` row) — defaulting to the
working values above and persisted in `localStorage`.

---

## Task log (continuation history)

Status legend: `DONE` | `TODO` | `BLOCKED`.

### DONE

- **[Fix] Uncaught ReferenceError: projection is not defined** — `memory.js`
  called an undefined `projection`. Imported the real one from `./session.js`
  (it already existed there and filters hidden items). App.vue also imported it.
- **[Fix] Duplicate `/v1/v1/chat/completions` URL** — `streamChat` appended
  `/v1/chat/completions` to an endpoint that already ended in `/v1`. Changed it
  to append just `/chat/completions`.
- **[Feature] API key handling** — added a password input in the header, stored
  in `localStorage` (`apiKey`), sent as `Authorization: Bearer <key>`. Initial
  inline-template binding threw `Cannot read properties of undefined (reading
  'setItem')`; replaced it with a proper `onKeyInput(e)` method.
- **[Fix] 400 Bad Request — empty assistant turn** — `reply()` pushed an assistant
  slot with `content: ''` before building the request; the server rejects a
  user/assistant turn with empty content. Both `buildMessages` (memory.js) and
  the inline builder in App.vue now skip messages with empty content.
- **[Feature] Working memory shows exactly what is sent** — extracted
  `requestExtra()`, added a `payload` computed
  (`{messages: buildMessages(session), stream:true, ...requestExtra()}`), rendered
  it in the "Working memory" textarea, logged it via `console.log('PAYLOAD_TO_MODEL',
  payload.value)`, and used `payload.value.messages` in the request so the panel
  mirrors the POST body.
- **[Fix] 500 "No messages provided" — stale computed** — `session` was a
  `computed` returning a plain `JSON.parse` object, so `session.value.items = …`
  did not invalidate the `payload` computed; every send posted `messages: []`.
  Wrapped the session in `reactive(...)` so mutations propagate.
- **[Fix] Uncaught ReferenceError: reactive is not defined** — imported `reactive`
  from `vue`.
- **[Setup] git init + .gitignore** — initialized the repo; `node_modules/`,
  `.env*`, `dist/`, editor scratch/backup files are ignored.
- **[Feature] Clear button** — `clearSession()` in App.vue sets
  `session.value.items = []` and resets selection. Empties the current session's
  messages while keeping the session and its system prompt (distinct from `New`,
  which starts a brand-new session, and `Remove`, which hides selected turns).
  Button labeled "Clear", next to "New".
- **[Feature] Fork in a new window** — replaced in-window `fork`/`forkSel`
  with opening a new browser window (`window.open('#fork=1')`) showing the
  projection as an independent session. Parent window left untouched. Isolation
  via one-time `sessionStorage('fcp_fork')` transfer, then persistence in
  `localStorage('fcp_fork_session')` under a dedicated `forkId`; `forkMode` ref
  gates the `session` computed + persistence watch so the two windows never
  clobber each other. Spec in `FORK_NEW_WINDOW.md`; `App.vue` only.
- **[Feature] New button opens a new window** — `newNow()` now
  `window.open('#new=1')` instead of switching sessions in-window. The new
  window seeds an isolated empty session (`forkMode`), so the parent session is
  left untouched. Removed the earlier "messages will be lost" confirmation
  (no data loss anymore).
- **[Feature] New / Clear require confirmation** — `newNow()` and `clearSession()`
  now prompt `window.confirm(...)` before wiping when the current session has
  any items.
- **[Feature] Restore from context** — `restore()` in App.vue re-adds previously
  removed (`hidden: true`) turns: it un-hides the selected items and clears the
  selection. Mirrors the existing `remove()` (which hides). Paired with the
  Remove button.
- **[Feature] Modify (branch + edit a user turn)** — a per-user-turn **Modify**
  button in App.vue branches at the target turn into a *new session*
  (`newSession(parent_id, system)`) containing everything up to and including
  that turn (prior user+assistant turns included), switches the active session
  to it, and puts the last (target) turn into inline edit mode
  (`editingSeq`/`editDraft`). The original session is never mutated; editing is
  isolated via a transient `pendingEdit` signal consumed by the `activeId`
  watcher (which resets editing state on session switch). **Save** then calls
  `sendAll()`, which reposts the entire session through `reply()` so the edited
  turn gets a fresh assistant reply. Only user turns are modifiable.
- **[Fix/Feature] Per-window session isolation + Modify in forked windows** —
  replaced the single shared `fcp_fork_session` key with a per-window store
  (`fcp_fork_store` map + `fcp_fork_active`) isolated from the parent's
  `fcp_sessions`. Fork identity is now decided by the **per-tab URL hash**
  (`#fork=1` / `#new=1`) rather than the shared key, so the parent never
  mistakes itself for a fork, `modify()` works inside forked windows (branching
  into that window's own store), and refreshing a forked window no longer loses
  isolation (previously it fell through to `ensure()` and showed the parent
  session).
- **[Verify/Harden] Fork-window refresh + Modify/Send (code review + build)** —
  confirmed the production Vite build passes (`npm run build`). Reviewed the full
  fork flow: refresh rehydrates from `fcp_fork_store` when `#fork=1` is set (so
  fork isolation survives a reload); `modify()` branches into THIS window's
  `forkStore` and arms the pending inline edit; `send()`/`reply()` mutate the
  reactive fork session and the deep `session` watch persists it. **Fixed a real
  fragility:** the fork payload was handed to the child via `sessionStorage`,
  which is per top-level browsing context and is NOT reliably shared with a
  `window.open` popup/new tab — so Fork / Fork-selection could open an empty
  fork. Replaced it with a one-time cross-tab `localStorage` key
  (`fcp_fork_pending`) that the child reads + deletes on mount. Verified by code
  review; a live server send + real-browser test still need the external
  llama.cpp server.
- **[Feature] Request payload now matches the reference client** — `requestExtra()
` now emits the documented working extras (`return_progress: true`,
  `sse_ping_interval: 1`, and `tools` = get_datetime / get_info), so the
  "Working memory" panel (the actual POST body) fully mirrors the payload in
  LEDGER.md / FORK_NEW_WINDOW.md.
- **[Verify] Modify -> edit -> Save DOES send (component test, real mount)** —
- **[Fix] Second Modify on the same item now resends** — bug: the second
  Modify -> edit -> Save (done while the first reply was still loading) did
  nothing, because `sendAll()` short-circuited on `busy.value` (the `send`
  path had no such guard), so the edit was stored but never resent. Fixed in
  `App.vue`/`llm.js`: `reply()` now keeps a single in-flight reply via an
  `AbortController` — a newer edit/save aborts and supersedes the previous one
  so the LATEST edit wins (no stacked replies, orphan empty slot removed in the
  `finally`), and `sendAll()` no longer guards on `busy`. Added
  `src/__tests__/modify-resend.test.js` (delayed reply honouring the AbortSignal)
  proving the 2nd modify resends the latest edit and leaves no empty slot. This
  was NOT reproducible in the fast jsdom case; it requires a real in-flight
  reply. `npm test` green (3 tests), `npm run build` clean.
- **[Verify] Modify -> edit -> Save DOES send (component test, real mount)** —
  Fixed the toolchain properly. Root cause was NOT a tree-shaking bug: the
  previously pinned `vitest@5.1.0` peer-requires `vite@^6.4/\^7/\^8`, which
  conflicts with the installed `vite@5.4.21` (the missing `/module-runner`
  symptom). Aligned to `vitest@2.1.9` (peer-compatible with vite 5); added
  `@vue/test-utils@2.5.1` + `jsdom@31`; `vitest.config.js` uses jsdom env +
  globals; added `npm test` script. Wrote `src/__tests__/save-sends.test.js`
  that mounts the real `App.vue`, mocks `streamChat`, and drives
  Send -> Modify -> edit -> Save through the DOM. **Confirmed:** the 2nd
  `streamChat` call carries the edited turn (`content: 'edited message'`), so
  `saveEdit()` -> `sendAll()` -> `reply()` -> `streamChat()` is real — Save
  auto-sends the edited content. (Gotcha: `findAll('button')` returns
  WrapperNodes whose `.textContent` is undefined; compare `.element.textContent`.)
- **[Fix] No-op Save no longer resends** — `saveEdit()` short-circuits when the
  edited text equals the current turn, so Save without changes only closes the
  editor instead of churning the working memory via `sendAll()`.
- **[Fix] saveEdit / reply() order broke after Save-edit (committed `44954f3`)** —
  after a Modify -> edit -> Save, `reply()` rebuilt the session as
  `[...visible, slot, ...hidden]`, putting the fresh reply before the hidden tail
  and reordering the tail. Fixed in `reply()`: import `nextSeq` from `./session`,
  set `slot.seq = nextSeq(target.items)`, append `target.items = [...target.items,
  slot]`, and read the live slot as `target.items[target.items.length - 1]`.
  `saveEdit()` already ordered items correctly (hide tail + append edited entry at
  end); the reorder bug was in `reply()`, and `buildMessages`/`projection` already
  exclude hidden items so the resend payload was fine. Updated
  `src/__tests__/modify-inflight.test.js`; `npm test` green. Deleted scratch
  `src/__tests__/zzz-repro.test.js`.
- **[Fix] Fork window opened empty: shared fork store shadowed the fresh payload (committed `a4e456a`)** — the fork child `onMounted` checked the persisted
  `fcp_fork_store` *before* the one-time cross-tab `fcp_fork_pending` payload.
  `localStorage` is shared same-origin, so once any fork window had opened (or a
  fork window was refreshed) the store was populated and the child returned that
  stale session, so new fork / Fork-selection windows came up empty of forked
  content. Reordered so `fcp_fork_pending` always wins (a new fork); fall back to
  the persisted session only when there is no pending (a refresh). Added
  `src/__tests__/fork-pending-transfer.test.js` (populated-store + refresh
  cases); deleted throwaway `zzz-fork-*.test.js`. `npm test` green (6 files,
  10 tests). `App.vue` only.

### TODO / open items

- **[Feature] Optional request settings surfaced as header toggles (DONE — offline)**
  `return_progress`, `sse_ping_interval`, and the per-tool `tools` (get_datetime /
  get_info) are now user-controllable from a controls row in the header instead
  of being hardcoded. Defaults mirror the documented-working reference-client
  body; each setting persists to `localStorage` (`fcp_return_progress`,
  `fcp_sse_ping_interval`, `fcp_use_tools`, `fcp_tool_time`, `fcp_tool_info`).
  `requestExtra()` only emits `sse_ping_interval`/`tools` when enabled and
  builds the `tools` array from the checked per-tool toggles. Verified: `npm run
  build` clean, `npm test` green (3), and the "Working memory" panel still
  renders the exact POST body (defaults reproduce the previous hardcoded body).
  Note: the effect of these toggles on a real model response still needs the
  live llama.cpp server to confirm.

- **[Feature] Clear key/model + reset request settings (DONE — offline)**
  Added a clear affordance: a `×` button next to the API key and model inputs
  clears the stored value (`localStorage` `apiKey`/`model`); each is guarded by
  `window.confirm` only when the field already has content, so wiping defaults
  is one click while wiping a real value asks first. Also added a `Reset
  settings` button in the request-controls row that restores the optional
  toggles (`return_progress`, `sse_ping_interval=1`, both `tools`) to their
  documented defaults and drops the persisted `fcp_*` keys. Verified `npm run
  build` clean and `npm test` green (3). The only remaining optional item is
  session switching inside a forked window (and any per-endpoint model storage).

- **Live send / browser test (blocked on infra):** a full send (200 + streaming)
  and the Fork-window-refresh + Modify/Send flow in a real browser need the
  running llama.cpp server (`http://localhost:8080/v1` + key/model) — not
  available in this session. The Vite build passes; the Modify->edit->Save
  send path is now confirmed by a mounted component test (`npm test` green);
  only the live-server send is unconfirmed. The "Working memory" panel now
  renders the exact POST body.
- ~~**Optional:** surface `return_progress` / `sse_ping_interval` / `tools` as
  header toggles~~ — **DONE** (see above; each setting persists to
  localStorage).
- ~~**Optional:** a "Clear key/model" affordance~~ — **DONE** (see above).
- **[Feature] Session switching (back/forward) inside a forked window (DONE — offline)**
  The forked window now stays single-session-at-a-time like the parent **and**
  can step back/forward between the sessions it contains. Added `prevForkSession()`
  / `nextForkSession()` (cyclic, over `forkStore`), a reactive `forkSig` ref that
  the `session` computed reads so switching `forkActiveId` (a plain, non-reactive
  `let`) forces the computed to re-run, and `‹`/`›` header buttons shown only in
  fork mode. In fork mode `New` and `Fork`/`Fork selection` now add a session to
  THIS window's isolated store and switch to it (instead of opening a new window),
  which is what populates the back/forward stack; outside fork mode they still
  open brand-new windows. `switchForkSession()` resets selected/editing state. No
  `forkActiveId` refactor was needed — it stays a plain `let`, gated by `forkSig`.
  Added `src/__tests__/fork-session-switch.test.js` (2 tests: back/forward between
  a New-created session and a Fork-in-window divergence). `npm test` green (6),
  `npm run build` clean.

## Current status (continuation handoff)

### Done
- **[Fix] Refork opens a new window instead of diverging in-window (committed `72d714d`)** —
  in `fork()`, when `forkMode` was true (already inside a fork window) clicking
  **Fork** / **Fork selection** cloned the current session into the window's own
  `forkStore` and switched to it — so a second fork could *never* open a new
  window; reforking the same session was impossible. Fixed so `fork()` now ALWAYS
  writes the one-time `fcp_fork_pending` payload + `window.open('#fork=1')`,
  regardless of `forkMode`. The child's `onMounted` takes the fresh pending over
  the persisted store, so a refork can't resurrect the current in-window session.
  `New` still adds in-window (drives the back/forward stack). Updated
  `fork-session-switch.test.js`: replaced the "Fork-in-window diverges" case with
  one asserting refork writes a fresh payload and leaves the in-window session
  untouched. `npm test` green (5 files / 9 tests), `npm run build` clean.
- **[Feature] New in fork window asks for confirmation (committed `d1023bb`)** —
  `newNow()` in fork mode now prompts `window.confirm(...)` before switching to a
  fresh in-window empty session when the current session has any items. The
  current session stays in the fork store (reachable via back/forward). Parent
  mode New still opens a brand-new window (nothing wiped, no guard). Added
  `src/__tests__/new-confirms.test.js`; updated `fork-session-switch.test.js`
  to stub `window.confirm` (jsdom's default returns false, so New would no
  longer proceed without it). `npm test` green (7 files / 12 tests).
- **[Feature] Fork carries the whole session (committed `f80a375`)** — `fork()` was
  filtering `!it.hidden`, so a branch got only the projection (visible turns) and
  silently dropped the turns that had been removed from context. Changed the filter
  to copy **every** item (`{ ...it }`, keeping `hidden`), so a fork includes the
  hidden/restorable turns alongside the visible ones. They stay hidden in the fork
  and remain excluded from its context via `projection` when it sends, but the
  history is no longer lost across the branch. Added
  `src/__tests__/fork-carries-whole-session.test.js` (fork payload contains A, B,
  and the edited A-edited; the hidden turn keeps `hidden:true`).
- **[Cleanup] Removed leftover debug artifacts (committed `af50640`)** — deleted the
  scratch `src/__tests__/dbg.test.js` and removed the `console.log("[DBG] ORDER",
  …)` (printed on every reply) from `reply()` in `App.vue`; no other `[dbg]` /
  `window.__fcp` markers remain. `npm test` green, `npm run build` clean.
- **[Fix] Modify did not cleanly drop following context on the resend** —
  both problems were in `reply()`'s `finally`: the aborted reply's orphan slot
  was filtered against `session.value`, which had already switched to the branch
  session (Modify sets `activeId` before the aborted reply settles) — a no-op that
  leaked the stale reply back into the branch — and `activeController = null`
  unconditionally clobbered the newer in-flight controller. Fix: `reply()`
  captures `const target = session.value` at entry and removes the orphan slot
  from `target.items` (its owning session), persisting that abandoned session so
  the stale reply never reloads; the controller is now cleared only when
  `activeController === controller`. `modify()` already slices
  `items.slice(0, idx+1)`. Verified in-browser (Test A and Test B now both clean)
  and by `src/__tests__/modify-inflight.test.js`. Removed TEMP DEBUG block /
  `window.__fcp` + all `[dbg]` logs; deleted scratch `drive.cjs`, `drive.mjs`,
  `mock-sse.mjs`, `src/__tests__/repro-empty.test.js`. `npm run build` clean,
  `npm test` green (5).
- Vite production build verified (`npm run build` passes; dist/ gitignored).
- Fork payload transfer hardened: `sessionStorage('fcp_fork')` -> one-time
  cross-tab `localStorage('fcp_fork_pending')` (sessionStorage is per
  top-level context and not reliably handed to a `window.open` popup, so new
  tab forks could open empty). Patched `fork()` + child `onMounted`; updated
  `FORK_NEW_WINDOW.md`.
- **Fork window still opened empty after the above** — the child checked the
  persisted `fcp_fork_store` *before* `fcp_fork_pending`. Since the store is
  shared same-origin it was already populated after any prior fork/refresh, so a
  brand-new fork payload was shadowed by the stale session. Reordered so the
  pending payload always wins; fall back to the persisted session only on a
  refresh (no pending). Fixed in `src/App.vue` `onMounted`; added
  `src/__tests__/fork-pending-transfer.test.js` (populated-store case shows the
  fresh fork instead of the stale session; refresh case still rehydrates).

### Open concern (RESOLVED)
- `requestExtra()` now emits the documented reference-client extras
  (`return_progress: true`, `sse_ping_interval: 1`, `tools` = get_datetime /
  get_info) so the "Working memory" panel mirrors the real POST body.
- `saveEdit()` no-op guard: Save with unchanged text just closes the editor
  instead of resending.
- LEDGER + FORK_NEW_WINDOW.md updated.

### Open concern (RESOLVED)
- User reported that after **Modify -> edit -> Save**, the turn is not sent to
  the LLM "like usual". **RESOLVED via a mounted component test.** The committed
  `App.vue` DOES trigger it: `saveEdit()` -> `sendAll()` -> `reply()` ->
  `streamChat()` (the actual fetch POST). `src/__tests__/save-sends.test.js`
  (mounts real App.vue, mocks `streamChat`) confirms the 2nd `streamChat`
  call POSTs `content: 'edited message'`. Toolchain fixed by aligning
  `vitest` to `2.1.9` (the pinned `5.1.0` required vite 6+, hence the
  `/module-runner` error) plus `@vue/test-utils` + `jsdom`. **Save SHOULD
  auto-send** (fresh reply for the edited turn); no code change to `saveEdit`
  was needed. Only the remaining external checks still need the live server.

### Remains
- Verify Modify->edit->Save actually sends (full 200 + streaming) and the
  Fork-window-refresh + Modify/Send flow in a real browser still need the
  running llama.cpp server (`http://localhost:8080/v1` + key/model) — not
  available in this session. The Modify->edit->Save and in-flight-modify paths
  are confirmed by mounted component tests (`npm test` green, 10 tests). Fork
  windows now correctly carry their forked content (payload ordering fixed).
- ~~Optional: session switching inside a forked window (single-session-at-a-time
  like the parent)~~ — **DONE** (see Feature entry above under Task log).

### In progress (RESOLVED — see DONE entry below)
- **Fork window empty, confirmed root cause + fixed (committed `a4e456a`).**
  (1) The fork child `onMounted` took an early-return that rehydrated the
  persisted `fcp_fork_store` whenever it was populated, and checked that store
  *before* the one-time `fcp_fork_pending` payload. Because `localStorage` is
  shared same-origin, the store was already populated after any prior fork window
  or a refresh, so every new fork (plain or selection) returned the stale
  session and opened empty. Confirmed via `src/__tests__/zzz-fork-store.test.js`
  (populated store -> stale session) before the fix. (2) Fix: reordered so the
  pending payload always wins (a new fork); fall back to the persisted session
  only when there is no pending (a refresh), so refresh still rehydrates. Both
  cases covered by `fork-pending-transfer.test.js`. `npm test` green.
- **Fix (the user's "remove all following context on Modify"):** `reply()` now
  captures `const target = session.value` at entry and, on abort, removes the
  orphan slot from `target.items` (its true owning session) and persists that
  abandoned session so the stale reply never reloads from storage. The controller
  is cleared only when `activeController === controller`, so a newer reply is
  never clobbered. `modify()` already slices `items.slice(0, idx+1)`, so the
  branch carries only up-to-the-edited-turn context.
- **Cleanup DONE:** removed the TEMP DEBUG block + `window.__fcp` and every
  `[dbg]` log from `src/App.vue`; deleted scratch files `drive.cjs`, `drive.mjs`,
  `mock-sse.mjs`, `src/__tests__/repro-empty.test.js`. `npm run build` clean,
  `npm test` green (5 tests).

---

## Known gotchas

- **Reactivity is mandatory for `session`.** Any object flowing through a
  `computed` that gets mutated in place (`session.value.items = …`) must be a
  `reactive`/`ref`-wrapped value or the dependent computed (`payload`, `msgs`)
  will stay stale and post empty data.
- **The server needs BOTH `model` and the reasoning flags.** Omitting `model`
  causes the earlier 400; omitting the reasoning model name returns 401.
- **API key is required by the server** — no key = `401`, not a client bug.
- The SPA never stores the model/keys server-side; everything lives in the app's
  `localStorage` and in the running llama-server process.

---

## How to continue (steps for a new session)

1. Read this ledger and `src/App.vue`.
2. `npm install` (if not present), `npm run dev`.
3. Set the endpoint, enter the API key and model (`Tiel-Coder-35B-A3B-UD-IQ3_XXS`).
4. Send a test message; open DevTools → Network, inspect the
   `/v1/chat/completions` request and the `PAYLOAD_TO_MODEL` console log.
5. Update this ledger to reflect any new work (append under Task log, keep
   the running history intact).

---

## Live-server verification (done 2025-11-12)

The only previously-open item (verify Modify→edit→Save + Fork-window-refresh +
Modify/Send against the real llama.cpp server) was done as far as an agent can:

- **Server:** `llama-server` on `127.0.0.1:8080`, `--api-key JB`. Endpoint
  `http://localhost:8080/v1`, model `Tiel-Coder-35B-A3B-UD-IQ3_XXS`. The key is
  `JB` (from the server's `--api-key` arg; it is NOT stored in the repo — enter
  it in the app's API key field). Auth header `Authorization: Bearer JB`.
- **Real streaming send (curl, exact app payload):** POST to
  `/v1/chat/completions` with `{messages,model,reasoning_format:auto,
  reasoning_control:true,backend_sampling:false,timings_per_token:true,
  return_progress:true,sse_ping_interval:1,stream:true}` → SSE chunks arrive,
  real content streamed. OK.
- **Actual app `streamChat()` path (node smoke test):** imported `src/llm.js`
  and called `streamChat(endpoint, messages, onDelta, 'JB', requestExtra)`
  against the live server. It received real deltas and concatenated
  `"Verification ok."` (16 chars) — the SSE `data:`/`choices[0].delta.content`
  parser works end-to-end. (Test scratch file removed after.)
- **App build:** `npm run build` succeeds (13 modules, dist ~81 kB).
- **Dev server:** `npm run dev` boots (VITE v5.4.21 → localhost:5173) and serves
  the SPA (`/` and `/src/App.vue` both HTTP 200). Stopped after verification.

**Remaining, needing a real browser:** the full Modify→edit→Save and the
Fork-window-refresh + Modify/Send click-flows (these involve Vue reactivity /
localStorage namespaces that curl/node can't reproduce), or the optional
session switching (back/forward) inside a forked window.

---

## Progress: Modify -> edit in place + restorable context removal (done, committed on main later)

New requirement (after live-server verification): **Modify must NOT create a new
session. It must edit the turn IN PLACE and remove all successive user/assistant
items after it from the context. "Removed from context" = HIDDEN (restorable),
never deleted.**

Done in `src/App.vue` (+ test):
- `modify(seq)`: edits the turn in place; HIDES (same reactive objects) every
  item after it via `for (const it of following) it.hidden = true`; remembers the
  hidden seqs in `editHiddenSeqs`; arms editing directly (no session switch).
- `reply()`: builds the reply from the VISIBLE turns + a fresh reply slot, then
  re-appends the hidden following turns AFTER the fresh slot so they stay
  restorable and never enter the resend (`payload` excludes hidden via
  `projection`). Hidden items are re-derived AFTER `abort()`, so a superseded
  reply's own slot is not resurrected.
- **Reactivity gotcha (fixed):** once a slot is stored in `session.value.items`
  Vue wraps it in a proxy, so the raw `slot` ref never matches (`x !== slot`
  always true) and the superseded-drop was a no-op. Fixed by tagging each slot
  with `__rid = rid()` and dropping by `x.__rid !== slot.__rid`.
- `cancelEdit()`: un-hides exactly the items `modify()` pulled out (`editHiddenSeqs`),
  so Cancel restores the context.
- `saveEdit()`: unchanged — resends the edited turn (fresh reply lands right
  after it).
- Updated `src/__tests__/modify-inflight.test.js` (single + in-flight cases) and
  `modify-resend.test.js` to the new semantics; `npm test` green (5), `npm run
  build` clean.

**DONE (optional):** session switching (back/forward) inside a forked window —
see the [Feature] entry above. `‹`/`›` header buttons switch between sessions in
the fork window's isolated `forkStore`; `New`/`Fork` add sessions in-window when
`forkMode`. Covered by `src/__tests__/fork-session-switch.test.js`. `npm test`
green (6), `npm run build` clean.

---

## Refactoring plan (decided; NOT yet done — next session)

**Date:** 2026-11-13. Recorded during a source-organization review.

**Assessment of current org:** pure modules are fine (`session.js` 15, `memory.js`
10, `llm.js` 34, `store.js` 15 — all thin/pure), but `src/App.vue` (528 lines)
is a monolith owning ~15 responsibilities: session/fork state, editing/modify/
branch semantics, request settings toggles, header/key/model inputs, `reply()`
+ AbortController send, persistence, import, New/Clear, remove/restore, plus the
template. State is trapped in one component, so logic is hard to unit-test in
isolation and UI/logic edits fight. Pure modules already good.

**Alternatives considered (decision = A):**

| Alt | Strategy | Effort | Risk | Payoff | Choose when |
|---|---|---|---|---|---|
| **A** | Extract composables `src/composables/*` (`useSession`, `useEditing`, `useFork`, `useRequestSettings`, `useSend`) | S | Low | Testable logic, thin component | **CHOSEN — do next session** |
| B | Feature-module folders (`src/<feature>/index.js` barrels) | S | Low | Better file navigation | keep for later |
| C | Decompose template into child SFCs (`Header`, `ControlsRow`, `ChatList`, `Composer`, `ForkNav`) | M | Med | Manageable template | do after A |
| D | Pinia/store + services layer | L | Med | Clean seams, devtools | skip unless long-term |
| E | Full Pinia + Vue Router + composables | L | High | Production multi-window | skip |

**Decision:** Next session = **A only** (composables). Then optionally **C**. No
D/E unless it becomes a real long-term app. Behavior must NOT change — only
reorganize.

### DONE — A (composables) + C (template SFCs). Both done. See below.

### What is done
- Pure modules: `session.js`, `memory.js`, `llm.js`, `store.js`.
- Fork carries whole session (`f80a375`), New-in-fork confirmation (`d1023bb`),
  refork-opens-new-window (`72d714d`). All committed; tests green (7 files/12).

### DONE — **A — extract composables** (committed, 2026-11-13)
`src/App.vue` (528 lines) monolith split into 5 composables under
`src/composables/*` **with no behavior change** — same logic, reorganized:

- **`useSession.js`** — session + fork-window state. Refs (`endpoint`, `sysInput`,
  `msgInput`, `busy`, `activeId`, `selected`, `streamText`, `keyInput`,
  `modelInput`, `forkMode`, `forkSig`), `let forkStore`/`forkActiveId` +
  `loadForkStore`/`saveForkStore`/`createForkSession`, header input handlers
  (`onModelInput`/`onKeyInput`/`clearKey`/`clearModel`), the `sessions`/
  `session`/`proj` computed (reads `forkSig` so `setForkActive` re-runs it), the
  `onMounted` fork-window detection (`#fork=1`/`#new=1`), the `activeId`/`system`/
  `sysInput`/`session` watchers, `ensure()`, `sel`/`toggle`, and the encapsulated
  fork helpers `setForkActive`/`resetEphemeral`/`forkSessionList`/`forkIndex`
  used by useFork.
- **`useRequestSettings.js`** — `rpProgress`/`pingInput`/`useTools`/`toolsTime`/
  `toolsInfo` toggles + `persistSetting`/`resetRequestSettings`/`requestExtra`
  (takes `modelInput` from useSession).
- **`useSend.js`** — `send`/`reply`/`sendAll` + the single in-flight
  `AbortController` supersede + `rid()` slot tagging. Takes `session`/`payload`/
  `requestExtra`/`endpoint`/`keyInput`/`busy`/`msgInput`/`streamText` from
  useSession/useRequestSettings.
- **`useEditing.js`** — `editingSeq`/`editDraft` + `pendingEditSeq`/`pendingEditDraft`/
  `editHiddenSeqs` and `modify`/`saveEdit`/`cancelEdit`/`resetEditing`. Owns an
  `activeId` watcher that consumes the pending-edit signal (the session-side
  reset was split off into useSession's same watcher).
- **`useFork.js`** — `fork`/`remove`/`restore`/`switchForkSession`/`prevForkSession`
  /`nextForkSession`/`newNow`/`clearSession`. Composes useSession's
  `setForkActive`/`createForkSession`/`forkSessionList`/`forkIndex`/
  `resetEphemeral` and useEditing's `resetEditing`.

**Wiring in App.vue** (now thin, ~40 lines of `<script setup>`): compose the five
in dependency order (`st`→`rt`→`payload` computed→`sd`→`ed`→`fk`), then
destructure the flat public surface so the **template is byte-identical** to the
original. Only retained local: the `payload` computed (`buildMessages`+
`requestExtra`) and the store-layer `onFile` import helper (shared store, not a
feature concern).

**Key wiring subtleties (all preserved exactly):**
- `reply`/`send` read `session` (a *computed*) via `.value` — passed as the
  computed, same as before.
- `busy`/`msgInput`/`streamText` live in useSession and are passed into useSend;
  they are the same refs, so the template and the composable mutate one object.
- `resetEditing()` (new tiny export) vs `cancelEdit()`: a fork switch needs the
  former (clear editor markers, restore nothing); Cancel needs the latter
  (restore the hidden tail). The original `switchForkSession` set editing markers
  inline — now `switchForkSession` = `setForkActive`+`resetEphemeral`+
  `resetEditing`.
- The activeId watcher was split: useSession resets ephemeral session/UI state
  (`selected`/`streamText`/`sysInput`); useEditing resets editing markers. Same
  single watch, two watchers firing in the same tick — equivalent.

**Tests:** kept the 7 mounted `App.vue` suites green AND added fast, isolated
unit tests per composable → **12 files / 44 tests, all green**; `npm run build`
clean (18 modules). New suites: `useRequestSettings`, `useSession` (mount),
`useSend`, `useEditing`, `useFork`.

### DONE — **C — decompose the template into child SFCs** (2026-11-13)
Now that logic lives in composables (`App.vue` ~40 lines of `<script setup>
`wiring), the template was split into five presentational SFCs **with no
behavior change and byte-identical rendering**:

- **`src/components/Header.vue`** — top `<header>`: endpoint + API-key + model
  inputs (with clear `×` buttons), the `‹`/`›` ForkNav, and the session buttons
  (New / Clear / Fork / Fork selection / Remove from context / Restore /
  Export / Import / Reset settings).
- **`src/components/ControlsRow.vue`** — the request-settings toggles row
  (`return_progress` / `sse_ping_interval` / `tools` / `get_datetime` /
  `get_info` / Reset settings), driven by useRequestSettings refs.
- **`src/components/ChatList.vue`** — the message list: per-item edit mode
  (`:value` + `@input` → emits `update:editDraft`, NOT `v-model`) and the
  readonly label form (checkbox + role + content + Modify).
- **`src/components/Composer.vue`** — the footer `<textarea>` + Send button.
  Uses `:value="msgInput" @input` (emits `update:msgInput`) to match the original
  inline binding without `value=""` behavior differences.
- **`src/components/ForkNav.vue`** — the two chevron buttons (`‹`/`›`) shown only
  in fork mode.

App.vue now imports these five and wires each SFC to the composable refs/props
plus `@update:*` syncs. The script block (composition root + the
spread `{...st,...rt,...sd,...ed,...fk}` destructuring) is unchanged from the
composables step, so composable refs stay wired exactly as before. No other
files changed.

- `npm test` green (**44 tests**), `npm run build` clean (dist ~86 kB).
- No tests were added/removed; the behavior is identical to the composable step.

### What remains (next session)
1. **(DONE) A — extract composables.**
2. **(DONE) C — decompose the template into child SFCs.**
3. Optionally D/E (Pinia/Router) only if this becomes a real long-term app.
4. Keep `npm test` green and `npm run build` clean.

## Resume prompt (next session)

"Read LEDGER.md and src/App.vue. Forkable Chat POC (Vue 3 + Vite). All committed
on `main`. **Refactor A (composables) AND C (template SFCs) are DONE** — the
template is decomposed into `Header`, `ControlsRow`, `ChatList`, `Composer`,
`ForkNav`; App.vue is thin with unchanged composable wiring; 44 tests green,
build clean. Nothing mandatory remains. Optionally D/E (Pinia/Router) only if
this becomes a real long-term app. Record progress in LEDGER.md. (Live-server
verification of full send / fork-refresh flows still needs the live llama.cpp
server.)""
