import { z } from 'zod'
import { GeneratorParamsSchema } from '../core/schemas/generator.schema'
import type { IdeaRequest } from '../core/generator/ideas'

const key = 'melodymate-idea-library'
const ideaSchema = z.object({
  mode: z.enum(['hook', 'standard', 'continue', 'bass', 'counter']),
  keep: z.enum(['none', 'pitch', 'rhythm', 'accents']),
  ending: z.enum(['natural', 'open', 'resolved', 'suspense', 'loop']),
  count: z.union([z.literal(1), z.literal(8), z.literal(24), z.literal(48)]),
  length: z.number().int().min(3).max(6),
  strength: z.number().min(0).max(1)
})
const savedStyle = z.object({ name: z.string().trim().min(1).max(36), params: GeneratorParamsSchema, idea: ideaSchema })
export type SavedStyle = Omit<z.infer<typeof savedStyle>, 'idea'> & { idea: IdeaRequest }

export function readStyles(): SavedStyle[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(data)) return []
    return data.flatMap((entry) => {
      const parsed = savedStyle.safeParse(entry)
      return parsed.success ? [parsed.data] : []
    })
  } catch {
    return []
  }
}
export function saveStyles(styles: SavedStyle[]) {
  try {
    localStorage.setItem(key, JSON.stringify(styles))
    return true
  } catch {
    return false
  }
}
