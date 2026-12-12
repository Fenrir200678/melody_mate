import { developIdea, protectNotes, rankIdeas, type Idea, type IdeaRequest } from '../core/generator/ideas'
import { STEPS_PER_BAR } from '../core/schemas/project.schema'
import { notesInWorkRange } from '../core/generator/work-range'
import { ref, type Ref } from 'vue'
import { generateMelody } from '../core/generator/melody.generator'
import { createRng } from '../core/generator/rng'
import { getRhythmPresetById, pickRandomRhythmPresetId } from '../core/rhythm/presets'
import type { GeneratorParams } from '../core/schemas/generator.schema'
import type { AppNote } from '../core/schemas/note.schema'
import type { TakeScope } from '../core/takes/scope'
import { loadTrainedModel } from '../services/trained-model-service'
import { useHarmonyStore } from '../stores/harmony.store'
import { useProjectStore } from '../stores/project.store'
import { useRhythmStore } from '../stores/rhythm.store'
import { useTakesStore } from '../stores/takes.store'

export function useMelodyGeneration(
  generatorParams: Ref<GeneratorParams>,
  isGenerating: Ref<boolean>,
  setRhythmPreset: (id: string) => void,
  replaceNotesInScope: (notes: AppNote[], scope: TakeScope, protectedIds?: ReadonlySet<string>) => void,
  currentNotes: Ref<AppNote[]>
) {
  const generationStatus = ref('')
  const lockedIds = ref<string[]>([])
  function toggleLocks(ids: string[]) {
    const next = new Set(lockedIds.value)
    const remove = ids.every((id) => next.has(id))
    for (const id of ids) {
      if (remove) next.delete(id)
      else next.add(id)
    }
    lockedIds.value = [...next]
  }
  async function generate(request?: IdeaRequest): Promise<void> {
    if (isGenerating.value) return
    generationStatus.value = ''
    const rhythmStore = useRhythmStore()
    if (generatorParams.value.rhythmMode === 'custom' && !rhythmStore.canGenerate) {
      generationStatus.value = 'Add a rhythm onset first.'
      return
    }
    isGenerating.value = true
    try {
      const projectStore = useProjectStore()
      const harmonyStore = useHarmonyStore()
      const takesStore = useTakesStore()
      const { startStep: rangeStartStep, endStep: rangeEndStep } = { ...projectStore.workRange }
      const range = { startStep: rangeStartStep, endStep: rangeEndStep }
      const original = currentNotes.value
      const locked = new Set(lockedIds.value)
      const source = notesInWorkRange(original, range).source.filter((n) => !n.isMuted)
      const reference =
        request?.mode === 'continue' ? original.filter((n) => !n.isMuted && n.step < rangeStartStep) : source
      if (
        request &&
        ((!reference.length && ['continue', 'bass', 'counter'].includes(request.mode)) ||
          (!source.length && request.keep !== 'none'))
      ) {
        generationStatus.value =
          request.mode === 'continue'
            ? 'Select a target after the phrase to continue.'
            : 'Add notes in the target first.'
        return
      }
      const seed = takesStore.resolveGenerationSeed()
      const rng = createRng(seed)

      const activeChords =
        harmonyStore.useChords && harmonyStore.chords.length > 0
          ? harmonyStore.chords.map((c) => ({ ...c, notes: [...c.notes] }))
          : undefined
      if (generatorParams.value.rhythmMode === 'preset' && generatorParams.value.randomRhythmPreset) {
        const randomId = pickRandomRhythmPresetId(undefined, rng)
        if (randomId) {
          setRhythmPreset(randomId)
        }
      }

      // Model loading can yield to UI edits, so the selected role and generation
      // inputs must describe the same request, including a randomized preset.
      const generator = { ...generatorParams.value }
      if (request?.mode === 'bass') {
        generator.minOctave = 2
        generator.maxOctave = 2
      }
      const project = projectStore.toConfig()
      const rhythmPreset = generator.rhythmMode === 'preset' ? getRhythmPresetById(generator.rhythmPresetId) : undefined
      const customPattern = generator.rhythmMode === 'custom' ? rhythmStore.pattern : undefined
      const role = request?.mode === 'bass' || rhythmPreset?.category === 'bass' ? 'bass' : 'lead'
      const trainedModel = await loadTrainedModel(role === 'bass' ? 'bass' : 'melody')
      const options = {
        project,
        generator,
        chords: activeChords,
        chordAdherence: generator.chordAdherence ?? harmonyStore.adherence,
        rhythmPreset,
        customPattern,
        startWithRoot: generator.startWithRoot,
        endWithRoot: generator.endWithRoot,
        minOctave: generator.minOctave,
        maxOctave: generator.maxOctave,
        rangeStartStep,
        rangeEndStep,
        trainedModel,
        preceding: request?.mode === 'continue' ? reference : undefined,
        hook:
          request?.mode === 'hook' && request.keep !== 'pitch'
            ? { length: request.length, strength: request.strength }
            : undefined,
        rng
      }
      const candidates: Idea[] = []
      const count = request?.count ?? 1
      for (let index = 0; index < count; index++) {
        const candidateSeed = (seed + Math.imul(index, 0x9e3779b9)) >>> 0
        const plan = { ...options, rng: index === 0 ? rng : createRng(candidateSeed) }
        const raw = generateMelody(plan)
        if (!raw.length) continue
        const shaped = request ? developIdea(raw, reference, request, plan) : raw
        const notes =
          request?.mode === 'counter' || request?.mode === 'bass'
            ? shaped
            : protectNotes(shaped, original, locked, range)
        if (notes.length) candidates.push({ seed: candidateSeed, notes })
        if (index % 4 === 3 && count > 4) {
          generationStatus.value = 'Evaluating ' + (index + 1) + ' / ' + count
          await new Promise((resolve) => setTimeout(resolve, 0))
        }
      }
      if (!candidates.length) {
        generationStatus.value = 'No onsets in target. Melody unchanged.'
        return
      }
      if (
        original !== currentNotes.value ||
        projectStore.bars !== project.bars ||
        projectStore.workRange.startStep !== rangeStartStep ||
        projectStore.workRange.endStep !== rangeEndStep
      ) {
        generationStatus.value = 'Melody or target edited during generation. Try again.'
        return
      }
      const best =
        count === 1
          ? candidates
          : rankIdeas(
              candidates,
              {
                ...range,
                key: project.key,
                scale: project.scale,
                bars: project.bars,
                stepsPerBar: STEPS_PER_BAR,
                snapStep: 1,
                chords: activeChords,
                minOctave: generator.minOctave,
                maxOctave: generator.maxOctave
              },
              takesStore.personalize ? takesStore.takes.filter((t) => t.favorite) : [],
              role
            )
      const context = {
        key: project.key,
        scale: project.scale,
        bpm: project.bpm,
        bars: project.bars,
        rangeStartStep,
        rangeEndStep
      }
      const preview = request?.mode === 'counter' || request?.mode === 'bass'
      let saved = 0
      const slots = Math.max(0, takesStore.capacity - takesStore.takes.filter((t) => t.locked || t.favorite).length)
      const winners = best.slice(0, slots)
      for (const candidate of winners.reverse()) {
        const previous = takesStore.takes
        const take = takesStore.captureTake(candidate.notes, generator, context, candidate.seed, { role })
        if (take) {
          saved++
          if (request && !previous.some((item) => item.id === take.id)) {
            const label = {
              hook: 'Hook',
              standard: 'Idea',
              continue: 'Continuation',
              counter: 'Countermelody',
              bass: 'Bass'
            }[request.mode]
            takesStore.renameTake(take.id, label + ' · ' + candidate.seed)
          }
        }
      }
      if (!preview) replaceNotesInScope(best[0].notes, range, locked)
      takesStore.markSeedUsed(best[0].seed)
      generationStatus.value =
        (!saved ? 'Take rack protected. ' : saved + ' take' + (saved === 1 ? '' : 's') + ' available. ') +
        (preview ? 'Lead unchanged.' : 'Applied to target.')
    } catch (error) {
      generationStatus.value = 'Generation failed. Check the target and settings.'
      throw error
    } finally {
      isGenerating.value = false
    }
  }

  return { generate, generationStatus, lockedIds, toggleLocks }
}
