import { computed, toRaw } from 'vue'
import { catchinessAdvice, catchinessLabel, catchinessScore, computeMelodyMetrics } from '@/core/analysis'
import { getRhythmPresetById } from '../core/rhythm/presets'
import { STEPS_PER_BAR } from '@/core/schemas/project.schema'
import { useHarmonyStore } from '@/stores/harmony.store'
import { useMelodyStore } from '@/stores/melody.store'
import { useProjectStore } from '@/stores/project.store'

export function useMelodyAnalysis() {
  const melody = useMelodyStore()
  const harmony = useHarmonyStore()
  const project = useProjectStore()

  return computed(() => {
    // Immutable array references are the dependencies; metric traversal must not track every note field.
    const notes = toRaw(melody.notes)
    const chords = harmony.useChords ? toRaw(harmony.chords) : undefined
    const params = toRaw(melody.generatorParams)
    const context = {
      key: project.key,
      scale: project.scale,
      bars: project.bars,
      stepsPerBar: STEPS_PER_BAR,
      snapStep: 1,
      minOctave: params.minOctave,
      maxOctave: params.maxOctave,
      chords
    }
    const metrics = computeMelodyMetrics(notes, context)
    if (metrics.soundingNoteCount === 0) return null
    const bass = params.rhythmMode === 'preset' && getRhythmPresetById(params.rhythmPresetId)?.category === 'bass'
    const score = catchinessScore(metrics, bass ? 'bass' : 'lead')
    return { metrics, score, label: catchinessLabel(score), advice: catchinessAdvice(metrics) }
  })
}
