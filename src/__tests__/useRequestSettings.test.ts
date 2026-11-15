import { describe, it, expect, beforeEach } from 'vitest'
import { ref, type Ref } from 'vue'
import { useRequestSettings } from '../composables/useRequestSettings'

let _s: Record<string, string> = {}
const mem = {
  getItem: (k: string) => k in _s ? _s[k] : null,
  setItem: (k: string, v: unknown) => { _s[k] = String(v) },
  removeItem: (k: string) => { delete _s[k] },
  clear: () => { _s = {} },
}
Object.defineProperty(globalThis, 'localStorage', { value: mem, configurable: true })

const mk = (modelInput: Ref<string> = ref('Tiel-Coder-35B-A3B-UD-IQ3_XXS')) => useRequestSettings({ modelInput })

describe('useRequestSettings', () => {
  beforeEach(() => { _s = {} })

  it('emits the documented default working extras', () => {
    const { requestExtra } = mk()
    const extra = requestExtra()
    expect(extra.model).toBe('Tiel-Coder-35B-A3B-UD-IQ3_XXS')
    expect(extra.reasoning_format).toBe('auto')
    expect(extra.reasoning_control).toBe(true)
    expect(extra.backend_sampling).toBe(false)
    expect(extra.timings_per_token).toBe(true)
    // defaults mirror the reference-client body
    expect(extra.return_progress).toBe(true)
    expect(extra.sse_ping_interval).toBe(1)
    expect(extra.tools!.map(t => t.function.name).sort()).toEqual(['get_datetime', 'get_info'])
  })

  it('honours the toggles: drop return_progress / tools, custom ping', () => {
    _s['fcp_return_progress'] = 'false'
    _s['fcp_use_tools'] = 'false'
    _s['fcp_tool_time'] = 'false'
    _s['fcp_tool_info'] = 'false'
    _s['fcp_sse_ping_interval'] = '7'
    const { requestExtra } = mk()
    const extra = requestExtra()
    expect(extra.return_progress).toBeUndefined()
    expect(extra.tools).toBeUndefined()
    expect(extra.sse_ping_interval).toBe(7)
  })

  it('excludes a single tool when only one tool toggle is on', () => {
    _s['fcp_tool_info'] = 'false'
    const { requestExtra } = mk()
    const extra = requestExtra()
    expect(extra.tools!.map(t => t.function.name)).toEqual(['get_datetime'])
  })

  it('persistSetting stores a truthy value and removes on falsy', () => {
    const { persistSetting } = mk()
    persistSetting('fcp_x', 'yes')
    expect(_s['fcp_x']).toBe('yes')
    persistSetting('fcp_x', '')          // falsy -> remove
    expect(_s['fcp_x']).toBeUndefined()
  })

  it('resetRequestSettings restores defaults and drops the persisted keys', () => {
    const s = mk()
    s.rpProgress.value = false
    s.useTools.value = false
    s.toolsTime.value = false
    s.toolsInfo.value = false
    s.pingInput.value = '9'
    for (const k of ['fcp_return_progress', 'fcp_use_tools', 'fcp_tool_time',
                     'fcp_tool_info', 'fcp_sse_ping_interval']) localStorage.setItem(k, 'false')
    s.resetRequestSettings()
    expect(s.rpProgress.value).toBe(true)
    expect(s.useTools.value).toBe(true)
    expect(s.toolsTime.value).toBe(true)
    expect(s.toolsInfo.value).toBe(true)
    expect(s.pingInput.value).toBe('1')
    expect(_s['fcp_return_progress']).toBeUndefined()
    expect(_s['fcp_sse_ping_interval']).toBeUndefined()
  })
})
