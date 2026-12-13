import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PLUGIN_LIMITS } from '@/config/defaults'
import type { AppNote } from '@/core/schemas/note.schema'
import { midiToPitch } from '@/core/theory'
import { useHarmonyStore } from '@/stores/harmony.store'
import { useMelodyStore } from '@/stores/melody.store'

const platform = vi.hoisted(() => ({ IS_PLUGIN: true }))
vi.mock('@/platform/environment', () => platform)

const scope = { startStep: 36, endStep: 40 }

function note(number: number, step: number, midi = 60, durationSteps = 1): AppNote {
  return {
    id: `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
    pitch: midiToPitch(midi),
    midi,
    step,
    durationSteps,
    velocity: 100,
    isMuted: false
  }
}

function setupNotes(retainedNoteCount: number) {
  const melody = useMelodyStore()
  const crossing = note(5000, 34, 55, 8)
  const replaced = note(5001, 37, 72)
  const imported = note(5002, 36, 64)
  const retained = Array.from({ length: retainedNoteCount }, (_, index) =>
    note(index, Math.floor(index / 128), index % 128)
  )
  melody.setNotes([...retained, crossing, replaced], false)
  melody.setSelectedNoteIds([replaced.id])
  return { melody, crossing, replaced, imported }
}

describe('MIDI import note budget', () => {
  beforeEach(() => {
    platform.IS_PLUGIN = true
    setActivePinia(createPinia())
    useHarmonyStore().setChords([
      {
        id: '00000000-0000-4000-8000-000000005100',
        name: 'C',
        roman: 'I',
        notes: ['C', 'E', 'G'],
        voicing: ['C3', 'E3', 'G3'],
        startBar: 0,
        durationBars: 1
      }
    ])
  })

  it('rejects a plugin import before changing notes, selection or history', () => {
    const { melody, replaced, imported } = setupNotes(PLUGIN_LIMITS.maxNotes - 5)
    const before = melody.notes

    expect(melody.importMidiNotes([imported], scope)).toBe(false)
    expect(melody.notes).toBe(before)
    expect(melody.selectedNoteIds).toEqual([replaced.id])
    expect(melody.canUndo).toBe(false)
  })

  it('allows exactly the combined limit and keeps both fragments of a crossing note', () => {
    const { melody, crossing, replaced, imported } = setupNotes(PLUGIN_LIMITS.maxNotes - 6)
    const before = melody.notes

    expect(melody.importMidiNotes([imported], scope)).toBe(true)
    expect(melody.notes).toHaveLength(PLUGIN_LIMITS.maxNotes - 3)
    expect(melody.notes).not.toContainEqual(replaced)
    expect(melody.notes.slice(-3)).toEqual([
      { ...crossing, durationSteps: 2 },
      imported,
      expect.objectContaining({ step: 40, durationSteps: 2, midi: crossing.midi })
    ])
    expect(melody.canUndo).toBe(true)
    melody.undo()
    expect(melody.notes).toEqual(before)
  })

  it('allows the same import in the browser app', () => {
    platform.IS_PLUGIN = false
    const { melody, imported } = setupNotes(PLUGIN_LIMITS.maxNotes - 5)

    expect(melody.importMidiNotes([imported], scope)).toBe(true)
  })
})
