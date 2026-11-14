# TypeScript Conversion Plan — Forkable Chat POC

Convert the whole JS POC to TypeScript (keep behavior 100% identical; this is a
typed refactor). Goal: **all source, config, and tests in TS**, `strict`
type-checking green, tests green, build green.

## Current state

- 15 files: pure modules (`session.js`, `memory.js`, `llm.js`, `store.js`),
  5 composables (`useSession`, `useRequestSettings`, `useSend`, `useEditing`,
  `useFork`), 5 SFCs (`Header`, `ControlsRow`, `ChatList`, `Composer`,
  `ForkNav`), `App.vue`, `main.js`, config (`vite.config.js`, `vitest.config.js`).
- ~1,860 lines app + ~1,030 lines tests.
- 44 tests pass, build clean, no dead code. Composables are thin and well-
  separated — good target for typed refs.

## Target state

- Every `.js` (except test scaffolding left as `.ts`) → `.ts`; config → `.ts`;
  `.vue` files → `<script lang="ts">` with typed props/emit.
- One shared `src/types.ts` (or `src/model.ts`) with the domain model types,
  imported everywhere instead of inline.
- `tsconfig.json` with `strict: true`; type-check via `vue-tsc --noEmit`
  (required — plain `tsc` cannot read `<script lang="ts">` inside `.vue`).
- Vite + Vitest already transpile TS; no build/test plumbing changes beyond the
  type-check script.

## Tooling changes (package.json)

- Add devDeps: `typescript`, `vue-tsc` (and `@types/vue` if needed — usually not,
  vue ships its own types).
- New script: `"typecheck": "vue-tsc --noEmit"`. Keep `test`, `build`, `dev`.

## tsconfig.json (proposed)

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noEmit": true,
    "jsx": "preserve",
    "importHelpers": false,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "allowImportingTsExtensions": false,
    "types": ["vue", "node"]
  },
  "include": ["src/**/*.ts", "src/**/*.vue", "src/**/*.d.ts"]
}
```

## Type model (introduce in `src/types.ts`)

- `MsgRole = 'system' | 'user' | 'assistant'`
- `ReplyState = 'sending' | 'receiving' | 'complete' | 'error'`
- `SessionItem = { seq: number; role: MsgRole; content: string; hidden: boolean; state?: ReplyState; __rid?: string }`
- `Session = { id: string; parent_id: string | null; system: string; items: SessionItem[] }`
- `ForkPayload = { system: string; items: SessionItem[] }`
- `ToolDef` + `RequestExtra` (optional server fields: `reasoning_format`,
  `reasoning_control`, `backend_sampling`, `timings_per_token`,
  `return_progress`, `sse_ping_interval`, `tools`)
- Return shapes for each composable (the public API surface).

## Phased plan (each phase = commit; verify before next)

| Phase | Work | Verify |
|---|---|---|
| 0 | Setup: install `typescript`+`vue-tsc`, write `tsconfig.json`, add `typecheck` script, create `src/types.ts` stub. | `npm run typecheck` (empty ok) |
| 1 | Pure modules: `session.ts`, `memory.ts`, `llm.ts`, `store.ts` with typed signatures + shared types. | `typecheck` clean on these |
| 2 | Composables: `useSession.ts`, `useRequestSettings.ts`, `useSend.ts`, `useEditing.ts`, `useFork.ts` — typed params/returns. | `typecheck` + `npm test` |
| 3 | `App.vue` + SFCs: `<script lang="ts">`, typed props/emit, drop the `null`-typed untyped props. | `typecheck` + `npm test` + `npm run build` |
| 4 | Config: `vite.config.ts`, `vitest.config.ts`; convert tests to `.test.ts`. | `npm test` + `typecheck` |
| 5 | Final: `npm run typecheck`, `npm test`, `npm run build` all green; reconcile `LEDGER.md`. | all green |

## Key TS considerations / gotchas

- `localStorage.getItem` returns `string | null` — guard defaults (e.g.
  `|| 'http://localhost:8080/v1'`, `|| ''`, `|| '1'`) so no `null` leaks into
  `.trim()`.
- Fork-window `let forkStore / forkActiveId` are plain `let` (deliberately
  non-reactive, read via `forkSig`). Type them as
  `Record<string, Session> | null` and `string | null`; keep the `forkSig`
  bump trick.
- `session.value` is `reactive(...)` of either a fork or parent session. Type the
  composable return's `session` as `Readonly<Ref<Session>>` (or just `Session`
  via the reactive proxy). SFC bindings read `session.items`, `it.seq`, `it.role`,
  `it.hidden`, `it.state`.
- `.vue` props currently typed `null` (untyped) → replace with a typed interface
  or `defineProps<{ ... }>()`; type `defineEmits`.
- App.vue `payload` computed (`Object.assign(...)`) → type as
  `RequestExtra & { messages: Msg[]; stream: boolean }`.
- `streamChat` `onDelta: (d: string) => void`, `extra: RequestExtra`,
  `signal: AbortSignal | undefined`.
- `window.open` returns `Window | null` — fine as-is.
- Tests: convert to `.test.ts`; the `ref('')` mocks become typed refs. Keep
  mocks minimal and typed to the composable input interfaces.

## Risks & mitigations

- `strict` may flag a few `null`/`undefined` spots in store/session — fix at the
  source, don't weaken `strict`.
- `.vue` typing with `vue-tsc` is slower/finicky — use `skipLibCheck` and iterate
  phase 3 with `typecheck` after each SFC.
- Don't change behavior; this is a type-layer refactor. Keep the byte-identical
  template and identical runtime wiring.

## Definition of done

`npm run typecheck` ✅, `npm test` (44/44) ✅, `npm run build` ✅, all files TS,
no `.js` left (except hand-written `.d.ts`), `LEDGER.md` updated.
