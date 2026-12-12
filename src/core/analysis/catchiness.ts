import type { MelodyMetrics } from './types'

export const CATCHINESS_WEIGHTS = {
  motifRecurrence: 0.3,
  rhythmIdentity: 0.2,
  singability: 0.2,
  phraseEnding: 0.15,
  chordToneRatio: 0.1,
  resolution: 0.05
} as const

function unit(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0
}

export type ListeningRole = 'lead' | 'bass' | 'arp'
const ROLE_WEIGHTS = {
  lead: CATCHINESS_WEIGHTS,
  bass: {
    motifRecurrence: 0.15,
    rhythmIdentity: 0.35,
    singability: 0.05,
    phraseEnding: 0.1,
    chordToneRatio: 0.25,
    resolution: 0.1
  },
  arp: {
    motifRecurrence: 0.25,
    rhythmIdentity: 0.25,
    singability: 0,
    phraseEnding: 0.1,
    chordToneRatio: 0.35,
    resolution: 0.05
  }
}
export function catchinessScore(metrics: MelodyMetrics, role: ListeningRole = 'lead'): number {
  const weights = ROLE_WEIGHTS[role]
  let score = 0
  let availableWeight = 0
  for (const feature of Object.keys(CATCHINESS_WEIGHTS) as (keyof typeof CATCHINESS_WEIGHTS)[]) {
    const value = metrics[feature]
    if (value === null) continue
    availableWeight += weights[feature]
    score += unit(value) * weights[feature]
  }
  const ceiling = role !== 'lead' ? 100 : metrics.distinctPitches <= 1 ? 34 : metrics.distinctPitches === 2 ? 64 : 100
  // Reward a repeating hook without letting identical bars dominate the shortlist.
  if (role === 'lead') score -= 0.12 * unit((metrics.repetitionScore - 0.8) / 0.2)
  return Math.min(ceiling, Math.round(unit(score / availableWeight) * 100))
}

export function catchinessAdvice(metrics: MelodyMetrics): string[] {
  if (metrics.soundingNoteCount <= 1) return ['Add a few notes to give the phrase a shape.']
  const advice = [
    ...(metrics.distinctPitches === 1 ? ['Try moving one repeated note up or down a scale step.'] : []),
    ...(metrics.motifRecurrence < 0.4
      ? ['Repeat a short group of notes later, optionally starting on a new pitch.']
      : []),
    ...(metrics.rhythmIdentity < 0.4
      ? ['Reuse a short rhythm and give one note a longer hold or a rest after it.']
      : []),
    ...(metrics.singability < 0.65 && metrics.distinctPitches > 1
      ? ['Replace a large leap with a smaller interval or bring an extreme note closer.']
      : []),
    ...(metrics.phraseEnding < 0.6 ? ['Hold the final note longer or try ending on the tonic.'] : [])
  ]
  return advice.slice(0, 2)
}

export function catchinessLabel(score: number): 'sketchy' | 'developing' | 'hooky' | 'signature' {
  const safeScore = Number.isFinite(score) ? score : 0
  if (safeScore >= 80) return 'signature'
  if (safeScore >= 60) return 'hooky'
  if (safeScore >= 35) return 'developing'
  return 'sketchy'
}
