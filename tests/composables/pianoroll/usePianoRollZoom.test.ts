import { ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { usePianoRollZoom } from '@/composables/pianoroll/usePianoRollZoom'
import { calculateSmartPitchFit } from '@/composables/pianoroll/zoomOps'
import type { AppNote } from '@/core/schemas/note.schema'

describe('usePianoRollZoom', () => {
  it('fits melody notes without including chord voicings', () => {
    const notes = ref<AppNote[]>([
      {
        id: '00000000-0000-4000-8000-000000000001',
        pitch: 'C4',
        midi: 60,
        step: 0,
        durationSteps: 4,
        velocity: 100,
        isMuted: false
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        pitch: 'G4',
        midi: 67,
        step: 4,
        durationSteps: 4,
        velocity: 100,
        isMuted: false
      }
    ])
    const rowHeight = ref(18)
    const scrollY = ref(0)
    const requestDraw = vi.fn()
    const zoom = usePianoRollZoom({
      stepWidth: ref(24),
      rowHeight,
      scrollX: ref(0),
      scrollY,
      viewportWidth: ref(800),
      viewportHeight: ref(500),
      keyboardWidth: ref(56),
      minMidi: ref(24),
      maxMidi: ref(108),
      bars: ref(4),
      notes,
      chords: ref([
        {
          id: '00000000-0000-4000-8000-000000000003',
          name: 'C octave',
          roman: 'I',
          notes: ['C'],
          startBar: 0,
          durationBars: 1,
          voicing: ['C1', 'C8']
        }
      ]),
      loopStartStep: ref(0),
      loopEndStep: ref(16),
      requestDraw
    })

    zoom.fitMelody()

    const expected = calculateSmartPitchFit({
      viewportHeight: 500,
      notes: notes.value,
      minMidi: 24,
      maxMidi: 108,
      currentRowHeight: 18
    })
    expect(rowHeight.value).toBe(expected.rowHeight)
    expect(scrollY.value).toBe(expected.scrollY)
    expect(requestDraw).toHaveBeenCalledOnce()
  })
})
