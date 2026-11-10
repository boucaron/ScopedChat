const RK = 'fcp_sessions', AK = 'fcp_active'
const all = () => { try { return JSON.parse(localStorage.getItem(RK) || '{}') } catch { return {} } }
const save = (o) => localStorage.setItem(RK, JSON.stringify(o))

export function loadActive() { return localStorage.getItem(AK) }
export function setActive(id) { localStorage.setItem(AK, id) }
export function getSession(id) { return all()[id] }
export function saveSession(s) { const o = all(); o[s.id] = s; save(o); if (!loadActive()) setActive(s.id) }
export function listSessions() { return Object.values(all()) }
export function exportAll() {
  const blob = new Blob([JSON.stringify({ sessions: all(), exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'sessions.json'; a.click()
}
export function importAll(text) {
  const { sessions } = JSON.parse(text)
  if (sessions) { save(sessions); setActive(Object.keys(sessions)[0]) }
}
