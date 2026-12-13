import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { DEFAULT_GENERATOR_PARAMS, DEFAULT_PLUGIN_OUTPUT } from '../../src/config/defaults'
import type { AppNote } from '../../src/core/schemas/note.schema'
import { TakeSnapshotSchema } from '../../src/core/schemas/take.schema'
import { nativeCall } from '../../src/platform/plugin/bridge'
import { pluginOutput, pluginTransport } from '../../src/platform/plugin/output'
import { pluginStores } from '../../src/platform/plugin/session-stores'
import { usePluginTakePreview } from '../../src/platform/plugin/usePluginTakePreview'

vi.mock('../../src/platform/plugin/bridge', () => ({ nativeCall: vi.fn().mockResolvedValue(null) }))

const stopped = {
  valid: true,
  playing: false,
  melodyActive: false,
  chordsActive: false,
  auditioning: false,
  auditionPending: false,
  auditionRequestId: 0
}

function note(number: number, step: number, midi: number): AppNote {
  return {
    id: `10000000-0000-4000-8000-${number.toString().padStart(12, '0')}`,
    pitch: 'C4',
    midi,
    step,
    durationSteps: 4,
    velocity: 100,
    isMuted: false
  }
}

function take(id: string, seed: number, notes: AppNote[]) {
  return TakeSnapshotSchema.parse({
    id,
    seed,
    createdAt: seed,
    notes,
    params: DEFAULT_GENERATOR_PARAMS,
    context: { key: 'C', scale: 'major', bpm: 120, bars: 2, rangeStartStep: 16, rangeEndStep: 32 }
  })
}

describe('plugin take audition', () => {
  let pinia: ReturnType<typeof createPinia>
  let scope: ReturnType<typeof effectScope>
  const firstTake = take('first', 10, [note(3, 16, 67)])
  const secondTake = take('second', 11, [note(4, 20, 72)])

  beforeEach(() => {
    vi.clearAllMocks()
    pinia = createPinia()
    setActivePinia(pinia)
    scope = effectScope()
    pluginOutput.value = { ...DEFAULT_PLUGIN_OUTPUT, melodyChannel: 3, chordsChannel: 5 }
    pluginTransport.value = { ...stopped, playing: true }
    const { project, melody, harmony, takes } = pluginStores()
    project.setBars(2)
    melody.notes = [note(1, 0, 60), note(2, 16, 64)]
    harmony.useChords = true
    harmony.chords = [
      {
        id: '20000000-0000-4000-8000-000000000001',
        name: 'C',
        roman: 'I',
        notes: ['C', 'E', 'G'],
        voicing: ['C3'],
        startBar: 0,
        durationBars: 2,
        inversion: 0
      }
    ]
    takes.takes = [firstTake, secondTake]
    takes.selectTake(firstTake.id)
  })

  afterEach(() => {
    scope.stop()
    disposePinia(pinia)
  })

  it('auditions A and B against the same chord route without committing edits', async () => {
    const { melody, takes } = pluginStores()
    const originalNotes = melody.notes
    const preview = scope.run(usePluginTakePreview)!
    await preview.previewCurrentMelody()
    expect(preview.previewError.value).toBe('')
    expect(nativeCall).toHaveBeenLastCalledWith('preview', {
      playback: {
        repeat: true,
        lengthPpq: 8,
        notes: [
          expect.objectContaining({ pitch: 48, channel: 5, track: 'chords' }),
          expect.objectContaining({ pitch: 60, channel: 3, track: 'melody' }),
          expect.objectContaining({ pitch: 64, channel: 3, track: 'melody' })
        ]
      },
      nextBar: false,
      requestId: 1
    })
    Object.assign(pluginTransport.value, { auditioning: true, auditionRequestId: 1 })
    await nextTick()
    expect(preview.activePreview.value).toEqual({ side: 'A' })

    await preview.previewComparisonTake()
    expect(nativeCall).toHaveBeenLastCalledWith('preview', {
      playback: {
        repeat: true,
        lengthPpq: 8,
        notes: [
          expect.objectContaining({ pitch: 48, channel: 5, track: 'chords' }),
          expect.objectContaining({ pitch: 60, channel: 3, track: 'melody' }),
          expect.objectContaining({ pitch: 67, channel: 3, track: 'melody' })
        ]
      },
      nextBar: false,
      requestId: 2
    })
    Object.assign(pluginTransport.value, { auditionRequestId: 2 })
    await nextTick()
    expect(preview.activePreviewTake.value?.id).toBe(firstTake.id)

    takes.toggleFavorite(firstTake.id)
    await nextTick()
    expect(preview.activePreviewTake.value?.favorite).toBe(true)
    expect(nativeCall).toHaveBeenCalledTimes(2)
    expect(melody.notes).toBe(originalNotes)
  })

  it('tracks queued switches by request ID and sends an immediate stop on route changes', async () => {
    const preview = scope.run(usePluginTakePreview)!
    await preview.previewComparisonTake()
    Object.assign(pluginTransport.value, { auditioning: true, auditionRequestId: 1 })
    await nextTick()
    preview.previewNextBar.value = true
    await preview.previewNextTake()
    expect(nativeCall).toHaveBeenLastCalledWith('preview', expect.objectContaining({ nextBar: true, requestId: 2 }))
    expect(preview.previewRequest.value?.target).toEqual({ side: 'B', takeId: secondTake.id })
    expect(preview.activePreviewTake.value?.id).toBe(firstTake.id)

    Object.assign(pluginTransport.value, { auditionPending: true, auditionRequestId: 2 })
    await nextTick()
    expect(preview.activePreviewTake.value?.id).toBe(firstTake.id)
    pluginTransport.value.auditionPending = false
    await nextTick()
    expect(preview.activePreviewTake.value?.id).toBe(secondTake.id)

    pluginOutput.value.melodyChannel = 0
    await nextTick()
    expect(nativeCall).toHaveBeenLastCalledWith('preview', { playback: null, nextBar: false, requestId: 4 })
    Object.assign(pluginTransport.value, { auditioning: false, auditionRequestId: 0 })
    await nextTick()
    expect(preview.canStopTakePreview.value).toBe(false)
    expect(preview.previewRequest.value).toBeNull()
  })

  it('discards a queued take when the DAW stops', async () => {
    const preview = scope.run(usePluginTakePreview)!
    preview.previewNextBar.value = true
    await preview.previewComparisonTake()
    expect(preview.canStopTakePreview.value).toBe(true)
    Object.assign(pluginTransport.value, stopped)
    await nextTick()
    expect(preview.previewRequest.value).toBeNull()
    expect(preview.canStopTakePreview.value).toBe(false)
    await preview.previewNextTake()
    expect(nativeCall).toHaveBeenCalledTimes(1)
  })
})
