<template>
  <div class="flex shrink-0 items-center gap-1" role="group" aria-label="Take audition">
    <DawPopover align="end" content-class="w-64 max-w-[calc(100vw-16px)] p-3" :disabled="!ready">
      <template #default="{ isOpen, toggle }">
        <DawButton
          :icon="Headphones"
          size="sm"
          variant="signal"
          :active="isOpen || audio.canStopTakePreview"
          :disabled="!ready"
          :aria-expanded="isOpen"
          aria-label="A/B take comparison"
          :title="status"
          @click="toggle()"
          >{{
            audio.previewRequest?.target ? 'Queued' : audio.activePreview ? 'Play ' + audio.activePreview.side : 'A/B'
          }}</DawButton
        >
      </template>
      <template #content>
        <div class="space-y-2" role="group" aria-label="Compare melody with take">
          <div class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
            <DawButton
              size="sm"
              variant="signal"
              :icon="Play"
              :active="audio.activePreview?.side === 'A'"
              :disabled="switchDisabled"
              aria-label="Audition A, current melody"
              title="Audition current melody"
              @click="audio.previewCurrentMelody()"
              >A</DawButton
            >
            <span class="text-daw-text text-xs">Current melody</span>
            <DawButton
              size="sm"
              variant="signal"
              :icon="Play"
              :active="audio.activePreviewTake?.id === audio.comparisonTake?.id && !!audio.activePreviewTake"
              :disabled="switchDisabled || !audio.comparisonTake"
              aria-label="Audition B, selected take"
              title="Audition selected take"
              @click="audio.previewComparisonTake()"
              >B</DawButton
            >
            <select
              v-model="comparisonTakeId"
              class="bg-daw-panel border-daw-border focus:border-daw-signal rounded-chip min-w-0 border px-2 py-1 text-xs"
              :disabled="!audio.auditionableTakes.length"
              aria-label="Take for B"
            >
              <option v-if="!audio.auditionableTakes.length" value="">No playable takes</option>
              <option v-for="take in audio.auditionableTakes" :key="take.id" :value="take.id">
                {{ take.name ?? `Seed ${take.seed}` }}
              </option>
            </select>
          </div>
          <DawToggle
            v-model="audio.previewNextBar"
            label="Switch at next bar"
            appearance="switch"
            variant="signal"
            size="xs"
          />
          <p class="text-daw-text-muted text-2xs min-h-3 truncate" :title="status">
            {{ status }}
          </p>
        </div>
      </template>
    </DawPopover>
    <DawButton
      :icon="SkipForward"
      size="sm"
      appearance="ghost"
      variant="signal"
      :disabled="switchDisabled || !audio.auditionableTakes.length"
      aria-label="Next take"
      title="Audition next take"
      @click="audio.previewNextTake()"
      >Next take</DawButton
    >
    <DawIconButton
      :icon="Star"
      size="sm"
      variant="signal"
      :active="audio.activePreviewTake?.favorite"
      :disabled="!ready || !audio.activePreviewTake"
      :aria-label="audio.activePreviewTake?.favorite ? 'Remove favorite from playing take' : 'Favorite playing take'"
      @click="toggleFavorite"
    />
    <DawIconButton
      :icon="Square"
      size="sm"
      variant="signal"
      :disabled="!ready || !audio.canStopTakePreview || audio.previewRequest?.target === null"
      aria-label="Stop take audition"
      title="Stop audition and resume the project"
      @click="audio.stopTakePreview()"
    />
    <span
      :class="
        audio.previewError || audio.canStopTakePreview
          ? 'take-feedback text-daw-text-muted text-2xs truncate'
          : 'sr-only'
      "
      role="status"
      >{{ status }}</span
    >
  </div>
</template>

<script setup lang="ts">
  import { Headphones, Play, SkipForward, Square, Star } from '@lucide/vue'
  import { computed } from 'vue'
  import DawButton from '@/components/common/DawButton.vue'
  import DawIconButton from '@/components/common/DawIconButton.vue'
  import DawPopover from '@/components/common/DawPopover.vue'
  import DawToggle from '@/components/common/DawToggle.vue'
  import { useAudioStore } from '@/platform/plugin/audio.store'
  import { useTakesStore } from '@/stores/takes.store'

  const props = defineProps<{ ready: boolean }>()
  const audio = useAudioStore()
  const takes = useTakesStore()
  const switchDisabled = computed(() => !props.ready || audio.previewBusy || !!audio.previewUnavailable)
  const comparisonTakeId = computed({
    get: () => audio.comparisonTake?.id ?? '',
    set: (id: string) => takes.selectTake(id)
  })

  const status = computed(() => {
    if (audio.previewError) return audio.previewError
    if (audio.previewUnavailable) return audio.previewUnavailable
    const request = audio.previewRequest
    if (request?.target === null) return 'Returning to project…'
    if (request) {
      const { target } = request
      const take = target?.side === 'B' ? takes.takes.find((candidate) => candidate.id === target.takeId) : undefined
      const label = take ? `B · ${take.name ?? `Seed ${take.seed}`}` : 'A'
      return request.nextBar ? `${label} queued for next bar` : `Switching to ${label}…`
    }
    if (audio.activePreview?.side === 'A') return 'Playing A · Current melody'
    const take = audio.activePreviewTake
    if (take) return `Playing B · ${take.name ?? `Seed ${take.seed}`}`
    return 'Project playback'
  })

  function toggleFavorite(): void {
    if (audio.activePreviewTake) takes.toggleFavorite(audio.activePreviewTake.id)
  }
</script>
<style scoped>
  .take-feedback {
    max-width: 11rem;
  }
  @media (max-width: 1250px) {
    .take-feedback {
      display: none;
    }
  }
</style>
