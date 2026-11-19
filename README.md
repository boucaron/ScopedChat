# ScopedChat

A small **Vue 3** proof-of-concept chat app. Its goal is to build a chat where
the **items of a session can be removed and restored from the model's context**
— without ever deleting them from the session — and to keep that working in
compatibility with three operations: **modifying an existing item** inline, the
**classic fork** into a new branch, and a **fork variant where you choose exactly
which items to keep** in the new context.

It's a thin SPA — it doesn't run its own model. It posts to a
[llama.cpp](https://github.com/llama-kiss/llama.cpp) OpenAI-compatible server
(`/v1/chat/completions`) that streams replies back over SSE.

## Screenshot

![ScopedChat](ScopedChat.png)

## Why

Conversations accumulate information, but not all accumulated information remains
useful. Early assumptions become obsolete. Experiments fail. Requirements change.
The model may keep reasoning from information that is no longer relevant or
correct. Most chat interfaces offer limited control over this accumulated context.

ScopedChat explores another approach: **preserve the entire conversation
history, but let the user explicitly curate what the model receives.**

The model is only as good as its context, so this comes down to three priorities,
in order — quality first, then size, then performance.

1. **Quality.** The biggest risk is *contamination*: feeding the model stale,
   contradictory, or wrong turns that muddy its reasoning and poison its next
   reply. Being able to drop a turn from the model's context (while keeping it in
   the stored session) is the primary lever.
2. **Size.** A smaller context is cheaper and less dilutive — fewer tokens, and
   less chance of burying the signal in irrelevant history.
3. **Performance.** Smaller context means faster generation and snappier
   reactivity; both the model and the UI respond more quickly.

`buildMessages` makes this explicit and honest: the very same function that
renders the visible **Working memory** panel is what actually gets POSTed to the
model, so you always see and control exactly what it's reasoning over.

## Features

- **Context control (remove/restore).** The core lever: remove turns from the
  model's context — *without* deleting them from the session — and restore them
  any time. A removed turn stays stored and can be brought back into the
  conversation whenever you like (`hideItems`/Restore).
- **Inline edit.** Modify a turn; the following turns are hidden from the
  model's context (restorable via *Restore*). A newer edit/save aborts and
  supersedes any in-flight reply (latest wins).
- **Classic fork.** Forking a turn always opens a fresh window; the source
  session is left untouched, and the fork carries the whole session — hidden /
  restored turns included.
- **Selective fork.** Choose which items to keep — a forked window opens with
  only the turns you selected.
- **Fork-window isolation.** Forked windows don't share the parent's live store;
  they can step back/forward through the sessions they contain.
- **Streaming replies** with a single in-flight `AbortController` per session.
- Fully **TypeScript** (typed source, composables, SFCs, configs, and tests).

**Why this isn't a normal chat app:** most treat the conversation as an append-only log that *becomes* the context. Here the context is a **curatable** artifact — you choose what the model sees, drop noise, branch history, and keep only what's relevant.

## Stack

- **Vue 3** (`<script setup>`) + **Vite 8**
- **TypeScript** 5.9, checked with `vue-tsc` (`strict`)
- **Vitest** 5.1 + **@vue/test-utils** (jsdom), **14 files / 54 tests**
- **No UI framework** — pure Vue components and plain HTML/CSS, so the look and
  feel is easy to customize without fighting a component library.

## Getting started

```bash
npm install          # install dependencies

npm run dev          # start the Vite dev server
npm run build        # production build -> dist/
npm run preview      # preview the production build locally (portable run; serve dist/ with any static host)
npm test             # run the Vitest suite

npm run typecheck    # type-check with vue-tsc (no output = clean)
```

### Requirements

- Node 22+ (developed on Node 22; Vite 8 also supports Node 20.19+)
- A running llama.cpp server exposing the OpenAI-compatible endpoint.
  The endpoint is **editable and persisted** in the app's header (it remembers
  your last value across reloads), so you can point the app at *any* llama.cpp
  server, not just `http://localhost:8080/v1`. Enter the **endpoint**, **API key**
  (required by the server — no key returns `401`), and **model** there.
- To run it as a static bundle (no dev server), `npm run build` then serve `dist/`
  (e.g. `npm run preview`, or any static file server). It is a plain SPA: it must
  run over `http(s)://` — not `file://` — because it is served as static files.
  (The endpoint/API-key/model are stored in `localStorage`, which is per-origin.)
- **Development (`npm run dev`).** The Vite dev server (`localhost:5173`) hitting
  an inference server on another host (e.g. a LAN IP) triggers a CORS preflight
  that the server's missing `Access-Control-Allow-Origin` header would reject.
  `vite.config.ts` proxies `/v1` to `VITE_PROXY_TARGET` (default
  `http://192.168.178.56:8080`); under `import.meta.env.DEV` the SPA posts to a
  relative path, so dev requests stay same-origin and are forwarded server-side
  with no CORS. Set `VITE_PROXY_TARGET` to match your server (this overrides the
  default), and change the `/v1` mount if your endpoint path differs. For
  production/`preview`, the SPA posts the full endpoint directly, so the server
  must allow CORS (or be served from the same origin).
- **OpenAI-compatible mode:** the request-controls row (under the header) has an
  `OpenAI mode` toggle. When ON, the request OMITS the llama.cpp custom fields
  (`reasoning_format`, `reasoning_control`, `backend_sampling`,
  `timings_per_token`, `return_progress`, `sse_ping_interval`) and sends a plain
  OpenAI `/chat/completions` body — so it works with llama.cpp's OpenAI-compatible
  server, vLLM, LM Studio, LiteLLM, and similar. The `tools` field already uses the
  standard OpenAI format on both; leave `OpenAI mode` OFF for the reference
  llama.cpp reasoning body.

## Project structure

```
src/
  main.js                 # app bootstrap (the one deliberately-kept .js file)
  App.vue                 # composition root (wires the composables together)
  types.ts                # shared domain model (Session, SessionItem, ForkPayload, RequestExtra, ToolDef)
  memory.ts               # shared Msg + buildMessages(): session -> request message list
  session.ts              # immutable-ish session helpers (nextSeq, appendItem, hideItems, projection)
  llm.ts                  # streamChat(): SSE streaming fetch to the endpoint
  store.ts                # localStorage-backed session persistence + import/export
  composables/
    useSession.ts         # session + fork-window state, header inputs, persistence
    useRequestSettings.ts # request toggles + requestExtra() payload builder
    useSend.ts            # send / streaming reply (single in-flight AbortController)
    useEditing.ts         # inline modify / save-edit / cancel-edit lifecycle
    useFork.ts            # fork / remove-restore / back-and-forward / New / Clear
  components/             # Header, ControlsRow, ChatList, Composer, ForkNav
  __tests__/              # Vitest suites (14 files, 60 tests)
```

## How it works

- `useSend.reply` appends a fresh assistant slot, then streams deltas into it via
  `streamChat`. A newer edit/save aborts the current `AbortController`, so only
  the latest reply completes (any aborted slot is dropped).
- `buildMessages` (in `memory.ts`) builds the request body: the optional system
  line plus every visible, non-empty user/assistant turn — `projection` drops
  turns removed from the context. Both `App.vue`'s request payload and the actual
  POST go through this single function, so the "Working memory" panel always
  mirrors what's sent to the model.
- Persistence lives in `localStorage` (`fcp_sessions`, `fcp_active`); the
  import/export helper is owned by `App.vue` since it touches the store layer.

## Releases

- **`ts-conversion-complete`** — the current TypeScript version (Phases 0–6).
- **`javascript-version`** — the original JavaScript variant (no TypeScript):
  [open tag](https://github.com/boucaron/forkable-chat-poc/tree/javascript-version).

## License

Distributed under the **Zero-Clause BSD License (0BSD)** — see [LICENSE](./LICENSE).
