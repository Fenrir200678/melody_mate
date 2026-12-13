import { buildPluginMidiDragExport, type PluginMidiTrack } from './midi-drag-export'
import { buildPlaybackSnapshot } from './playback-snapshot'
import { PLUGIN_PROTOCOL_VERSION, type PluginDocument, type PluginSession } from './session'

function clip(session: PluginSession, track: PluginMidiTrack) {
  const { bytes, filename } = buildPluginMidiDragExport(session, track)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return { filename, base64: btoa(binary) }
}

// One cache per editor. Session capture clones the stores, so reference equality
// cannot distinguish an edit from a resize. Include only musical dependencies.
export function createPluginRenderer() {
  let melodyKey: string, chordKey: string, playbackKey: string
  let melody: ReturnType<typeof clip>, chords: ReturnType<typeof clip>
  let playback: PluginDocument['playback']
  return (session: PluginSession): PluginDocument => {
    const { project, harmony, output } = session
    const { bpm, key, scale, bars, swing, timingLooseness } = project
    const common = [bpm, key, scale, bars, swing, timingLooseness]
    const lead = JSON.stringify([common, session.melody.notes])
    const backing = JSON.stringify([common, harmony.chords])
    const routing = JSON.stringify([output, harmony.useChords, harmony.isMuted, harmony.backingVolume])
    if (lead !== melodyKey || backing !== chordKey || routing !== playbackKey) {
      playback = buildPlaybackSnapshot(session)
      if (lead !== melodyKey) melody = clip(session, 'melody')
      if (backing !== chordKey) chords = clip(session, 'chords')
      melodyKey = lead
      chordKey = backing
      playbackKey = routing
    }
    return {
      version: PLUGIN_PROTOCOL_VERSION,
      session,
      playback,
      midiBase64: melody.base64,
      filename: melody.filename,
      chordMidiBase64: chords.base64,
      chordFilename: chords.filename
    }
  }
}
