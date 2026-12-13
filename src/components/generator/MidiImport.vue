<template>
  <div class="flex flex-col gap-2">
    <input
      ref="fileInput"
      type="file"
      accept=".mid,.midi,audio/midi,audio/x-midi"
      class="sr-only"
      tabindex="-1"
      aria-label="MIDI file"
      @change="readFile"
    />
    <DawButton size="sm" :icon="Upload" :disabled="loading" @click="fileInput?.click()">
      {{ loading ? 'Reading MIDI…' : 'Choose MIDI file' }}
    </DawButton>
    <template v-if="tracks.length">
      <label class="text-micro text-daw-text-muted">
        MIDI track
        <select
          v-model="selectedTrack"
          class="bg-daw-surface border-daw-border rounded-chip mt-1 w-full border px-2 py-1"
        >
          <option v-for="(track, index) in tracks" :key="index" :value="index">{{ track.label }}</option>
        </select>
      </label>
      <p class="text-micro text-daw-text-muted">
        Starts at the work range, rounds to sixteenth notes, and trims at the range end.
      </p>
      <DawButton size="sm" variant="signal" :disabled="melody.isGenerating" @click="importTrack">
        Replace melody in {{ rangeLabel }}
      </DawButton>
    </template>
    <p v-if="status" role="status" class="text-micro text-daw-text-muted">{{ status }}</p>
  </div>
</template>

<script setup lang="ts">
  import { Upload } from '@lucide/vue'
  import { computed, ref, shallowRef } from 'vue'
  import DawButton from '@/components/common/DawButton.vue'
  import { PLUGIN_LIMITS } from '@/config/defaults'
  import {
    MAX_MIDI_IMPORT_BYTES,
    quantizeMidiTrack,
    readMidiTracks,
    type MidiImportTrack
  } from '@/core/midi/midi-importer'
  import { useMelodyStore } from '@/stores/melody.store'
  import { useProjectStore } from '@/stores/project.store'
  import { formatWorkRangeLabel } from '@/utils/work-range-label'

  const project = useProjectStore()
  const melody = useMelodyStore()
  const rangeLabel = computed(() => formatWorkRangeLabel(project.workRange))
  const fileInput = ref<HTMLInputElement | null>(null)
  const tracks = shallowRef<MidiImportTrack[]>([])
  const selectedTrack = ref(0)
  const loading = ref(false)
  const status = ref('')

  async function readFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    tracks.value = []
    selectedTrack.value = 0
    if (file.size > MAX_MIDI_IMPORT_BYTES) {
      status.value = 'Choose a MIDI file of 256 KB or less.'
      return
    }
    loading.value = true
    status.value = ''
    try {
      tracks.value = await readMidiTracks(await file.arrayBuffer())
      if (!tracks.value.length) status.value = 'This MIDI file has no playable note tracks.'
    } catch {
      status.value = 'Could not read this MIDI file. Choose a standard MIDI file with musical tick timing.'
    } finally {
      loading.value = false
    }
  }

  function importTrack(): void {
    const track = tracks.value[selectedTrack.value]
    if (!track || melody.isGenerating) return
    const scope = project.workRange
    const notes = quantizeMidiTrack(track, scope)
    if (!notes.length) {
      status.value = 'No notes fit the current work range.'
      return
    }
    if (!melody.importMidiNotes(notes, scope)) {
      status.value = `Import would exceed the plugin limit of ${PLUGIN_LIMITS.maxNotes.toLocaleString()} combined melody and chord notes. Choose a track with fewer notes or remove existing notes.`
      return
    }
    tracks.value = []
    status.value = `Imported ${notes.length} ${notes.length === 1 ? 'note' : 'notes'} into ${rangeLabel.value}.`
  }
</script>
