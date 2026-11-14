import { ref, type Ref } from 'vue'
import type { RequestExtra, ToolDef } from '../types'

/** Optional request settings surfaced as header toggles. They default to the
 * reference-client's documented-working values and are user-tweakable.
 * Depends only on `modelInput` (from useSession) for the `model` field. */
export interface UseRequestSettingsReturn {
  rpProgress: Ref<boolean>
  pingInput: Ref<string>
  useTools: Ref<boolean>
  toolsTime: Ref<boolean>
  toolsInfo: Ref<boolean>
  persistSetting(k: string, v: unknown): void
  resetRequestSettings(): void
  requestExtra(): RequestExtra
}

export function useRequestSettings({ modelInput }: { modelInput?: Ref<string> } = {}): UseRequestSettingsReturn {
  const rpProgress = ref(localStorage.getItem('fcp_return_progress') !== 'false')
  // '' means "use default (1)" for the interval input.
  const pingInput = ref(localStorage.getItem('fcp_sse_ping_interval') || '1')
  const useTools = ref(localStorage.getItem('fcp_use_tools') !== 'false')
  const toolsTime = ref(localStorage.getItem('fcp_tool_time') !== 'false')
  const toolsInfo = ref(localStorage.getItem('fcp_tool_info') !== 'false')

  function persistSetting(k: string, v: unknown) { if (v) localStorage.setItem(k, String(v)); else localStorage.removeItem(k) }

  // Restore the optional request settings to the documented default.
  function resetRequestSettings() {
    rpProgress.value = true
    useTools.value = true
    toolsTime.value = true
    toolsInfo.value = true
    pingInput.value = '1'
    for (const k of ['fcp_return_progress', 'fcp_use_tools', 'fcp_tool_time',
                     'fcp_tool_info', 'fcp_sse_ping_interval']) {
      localStorage.removeItem(k)
    }
  }

  function requestExtra(): RequestExtra {
    const extra: RequestExtra = {
      model: modelInput?.value,
      reasoning_format: 'auto',
      reasoning_control: true,
      backend_sampling: false,
      timings_per_token: true
    }
    // Optional extras, now user-controllable from the header toggles below.
    if (rpProgress.value) extra.return_progress = true
    const ping = Number(pingInput.value)
    if (Number.isFinite(ping) && ping >= 0) extra.sse_ping_interval = ping
    const tools: ToolDef[] = []
    if (toolsTime.value) {
      tools.push({ type: 'function', function: {
        name: 'get_datetime',
        description: 'Returns the current local date and time in ISO 8601 format, with the IANA time zone name',
        parameters: { type: 'object', properties: {}, required: [] as string[] }
      } })
    }
    if (toolsInfo.value) {
      tools.push({ type: 'function', function: {
        name: 'get_info',
        description: 'Get runtime info (OS name), may call when user asks about local files or shell commands',
        parameters: { type: 'object', properties: {}, required: [] as string[] }
      } })
    }
    if (useTools.value && tools.length) extra.tools = tools
    return extra
  }

  return {
    rpProgress, pingInput, useTools, toolsTime, toolsInfo,
    persistSetting, resetRequestSettings, requestExtra
  }
}
