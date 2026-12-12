import { getBrowserStorage } from '../platform/storage'
import { savedStyle, type SavedStyle } from '../core/schemas/idea.schema'

const key = 'melodymate-idea-library'
export function readStyles(): SavedStyle[] {
  try {
    const data: unknown = JSON.parse(getBrowserStorage()?.getItem(key) ?? '[]')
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
    const storage = getBrowserStorage()
    if (!storage) return false
    storage.setItem(key, JSON.stringify(styles))
    return true
  } catch {
    return false
  }
}
