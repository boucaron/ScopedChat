// Shared domain model for the Forkable Chat POC.
// One source of truth for types; every module/composable/SFC imports from here
// instead of repeating inline shapes. Pure type-layer — no runtime code.

/** Message role carried by chat items and built messages. */
export type MsgRole = 'system' | 'user' | 'assistant'

/**
 * Reply lifecycle state for an assistant item in flight. Absent means a settled
 * (non-streaming) item.
 */
export type ReplyState = 'sending' | 'receiving' | 'complete' | 'error'

/** A single chat item within a session. */
export interface SessionItem {
  seq: number
  role: MsgRole
  content: string
  hidden: boolean
  /** Optional in-flight reply state (see `ReplyState`). */
  state?: ReplyState
  /** Reply id, set once the assistant item is confirmed/finalized. */
  __rid?: string
}

/** A saved session (localStorage shape, mirrored by fork windows). */
export interface Session {
  id: string
  parent_id: string | null
  system: string
  items: SessionItem[]
}

/** Payload handed to a newly opened fork window (via `fcp_fork_pending`). */
export interface ForkPayload {
  system: string
  items: SessionItem[]
}

/** Optional server/request fields carried alongside the chat request. */
export interface RequestExtra {
  model?: string
  reasoning_format?: string
  reasoning_control?: boolean
  backend_sampling?: boolean
  timings_per_token?: boolean
  return_progress?: boolean
  sse_ping_interval?: number
  tools?: ToolDef[]
}

/** A tool definition forwarded to the backend under `extra.tools`. */
export interface ToolDef {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: {
      type: 'object'
      properties: Record<string, unknown>
      required: string[]
    }
  }
}
