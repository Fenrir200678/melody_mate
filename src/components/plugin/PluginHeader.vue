<template>
  <header class="plugin-header bg-daw-panel border-daw-border text-daw-text shrink-0 border-b">
    <div class="plugin-header-main">
      <DawHeaderBrand v-if="!focus" />
      <div class="plugin-header-create">
        <MelodyGenerateControls /><PluginVariations v-if="!focus" />
        <div class="bg-daw-surface/60 border-daw-border rounded-control flex items-center border p-1">
          <DawProjectSettings />
        </div>
      </div>
      <PluginStudioControls v-if="!focus" :ready="ready" />
      <div class="ml-auto flex items-center gap-1">
        <DawHistoryControls />
        <select
          v-if="!focus"
          class="plugin-scale"
          aria-label="Interface size"
          title="Interface size"
          :value="ui.uiScale"
          @change="ui.setUiScale(Number(($event.target as HTMLSelectElement).value))"
        >
          <option v-for="scale in [90, 100, 110, 125]" :key="scale" :value="scale">{{ scale }}%</option>
        </select>
        <DawButton
          :icon="focus ? Minimize2 : Maximize2"
          :active="focus"
          :title="focus ? 'Exit focus mode' : 'Focus on piano roll'"
          aria-label="Focus mode"
          @click="focus = !focus"
        />
      </div>
      <DawHeaderActions v-if="!focus" />
    </div>
    <div v-show="!focus" class="plugin-header-bottom bg-daw-bg/40 border-daw-border border-t">
      <PluginHostStatus
        class="plugin-header-status"
        :status="audio.initializationError ?? status"
        :host-bpm="hostBpm"
      />
      <PluginTakeControls :ready="ready" />
      <div class="plugin-header-routing" role="group" aria-label="Host MIDI output">
        <DawToggle
          v-model="output.enabled"
          appearance="button"
          size="sm"
          :full-width="false"
          :icon="Cable"
          label="MIDI out"
          :disabled="!ready"
          title="Send melody and chords to the DAW"
        />
        <PluginMidiRouting v-model="output" :ready="ready" />
        <span class="bg-daw-border h-4 w-px" aria-hidden="true" />
        <DawToggle
          v-model="output.repeat"
          appearance="button"
          size="sm"
          :full-width="false"
          :icon="Repeat2"
          :show-dot="false"
          label="Repeat"
          :disabled="!ready"
          title="Repeat the complete project from the beginning of the DAW timeline"
        />
        <DawButton
          :icon="OctagonX"
          size="sm"
          appearance="ghost"
          variant="danger"
          title="Release all held notes on the next DAW callback"
          @click="audio.panic()"
          >Panic</DawButton
        >
      </div>
    </div>
    <p v-if="ready && warning" class="plugin-warning" role="alert">{{ warning }}</p>
  </header>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useUiStore } from '@/stores/ui.store'
  import PluginVariations from './PluginVariations.vue'
  import PluginTakeControls from './PluginTakeControls.vue'
  import DawHistoryControls from '../layout/footer/DawHistoryControls.vue'
  import { Minimize2, Maximize2, Cable, OctagonX, Repeat2 } from '@lucide/vue'
  import DawHeaderBrand from '../layout/header/DawHeaderBrand.vue'
  import DawHeaderActions from '../layout/header/DawHeaderActions.vue'
  import DawProjectSettings from '../layout/header/DawProjectSettings.vue'
  import MelodyGenerateControls from '../generator/MelodyGenerateControls.vue'
  import DawButton from '../common/DawButton.vue'
  import DawToggle from '../common/DawToggle.vue'
  import PluginMidiRouting from './PluginMidiRouting.vue'
  import PluginStudioControls from './PluginStudioControls.vue'
  import PluginHostStatus from './PluginHostStatus.vue'
  import { useAudioStore } from '@/stores/audio.store'
  import type { PluginSession } from '@/core/plugin/session'

  const props = defineProps<{ status: string; hostBpm: number | null; ready: boolean }>()
  const output = defineModel<PluginSession['output']>('output', { required: true })
  const audio = useAudioStore()
  const ui = useUiStore()
  const focus = defineModel<boolean>('focus', { required: true })
  const warning = computed(
    () =>
      audio.initializationError ||
      (['Stored in plugin instance', 'Updating native state…', 'Native state ready'].includes(props.status)
        ? ''
        : props.status)
  )
</script>
