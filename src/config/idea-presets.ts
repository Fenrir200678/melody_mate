import type { GeneratorParams } from '../core/schemas/generator.schema'
import type { IdeaRequest } from '../core/generator/ideas'

export const DEFAULT_IDEA: IdeaRequest = {
  mode: 'hook',
  count: 8,
  keep: 'none',
  ending: 'loop',
  length: 4,
  strength: 0.8
}

function profile(
  name: string,
  rhythmPresetId: string,
  motif: GeneratorParams['motif'],
  contour: GeneratorParams['contour'],
  motifVariation: number,
  restProbability: number,
  minOctave: number,
  maxOctave: number,
  pentatonicMode = false
) {
  return {
    name,
    params: {
      rhythmMode: 'preset' as const,
      rhythmPresetId,
      randomRhythmPreset: false,
      motif,
      callAndResponse: false,
      contour,
      contourStrength: 0.7,
      motifVariation,
      restProbability,
      minOctave,
      maxOctave,
      pentatonicMode,
      chordAdherence: 0.8,
      startWithRoot: false,
      endWithRoot: false
    }
  }
}

export const IDEA_PRESETS = [
  profile('Festival Anthem', 'edm-anthem', 'ABAB', 'arch', 0.25, 0.05, 4, 5),
  profile('Emotional Trance', 'trance-release', 'AABA', 'ascending', 0.3, 0.08, 4, 5),
  profile('Synthwave Dream', 'synthpop-delayed-hook', 'ABAC', 'valley', 0.25, 0.05, 3, 4),
  profile('Dark Electro', 'dark-electro-interlock', 'ABCB', 'descending', 0.35, 0.03, 3, 4),
  profile('Pop Earworm', 'pop-hook', 'ABAB', 'arch', 0.2, 0.06, 4, 4, true),
  profile('Progressive House', 'syncopated-lead', 'AAAB', 'ascending', 0.35, 0.05, 3, 4),
  profile('Melodic Techno', 'dark-techno-three-step', 'AABC', 'free', 0.15, 0.03, 3, 4),
  profile('Cinematic', 'cinematic-slow-build', 'ABAC', 'arch', 0.4, 0.02, 3, 5),
  profile('Vocal Melody', 'pop-ballad', 'AABA', 'arch', 0.25, 0.1, 4, 4),
  profile('Minimal Hook', 'pentatonic-hook', 'AAAB', 'free', 0.15, 0.12, 4, 4, true)
]
