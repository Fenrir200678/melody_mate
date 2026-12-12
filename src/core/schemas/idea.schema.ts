import { z } from 'zod'
import { GeneratorParamsSchema } from './generator.schema'
import type { IdeaRequest } from '../generator/ideas'

export const ideaSchema = z.object({
  mode: z.enum(['hook', 'standard', 'continue', 'bass', 'counter']),
  keep: z.enum(['none', 'pitch', 'rhythm', 'accents']),
  ending: z.enum(['natural', 'open', 'resolved', 'suspense', 'loop']),
  count: z.union([z.literal(1), z.literal(8), z.literal(24), z.literal(48)]),
  length: z.number().int().min(3).max(6),
  strength: z.number().min(0).max(1)
})
export const savedStyle = z.object({
  name: z.string().trim().min(1).max(36),
  params: GeneratorParamsSchema,
  idea: ideaSchema
})
export type SavedStyle = Omit<z.infer<typeof savedStyle>, 'idea'> & { idea: IdeaRequest }
