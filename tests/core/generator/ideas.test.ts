import { describe, it, expect, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useMelodyStore } from '../../../src/stores/melody.store'
import { useProjectStore } from '../../../src/stores/project.store'
import { useHarmonyStore } from '../../../src/stores/harmony.store'
import { useTakesStore } from '../../../src/stores/takes.store'
import { DEFAULT_IDEA, IDEA_PRESETS } from '../../../src/config/idea-presets'
import { getRhythmPresetById } from '../../../src/core/rhythm/presets'
import { generateMelody } from '../../../src/core/generator/melody.generator'
import { createRng } from '../../../src/core/generator/rng'

beforeEach(() => {
  setActivePinia(createPinia())
  useHarmonyStore().useChords = false
  useTakesStore().reuseSeed(42)
  useMelodyStore().setGeneratorParams({
    rhythmMode: 'preset',
    rhythmPresetId: 'edm-anthem',
    restProbability: 0,
    motif: 'ABAB',
    motifVariation: 0
  })
})
function render(start: number, end: number, motif: 'ABAB' | 'ABAC' = 'ABAB', callAndResponse = false) {
  const generator = { ...useMelodyStore().generatorParams, motif, callAndResponse }
  return generateMelody({
    project: useProjectStore().toConfig(),
    generator,
    rng: createRng(1),
    rhythmPreset: getRhythmPresetById('edm-anthem'),
    rangeStartStep: start,
    rangeEndStep: end
  })
}
describe('Phrase boundaries and memory', () => {
  it.each([
    [14, 46],
    [8, 40],
    [0, 24],
    [0, 36],
    [7, 62],
    [13, 15]
  ])('bounds %i to %i', (start, end) => {
    for (const dialog of [true, false]) {
      const notes = render(start, end, 'ABAB', dialog)
      expect(notes.every((n) => n.step >= start && n.step + n.durationSteps <= end)).toBe(true)
      if (end - start >= 16) expect(notes.length).toBeGreaterThan(0)
    }
  })
  it('reuses B in ABAB while creating C in ABAC', () => {
    const bar = (motif: 'ABAB' | 'ABAC', index: number) =>
      render(0, 64, motif)
        .filter((n) => Math.floor(n.step / 16) === index)
        .map((n) => [n.step % 16, n.midi])
    expect(bar('ABAB', 3)).toEqual(bar('ABAB', 1))
    expect(bar('ABAC', 3)).not.toEqual(bar('ABAB', 3))
  })
  it('leaves existing notes and takes alone for an empty target', async () => {
    const store = useMelodyStore()
    await store.generate()
    const previous = store.notes
    useProjectStore().setWorkRange({ startStep: 13, endStep: 15 })
    await store.generate()
    expect(store.notes).toBe(previous)
    expect(useTakesStore().takes.length).toBe(1)
  })
})
describe('Quick Generate', () => {
  it.each(IDEA_PRESETS)('resolves $name', ({ params }) => {
    expect(getRhythmPresetById(params.rhythmPresetId)).toBeDefined()
    useMelodyStore().setGeneratorParams(params)
  })
  it('ranks a deterministic shortlist and commits a single undo step', async () => {
    const store = useMelodyStore()
    await store.generate(DEFAULT_IDEA)
    const pitches = store.notes.map((n) => n.midi)
    expect(pitches.length).toBeGreaterThan(0)
    expect(useTakesStore().takes.length).toBeGreaterThan(1)
    expect(useTakesStore().takes.length).toBeLessThanOrEqual(4)
    store.undo()
    expect(store.notes).toEqual([])
    await store.generate(DEFAULT_IDEA)
    expect(store.notes.map((n) => n.midi)).toEqual(pitches)
  })
  it('honors locks including a gate spanning both target edges', async () => {
    const store = useMelodyStore()
    const anchor = { ...render(0, 64)[0], step: 1, durationSteps: 27 }
    store.setNotes([anchor])
    store.toggleLocks([anchor.id])
    useProjectStore().setWorkRange({ startStep: 4, endStep: 24 })
    await store.generate()
    expect(store.notes).toEqual([anchor])
  })
  it.each(['counter', 'bass'] as const)('makes %s takes without overwriting the lead', async (mode) => {
    const store = useMelodyStore()
    await store.generate()
    const lead = store.notes
    await store.generate({ ...DEFAULT_IDEA, mode })
    expect(store.notes).toBe(lead)
    expect(useTakesStore().takes.length).toBeGreaterThan(1)
  })
  it('retains existing timing and accents, then continues into the next region', async () => {
    const store = useMelodyStore()
    useProjectStore().setWorkRange({ startStep: 0, endStep: 32 })
    await store.generate()
    const before = store.notes.map((n) => [n.step, n.durationSteps, n.velocity])
    store.setRhythmPreset('pop-hook')
    await store.generate({ ...DEFAULT_IDEA, keep: 'accents' })
    expect(store.notes.map((n) => [n.step, n.durationSteps, n.velocity])).toEqual(before)
    const first = store.notes
    useProjectStore().setWorkRange({ startStep: 32, endStep: 64 })
    await store.generate({ ...DEFAULT_IDEA, mode: 'continue' })
    expect(store.notes.filter((n) => n.step < 32)).toEqual(first)
    expect(store.notes.some((n) => n.step >= 32)).toBe(true)
  })
})
