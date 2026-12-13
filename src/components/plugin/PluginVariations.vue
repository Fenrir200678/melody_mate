<template>
  <div class="plugin-variations">
    <DawButton
      :icon="Shuffle"
      appearance="ghost"
      variant="signal"
      :disabled="disabled || !melody.mutationStrength || !Object.values(melody.mutationAxes).some(Boolean)"
      title="Vary the target using the current mutation settings"
      @click="melody.mutateCurrent(melody.mutationAxes, melody.mutationStrength)"
      >Vary</DawButton
    >
    <DawButton
      v-for="keep in modes"
      :key="keep"
      :disabled="disabled"
      appearance="ghost"
      :icon="keep === 'pitch' ? Music2 : AudioLines"
      :title="'Keep ' + keep + ' and regenerate the rest of the target'"
      :aria-label="'Keep ' + keep"
      @click="generate(keep)"
    >
      <span class="variation-label">Keep {{ keep }}</span>
    </DawButton>
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue'
  import { Shuffle, Music2, AudioLines } from '@lucide/vue'
  import DawButton from '../common/DawButton.vue'
  import { useMelodyStore } from '@/stores/melody.store'
  import { useProjectStore } from '@/stores/project.store'
  import { notesInWorkRange } from '@/core/generator/work-range'
  const melody = useMelodyStore()
  const project = useProjectStore()
  const modes = ['rhythm', 'pitch'] as const
  const disabled = computed(
    () => melody.isGenerating || !notesInWorkRange(melody.notes, project.workRange).source.length
  )
  function generate(keep: (typeof modes)[number]) {
    void melody.generate({ ...melody.ideaRequest, mode: 'hook', keep })
  }
</script>
