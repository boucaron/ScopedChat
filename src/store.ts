import type { Session } from './types'

/** In-memory store: persisted sessions keyed by id. */
type Store = Record<string, Session>

const RK = 'fcp_sessions'
const AK = 'fcp_active'

function all(): Store {
  try {
    return JSON.parse(localStorage.getItem(RK) || '{}') as Store
  } catch {
    return {} as Store
  }
}

function save(o: Store): void {
  localStorage.setItem(RK, JSON.stringify(o))
}

/** Last persisted active session id, or `null` if unset. */
export function loadActive(): string | null {
  return localStorage.getItem(AK)
}

export function setActive(id: string): void {
  localStorage.setItem(AK, id)
}

/** Session by id, or `undefined` when unknown/absent. */
export function getSession(id: string | null): Session | undefined {
  if (!id) return undefined
  return all()[id]
}

export function saveSession(s: Session): void {
  const o = all()
  o[s.id] = s
  save(o)
  if (!loadActive()) setActive(s.id)
}

export function listSessions(): Session[] {
  return Object.values(all())
}

export function exportAll(): void {
  const blob = new Blob([JSON.stringify({ sessions: all(), exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'sessions.json'
  a.click()
}

export function importAll(text: string): void {
  const { sessions } = JSON.parse(text) as { sessions: Store }
  if (sessions) {
    save(sessions)
    setActive(Object.keys(sessions)[0])
  }
}
