import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useAnalysisEdits } from '@/composables/useAnalysisEdits'
import type { AppNote } from '@/core/schemas/note.schema'
import { midiToPitch } from '@/core/theory'
import { useMelodyStore } from '@/stores/melody.store'
import { useProjectStore } from '@/stores/project.store'

const note = (step: number, midi = 60, durationSteps = 1): AppNote => ({
  id: crypto.randomUUID(),
  midi,
  pitch: midiToPitch(midi),
  step,
  durationSteps,
  velocity: 100,
  isMuted: false
})

describe('analysis edits', () => {
  let pinia: ReturnType<typeof createPinia>

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
  })
  afterEach(() => disposePinia(pinia))

  it('simplifies selected, unlocked notes and records one undo entry', () => {
    const melody = useMelodyStore()
    const outside = note(0, 60, 6)
    const first = note(4)
    const locked = note(5, 62)
    const toRemove = note(6, 64)
    const unselected = note(7, 65)
    const last = note(8, 67, 8)
    const original = [outside, first, locked, toRemove, unselected, last]
    useProjectStore().setWorkRange({ startStep: 4, endStep: 10 })
    melody.notes = original
    melody.selectedNoteIds = [first.id, locked.id, toRemove.id, last.id]
    melody.toggleLocks([locked.id])

    useAnalysisEdits().apply('simplify')
    expect(melody.notes).toEqual([outside, first, locked, unselected, last])
    melody.undo()
    expect(melody.notes).toEqual(original)
  })

  it('creates a rest before the next note and preserves notes crossing either boundary', () => {
    const melody = useMelodyStore()
    const previousRange = note(0, 50, 5)
    const held = note(4, 60, 4)
    const next = note(8, 67, 5)
    useProjectStore().setWorkRange({ startStep: 4, endStep: 10 })
    melody.notes = [previousRange, held, next]

    useAnalysisEdits().apply('breathe')
    expect(melody.notes).toEqual([previousRange, { ...held, durationSteps: 3 }, next])
  })

  it('adds an in-scale pickup in free space and never borrows from outside the work range', () => {
    const melody = useMelodyStore()
    const first = note(8, 64, 4)
    const edits = useAnalysisEdits()
    useProjectStore().setWorkRange({ startStep: 8, endStep: 16 })
    melody.notes = [first]
    expect(edits.plans.value.pickup).toBeUndefined()
    useProjectStore().setWorkRange({ startStep: 7, endStep: 16 })
    edits.apply('pickup')
    expect(melody.notes).toEqual([expect.objectContaining({ step: 7, midi: 62, durationSteps: 1 }), first])
  })

  it('reprises opening pitches without changing the ending or targeting locked notes', () => {
    const melody = useMelodyStore()
    const original = [note(0, 60), note(2, 64), note(4, 65), note(6, 67), note(8, 60)]
    melody.notes = original
    melody.toggleLocks([original[3]!.id])
    const edits = useAnalysisEdits()
    expect(edits.plans.value.hook).toBeUndefined()
    melody.toggleLocks([original[3]!.id])
    edits.apply('hook')
    expect(melody.notes.map(({ midi, step }) => [midi, step])).toEqual([
      [60, 0],
      [64, 2],
      [60, 4],
      [64, 6],
      [60, 8]
    ])
  })
})
