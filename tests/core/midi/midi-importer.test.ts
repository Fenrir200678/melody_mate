import { Midi } from '@tonejs/midi'
import { describe, expect, it } from 'vitest'
import { MAX_MIDI_IMPORT_BYTES, quantizeMidiTrack, readMidiTracks } from '@/core/midi/midi-importer'

describe('MIDI import', () => {
  it('enumerates tracks and quantizes only the selected track into the work range', async () => {
    const midi = new Midi()
    midi.addTrack().addNote({ midi: 48, ticks: 0, durationTicks: 480, velocity: 0.75 })
    const lead = midi.addTrack()
    lead.name = 'Lead'
    lead.addNote({ midi: 60, ticks: 480, durationTicks: 100, velocity: 0.5 })
    lead.addNote({ midi: 64, ticks: 615, durationTicks: 480, velocity: 1 })
    lead.addNote({ midi: 67, ticks: 960, durationTicks: 120, velocity: 1 })

    const tracks = await readMidiTracks(midi.toArray().slice().buffer)
    expect(tracks).toHaveLength(2)
    expect(tracks[1]?.label).toContain('Lead')
    expect(quantizeMidiTrack(tracks[1]!, { startStep: 5, endStep: 9 })).toEqual([
      expect.objectContaining({ step: 5, midi: 60, durationSteps: 1, velocity: 63, pitch: 'C4' }),
      expect.objectContaining({ step: 6, midi: 64, durationSteps: 3, velocity: 127, pitch: 'E4' })
    ])
  })

  it('merges same-pitch onsets that quantize to the same step', () => {
    const notes = quantizeMidiTrack(
      {
        label: 'Lead',
        ppq: 480,
        notes: [
          { midi: 60, ticks: 0, durationTicks: 120, velocity: 1 },
          { midi: 60, ticks: 20, durationTicks: 350, velocity: 0.5 },
          { midi: 64, ticks: 0, durationTicks: 120, velocity: 0.5 }
        ]
      },
      { startStep: 0, endStep: 16 }
    )
    expect(notes).toEqual([
      expect.objectContaining({ step: 0, midi: 60, durationSteps: 3, velocity: 127 }),
      expect.objectContaining({ step: 0, midi: 64, durationSteps: 1, velocity: 64 })
    ])
  })

  it('rejects invalid and oversized files', async () => {
    await expect(readMidiTracks(new ArrayBuffer(16))).rejects.toThrow('standard MIDI')
    await expect(readMidiTracks(new ArrayBuffer(MAX_MIDI_IMPORT_BYTES + 1))).rejects.toThrow('256 KB')
  })
})
