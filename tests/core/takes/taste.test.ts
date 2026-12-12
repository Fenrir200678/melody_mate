import { describe, expect, it } from 'vitest'
import type { AppNote } from '../../../src/core/schemas/note.schema'
import { TakeSnapshotSchema } from '../../../src/core/schemas/take.schema'
import { preferenceBonus } from '../../../src/core/takes/taste'

function phrase(pitches: number[], interval = 3, start = 16): AppNote[] {
  return pitches.map((midi, index) => ({
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    pitch: 'C4',
    midi,
    step: start + index * interval,
    durationSteps: 2,
    velocity: 100,
    isMuted: false
  }))
}

const notes = phrase([60, 62, 65, 64])
const favorite = TakeSnapshotSchema.parse({
  id: 'favorite',
  createdAt: 0,
  seed: 1,
  favorite: true,
  notes: [...phrase([55], 3, 0), ...notes],
  params: {},
  context: { key: 'C', scale: 'major', bpm: 120, bars: 4, rangeStartStep: 16, rangeEndStep: 32 }
})

describe('preferenceBonus', () => {
  it('returns zero without favorite examples or sounding candidate notes', () => {
    expect(preferenceBonus(notes, [])).toBe(0)
    expect(
      preferenceBonus(
        notes.map((note) => ({ ...note, isMuted: true })),
        [favorite]
      )
    ).toBe(0)
  })

  it('ignores transposition, project position and notes outside the favorite’s scope', () => {
    expect(preferenceBonus(phrase([67, 69, 72, 71], 3, 0), [favorite])).toBeCloseTo(10)
  })

  it('reduces the bonus for a change in density, motion or range', () => {
    const similar = preferenceBonus(notes, [favorite])
    for (const candidate of [phrase([60, 62, 65, 64], 6), phrase([65, 63, 60, 61]), phrase([60, 65, 73, 71])]) {
      const score = preferenceBonus(candidate, [favorite])
      expect(score).toBeGreaterThanOrEqual(0)
      expect(score).toBeLessThan(similar)
    }
  })
})
