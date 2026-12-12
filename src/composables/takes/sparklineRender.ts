import { notesInWorkRange } from '@/core/generator/work-range'
import type { AppNote } from '@/core/schemas/note.schema'
import { STEPS_PER_BAR } from '@/core/schemas/project.schema'
import type { TakeScope } from '@/core/takes/scope'

export function drawTakeSparkline(canvas: HTMLCanvasElement, notes: AppNote[], scope: TakeScope): void {
  const context = canvas.getContext('2d')
  if (!context) return
  const width = 64
  const height = 24
  const ratio = window.devicePixelRatio || 1
  canvas.width = width * ratio
  canvas.height = height * ratio
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.clearRect(0, 0, width, height)

  const colors = getComputedStyle(canvas)
  const { startStep, endStep } = scope
  const x = (step: number) => 2 + ((step - startStep) / (endStep - startStep)) * (width - 4)
  context.strokeStyle = colors.getPropertyValue('--color-daw-border').trim()
  context.beginPath()
  for (let step = (Math.floor(startStep / STEPS_PER_BAR) + 1) * STEPS_PER_BAR; step < endStep; step += STEPS_PER_BAR) {
    context.moveTo(x(step), 0)
    context.lineTo(x(step), height)
  }
  context.stroke()

  const audible = notesInWorkRange(notes, scope).source.filter((note) => !note.isMuted)
  if (!audible.length) return
  const low = Math.min(...audible.map((note) => note.midi)) - 2
  const high = Math.max(...audible.map((note) => note.midi)) + 2
  const y = (midi: number) => height - 2 - ((midi - low) / (high - low)) * (height - 4)
  context.fillStyle = colors.getPropertyValue('--color-daw-signal').trim()
  for (const note of audible) {
    const start = x(note.step)
    context.globalAlpha = 0.35 + (0.65 * note.velocity) / 127
    context.fillRect(start, y(note.midi) - 1, Math.max(1, x(note.step + note.durationSteps) - start), 2)
  }
  context.globalAlpha = 1
}
