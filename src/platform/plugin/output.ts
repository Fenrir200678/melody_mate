import { ref } from 'vue'
import { DEFAULT_PLUGIN_OUTPUT } from '../../config/defaults'
import type { PluginSession } from '../../core/plugin/session'

// Each editor owns a separate WebView and JS context.
export const pluginOutput = ref<PluginSession['output']>({ ...DEFAULT_PLUGIN_OUTPUT })
export const pluginTransport = ref({
  valid: false,
  playing: false,
  melodyActive: false,
  chordsActive: false,
  auditioning: false,
  auditionPending: false,
  auditionRequestId: 0
})
export const committedRouting = ref<string | null>(null)
