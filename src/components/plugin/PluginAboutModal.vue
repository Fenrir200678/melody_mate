<template>
  <DawModal v-model="open" title="Melody Mate • MIDI routing">
    <p class="text-daw-text text-sm">
      Add an instrument on a second track. Select Melody Mate as its MIDI input and enable input monitoring. Start playback in your DAW.
    </p>
    <p class="text-daw-text-muted mt-2 text-xs">
      Click Melody or Chords to mute that output. Match the channels to your instruments, or drag either MIDI clip directly onto a track.
    </p>
    <p class="text-daw-text-muted mt-2 text-xs">
      Host transport controls playback. The sequence repeats from host PPQ zero when Repeat project is enabled.
      Piano-roll loop markers remain editing references.
    </p>
  </DawModal>
</template>
<script setup lang="ts">
  import DawModal from '../common/DawModal.vue'
  const open = defineModel<boolean>({ required: true })
</script>
