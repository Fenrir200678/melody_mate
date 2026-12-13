<template>
  <div class="take-row group border-daw-border border-t py-2" :class="{ 'bg-daw-surface': selected }">
    <div class="flex min-w-0 items-center gap-2">
      <button
        type="button"
        class="take-select rounded-chip flex min-w-0 flex-1 items-center gap-2 text-left"
        :aria-pressed="selected"
        :aria-label="`Select take ${take.name ?? take.seed}`"
        :title="`Seed ${take.seed}${take.arpVariations?.length ? ` · ${take.arpVariations.length} arp variation(s)` : ''} · ${take.context.key} ${take.context.scale} · ${take.context.bpm} bpm`"
        @click="emit('select')"
      >
        <TakeSparkline :notes="take.notes" :scope="scope" />
        <span class="text-micro flex min-w-0 flex-col font-mono">
          <span class="text-daw-text truncate">{{ take.name ?? take.seed }}</span>
          <span v-if="take.arpVariations?.length" class="text-daw-pulse truncate">
            Arp {{ take.arpVariations.at(-1)?.mode }} · {{ take.arpVariations.at(-1)?.seed }}
          </span>
          <span class="text-daw-text-muted truncate"
            >{{ scopeLabel }}<span v-if="take.score !== null"> · {{ take.score }} score</span></span
          >
        </span>
      </button>
    </div>
    <div class="take-actions mt-2 flex flex-wrap items-center gap-1">
      <DawIconButton
        :icon="auditioning ? Square : auditionQueued ? Hourglass : Play"
        size="xs"
        appearance="surface"
        variant="signal"
        :active="auditioning || auditionQueued"
        :disabled="!auditioning && !auditionQueued && (!hasSoundingNotes || auditionBusy || !!auditionUnavailable)"
        :aria-label="auditionLabel"
        :title="auditioning || auditionQueued ? auditionLabel : 'Audition'"
        :disabled-reason="auditionUnavailable"
        @click="emit('audition')"
      />
      <DawIconButton
        :icon="SquareArrowOutUpRight"
        size="xs"
        appearance="surface"
        variant="signal"
        aria-label="Load take"
        title="Load"
        @click="emit('load')"
      />
      <DawIconButton
        :icon="Star"
        size="xs"
        appearance="panel"
        variant="signal"
        :active="take.favorite"
        :aria-label="take.favorite ? 'Remove favorite' : 'Favorite take'"
        :title="take.favorite ? 'Remove favorite' : 'Favorite take and protect it from automatic eviction'"
        @click="emit('favorite')"
      />
      <DawIconButton
        :icon="take.locked ? Lock : Unlock"
        size="xs"
        appearance="panel"
        variant="signal"
        :active="take.locked"
        :aria-label="take.locked ? 'Unlock take' : 'Lock take'"
        :title="take.locked ? 'Unlock take' : 'Lock take'"
        @click="emit('lock')"
      />
      <div class="take-secondary ml-auto flex gap-1">
        <DawIconButton
          :icon="Dices"
          size="xs"
          appearance="panel"
          variant="signal"
          aria-label="Reuse seed"
          title="Reuse seed"
          @click="emit('reuseSeed')"
        />
        <DawIconButton
          :icon="Trash2"
          size="xs"
          appearance="panel"
          variant="danger"
          aria-label="Delete take"
          title="Delete"
          @click="emit('delete')"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { Dices, Hourglass, SquareArrowOutUpRight, Lock, Play, Square, Star, Trash2, Unlock } from '@lucide/vue'
  import DawIconButton from '@/components/common/DawIconButton.vue'
  import type { TakeSnapshot } from '@/core/schemas/take.schema'
  import { takeScope } from '@/core/takes/scope'
  import { formatWorkRangeLabel } from '@/utils/work-range-label'
  import TakeSparkline from './TakeSparkline.vue'

  const props = defineProps<{
    take: TakeSnapshot
    selected: boolean
    auditionBusy: boolean
    auditioning: boolean
    auditionQueued?: boolean
    auditionUnavailable?: string
  }>()
  const auditionLabel = computed(() => {
    if (props.auditioning) return 'Stop audition'
    if (props.auditionQueued) return 'Stop audition and clear queued switch'
    return 'Audition take'
  })
  const scope = computed(() => takeScope(props.take.context))
  const scopeLabel = computed(() => formatWorkRangeLabel(scope.value))
  const hasSoundingNotes = computed(() =>
    props.take.notes.some(
      (note) => !note.isMuted && note.step >= scope.value.startStep && note.step < scope.value.endStep
    )
  )
  const emit = defineEmits<{
    select: []
    lock: []
    favorite: []
    audition: []
    load: []
    reuseSeed: []
    delete: []
  }>()
</script>
