import { describe, expect, it } from 'vitest'
import { CATCHINESS_WEIGHTS, catchinessAdvice, catchinessLabel, catchinessScore } from '@/core/analysis/catchiness'
import type { MelodyMetrics } from '@/core/analysis/types'

const metrics: MelodyMetrics = {
  soundingNoteCount: 8,
  distinctPitches: 4,
  rangeSemitones: 12,
  rangeLabel: 'C4 – C5',
  motionBalance: { steps: 0.5, leaps: 0.25, repeats: 0.25 },
  syncopationRatio: 0.2,
  chordToneRatio: 0.5,
  repetitionScore: 0.5,
  tensionPerBar: [0.2, 0.6],
  contourClarity: 0.5,
  rhythmPredictability: 0.5,
  motifRecurrence: 0.5,
  rhythmIdentity: 0.5,
  singability: 0.5,
  phraseEnding: 0.5,
  resolution: 0.5
}

describe('catchiness', () => {
  it('uses named weights that sum to one', () => {
    expect(Object.values(CATCHINESS_WEIGHTS).reduce((sum, value) => sum + value, 0)).toBeCloseTo(1)
  })

  it('scores constructed minimum and maximum metrics', () => {
    const zero: MelodyMetrics = {
      ...metrics,
      motifRecurrence: 0,
      rhythmIdentity: 0,
      singability: 0,
      phraseEnding: 0,
      chordToneRatio: 0,
      resolution: 0
    }
    const one: MelodyMetrics = {
      ...metrics,
      motifRecurrence: 1,
      rhythmIdentity: 1,
      singability: 1,
      phraseEnding: 1,
      chordToneRatio: 1,
      resolution: 1
    }
    expect(catchinessScore(zero)).toBe(0)
    expect(catchinessScore(one)).toBe(100)
    expect(catchinessLabel(catchinessScore(zero))).toBe('sketchy')
    expect(catchinessLabel(catchinessScore(one))).toBe('signature')
    expect(catchinessScore({ ...one, motifRecurrence: 4, chordToneRatio: 4, singability: 4, rhythmIdentity: 4 })).toBe(
      100
    )
  })

  it('renormalizes the score when harmony metrics are unavailable', () => {
    const allRemaining = {
      ...metrics,
      motifRecurrence: 1,
      chordToneRatio: null,
      rhythmIdentity: 1,
      singability: 1,
      phraseEnding: 1,
      resolution: null
    } satisfies MelodyMetrics
    const halfRemaining = {
      ...allRemaining,
      motifRecurrence: 0.5,
      rhythmIdentity: 0.5,
      singability: 0.5,
      phraseEnding: 0.5
    } satisfies MelodyMetrics

    expect(catchinessScore(allRemaining)).toBe(100)
    expect(catchinessScore(halfRemaining)).toBe(50)
  })

  it('applies each named weight independently', () => {
    const zero: MelodyMetrics = {
      ...metrics,
      motifRecurrence: 0,
      rhythmIdentity: 0,
      singability: 0,
      phraseEnding: 0,
      chordToneRatio: 0,
      resolution: 0
    }
    for (const [feature, weight] of Object.entries(CATCHINESS_WEIGHTS)) {
      expect(catchinessScore({ ...zero, [feature]: 1 })).toBe(Math.round(weight * 100))
    }
  })

  it('clamps negative values and treats NaN safely', () => {
    expect(catchinessScore({ ...metrics, motifRecurrence: Number.NaN })).toBe(35)
    expect(catchinessScore({ ...metrics, motifRecurrence: -10 })).toBe(35)
  })

  it('separates lead monotony from rhythmic bass and arpeggio patterns', () => {
    const repeated = { ...metrics, distinctPitches: 1, rhythmIdentity: 1, chordToneRatio: 1 }
    expect(catchinessScore(repeated, 'lead')).toBeLessThan(catchinessScore(repeated, 'bass'))
    expect(catchinessScore(repeated, 'arp')).toBeGreaterThan(catchinessScore(repeated, 'lead'))
    expect(catchinessScore({ ...metrics, repetitionScore: 1 })).toBeLessThan(catchinessScore(metrics))
  })

  it('suggests a concrete pitch change to a monotone line', () => {
    expect(catchinessAdvice({ ...metrics, distinctPitches: 1 })[0]).toContain('scale step')
  })

  it.each([
    [34, 'sketchy'],
    [35, 'developing'],
    [59, 'developing'],
    [60, 'hooky'],
    [79, 'hooky'],
    [80, 'signature'],
    [Number.NaN, 'sketchy']
  ] as const)('labels score %s as %s', (score, expected) => {
    expect(catchinessLabel(score)).toBe(expected)
  })

  it('clamps scores beyond the label range', () => {
    expect(catchinessLabel(-20)).toBe('sketchy')
    expect(catchinessLabel(120)).toBe('signature')
  })
})
