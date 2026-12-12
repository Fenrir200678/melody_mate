import { describe, expect, it, vi } from 'vitest'
import { drawMotifSectionsLayer } from '@/composables/pianoroll/motifSectionRender'
import type { RenderContext } from '@/composables/pianoroll/renderLayers'

describe('drawMotifSectionsLayer', () => {
  it('paints a subtle background for each motif letter', () => {
    const fillStyles: string[] = []
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
      fillRect: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn()
    }
    Object.defineProperty(ctx, 'fillStyle', { set: (style: string) => fillStyles.push(style) })

    drawMotifSectionsLayer({
      ctx: ctx as unknown as CanvasRenderingContext2D,
      t: {
        width: 1100,
        height: 200,
        stepWidth: 20,
        rowHeight: 18,
        scrollX: 0,
        scrollY: 0,
        keyboardWidth: 40,
        minMidi: 24,
        maxMidi: 108
      },
      bounds: { startStep: 0, endStep: 48, minMidi: 24, maxMidi: 108 },
      notes: [],
      chords: [],
      rootKey: 'C',
      scale: 'major',
      rootPc: 'C',
      bars: 3,
      totalProjectSteps: 48,
      stepsPerBar: 16,
      activeTrack: 'melody',
      isProjectShorterThanScreen: false,
      projectEndX: 1000,
      isPlaying: false,
      playheadStep: 0,
      selectedIds: [],
      selectedChordNoteIds: [],
      isScaleLocked: false,
      dragNotes: [],
      dragChords: [],
      lassoRect: null,
      flashedKeyMidi: null,
      sectionLetters: ['A', 'B', 'A']
    } satisfies RenderContext)

    expect(fillStyles).toEqual(['rgba(91, 141, 255, 0.035)', 'rgba(141, 143, 153, 0.035)', 'rgba(91, 141, 255, 0.035)'])
    expect(ctx.fillRect).toHaveBeenCalledTimes(3)
  })
})
