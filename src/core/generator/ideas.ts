import { preferenceBonus } from '../takes/taste'
import type { TakeSnapshot } from '../schemas/take.schema'
import { Note } from 'tonal'
import { catchinessScore, computeMelodyMetrics, type MelodyAnalysisContext } from '../analysis'
import { getPentatonicEquivalent, getScaleMidiNotes, midiToPitch } from '../theory/scale.engine'
import type { AppNote } from '../schemas/note.schema'
import { STEPS_PER_BAR } from '../schemas/project.schema'
import { getActiveChordNotes } from './chord.lookup'
import type { MelodyGeneratorOptions } from './melody.generator'
import type { WorkRange } from './work-range'

export type Ending = 'natural' | 'resolved' | 'loop' | 'open' | 'suspense'
export type IdeaMode = 'hook' | 'continue' | 'counter' | 'bass' | 'standard'
export type Keep = 'none' | 'rhythm' | 'pitch' | 'accents'
export interface IdeaRequest {
  mode: IdeaMode
  ending: Ending
  keep: Keep
  length: number
  strength: number
  count: number
}
export interface Idea {
  notes: AppNote[]
  seed: number
}

export function protectNotes(notes: AppNote[], original: AppNote[], locked: Set<string>, range: WorkRange) {
  const anchors = original.filter(
    (n) => locked.has(n.id) && n.step + n.durationSteps > range.startStep && n.step < range.endStep
  )
  if (!anchors.length) return notes
  const free = notes.filter(
    (n) => !anchors.some((a) => a.step < n.step + n.durationSteps && n.step < a.step + a.durationSteps)
  )
  return [
    ...free,
    ...anchors.map((n) => {
      const step = Math.max(n.step, range.startStep)
      return { ...n, step, durationSteps: Math.min(n.step + n.durationSteps, range.endStep) - step }
    })
  ].sort((a, b) => a.step - b.step)
}

export function developIdea(
  notes: AppNote[],
  source: AppNote[],
  request: IdeaRequest,
  options: MelodyGeneratorOptions
): AppNote[] {
  if (
    !notes.length ||
    (!source.length && (request.keep !== 'none' || ['counter', 'bass', 'continue'].includes(request.mode)))
  )
    return []
  const { generator: g, project, chords } = options
  const rng = options.rng ?? Math.random
  const { mode, keep, ending, length, strength } = request
  const scale = getScaleMidiNotes(
    project.key,
    g.pentatonicMode ? getPentatonicEquivalent(project.scale) : project.scale
  ).filter((m) => m >= (g.minOctave + 1) * 12 && m < (g.maxOctave + 2) * 12)
  if (!scale.length) return notes
  const closest = (target: number, pool = scale) =>
    pool.reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a))
  const withPitch = (note: AppNote, midi: number) => ({ ...note, midi, pitch: midiToPitch(midi) })
  const keepRhythm = keep === 'rhythm' || keep === 'accents'
  const input = keepRhythm
    ? source.map((n, i) => ({
        ...notes[i % notes.length],
        id: crypto.randomUUID(),
        step: n.step,
        durationSteps: n.durationSteps,
        velocity: keep === 'accents' ? n.velocity : notes[i % notes.length].velocity
      }))
    : notes
  if (keep === 'pitch') return input.map((n, i) => withPitch(n, source[i % source.length].midi))
  const result: AppNote[] = []
  const cells = new Map<string, number[]>()
  const opening = mode === 'continue' ? source.slice(-length) : input.slice(0, length)
  const tonic = Note.chroma(project.key)
  const firstBar = Math.floor(input[0].step / STEPS_PER_BAR)
  let previousBar = -1,
    position = 0
  for (const [i, n] of input.entries()) {
    const bar = Math.floor(n.step / STEPS_PER_BAR) - firstBar
    if (bar !== previousBar) {
      position = 0
      previousBar = bar
    }
    const form = g.motif === 'FREE' || g.callAndResponse ? 'ABAC' : g.motif
    const letter = form[bar % form.length]
    const cell = cells.get(letter) ?? []
    const prev = result.at(-1)?.midi ?? (mode === 'continue' ? source.at(-1)?.midi : undefined)
    const chord = getActiveChordNotes(n.step, STEPS_PER_BAR, chords).map((p) => Note.chroma(p))
    const chordPool = scale.filter((m) => chord.includes(m % 12))
    const local = chordPool.length && n.step % 4 === 0 && rng() < g.chordAdherence ? chordPool : scale
    let midi = n.midi
    if (mode === 'hook' || mode === 'continue') {
      const index = position % length
      const template =
        bar === 0 && mode === 'hook'
          ? undefined
          : (cell[index] ?? (letter === 'A' ? opening[index % opening.length].midi : undefined))
      if (template !== undefined && (index === 0 || rng() < strength)) midi = template
      if (prev !== undefined && Math.abs(midi - prev) > 7 && index !== 0) midi = prev + Math.sign(midi - prev) * 4
      midi = closest(midi, local)
      if (cell.length < length) cell.push(midi)
      cells.set(letter, cell)
    } else if (mode === 'counter' || mode === 'bass') {
      const voice = source.reduce((last, a) => (a.step <= n.step ? a : last), source[0])
      if (mode === 'bass') {
        const root = chord[0] ?? (scale.some((m) => m % 12 === voice.midi % 12) ? voice.midi % 12 : tonic)
        const roots = scale.filter((m) => m % 12 === root)
        midi = closest(n.midi, n.step % 8 === 0 && roots.length ? roots : local)
      } else {
        const opposite = voice.midi - source[0].midi
        const consonant = scale.filter((m) => [3, 4, 7, 8, 9].includes(Math.abs(m - voice.midi) % 12))
        midi = closest(input[0].midi - opposite, consonant.length ? consonant : scale)
      }
    }
    if (i === input.length - 1 && ending !== 'natural' && !g.endWithRoot) {
      const target = ending === 'loop' ? (result[0]?.midi ?? midi) : (prev ?? midi)
      const pool = scale.filter((m) => {
        if (ending === 'resolved') return chordPool.length ? chordPool.includes(m) : m % 12 === tonic
        if (ending === 'loop') return Math.abs(m - target) <= 2 && m !== target
        if (ending === 'suspense') return [2, 5, 11].includes((m - (tonic ?? 0) + 12) % 12)
        return m % 12 !== tonic && (!chordPool.length || chordPool.includes(m))
      })
      midi = closest(target, pool.length ? pool : scale)
    }
    if ((i === 0 && g.startWithRoot) || (i === input.length - 1 && g.endWithRoot))
      midi = notes[i === 0 ? 0 : notes.length - 1].midi
    result.push(withPitch(n, midi))
    position++
  }
  return result
}

export function rankIdeas(
  ideas: Idea[],
  context: MelodyAnalysisContext,
  favorites: readonly TakeSnapshot[] = [],
  role: 'lead' | 'bass' = 'lead',
  limit = 4
): Idea[] {
  const pool = ideas.map((idea) => ({
    idea,
    score: catchinessScore(computeMelodyMetrics(idea.notes, context), role) + preferenceBonus(idea.notes, favorites),
    tokens: new Set(idea.notes.map((n) => n.step + '@' + n.midi))
  }))
  const chosen: Idea[] = []
  while (pool.length && chosen.length < limit) {
    pool.sort((a, b) => b.score - a.score)
    const best = pool.shift()!
    chosen.push(best.idea)
    for (let i = pool.length - 1; i >= 0; i--) {
      const item = pool[i]
      let common = 0
      for (const token of item.tokens) if (best.tokens.has(token)) common++
      const similarity = common / Math.max(1, item.tokens.size, best.tokens.size)
      if (similarity >= 0.95) pool.splice(i, 1)
      else item.score -= similarity * 15
    }
  }
  return chosen
}
