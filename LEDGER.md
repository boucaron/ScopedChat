# LEDGER — Forkable Chat POC

Local continuation ledger. A future agent session can read this file to
understand the project, its current state, and what to do next — without the
original conversation. Keep it concise: state + what's next, not a commit diary.
For setup/usage (stack, commands, structure), see `README.md`.

---

## Project identity

- **Name:** `forkable-chat-poc` (package.json)
- **Stack:** Vue 3 (`<script setup>`) + Vite 5. No backend of our own — a thin
  SPA that POSTs to a llama.cpp OpenAI-compatible server.
- **Run:** `npm run dev` (Vite dev server). **Build:** `npm run build`.
  **Preview:** `npm run preview`. **Test:** `npm test` (vitest, jsdom).
- **State:** POC, kept deliberately small. All work committed on `main`;
  `npm test` green (14 files / 54 tests), `npm run build` clean (29 modules).
  **TypeScript conversion is COMPLETE** (Phases 0–6): source, composables, SFCs,
  configs, and tests are all `.ts`; `npm run typecheck` (vue-tsc) is clean.
  **Phase 6 hardening** applied: `useSend` now surfaces a failed stream as
  `state='error'` (previously the settle-block overwrote it with `'complete'`),
  and `llm.ts`'s SSE parsing is fully typed.
  **Tooling** bumped `vue` → `3.5.45` (from `^3.4.0`); typecheck/test/build still
  green. Docs consolidated: `README.md` (usage) + `LICENSE` (0BSD) added;
  `PLAN_TYPESCRIPT.md` / `TS_CONVERSION_STATUS.md` removed.

## Files

- `src/main.js` — app bootstrap (the one deliberately-kept `.js` file; everything
  else in `src/` is `.ts`).
- `src/session.ts` — immutable-ish helpers: `nextSeq`, `appendItem`, `hideItems`,
  `projection`, `uid`, `newSession`. Typed signatures (pure fns).
- `src/memory.ts` — shared `Msg` type + `buildMessages(session)` maps a session to
  the chat messages sent to the model (system + projected user/assistant turns;
  empty content dropped).
- `src/llm.ts` — `streamChat(...)` — SSE streaming fetch to `<endpoint>/chat/completions`.
- `src/store.ts` — localStorage-backed persistence for sessions (`fcp_sessions`)
  and active id (`fcp_active`); import/export helpers.
- `src/types.ts` — shared domain model imported across modules
  (`MsgRole`, `Msg`, `ReplyState`, `SessionItem`, `Session`, `ForkPayload`,
  `RequestExtra`, `ToolDef`).
- `src/App.vue` — composition root: wires the composables together and owns the
  store-layer import helper. `<script lang="ts">`; template composed of child SFCs.
- `src/composables/useSession.ts` — session + fork-window state, header inputs,
  persistence, fork isolation. Typed `UseSessionDeps` / `UseSessionReturn`.
- `src/composables/useRequestSettings.ts` — request toggles + `requestExtra()` payload builder.
- `src/composables/useSend.ts` — send / streaming reply with a single in-flight
  `AbortController` (latest edit wins).
- `src/composables/useEditing.ts` — inline modify / save-edit / cancel-edit lifecycle.
- `src/composables/useFork.ts` — fork / remove-restore / fork-window back-and-forward / New / Clear.
- `src/components/*.vue` — `Header`, `ControlsRow`, `ChatList`, `Composer`, `ForkNav`
  (presentational SFCs, all `<script lang="ts">` with typed props/emit).
- Configs converted to TS: `vite.config.ts`, `vitest.config.ts` (root files are
  outside tsconfig `include`, transpiled by esbuild, not checked by vue-tsc).

## Runtime config (server-side, NOT in this repo)

The SPA talks to a llama.cpp server.

- **Endpoint (default in App.vue):** `http://localhost:8080/v1`
- **API key:** REQUIRED by the server (`401` without it). Entered in the app's
  "API key" field, persisted in `localStorage` under `apiKey`.
- **Model:** `Tiel-Coder-35B-A3B-UD-IQ3_XXS` (the loaded model). Entered in the
  app's "model" field, persisted under `model`.
- **Model family:** a "reasoning" model — requests must include reasoning flags,
  set via `requestExtra()` in `useRequestSettings.ts`.

## Request payload that works

POST `/v1/chat/completions`, auth header `Authorization: Bearer <apiKey>`.
The app posts `messages` + `stream:true` plus the flags below via `requestExtra()`.

```json
{
  "messages": [ { "content": "test", "role": "user" } ],
  "stream": true,
  "model": "Tiel-Coder-35B-A3B-UD-IQ3_XXS",
  "reasoning_format": "auto",
  "reasoning_control": true,
  "backend_sampling": false,
  "timings_per_token": true,
  "return_progress": true,
  "sse_ping_interval": 1,
  "tools": [ { get_datetime }, { get_info } ]
}
```

`return_progress`, `sse_ping_interval`, and the two `tools` are optional extras
surfaced as header toggles (defaults reproduce the body above). The "Working
memory" panel in the app renders this exact POST body.

---

## Current state

**Everything is done.** The planned refactor (composables + child SFCs) is
complete with **no behavior change**. The earlier TS conversion artifacts
(`PLAN_TYPESCRIPT.md`, `TS_CONVERSION_STATUS.md`) have been retired — their
content is consolidated here and in `README.md`. Docs now also include
`README.md` (usage) + `LICENSE` (0BSD); the last tooling change bumped `vue`
to `3.5.45`, verified green.

- **Composables** (`src/composables/*`): `useSession`, `useRequestSettings`,
  `useSend`, `useEditing`, `useFork`. Same logic as the original `App.vue`
  monolith, just reorganized and independently unit-testable.
- **Child SFCs**: template split into `Header`, `ControlsRow`, `ChatList`,
  `Composer`, `ForkNav`; `App.vue` is now a thin composition root.
- **Key behaviors:** fork always opens a new window; fork carries the whole
  session (hidden/restorable turns included); inline Modify edits a turn in place
  and hides the following turns from context (restorable via Restore); a newer
  edit/save aborts and supersedes any in-flight reply (latest wins); forked
  windows are isolated from the parent's shared store and can step back/forward.
- **Tests:** 14 files / 54 tests, all green (added `buildMessages`, `store`, and
  `useSend` error-path unit tests in the hardening phase).

**Open concern (not a code bug):** the remaining end-to-end verification — full
Modify→edit→Save and Fork-window-refresh + Modify/Send flows in a **real
browser** — still needs the running llama.cpp server (`http://localhost:8080/v1`
+ key/model), which isn't available in this session. Offline behavior is fully
covered by mounted component tests.

---

## What remains

- **`npm audit` is not clean** — 13 dev-only tooling vulns (none in runtime
  `vue`). Two clusters, neither actioned yet:
  - **Cluster A (moderate, safe fix):** `@vue/test-utils` → `js-beautify` →
    `glob`/`editorconfig`, and `vue-tsc` → `minimatch`. Clear with an `overrides`
    block in package.json — zero breakage. **Pending decision.**
  - **Cluster B (incl. 1 critical):** `tinypool` prototype-pollution **RCE**,
    `@vitest/mocker` path-traversal/injection, `esbuild` dev-server amplification,
    all under `vitest`/`vite`. Only clears via major bumps (`vitest` 2→5,
    `vite` 5→8, `vue-tsc` 3.x) — breaking, needs full re-verify. Left as-is;
    low real-world risk on a local-only dev server. **Pending decision.**

---

## Known gotchas

- **Reactivity is mandatory for `session`.** Objects mutated in place after
  flowing through a `computed` must be `reactive`/`ref`-wrapped or dependent
  computed values (`payload`, `msgs`) stay stale and post empty data.
- **The server needs BOTH `model` and the reasoning flags.** Omitting `model`
  returns 400; omitting the reasoning model name returns 401.
- **API key is required by the server** — no key = `401`, not a client bug.
- The SPA never stores model/keys server-side; everything lives in the app's
  `localStorage` and the running llama-server process.

---

## How to continue

1. Read this ledger and `src/App.vue`.
2. `npm install` (if not present), `npm run dev`.
3. Set the endpoint, enter the API key and model (`Tiel-Coder-35B-A3B-UD-IQ3_XXS`).
4. Send a test message; open DevTools → Network, inspect the
   `/v1/chat/completions` request and the `PAYLOAD_TO_MODEL` console log.
5. Keep this ledger short: append only the net-new state, don't re-log history.
