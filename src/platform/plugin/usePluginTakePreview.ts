import { computed, ref, shallowRef, watch } from 'vue'
import { replaceNotesInWorkRange } from '../../core/generator/work-range'
import { buildPlaybackSnapshot } from '../../core/plugin/playback-snapshot'
import { STEPS_PER_BAR } from '../../core/schemas/project.schema'
import type { TakeSnapshot } from '../../core/schemas/take.schema'
import { takeScope } from '../../core/takes/scope'
import { useHarmonyStore } from '../../stores/harmony.store'
import { useProjectStore } from '../../stores/project.store'
import { useTakesStore } from '../../stores/takes.store'
import { nativeCall } from './bridge'
import { committedRouting, pluginOutput, pluginTransport } from './output'
import { captureSession } from './session-stores'

type PreviewTarget = { side: 'A' } | { side: 'B'; takeId: string }
type PreviewRequest = { requestId: number; target: PreviewTarget | null; nextBar: boolean }

export function usePluginTakePreview() {
  const project = useProjectStore()
  const harmony = useHarmonyStore()
  const takes = useTakesStore()
  const previewNextBar = ref(false)
  const previewBusy = ref(false)
  const previewError = ref('')
  const activePreview = shallowRef<PreviewTarget | null>(null)
  const previewRequest = shallowRef<PreviewRequest | null>(null)
  let latestRequestId = 0

  const auditionableTakes = computed(() => {
    const projectEnd = project.bars * STEPS_PER_BAR
    return [...takes.takes]
      .reverse()
      .filter((take) => {
        const scope = takeScope(take.context)
        const end = Math.min(scope.endStep, projectEnd)
        return take.notes.some((note) => !note.isMuted && note.step >= scope.startStep && note.step < end)
      })
      .sort((a, b) => b.createdAt - a.createdAt)
  })
  const comparisonTake = computed(
    () => auditionableTakes.value.find((take) => take.id === takes.selectedTakeId) ?? auditionableTakes.value[0]
  )
  const activePreviewTake = computed(() => {
    const target = activePreview.value
    return target?.side === 'B' ? takes.takes.find((take) => take.id === target.takeId) : undefined
  })
  const canStopTakePreview = computed(
    () =>
      activePreview.value !== null ||
      previewRequest.value?.target != null ||
      pluginTransport.value.auditioning ||
      pluginTransport.value.auditionPending
  )
  const previewUnavailable = computed(() => {
    if (committedRouting.value && committedRouting.value !== JSON.stringify(pluginOutput.value))
      return 'Updating MIDI routing…'
    if (!pluginOutput.value.enabled || !pluginOutput.value.melodyChannel) return 'Enable MIDI out and route Melody.'
    if (!pluginTransport.value.valid || !pluginTransport.value.playing) return 'Start playback in the DAW to audition.'
    return ''
  })

  function resetTakePreview(): void {
    latestRequestId += 1
    previewRequest.value = null
    activePreview.value = null
    previewBusy.value = false
    previewError.value = ''
  }

  function syncPreviewWithTransport(host: typeof pluginTransport.value): void {
    if (!host.valid || !host.playing) {
      if (previewRequest.value || activePreview.value || previewBusy.value || previewError.value) resetTakePreview()
      return
    }

    const request = previewRequest.value
    if (request?.target === null && !host.auditioning && !host.auditionPending) {
      activePreview.value = null
      previewRequest.value = null
    } else if (request?.requestId === host.auditionRequestId && !host.auditionPending) {
      activePreview.value = host.auditioning ? request.target : null
      previewRequest.value = null
    } else if (!host.auditioning) {
      activePreview.value = null
    }
  }

  watch(pluginTransport, syncPreviewWithTransport, { deep: true })

  async function sendPreview(target: PreviewTarget | null, take?: TakeSnapshot): Promise<void> {
    if (target && (previewBusy.value || previewUnavailable.value)) return

    const requestId = Math.max(latestRequestId, pluginTransport.value.auditionRequestId) + 1
    const previousRequest = previewRequest.value
    latestRequestId = requestId
    previewBusy.value = true
    previewError.value = ''
    try {
      const session = target ? captureSession(pluginOutput.value) : null
      if (session && take) {
        session.melody.notes = replaceNotesInWorkRange(session.melody.notes, take.notes, takeScope(take.context))
      }
      const playback = session ? buildPlaybackSnapshot(session) : null
      const nextBar = target !== null && previewNextBar.value
      previewRequest.value = { requestId, target, nextBar }
      await nativeCall('preview', { playback, nextBar, requestId })
    } catch (error) {
      if (requestId !== latestRequestId) return
      if (pluginTransport.value.auditionRequestId !== requestId) {
        previewRequest.value = previousRequest
        syncPreviewWithTransport(pluginTransport.value)
      }
      previewError.value = error instanceof Error ? error.message : 'Take audition failed.'
    } finally {
      if (requestId === latestRequestId) previewBusy.value = false
    }
  }

  function previewCurrentMelody(): Promise<void> {
    return sendPreview({ side: 'A' })
  }

  function previewTake(take: TakeSnapshot): Promise<void> {
    if (
      previewBusy.value ||
      previewUnavailable.value ||
      !auditionableTakes.value.some((candidate) => candidate.id === take.id)
    ) {
      return Promise.resolve()
    }
    takes.selectTake(take.id)
    return sendPreview({ side: 'B', takeId: take.id }, take)
  }

  function previewComparisonTake(): Promise<void> {
    const take = comparisonTake.value
    return take ? previewTake(take) : Promise.resolve()
  }

  function previewNextTake(): Promise<void> {
    const candidates = auditionableTakes.value
    if (!candidates.length) return Promise.resolve()
    const pending = previewRequest.value?.target
    const currentId = pending?.side === 'B' ? pending.takeId : (activePreviewTake.value?.id ?? takes.selectedTakeId)
    const take = candidates[(candidates.findIndex((candidate) => candidate.id === currentId) + 1) % candidates.length]
    return take ? previewTake(take) : Promise.resolve()
  }

  function stopTakePreview(): Promise<void> {
    if (previewRequest.value?.target === null || !canStopTakePreview.value) return Promise.resolve()
    return sendPreview(null)
  }

  watch(
    [
      () => pluginOutput.value.enabled,
      () => pluginOutput.value.melodyChannel,
      () => pluginOutput.value.chordsChannel,
      () => pluginOutput.value.repeat,
      () => harmony.useChords,
      () => harmony.isMuted,
      () => project.bars
    ],
    () => {
      const shouldStop = canStopTakePreview.value
      resetTakePreview()
      if (shouldStop) void sendPreview(null)
    }
  )
  watch(auditionableTakes, (candidates) => {
    const targets = [activePreview.value, previewRequest.value?.target]
    if (targets.some((target) => target?.side === 'B' && !candidates.some((take) => target.takeId === take.id))) {
      void stopTakePreview()
    }
  })

  return {
    activePreview,
    activePreviewTake,
    auditionableTakes,
    comparisonTake,
    canStopTakePreview,
    previewBusy,
    previewError,
    previewNextBar,
    previewRequest,
    previewUnavailable,
    previewCurrentMelody,
    previewComparisonTake,
    previewTake,
    previewNextTake,
    stopTakePreview,
    resetTakePreview
  }
}
