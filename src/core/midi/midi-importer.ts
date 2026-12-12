import type { WorkRange } from '../generator/work-range'
import type { AppNote } from '../schemas/note.schema'
import { STEPS_PER_BAR } from '../schemas/project.schema'
import { midiToPitch } from '../theory'

export const MAX_MIDI_IMPORT_BYTES = 256 * 1024

interface MidiImportNote {
  midi: number
  ticks: number
  durationTicks: number
  velocity: number
}

export interface MidiImportTrack {
  label: string
  ppq: number
  notes: MidiImportNote[]
}

export async function readMidiTracks(bytes: ArrayBuffer): Promise<MidiImportTrack[]> {
  if (bytes.byteLength > MAX_MIDI_IMPORT_BYTES) throw new RangeError('Choose a MIDI file of 256 KB or less.')
  if (bytes.byteLength < 14 || new DataView(bytes).getUint32(0) !== 0x4d546864) {
    throw new Error('Choose a standard MIDI file.')
  }
  const { Midi } = await import('@tonejs/midi')
  const { header, tracks } = new Midi(bytes)
  if (!Number.isInteger(header.ppq) || header.ppq <= 0) {
    throw new Error('This MIDI file must use ticks per quarter note.')
  }
  return tracks.flatMap((track, index) => {
    const notes = track.notes.filter(
      (note) =>
        Number.isInteger(note.midi) &&
        note.midi >= 0 &&
        note.midi <= 127 &&
        Number.isFinite(note.ticks) &&
        note.ticks >= 0 &&
        Number.isFinite(note.durationTicks) &&
        note.durationTicks > 0 &&
        Number.isFinite(note.velocity)
    )
    if (!notes.length) return []
    const name = track.name.trim() || track.instrument.name
    return [{ label: `Track ${index + 1} · ${name} (${notes.length} notes)`, ppq: header.ppq, notes }]
  })
}

export function quantizeMidiTrack(track: MidiImportTrack, range: WorkRange): AppNote[] {
  if (!track.notes.length || range.endStep <= range.startStep) return []
  const origin = track.notes.reduce((earliest, note) => Math.min(earliest, note.ticks), Infinity)
  const toStep = (ticks: number) => range.startStep + Math.round(((ticks - origin) / track.ppq) * (STEPS_PER_BAR / 4))

  const notesByOnset = new Map<number, AppNote>()
  for (const note of track.notes) {
    const step = toStep(note.ticks)
    if (step >= range.endStep) continue
    const end = Math.min(range.endStep, Math.max(step + 1, toStep(note.ticks + note.durationTicks)))
    const durationSteps = end - step
    const velocity = Math.max(1, Math.min(127, Math.round(note.velocity * 127)))
    const key = step * 128 + note.midi
    const duplicate = notesByOnset.get(key)
    if (duplicate) {
      duplicate.durationSteps = Math.max(duplicate.durationSteps, durationSteps)
      duplicate.velocity = Math.max(duplicate.velocity, velocity)
    } else {
      notesByOnset.set(key, {
        id: crypto.randomUUID(),
        midi: note.midi,
        pitch: midiToPitch(note.midi),
        step,
        durationSteps,
        velocity,
        isMuted: false
      })
    }
  }
  return [...notesByOnset.values()].sort((left, right) => left.step - right.step || left.midi - right.midi)
}
