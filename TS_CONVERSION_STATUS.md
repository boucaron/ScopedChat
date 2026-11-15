# TypeScript Conversion — Status (COMPLETE)

Source of truth for resuming the work in PLAN_TYPESCRIPT.md. Keep this file in sync.

## Done

- **Phase 0** (`b577c95`): tooling. `typescript` 5.9.3 + `vue-tsc` 2.2.12 as devDeps
  (plus `@types/node` 22 — the plan's `tsconfig.json` `types: ["vue","node"]`
  requires it). `typecheck` script = `vue-tsc --noEmit`. `tsconfig.json` written
  (strict, bundler, jsx preserve, skipLibCheck, noEmit). `src/types.ts` scaffolded
  with the shared domain model (`MsgRole`, `ReplyState`, `SessionItem`, `Session`,
  `ForkPayload`, `RequestExtra`, `ToolDef`).
- **Phase 1** (`ea8e8b3`): pure modules converted `.js` → `.ts` with typed
  signatures: `session.ts`, `memory.ts` (+ shared `Msg`), `llm.ts`, `store.ts`.
  strict fixes in `llm.ts` (header spread keeps `Authorization: string`; `res.body!`).
- **Phase 2** (`7096b86`): 5 composables converted `.js` → `.ts` with typed
  `UseXxxDeps` inputs + `UseXxxReturn` interfaces: `useSession`, `useRequestSettings`,
  `useSend`, `useEditing`, `useFork`. Kept the non-reactive fork store as
  `let ... Record<string,Session> | null` / `string | null` with the `forkSig`
  bump trick. strict fixes: `import.meta.env` cast, `String(forkActiveId)` for
  `setItem` null-coercion, `catch e` → string via `instanceof Error`, capture
  `editHiddenSeqs` into a local before the `.map` closure.
- **Phase 3** (`34237d8`): `.vue` files → `<script lang="ts">`, typed
  props/emit: `App.vue`, `Header.vue`, `ControlsRow.vue`, `ChatList.vue`,
  `Composer.vue`, `ForkNav.vue`.
- **Phase 4** (this commit): configs + tests to `.ts`.
  `vite.config.js` → `vite.config.ts` (`defineConfig` + `import vue from
  '@vitejs/plugin-vue'`), `vitest.config.js` → `vitest.config.ts`
  (`defineConfig` from `vitest/config`, **add `import vue from
  '@vitejs/plugin-vue'`** — the old inline `vue()` was unbound and made vitest
  crash with `vue is not defined` on startup). All 12 `src/__tests__/*.test.js`
  → `.test.ts` with the strict-mode type fixes below.
- **Phase 5** (final, this commit): `npm run typecheck` → 0, `npm test` → 44/44
  (12 files), `npm run build` → 29 modules. Status file is this one; `LEDGER.md`
  reconciled.
- **Phase 6** (harden, this commit): closed the last quality gaps. `llm.ts`
  typed the SSE stream (`res.body!` → runtime guard + typed SSE chunk). The
  `useSend` `finally` was clobbering an error slot's `state='error'` with
  `'complete'` — now it only settles to `'complete'` when not already `'error'`,
  so a failed stream is surfaced. Added unit tests: `buildMessages` (the shared
  message-builder contract both `App.vue` payload and the request body rely on),
  `store` (save/list/active/import round-trip), and a `useSend` error-path test
  (aborted stream → `state='error'`, `busy` cleared).

## Verified green (final)

`npm run typecheck` exit 0 · `npm test` 54/54 (14 files) · `npm run build` 29 modules.

## Phase 4 test/type fixes (recorded for reference)

- Root config files (`vite.*.ts`, `vitest.*.ts`) are outside tsconfig `include`
  (`src/**`) so `vue-tsc` does NOT typecheck them — Vite/Vitest transpile them via
  esbuild. The 12 `.test.ts` files ARE inside `src/**` and are strictly
  typechecked, so they must pass strict mode.
- `w.vm` / `w.vm.session` / `w.vm.activeId` cast to a local typed shape
  (`w.vm as unknown as AppVm`); `TestW` structural wrapper type carries find /
  findAll / vm for the App.vue tests.
- Composable dep objects cast to their `UseXxxDeps` (useSend/useEditing/
  useFork) since hand-built objects omit `parent_id` etc.
- `session = ref(reactive({ id, items: [], system }))` empty-items literal infers
  as `never[]`; cast the local ref to `Ref<Session>` (`as unknown as Ref<Session>`)
  and import `Ref` from `vue` + `Session` from `../types`.
- `vi.mock` factory callbacks typed (`_ep: string, _msgs: Msg[], onDelta`,
  `key/extra, signal: AbortSignal | undefined`); `new Promise<void>(...)` (the
  TS2794 "did you forget void" needs the explicit type arg).
- `let respond`/`RespondFn` typed for the controllable SSE mock; `vi.mocked(
  streamChat)` used wherever `.mock`/`.mockClear` is touched (the plain import is
  typed as the real fn, so `.mock` is missing without it).
- `localStorage.getItem(...)` → `JSON.parse(... as string)` (getItem is
  `string | null`); `.find(...)!` where the result is read; `.tools!` /
  `.model` non-null where a required-but-optionally-present field is read.
- `beforeEach` added to the imports of files that use it.
- `fork-session-switch.test.ts`: the original used `const streamSpy = vi.mocked(
  vi.hoisted(...))` then `vi.mock('../llm', () => ({ streamChat: streamSpy }))`.
  `vi.mock` is **hoisted to the top of the file**, so its factory captured the
  `const streamSpy` from its temporal dead zone → `ReferenceError: Cannot access
  'streamSpy' before initialization` (only surfaced once the config started
  letting vitest run). Fixed by inlining the `vi.fn` in the factory and
  `vi.mocked(streamChat)` after an `import { streamChat } from '../llm'`, the same
  pattern that works in `useSend.test.ts`.

## Key gotchas learned (apply to future work)

- Vite/Vitest runtime does NOT resolve `.js` → `.ts`; use extensionless specifiers
  in imports (`from '../session'`) so both vue-tsc and Vite resolve them.
- `import.meta.env` is untyped (vite/client not in tsconfig `types`); cast it
  `import.meta as unknown as { env?: Record<string, string | undefined> }`.
- LocalStorage `setItem` needs a `string` value: coerce with `String(x)`.
- TS does not narrow inside arrow closures, so capture a possibly-null variable in a
  local before mapping/filtering over it.
- `Ref`/`ComputedRef` are Vue types, not exported from `../types` — import them from `vue`.
- Config files must import their plugin (`@vitejs/plugin-vue`) before referencing
  it; an unbound `vue()` in `vitest.config.ts` makes vitest crash at startup.

## Phase 3 gotcha (recap)

- vue-tsc does NOT unwrap `Ref` props in child templates, but it DOES unwrap
  setup-local refs. A child prop typed `Ref<T>` makes vue-tsc complain on template
  reads (`:checked="rpProgress"` etc.), yet the *runtime* auto-unwraps it, so
  adding `.value` to satisfy vue-tsc breaks the runtime. The consistent choice was
  to type child props as the **raw value types** (`string`/`boolean`/`Session`/…)
  and keep the parent bindings passing the setup-local refs as-is (vue-tsc unwraps
  those for both reads and writes — mirroring the original untyped-but-clean App.vue).
  Event handlers accept broad `(e: Event)` and cast `e.target`; `$emit`/typed emits
  use camelCase names while the parent template binds kebab-case (vue-tsc normalizes).
