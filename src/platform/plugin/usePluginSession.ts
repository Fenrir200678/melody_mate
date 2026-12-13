import { onScopeDispose, ref, watch } from 'vue'
import { z } from 'zod'
import { DEFAULT_PLUGIN_OUTPUT } from '../../config/defaults'
import { createPluginRenderer } from '../../core/plugin/render'
import { PluginDocumentSchema } from '../../core/plugin/session'
import { committedRouting, pluginOutput, pluginTransport } from './output'
import { useAudioStore } from './audio.store'
import { useUiStore } from '../../stores/ui.store'
import { nativeCall, onNativeEvent } from './bridge'
import { captureSession, restoreSession, pluginStores } from './session-stores'

const NativeStateSchema = z.object({ epoch: z.number().int().min(0), document: z.unknown() })
const TransportSchema = z.object({
  melodyActive: z.boolean().default(false),
  chordsActive: z.boolean().default(false),
  auditioning: z.boolean().default(false),
  auditionPending: z.boolean().default(false),
  auditionRequestId: z.number().int().default(0),
  playing: z.boolean(),
  valid: z.boolean(),
  ppq: z.number().finite(),
  bpm: z.number().finite()
})

export function usePluginSession() {
  const ready = ref(false)
  const needsReset = ref(false)
  const status = ref('Connecting to native processor…')
  const output = pluginOutput
  const render = createPluginRenderer()
  const hostBpm = ref<number | null>(null)
  const audio = useAudioStore()
  const ui = useUiStore()
  const stores = pluginStores()
  const initialSession = captureSession({ ...DEFAULT_PLUGIN_OUTPUT })
  let epoch = 0
  let restoring = false
  let disposed = false
  let inFlight = false
  let pending = false

  function hydrate(payload: unknown): void {
    const state = NativeStateSchema.parse(payload)
    if (state.epoch < epoch) return
    pending = false
    committedRouting.value = null
    restoring = true
    epoch = state.epoch
    audio.resetTakePreview()
    if (state.document !== null && state.document !== undefined) {
      const parsed = PluginDocumentSchema.safeParse(state.document)
      if (!parsed.success) {
        needsReset.value = true
        ready.value = false
        restoring = false
        status.value = 'Stored session is incompatible. Reset explicitly to start a new session.'
        return
      }
      restoreSession(parsed.data.session)
      output.value = { ...parsed.data.session.output }
    } else {
      restoreSession(initialSession)
      output.value = { ...DEFAULT_PLUGIN_OUTPUT }
    }
    needsReset.value = false
    restoring = false
    ready.value = true
    committedRouting.value = JSON.stringify(output.value)
    status.value = 'Native state ready'
  }
  function commit(): void {
    if (!ready.value || restoring || disposed) return
    pending = true
    if (!inFlight) void drain()
  }
  async function drain(): Promise<void> {
    inFlight = true
    try {
      while (pending && !disposed) {
        const revision = epoch
        pending = false
        try {
          const document = render(captureSession(output.value))
          status.value = 'Updating native state…'
          await nativeCall('commit', { epoch: revision, document })
          if (!disposed && revision === epoch) {
            committedRouting.value = JSON.stringify(document.session.output)
            if (!pending) status.value = 'Stored in plugin instance'
          }
        } catch (failure) {
          if (revision === epoch)
            status.value = failure instanceof Error ? failure.message : 'Native state update failed'
        }
      }
    } finally {
      inFlight = false
    }
  }
  // Coalesce a multi-store edit before capturing or rendering a full document.
  // Never carry a scheduled write across a DAW restore.
  let queued = false
  function scheduleCommit() {
    if (queued || restoring || disposed || !ready.value) return
    const scheduledEpoch = epoch
    queued = true
    queueMicrotask(() => {
      queued = false
      if (scheduledEpoch === epoch) commit()
    })
  }
  const stopWatch = watch(
    () => [
      ...Object.values(stores.project.$state),
      stores.melody.notes,
      stores.melody.generatorParams,
      stores.melody.lockedIds,
      stores.melody.savedStyles,
      ...Object.values(stores.melody.ideaRequest),
      stores.melody.variationMode,
      stores.melody.mutationAxes,
      stores.melody.mutationStrength,
      stores.melody.keepOriginalAsTake,
      stores.harmony.chords,
      stores.harmony.useChords,
      stores.harmony.isMuted,
      stores.harmony.backingVolume,
      stores.harmony.adherence,
      stores.harmony.chordRegister,
      stores.harmony.defaultChordDuration,
      stores.harmony.voicingStyle,
      stores.harmony.autoSmooth,
      stores.harmony.paletteClickMode,
      ui.activeTrack,
      ui.uiScale,
      ui.activeTool,
      ui.isScaleLocked,
      audio.followPlayhead,
      ui.snapStep,
      ui.stepWidth,
      ui.rowHeight,
      ui.wideLeftSidebarOpen,
      ui.wideRightSidebarOpen,
      ui.leftSidebarWidth,
      ui.rightSidebarWidth,
      ui.activeStudioDock,
      ui.chordStudioHeight,
      ui.rhythmStudioHeight,
      ui.arpStudioHeight,
      ui.isVelocityLaneOpen,
      ui.velocityLaneHeight,
      stores.modules.moduleOpenStates,
      stores.rhythm.pattern,
      stores.rhythm.savedPresets,
      stores.rhythm.activeSavedPresetId,
      ...Object.values(stores.takes.$state),
      output.value.enabled,
      output.value.repeat,
      output.value.melodyChannel,
      output.value.chordsChannel
    ],
    scheduleCommit,
    { flush: 'sync', deep: true }
  )
  const removeRestore = onNativeEvent('restore', (payload) => {
    try {
      hydrate(payload)
      commit()
    } catch (failure) {
      status.value = String(failure)
    }
  })
  const removeTransport = onNativeEvent('transport', (payload) => {
    const result = TransportSchema.safeParse(payload)
    if (!result.success) return
    const host = result.data
    const { valid, playing, melodyActive, chordsActive, auditioning, auditionPending, auditionRequestId } = host
    Object.assign(pluginTransport.value, {
      valid,
      playing,
      melodyActive,
      chordsActive,
      auditioning,
      auditionPending,
      auditionRequestId
    })
    hostBpm.value = host.valid ? host.bpm : null
    audio.isPlaying = host.valid && host.playing
    const length = stores.project.bars * 4
    const ppq = host.ppq < 0 ? 0 : output.value.repeat ? host.ppq % length : host.ppq
    audio.currentStep = Math.floor(ppq * 4)
    audio.playhead.step = ppq * 4
  })
  void nativeCall('read')
    .then((payload) => {
      if (!disposed) {
        hydrate(payload)
        commit()
      }
    })
    .catch((error: Error) => {
      status.value = error.message
    })
  onScopeDispose(() => {
    disposed = true
    committedRouting.value = null
    stopWatch()
    removeRestore()
    removeTransport()
  })
  return {
    ready,
    status,
    output,
    hostBpm,
    needsReset,
    resetInvalidState: () => {
      restoring = true
      restoreSession(initialSession)
      output.value = { ...DEFAULT_PLUGIN_OUTPUT }
      restoring = false
      needsReset.value = false
      ready.value = true
      commit()
    }
  }
}
