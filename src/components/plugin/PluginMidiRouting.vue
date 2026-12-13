<template>
  <fieldset class="flex items-center gap-2" :disabled="!ready">
    <legend class="sr-only">Host MIDI channels</legend>
    <div
      v-for="route in routes"
      :key="route.key"
      class="plugin-midi-route"
      :class="route.key === 'melodyChannel' ? 'text-daw-signal' : 'text-daw-chord'"
    >
      <button
        type="button"
        class="route-mute"
        :aria-pressed="!output[route.key]"
        :title="(output[route.key] ? 'Mute ' : 'Unmute ') + route.name"
        :aria-label="'Mute ' + route.name"
        @click="toggle(route.key)"
      >
        <VolumeX v-if="!output[route.key]" :size="14" />
        <span v-else class="route-led" :class="{ lit: pluginTransport[route.activity] }" aria-hidden="true" />
        {{ route.name }}
      </button>
      <select
        v-model.number="output[route.key]"
        :aria-label="route.name + ' MIDI channel'"
        :title="route.name + ' MIDI channel'"
      >
        <option :value="0">Off</option>
        <option v-for="channel in MIDI_CHANNEL_OPTIONS" :key="channel.value" :value="channel.value">
          {{ channel.label }}
        </option>
      </select>
    </div>
  </fieldset>
</template>
<script setup lang="ts">
  import { VolumeX } from '@lucide/vue'
  import { pluginTransport } from '@/platform/plugin/output'
  import type { PluginSession } from '@/core/plugin/session'
  import { MIDI_CHANNEL_OPTIONS } from '@/utils/midi-ui.utils'
  defineProps<{ ready: boolean }>()
  const output = defineModel<PluginSession['output']>({ required: true })
  const routes = [
    { key: 'melodyChannel', name: 'Melody', activity: 'melodyActive' },
    { key: 'chordsChannel', name: 'Chords', activity: 'chordsActive' }
  ] as const
  const previous = { melodyChannel: 1, chordsChannel: 2 }
  function toggle(key: keyof typeof previous) {
    const current = output.value[key]
    if (current) previous[key] = current
    output.value[key] = current ? 0 : previous[key]
  }
</script>
