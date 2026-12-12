import { notesInWorkRange } from '../generator/work-range'
import type { AppNote } from '../schemas/note.schema'
import { STEPS_PER_BAR } from '../schemas/project.schema'
import type { TakeSnapshot } from '../schemas/take.schema'
import { takeScope } from './scope'

function phraseProfile(notes: readonly AppNote[]) {
  const sounding = notes.filter((note) => !note.isMuted).sort((a, b) => a.step - b.step || a.midi - b.midi)
  if (!sounding.length) return null

  const start = sounding[0]!.step
  let end = start + 1
  let low = 127
  let high = 0
  let previous = sounding[0]!.midi
  let distance = 0
  const direction = [0, 0, 0]
  for (const [index, note] of sounding.entries()) {
    end = Math.max(end, note.step + note.durationSteps)
    low = Math.min(low, note.midi)
    high = Math.max(high, note.midi)
    if (index > 0) {
      const interval = note.midi - previous
      direction[Math.sign(interval) + 1]!++
      distance += Math.abs(interval)
    }
    previous = note.midi
  }
  const intervalCount = Math.max(1, sounding.length - 1)
  return {
    density: (sounding.length * STEPS_PER_BAR) / (end - start),
    pitchSpan: high - low,
    motion: direction.map((count) => count / intervalCount),
    averageInterval: distance / intervalCount
  }
}

/** Returns a small local ranking bonus for a candidate that resembles a favorite phrase. */
export function preferenceBonus(notes: readonly AppNote[], favorites: readonly TakeSnapshot[]): number {
  if (!favorites.length) return 0
  const candidate = phraseProfile(notes)
  if (!candidate) return 0

  let best = 0
  for (const favorite of favorites) {
    const profile = phraseProfile(notesInWorkRange(favorite.notes, takeScope(favorite.context)).source)
    if (!profile) continue
    const density = Math.min(candidate.density, profile.density) / Math.max(candidate.density, profile.density)
    const span = 1 - Math.min(1, Math.abs(candidate.pitchSpan - profile.pitchSpan) / 12)
    const intervals = 1 - Math.min(1, Math.abs(candidate.averageInterval - profile.averageInterval) / 7)
    const motion =
      1 - candidate.motion.reduce((difference, share, i) => difference + Math.abs(share - profile.motion[i]!), 0) / 2
    best = Math.max(best, 10 * (0.35 * density + 0.25 * span + 0.2 * intervals + 0.2 * motion))
  }
  return Math.min(10, best)
}
