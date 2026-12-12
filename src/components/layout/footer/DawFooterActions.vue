<template>
  <div class="daw-footer-actions flex items-center gap-2">
    <label class="sr-only" for="ui-scale-select">Interface size</label>
    <select
      id="ui-scale-select"
      class="bg-daw-surface border-daw-border text-daw-text rounded-control text-2xs focus-visible:ring-daw-signal h-7 max-w-14 border px-1 focus:outline-none focus-visible:ring-1"
      :value="uiStore.uiScale"
      aria-label="Interface size"
      title="Interface size"
      @change="uiStore.setUiScale(Number(($event.target as HTMLSelectElement).value))"
    >
      <option :value="90">90%</option>
      <option :value="100">100%</option>
      <option :value="110">110%</option>
      <option :value="125">125%</option>
    </select>
    <DawButton
      size="md"
      appearance="surface"
      variant="danger"
      :icon="OctagonAlert"
      title="Panic: silence all voices and clear effect tails"
      @click="audioStore.panic"
    >
      Panic
    </DawButton>
    <DawHistoryControls />
    <DawResetSettingsModal />
    <DawMidiExportPopover />
  </div>
</template>

<script setup lang="ts">
  import { OctagonAlert } from '@lucide/vue'
  import DawButton from '@/components/common/DawButton.vue'
  import { useAudioStore } from '@/stores/audio.store'
  import DawHistoryControls from './DawHistoryControls.vue'
  import DawResetSettingsModal from './DawResetSettingsModal.vue'
  import DawMidiExportPopover from './DawMidiExportPopover.vue'
  import { useUiStore } from '@/stores/ui.store'
  const audioStore = useAudioStore()
  const uiStore = useUiStore()
</script>
