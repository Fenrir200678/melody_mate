<template>
  <div class="plugin-header-status text-2xs" role="status" :title="status">
    <span
      class="flex items-center gap-1.5 whitespace-nowrap"
      :class="hostBpm === null ? 'text-daw-text-muted' : 'text-daw-text'"
    >
      <Link2Off v-if="hostBpm === null" :size="14" />
      <Play v-else-if="pluginTransport.playing" :size="13" class="text-daw-pulse" fill="currentColor" />
      <Square v-else :size="11" fill="currentColor" />
      {{ hostBpm === null ? 'Disconnected' : pluginTransport.playing ? 'Playing' : 'Stopped' }}
      <span v-if="hostBpm !== null" class="text-daw-text-muted tabular-nums">{{ hostBpm.toFixed(1) }} BPM</span>
      <Check v-if="status === 'Stored in plugin instance'" class="text-daw-pulse" :size="13" aria-label="Saved" />
    </span>
  </div>
</template>
<script setup lang="ts">
  import { Check, Play, Square, Link2Off } from '@lucide/vue'
  import { pluginTransport } from '@/platform/plugin/output'
  defineProps<{ status: string; hostBpm: number | null }>()
</script>
