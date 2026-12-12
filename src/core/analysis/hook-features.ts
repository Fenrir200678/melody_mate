import { Note } from 'tonal'
import type { AppNote } from '../schemas/note.schema'
import type { MelodyAnalysisContext, MelodyMetrics } from './types'

const unit = (value: number): number => Math.min(1, Math.max(0, value))
type HookFeatures = Pick<
  MelodyMetrics,
  'soundingNoteCount' | 'distinctPitches' | 'motifRecurrence' | 'rhythmIdentity' | 'singability' | 'phraseEnding'
>

interface Pattern {
  key: string
  index: number
  weight: number
}

function recurrence(patterns: readonly Pattern[]): number {
  const bounds = new Map<string, { first: number; last: number }>()
  for (const { key, index } of patterns) {
    const seen = bounds.get(key)
    if (seen) seen.last = index
    else bounds.set(key, { first: index, last: index })
  }
  const repeated = patterns.reduce((sum, { key, index, weight }) => {
    const { first, last } = bounds.get(key)!
    // Overlapping windows must not serve as evidence that a hook was reprised.
    return sum + (index - first >= 3 || last - index >= 3 ? weight : 0)
  }, 0)
  return repeated / Math.max(1, patterns.length)
}

function patternMetrics(notes: readonly AppNote[], context: MelodyAnalysisContext, endStep: number) {
  const motifs: Pattern[] = []
  const rhythms: Pattern[] = []
  const quantize = (value: number) => Math.round(value / context.snapStep)
  const duration = (note: AppNote) => quantize(Math.min(note.durationSteps, endStep - note.step))
  for (let index = 0; index + 2 < notes.length; index++) {
    const [first, middle, last] = notes.slice(index, index + 3) as [AppNote, AppNote, AppNote]
    const firstGap = middle.step - first.step
    const secondGap = last.step - middle.step
    if (Math.min(firstGap, secondGap) <= 0 || Math.max(firstGap, secondGap) > context.stepsPerBar / 2) continue
    const firstInterval = middle.midi - first.midi
    const secondInterval = last.midi - middle.midi
    const gaps = [quantize(firstGap), quantize(secondGap)]
    const lengths = [duration(first), duration(middle)]
    motifs.push({
      key: [firstInterval, secondInterval, ...gaps].join(','),
      index,
      weight: firstInterval === 0 && secondInterval === 0 ? 0 : 1
    })
    rhythms.push({
      key: [...gaps, ...lengths].join(','),
      index,
      weight: gaps[0] === gaps[1] && lengths[0] === lengths[1] ? 0.6 : 1
    })
  }
  return { motifRecurrence: recurrence(motifs), rhythmIdentity: recurrence(rhythms) }
}

export function hookFeatures(
  notes: readonly AppNote[],
  context: MelodyAnalysisContext,
  endStep: number,
  rangeSemitones: number
): HookFeatures {
  const distinctPitches = new Set(notes.map((note) => note.midi)).size
  const intervals = notes.slice(1).map((note, i) => Math.abs(note.midi - notes[i]!.midi))
  const intervalEase =
    intervals.reduce((sum, interval) => {
      if (interval <= 2) return sum + 1
      if (interval <= 5) return sum + 0.85
      if (interval <= 7) return sum + 0.6
      if (interval <= 12) return sum + 0.25
      return sum
    }, 0) / Math.max(1, intervals.length)
  const singability = intervalEase * unit((24 - rangeSemitones) / 12) * (distinctPitches === 1 ? 0.55 : 1)

  const last = notes.at(-1)!
  const previous = notes.at(-2)
  const beatSteps = context.beatSteps ?? context.stepsPerBar / 4
  const endingLength = Math.min(last.durationSteps, endStep - last.step)
  const sustained = unit(endingLength / Math.max(beatSteps, previous?.durationSteps ?? 0))
  const released = unit((endStep - last.step - endingLength) / beatSteps)
  const approached = previous ? unit((12 - Math.abs(last.midi - previous.midi)) / 10) : 0
  const tonic = Number(last.midi % 12 === Note.chroma(context.key))
  const phraseEnding = previous ? 0.45 * Math.max(sustained, 0.65 * released) + 0.3 * approached + 0.25 * tonic : 0

  return {
    soundingNoteCount: notes.length,
    distinctPitches,
    ...patternMetrics(notes, context, endStep),
    singability,
    phraseEnding
  }
}
