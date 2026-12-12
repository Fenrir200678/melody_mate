import { computed } from 'vue'
import type { AppNote } from '@/core/schemas/note.schema'
import { STEPS_PER_BAR } from '@/core/schemas/project.schema'
import { midiToPitch, transposeMidiInScale } from '@/core/theory'
import { useMelodyStore } from '@/stores/melody.store'
import { useProjectStore } from '@/stores/project.store'

export const ANALYSIS_EDITS = [
  { id: 'simplify', label: 'Simplify', title: 'Remove a short offbeat note inside the phrase' },
  { id: 'breathe', label: 'Add breathing space', title: 'Shorten a held note to leave a sixteenth-note rest' },
  { id: 'pickup', label: 'Add pickup', title: 'Add a scale step below the opening note if there is room before it' },
  { id: 'hook', label: 'Strengthen hook', title: 'Repeat the opening pitches near the end while keeping the rhythm' }
] as const

type Edit = (typeof ANALYSIS_EDITS)[number]['id']
type NoteEdit = { id: string; replacement: AppNote | null }
interface EditPlan {
  changes?: NoteEdit[]
  addition?: Omit<AppNote, 'id'>
}

export function useAnalysisEdits() {
  const melody = useMelodyStore()
  const project = useProjectStore()
  const selectionActive = computed(() => melody.selectedNoteIds.length > 0)
  const plans = computed<Partial<Record<Edit, EditPlan>>>(() => {
    const { startStep, endStep } = project.workRange
    const audible = melody.notes.filter((note) => !note.isMuted).sort((a, b) => a.step - b.step)
    const selected = new Set(melody.selectedNoteIds)
    const locked = new Set(melody.lockedIds)
    const phrase = audible.filter(
      (note) => note.step >= startStep && note.step < endStep && (!selected.size || selected.has(note.id))
    )
    const canEdit = (note: AppNote) => !locked.has(note.id) && note.step + note.durationSteps <= endStep
    const phraseIds = new Set(phrase.map((note) => note.id))
    const result: Partial<Record<Edit, EditPlan>> = {}
    const first = phrase[0]
    if (!first || melody.isGenerating) return result

    const passing = phrase
      .slice(1, -1)
      .filter((note) => canEdit(note) && note.durationSteps <= 2 && note.step % (STEPS_PER_BAR / 4) !== 0)
      .sort((a, b) => a.durationSteps - b.durationSteps || a.velocity - b.velocity)[0]
    if (passing) result.simplify = { changes: [{ id: passing.id, replacement: null }] }

    for (const note of phrase.slice(1)) {
      const previous = audible.find(
        (candidate) =>
          candidate.step < note.step &&
          phraseIds.has(candidate.id) &&
          canEdit(candidate) &&
          candidate.durationSteps >= 2 &&
          candidate.step + candidate.durationSteps >= note.step
      )
      if (!previous || note.step - previous.step < 2) continue
      const restStart = note.step - 1
      const collides = audible.some(
        (candidate) =>
          candidate !== previous && candidate.step < note.step && candidate.step + candidate.durationSteps > restStart
      )
      if (collides) continue
      result.breathe = {
        changes: [{ id: previous.id, replacement: { ...previous, durationSteps: restStart - previous.step } }]
      }
      break
    }

    const pickupStep = first.step - 1
    if (
      pickupStep >= startStep &&
      !audible.some((note) => note.step < first.step && note.step + note.durationSteps > pickupStep)
    ) {
      const midi = transposeMidiInScale(first.midi, -1, project.key, project.scale)
      if (midi < first.midi) {
        result.pickup = {
          addition: {
            step: pickupStep,
            midi,
            pitch: midiToPitch(midi),
            durationSteps: 1,
            velocity: Math.max(1, Math.round(first.velocity * 0.8)),
            isMuted: false
          }
        }
      }
    }

    const motifLength = phrase.length >= 7 ? 3 : 2
    if (phrase.length >= motifLength * 2 + 1) {
      const reprise = phrase.slice(-motifLength - 1, -1)
      const changes: NoteEdit[] = []
      for (const [index, note] of reprise.entries()) {
        const source = phrase[index]!
        if (note.midi === source.midi) continue
        if (!canEdit(note) || audible.some((other) => other.step === note.step && other.midi === source.midi)) {
          changes.length = 0
          break
        }
        changes.push({ id: note.id, replacement: { ...note, midi: source.midi, pitch: source.pitch } })
      }
      if (changes.length) result.hook = { changes }
    }
    return result
  })

  function apply(edit: Edit): void {
    const plan = plans.value[edit]
    if (!plan) return
    const changes = new Map(plan.changes?.map(({ id, replacement }) => [id, replacement]))
    const notes = melody.notes.flatMap((note) => {
      const replacement = changes.get(note.id)
      return replacement === null ? [] : [replacement ?? note]
    })
    if (plan.addition) notes.push({ ...plan.addition, id: crypto.randomUUID() })
    melody.setNotes(notes)
  }

  return { plans, selectionActive, apply }
}
