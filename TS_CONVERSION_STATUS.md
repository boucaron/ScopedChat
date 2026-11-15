# TypeScript Conversion — Status (as of Phase 2)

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

Verified green after Phase 2: `npm run typecheck` exit 0, `npm test` 44/44,
`npm run build` (23 modules).

## Done in source but NOT yet committed / not in a phase commit

- None currently. All of the above is committed and the working tree is clean.

## Remaining

- **Phase 3** (done, `34237d8`): `.vue` files → `<script lang="ts">`, typed
  props/emit: `App.vue`, `Header.vue`, `ControlsRow.vue`, `ChatList.vue`,
  `Composer.vue`, `ForkNav.vue`.
- **Phase 4** — config to `.ts`:
  `App.vue`, `src/components/{Header,ControlsRow,ChatList,Composer,ForkNav}.vue`.
  Plan: `defineProps<{ ... }>()` + `defineEmits<{ ... }>()`; type composable
  bindings; `payload` computed as `RequestExtra & { messages: Msg[]; stream: boolean }`;
  drop the null-typed props. Uses shared types from `../types`.
  **Done** (`34237d8`).
- **Phase 4** — config to `.ts`: `vite.config.js` → `vite.config.ts`,
  `vitest.config.js` → `vitest.config.ts`. Convert tests to `.test.ts`.
- **Phase 5** — final: verify `npm run typecheck` (0), `npm test` (44/44),
  `npm run build` (29 modules) — **all green after Phase 3 (`34237d8`)**; then
  `LEDGER.md` reconciled with the TS changes.

## Key gotchas learned (apply to remaining phases)

- Vite/Vitest runtime does NOT resolve `.js` → `.ts`; use extensionless specifiers
  in imports (`from '../session'`) so both vue-tsc and Vite resolve them.
- `import.meta.env` is untyped (vite/client not in tsconfig `types`); cast it
  `import.meta as unknown as { env?: Record<string, string | undefined> }`.
- LocalStorage `setItem` needs a `string` value: coerce with `String(x)`.
- TS does not narrow inside arrow closures, so capture a possibly-null variable in a
  local before mapping/filtering over it.
- `Ref`/`ComputedRef` are Vue types, not exported from `../types` — import them from `vue`.

- **Phase 3 gotcha — vue-tsc does NOT unwrap `Ref` props in child templates, but it
  DOES unwrap setup-local refs.** A child prop typed `Ref<T>` makes vue-tsc complain
  on template reads (`:checked="rpProgress"` etc.), yet the *runtime* auto-unwraps it,
  so adding `.value` to satisfy vue-tsc breaks the runtime. The consistent choice was
  to type child props as the **raw value types** (`string`/`boolean`/`Session`/…)
  and keep the parent bindings passing the setup-local refs as-is (vue-tsc unwraps
  those for both reads and writes — mirroring the original untyped-but-clean App.vue).
  Event handlers accept broad `(e: Event)` and cast `e.target`; `$emit`/typed emits
  use camelCase names while the parent template binds kebab-case (vue-tsc normalizes).
