import { it, expect } from 'vitest'
import { DEFAULT_IDEA } from '../../src/config/idea-presets'
import { GeneratorParamsSchema } from '../../src/core/schemas/generator.schema'
import { readStyles, saveStyles } from '../../src/services/idea-library'
import { installMockLocalStorage } from '../helpers/storage-mock'

it('round trips a named generator preset and skips individual malformed entries', () => {
  const { storage, failWritesFor } = installMockLocalStorage()
  const style = { name: 'Pop loop', idea: { ...DEFAULT_IDEA }, params: GeneratorParamsSchema.parse({ motif: 'ABAB' }) }
  expect(saveStyles([style])).toBe(true)
  expect(readStyles()).toEqual([style])
  const key = storage.key(0)!
  storage.setItem(key, JSON.stringify([{ ...style, idea: { ...style.idea, count: 99999 } }, style]))
  expect(readStyles()).toEqual([style])
  failWritesFor(key)
  expect(saveStyles([])).toBe(false)
  expect(readStyles()).toEqual([style])
})
