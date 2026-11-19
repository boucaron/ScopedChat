# LEDGER — ScopedChat

Local continuation ledger. A future agent session can read this file to
understand the project, its current state, and what to do next — without the
original conversation. Keep it concise: state + what's next, not a commit diary.
For setup/usage (stack, commands, structure), see `README.md`.

---

## Project identity

- **Name:** `scopedchat` (package.json). Renamed from `forkable-chat-poc`; the GitHub repo path `boucaron/forkable-chat-poc` is unchanged.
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

- **`npm audit`: clean (0 vulnerabilities), verified live.** The picomatch
  ReDoS advisory previously tracked (GHSA-fc5q-39xc-vjpf) is **not present** in
  npm's audit DB and is not resolvable on GitHub's advisory API (returns null /
  Not Found), so it does not flag the resolved picomatch 4.0.7. No fixable
  advisory remains either way; left as-is (dev-only; ReDoS needs a crafted glob
  pattern; no runtime `vue` exposure). Clusters A/B themselves remain applied and
  verified green (typecheck/test/build all pass).
  - **Cluster A — APPLIED (verified).** `overrides` in `package.json`: `glob`
    → `14.0.2`, `minimatch` → `11.0.1` (editorconfig + @vue/language-core get the
    patched minimatch transitively). Dependents declare ranges outside the fixes
    (`js-beautify` glob `^13`, `editorconfig` minimatch `~10.2`) — verified, not
    assumed: typecheck/test/build all green. Still active: @vue/test-utils →
    js-beautify → glob still resolves 14.0.2 / minimatch 11.0.1.
  - **Cluster B — APPLIED (verified).** Bumped devDeps `vite` 5→`8.3.8`,
    `vitest` 2→`5.1.0`, `vue-tsc` 2→`3.3.14`, plus `@vitejs/plugin-vue` 5→`6.0.11`
    (needed — plugin-vue 6.x is the line that supports vite 8). Cost was the
    breaking-change re-verify, now done. Why it clears cleanly:
    - **esbuild**: vite 8 dropped esbuild entirely (uses rolldown ~1.2.18); the
      dev-server amplification advisory is moot — no esbuild to pull. (Peer
      `esbuild ^0.27/0.28` is opt-in; not installed.)
    - **tinypool RCE** + **@vitest/mocker**: resolved by vitest 5.1.0
      (`@vitest/mocker` 5.1.0, patched tinypool).
    - Re-verified: `typecheck` clean (vue-tsc 3.3.14), `test` 54/54 (vitest
      5.1.0), `build` clean (vite 8.3.8). Environment supported it: node
      `v26.12.1` satisfies vite 8 (`>=22.12`) and vitest 5 (`>=26.0.0`); vitest
      5 needs `@types/node >=22` (have `^22.20.5`).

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

### Before testing: reset localStorage
The SPA persists state under `fcp_sessions` / `fcp_active` (plus the request toggles `fcp_return_progress`, `fcp_sse_ping_interval`, `fcp_use_tools`, `fcp_tool_time`, `fcp_tool_info`, and a one-time `fcp_fork_pending` payload). Inspect with `Object.keys(localStorage)`, then `localStorage.clear()` (or remove only the stale `fcp_*` keys) and reload; confirm no leftover `fcp_` entries and the app boots with no stale session.

1. Read this ledger and `src/App.vue`.
   - `npm audit` is now **clean (0 vulnerabilities)**; both clusters done.
     Nothing pending there.
2. `npm install` (if not present), `npm run dev`.
3. Set the endpoint, enter the API key and model (`Tiel-Coder-35B-A3B-UD-IQ3_XXS`).
4. Send a test message; open DevTools → Network, inspect the
   `/v1/chat/completions` request and the `PAYLOAD_TO_MODEL` console log.
5. Keep this ledger short: append only the net-new state, don't re-log history.

---

## Net-new state (audit re-check)

- **`npm audit` re-run: `found 0 vulnerabilities`.** Confirmed via `npm audit`,
  `npm audit db --json`, and GitHub's advisory API. The current npm audit DB has
  **no** picomatch/ReDoS advisory node; the slug `GHSA-fc5q-39xc-vjpf` (from an
  earlier draft) is not resolvable. Resolved picomatch stays `4.0.7` (vite 8,
  vitest 5, vue-tsc 3.3.14). No action; nothing pending. This makes the
  "What remains → npm audit" note consistent with step 1 (audit listed clean).
- **In-range dep bumps applied, PINNED to exact versions, verified green.**
  `vitest` 5.1.0→`5.1.1`, `jsdom` 31.0.0→`31.0.1`, `@vue/test-utils` 2.5.1→`2.6.0`
  (all devDeps; `save-exact`, so no `^` ranges). `@types/node` stays `^22.20.5`
  (22.20.5 is newest in-range; 26.x is a major skip) and `typescript` stays
  `^5.9.3` (7.0.2 is a major skip). Post-update verification: `npm audit` 0
  vulnerabilities; typecheck clean; `npm test` 54/54 on vitest 5.1.1; `npm run
  build` clean (vite 8.3.8, 30 modules). Security-critical resolution unchanged:
  picomatch 4.0.7, tinypool/@vitest/mocker still via vitest 5.1.1.

- **OpenAI-compatible mode added.** The SPA can now talk to any OpenAI-compatible
  inference server (llama.cpp OpenAI mode, vLLM, LM Studio, LiteLLM, ...).
  `useRequestSettings` gained an `openaiMode` ref (persisted as `fcp_openai_mode`,
  default OFF to preserve the reference llama.cpp body). When ON,
  `requestExtra()` OMITS the llama.cpp custom fields (`reasoning_format`,
  `reasoning_control`, `backend_sampling`, `timings_per_token`,
  `return_progress`, `sse_ping_interval`) and sends a plain OpenAI body
  (`model` + `messages` + `stream` + standard `tools`); OFF keeps the full
  llama.cpp body. `resetRequestSettings` now also clears it. No change needed in
  `llm.ts` — its SSE parser (`data:` lines, `[DONE]`, `choices[0].delta.content`)
  and `${endpoint}/chat/completions` path are already the standard OpenAI form.
  Added a toggle to `ControlsRow.vue` (with a `title` hint) and wired it through
  `App.vue`; added 3 tests. Suite **60/60**, typecheck clean, build clean.
  README documents the toggle; LEDGER updated.

---

## Where things stand

- SPA is **portable** (endpoint persisted in `localStorage`, can point at any
  server) and **protocol-flexible** (llama.cpp custom body by default; plain
  OpenAI-compatible body via the `OpenAI mode` toggle). Both run the same UI and
  SSE parser.
- `npm audit` clean (0); `typecheck` clean; `npm test` 60/60; `npm run build`
  clean (vite 8.3.8, 30 modules). Tag `portable-endpoint` marks the endpoint
  milestone.
- **CORS for dev (Option B).** `vite.config.ts` proxies `/v1` to
  `VITE_PROXY_TARGET` (default `http://192.168.178.56:8080`) and
  `streamChat` (via the new `resolveEndpoint`) posts a relative path under
  `import.meta.env.DEV`, so dev-mode requests are same-origin and forwarded to
  the inference server without a CORS preflight. Production/`preview` posts the
  full endpoint directly (server must allow CORS). README documented.
- Open item unchanged: full E2E in a **real browser** still needs the running
  llama.cpp/openai-compatible server (`http://<host>:8080/v1` + key/model).
  Offline behavior is fully covered by the mounted component tests.

- **Endpoint is now persistent (portable run).** `useSession.ts` now persists the
  header endpoint to `localStorage` under `fcp_endpoint` (precedence:
  `VITE_ENDPOINT` build-time default > last-used endpoint > the
  `http://localhost:8080/v1` default), trims it, and refills the default when
  cleared — so the built SPA can point at **any** llama.cpp server, not just the
  hardcoded one. Wired via a `watch(endpoint, …)` (Vue flushes on the next
  microtask, which is fine — microtasks complete before unload). `fcp_endpoint`
  is an `fcp_*` key, so the pre-test `localStorage` reset clears it too. Added 3
  tests to `useSession.test.ts` (defaults / persists+reload / trims-and-refills);
  suite now **57/57** green, typecheck clean, `npm run build` clean (vite 8.3.8,
  30 modules). README updated to document the portable `npm run preview` run and
  the per-origin `localStorage` caveat (SPA must run over `http(s)://`, not
  `file://`).
