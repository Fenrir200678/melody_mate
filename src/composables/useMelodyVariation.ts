import type { Ref } from 'vue'
import type { AppNote } from '../core/schemas/note.schema'
import type { GeneratorParams } from '../core/schemas/generator.schema'
import { STEPS_PER_BAR } from '../core/schemas/project.schema'
import type { TakeScope } from '../core/takes/scope'
import { createRng } from '../core/generator/rng'
import { useTakesStore } from '../stores/takes.store'
import { useProjectStore } from '../stores/project.store'
import { useUiStore } from '../stores/ui.store'
import {
  mutateNotes,
  transformNotes,
  transformUnavailableReason,
  type MutationAxes,
  type TransformOp,
  type VariationContext
} from '../core/variation'
import { mergeWorkRangeVariation, notesInWorkRange } from '../core/generator/work-range'

export function useMelodyVariation(
  notes: Ref<AppNote[]>,
  generatorParams: Ref<GeneratorParams>,
  keepOriginalAsTake: Ref<boolean>,
  setNotes: (notes: AppNote[]) => void
) {
  function applyVariation(vary: (source: AppNote[], context: VariationContext) => AppNote[]): boolean {
    const projectStore = useProjectStore()
    const selection = notesInWorkRange(notes.value, projectStore.workRange)
    if (!selection.source.length) return false
    const varied = vary(selection.source, variationContext(selection.scope))
    const replacement = mergeWorkRangeVariation(notes.value, selection.source, varied, selection.scope)
    if (keepOriginalAsTake.value) {
      const takesStore = useTakesStore()
      const captured = takesStore.captureTake(
        notes.value,
        generatorParams.value,
        {
          key: projectStore.key,
          scale: projectStore.scale,
          bpm: projectStore.bpm,
          bars: projectStore.bars,
          rangeStartStep: 0,
          rangeEndStep: projectStore.bars * STEPS_PER_BAR
        },
        takesStore.currentSeed,
        { deduplicateBySeed: false }
      )
      if (!captured) return false
    }
    setNotes(replacement)
    return true
  }

  function variationContext(scope: TakeScope): VariationContext {
    const projectStore = useProjectStore()
    return {
      key: projectStore.key,
      scale: projectStore.scale,
      minOctave: generatorParams.value.minOctave,
      maxOctave: generatorParams.value.maxOctave,
      snapStep: useUiStore().snapStep,
      regionStartStep: scope.startStep,
      regionEndStep: scope.endStep
    }
  }

  function mutateCurrent(axes: MutationAxes, strength: number): void {
    if (!notes.value.length || !Object.values(axes).some(Boolean) || strength === 0) return
    const takesStore = useTakesStore()
    let seed = takesStore.currentSeed
    const applied = applyVariation((source, context) => {
      seed = takesStore.resolveGenerationSeed()
      return mutateNotes(source, axes, strength, context, createRng(seed))
    })
    if (applied) takesStore.markSeedUsed(seed)
  }

  function transformCurrent(op: TransformOp): void {
    if (getTransformDisabledReason(op)) return
    applyVariation((source, context) => transformNotes(source, op, context))
  }

  function getTransformDisabledReason(op: TransformOp): string | undefined {
    const { source, scope } = notesInWorkRange(notes.value, useProjectStore().workRange)
    const reason = transformUnavailableReason(source, op, variationContext(scope))
    if (reason === 'empty') return 'Add or generate notes in the work range to transform'
    if (reason === 'register') return 'Result exceeds Pitch & Register bounds. Widen the bounds or select fewer notes.'
    return undefined
  }

  return { mutateCurrent, transformCurrent, getTransformDisabledReason }
}
