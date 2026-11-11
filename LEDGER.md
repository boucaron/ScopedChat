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

The app currently sends the `messages` plus `stream:true` and the reasoning flags
(`model`, `reasoning_format`, `reasoning_control`, `backend_sampling`,
`timings_per_token`) via `requestExtra()`. The `tools`, `return_progress`, and
`sse_ping_interval` fields are **optional extras** the reference client sends —
NOT yet included in the app.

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

### TODO / open items

- Verify a full send succeeds (200/202 + streaming) after the reactive fix;
  confirm the "Working memory" panel updates live and matches the
  `PAYLOAD_TO_MODEL` console line.
- Optional: expose `return_progress`, `sse_ping_interval`, and `tools` as
  settings so the app can match the reference client payload fully.
- Optional: a "Clear key/model" affordance, and per-endpoint model storage.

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
