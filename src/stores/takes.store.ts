import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { z } from 'zod'
import { createId, createRng, randomSeed } from '../core/generator/rng'
import { notesInWorkRange } from '../core/generator/work-range'
import { computeMelodyMetrics, catchinessScore } from '../core/analysis'
import { STEPS_PER_BAR } from '../core/schemas/project.schema'
import type { GeneratorParams } from '../core/schemas/generator.schema'
import type { AppNote } from '../core/schemas/note.schema'
import {
  MAX_TAKE_NAME_LENGTH,
  SeedSchema,
  TakeSnapshotSchema,
  type TakeContext,
  type TakeSnapshot
} from '../core/schemas/take.schema'
import { takeNoteEvents, takeScope, takeSimilarity } from '../core/takes/scope'
import { mutateNotes, type MutationAxes } from '../core/variation'
import { DEFAULT_TAKE_CAPACITY } from '../config/defaults'
import { useHarmonyStore } from './harmony.store'
import { getBrowserStorage } from '../platform/storage'

export const TAKES_STORAGE_KEY = 'melodymate-takes-v1'
export const TAKE_CAPACITY = DEFAULT_TAKE_CAPACITY

const TakesStateSchema = z.object({
  takes: z.array(TakeSnapshotSchema).max(TAKE_CAPACITY),
  currentSeed: SeedSchema,
  seedLocked: z.boolean(),
  selectedTakeId: z.string().nullable(),
  compareEnabled: z.boolean(),
  personalize: z.boolean().default(false)
})

function loadState(): z.infer<typeof TakesStateSchema> | null {
  const storage = getBrowserStorage()
  if (!storage) return null
  try {
    const raw = storage.getItem(TAKES_STORAGE_KEY)
    if (!raw) return null
    const parsed = TakesStateSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export const useTakesStore = defineStore('takes', () => {
  const loaded = loadState()
  const takes = ref<TakeSnapshot[]>(loaded?.takes ?? [])
  const currentSeed = ref(loaded?.currentSeed ?? randomSeed())
  const seedLocked = ref(loaded?.seedLocked ?? false)
  const selectedTakeId = ref<string | null>(
    loaded?.takes.some((take) => take.id === loaded.selectedTakeId) ? loaded.selectedTakeId : null
  )
  const compareEnabled = ref(loaded?.compareEnabled ?? false)
  const personalize = ref(loaded?.personalize ?? false)
  const isFull = computed(
    () => takes.value.length >= TAKE_CAPACITY && takes.value.every((take) => take.locked || take.favorite)
  )

  watch([takes, currentSeed, seedLocked, selectedTakeId, compareEnabled, personalize], () => {
    const storage = getBrowserStorage()
    if (!storage) return
    try {
      storage.setItem(
        TAKES_STORAGE_KEY,
        JSON.stringify({
          takes: takes.value,
          currentSeed: currentSeed.value,
          seedLocked: seedLocked.value,
          selectedTakeId: selectedTakeId.value,
          compareEnabled: compareEnabled.value,
          personalize: personalize.value
        })
      )
    } catch {
      // Storage can be unavailable or full; keep the in-memory takes usable.
    }
  })

  function captureTake(
    notes: AppNote[],
    params: GeneratorParams,
    context: TakeContext,
    seed: number,
    options: {
      role?: 'lead' | 'bass' | 'arp'
      deduplicate?: boolean
      deduplicateBySeed?: boolean
      arpVariations?: TakeSnapshot['arpVariations']
      preserveTakeId?: string
    } = {}
  ): TakeSnapshot | null {
    const scope = takeScope(context)
    const events = takeNoteEvents(notes, scope)
    if (options.deduplicate ?? options.deduplicateBySeed ?? true) {
      const existingTake = takes.value.find((take) => {
        const existingScope = takeScope(take.context)
        return (
          scope.startStep === existingScope.startStep &&
          scope.endStep === existingScope.endStep &&
          context.bpm === take.context.bpm &&
          takeSimilarity(events, takeNoteEvents(take.notes, existingScope)) === 1
        )
      })
      if (existingTake) return existingTake
    }

    const evictionCandidate =
      takes.value.length < TAKE_CAPACITY
        ? undefined
        : takes.value
            .filter((take) => !take.locked && !take.favorite && take.id !== options.preserveTakeId)
            .sort((a, b) => a.createdAt - b.createdAt)[0]
    if (takes.value.length >= TAKE_CAPACITY && !evictionCandidate) return null

    const harmonyStore = useHarmonyStore()
    const score = events.length
      ? catchinessScore(
          computeMelodyMetrics(notes, {
            key: context.key,
            scale: context.scale,
            chords: harmonyStore.useChords ? harmonyStore.chords : undefined,
            stepsPerBar: STEPS_PER_BAR,
            snapStep: 1,
            minOctave: params.minOctave,
            maxOctave: params.maxOctave,
            bars: context.bars,
            ...scope
          }),
          options.role ?? (options.arpVariations ? 'arp' : 'lead')
        )
      : null
    const take = TakeSnapshotSchema.parse({
      id: createId(),
      seed,
      createdAt: Date.now(),
      notes,
      arpVariations: options.arpVariations,
      params,
      context,
      score
    })
    if (evictionCandidate && selectedTakeId.value === evictionCandidate.id) selectedTakeId.value = null
    takes.value = [...takes.value.filter((candidate) => candidate.id !== evictionCandidate?.id), take]
    return take
  }

  function captureVariant(take: TakeSnapshot, axes: MutationAxes, strength: number, snapStep: number) {
    const scope = takeScope(take.context)
    const { source } = notesInWorkRange(take.notes, scope)
    if (!source.some((note) => !note.isMuted) || strength <= 0 || !Object.values(axes).some(Boolean)) return null
    const context = {
      key: take.context.key,
      scale: take.context.scale,
      minOctave: take.params.minOctave,
      maxOctave: take.params.maxOctave,
      regionStartStep: scope.startStep,
      regionEndStep: scope.endStep,
      snapStep
    }
    const existingIds = new Set(takes.value.map((candidate) => candidate.id))
    for (let attempt = 0; attempt < 4; attempt++) {
      const seed = randomSeed()
      const notes = mutateNotes(source, axes, strength, context, createRng(seed))
      const captured = captureTake(notes, take.params, take.context, seed, { preserveTakeId: take.id })
      if (!captured || !existingIds.has(captured.id)) return captured
    }
    return null
  }

  function toggleLock(id: string): void {
    takes.value = takes.value.map((take) => (take.id === id ? { ...take, locked: !take.locked } : take))
  }

  function toggleFavorite(id: string): void {
    takes.value = takes.value.map((take) => (take.id === id ? { ...take, favorite: !take.favorite } : take))
  }

  function renameTake(id: string, value: string): void {
    const name = value.trim().slice(0, MAX_TAKE_NAME_LENGTH).trim() || undefined
    takes.value = takes.value.map((take) => (take.id === id ? { ...take, name } : take))
  }

  function removeTake(id: string): void {
    takes.value = takes.value.filter((take) => take.id !== id)
    if (selectedTakeId.value === id) selectedTakeId.value = null
  }

  function clearAllTakes(): void {
    takes.value = []
    selectedTakeId.value = null
  }

  function selectTake(id: string | null): void {
    selectedTakeId.value = takes.value.some((take) => take.id === id) ? id : null
  }

  function setSeedLocked(locked: boolean): void {
    seedLocked.value = locked
  }

  function resolveGenerationSeed(): number {
    return seedLocked.value ? currentSeed.value : randomSeed()
  }

  function markSeedUsed(seed: number): void {
    if (!seedLocked.value) currentSeed.value = seed
  }

  function reuseSeed(seed: number): void {
    currentSeed.value = SeedSchema.parse(seed)
    seedLocked.value = true
  }

  function setCompareEnabled(enabled: boolean): void {
    compareEnabled.value = enabled
  }

  return {
    takes,
    currentSeed,
    seedLocked,
    selectedTakeId,
    compareEnabled,
    personalize,
    isFull,
    capacity: TAKE_CAPACITY,
    captureTake,
    captureVariant,
    toggleLock,
    toggleFavorite,
    renameTake,
    removeTake,
    clearAllTakes,
    selectTake,
    setSeedLocked,
    resolveGenerationSeed,
    markSeedUsed,
    reuseSeed,
    setCompareEnabled
  }
})
