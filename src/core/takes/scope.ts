import type { AppNote } from '../schemas/note.schema'
import type { TakeContext } from '../schemas/take.schema'
import { STEPS_PER_BAR } from '../schemas/project.schema'
import { normalizeWorkRange, notesInWorkRange } from '../generator/work-range'

export interface TakeScope {
  startStep: number
  endStep: number
}

export function takeScope(context: TakeContext): TakeScope {
  const projectEnd = context.bars * STEPS_PER_BAR
  return normalizeWorkRange(
    { startStep: context.rangeStartStep ?? 0, endStep: context.rangeEndStep ?? projectEnd },
    projectEnd
  )
}

export function copyNotes(notes: AppNote[]): AppNote[] {
  return notes.map((note) => ({ ...note }))
}

export function takeNoteEvents(notes: readonly AppNote[], scope: TakeScope): string[] {
  return notesInWorkRange(notes, scope)
    .source.filter((note) => !note.isMuted)
    .map((note) => [note.step, note.midi, note.durationSteps, note.velocity].join(':'))
    .sort()
}

export function takeSimilarity(left: readonly string[], right: readonly string[]): number {
  let matches = 0
  let i = 0
  let j = 0
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      matches++
      i++
      j++
    } else if (left[i]! < right[j]!) {
      i++
    } else {
      j++
    }
  }
  const total = left.length + right.length
  return total ? (2 * matches) / total : 1
}

export function notesForTakeComp(notes: readonly AppNote[], captured: TakeScope, target: TakeScope): AppNote[] | null {
  if (target.startStep < captured.startStep || target.endStep > captured.endStep) return null
  return notesInWorkRange(notes, captured).source.flatMap((note) => {
    const step = Math.max(note.step, target.startStep)
    const end = Math.min(note.step + note.durationSteps, target.endStep)
    return end > step ? [{ ...note, step, durationSteps: end - step }] : []
  })
}
