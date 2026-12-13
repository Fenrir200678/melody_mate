<template>
  <DawModule v-model="isOpen" data-module-key="takes" title="Takes" role-dot="signal" :badge="badgeText">
    <TakeSeedControls @status="status = $event" />
    <div class="flex items-center justify-between gap-2">
      <p class="text-daw-text-muted text-micro min-w-0 flex-1 truncate" role="status" aria-live="polite">
        {{ takesStore.seedLocked ? 'Same seed for each melody generation.' : 'Generate chooses a new seed.' }}
      </p>
      <DawButton
        size="xs"
        appearance="surface"
        variant="default"
        :icon="Save"
        :disabled="!melodyStore.notes.length || takesStore.isFull"
        :title="saveTakeHint"
        @click="saveCurrentTake"
      >
        Save take
      </DawButton>
    </div>
    <p v-if="!takesStore.takes.length" class="text-daw-text-muted text-micro py-2">
      Generate a melody to capture your first take.
    </p>
    <label v-else class="text-daw-text-muted text-micro flex items-center justify-between gap-2">
      Sort takes
      <select v-model="sortOrder" class="take-field">
        <option value="recent">Newest</option>
        <option value="score">Highest score</option>
        <option value="favorites">Favorites first</option>
        <option value="similarity">Closest to current</option>
      </select>
    </label>
    <DawToggle
      v-if="takesStore.takes.length"
      v-model="quantizedLoad"
      label="Load at next bar"
      appearance="switch"
      size="xs"
      variant="signal"
      title="While playing, defer Load until the next bar or loop restart"
    />
    <p v-if="takesStore.takes.length && pluginAudio?.previewUnavailable" class="text-daw-text-muted text-micro">
      {{ pluginAudio.previewUnavailable }}
    </p>
    <DawButton v-if="queuedId" size="xs" @click="cancelLoad">Cancel queued take</DawButton>
    <div v-if="takesStore.takes.length" class="take-list overflow-y-auto">
      <TakeRow
        v-for="take in orderedTakes"
        :key="take.id"
        :take="take"
        :selected="take.id === takesStore.selectedTakeId"
        :audition-busy="pluginAudio?.previewBusy ?? audioStore.isInitializingAudio"
        :audition-unavailable="getAuditionUnavailable(take)"
        :auditioning="
          pluginAudio ? pluginAudio.activePreviewTake?.id === take.id : audioStore.auditioningId === take.id
        "
        :audition-queued="
          pluginAudio?.previewRequest?.target?.side === 'B' && pluginAudio.previewRequest.target.takeId === take.id
        "
        @select="takesStore.selectTake(take.id)"
        @lock="takesStore.toggleLock(take.id)"
        @favorite="takesStore.toggleFavorite(take.id)"
        @audition="audition(take)"
        @load="load(take)"
        @reuse-seed="takesStore.reuseSeed(take.seed)"
        @delete="remove(take.id)"
      />
    </div>
    <div v-if="selectedTake" class="border-daw-border space-y-2 border-t pt-2">
      <label class="text-daw-text-muted text-micro flex items-center gap-2">
        Name
        <input
          :key="selectedTake.id"
          :value="selectedTake.name ?? ''"
          :maxlength="MAX_TAKE_NAME_LENGTH"
          class="take-field min-w-0 flex-1"
          placeholder="Take name"
          @change="renameSelected"
          @keydown.enter.prevent="blurName"
        />
      </label>
      <div class="flex flex-wrap gap-1">
        <DawButton
          size="xs"
          appearance="surface"
          variant="default"
          :disabled="!canComp"
          :title="compHint"
          @click="comp"
        >
          Load work range
        </DawButton>
        <DawButton
          size="xs"
          appearance="surface"
          variant="default"
          :disabled="!canVary"
          :title="varyHint"
          @click="varySelected"
        >
          Create variant
        </DawButton>
      </div>
    </div>
    <p v-if="takesStore.isFull" class="text-daw-text-muted text-micro">
      All takes are locked or favorited. Free up a slot to capture more.
    </p>
    <div class="border-daw-border space-y-1 border-t pt-2">
      <DawToggle
        v-model="takesStore.personalize"
        label="Rank using favorites"
        appearance="switch"
        size="xs"
        variant="signal"
        aria-describedby="take-preference-help"
      />
      <p id="take-preference-help" class="text-daw-text-muted text-micro">
        Give generated ideas a ranking bonus for rhythm and pitch movement similar to your favorites. Favorites are
        {{ IS_PLUGIN ? 'stored with this plugin instance.' : 'saved locally.' }}
      </p>
    </div>
    <div class="border-daw-border flex items-center justify-between gap-2 border-t pt-2">
      <DawToggle
        v-if="!IS_PLUGIN"
        v-model="compareEnabled"
        label="A/B compare"
        appearance="switch"
        size="xs"
        variant="signal"
        title="Toggle A/B comparison between current melody and selected take"
        aria-describedby="take-compare-help"
      />
      <DawButton
        v-if="!IS_PLUGIN"
        size="md"
        appearance="surface"
        variant="default"
        :disabled="!takesStore.compareEnabled || !selectedTake"
        :title="swapHint"
        aria-describedby="take-compare-help"
        @click="swap"
      >
        Swap
      </DawButton>
      <TakeClearAllModal :disabled="!takesStore.takes.length" @confirm="clearAll" />
    </div>
    <p v-if="!IS_PLUGIN" id="take-compare-help" class="text-daw-text-muted text-micro" role="status" aria-live="polite">
      {{ compareHelp }}
    </p>
    <p
      v-if="pluginAudio?.previewError || status"
      class="text-daw-text-muted text-micro"
      role="status"
      aria-live="polite"
    >
      {{ pluginAudio?.previewError || status }}
    </p>
  </DawModule>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue'
  import { Save } from '@lucide/vue'
  import DawButton from '@/components/common/DawButton.vue'
  import DawModule from '@/components/common/DawModule.vue'
  import DawToggle from '@/components/common/DawToggle.vue'
  import { useModuleOpenState } from '@/composables/useModuleOpenState'
  import { notesInWorkRange } from '@/core/generator/work-range'
  import { STEPS_PER_BAR } from '@/core/schemas/project.schema'
  import { MAX_TAKE_NAME_LENGTH, type TakeSnapshot } from '@/core/schemas/take.schema'
  import { notesForTakeComp, takeNoteEvents, takeScope, takeSimilarity } from '@/core/takes/scope'
  import { IS_PLUGIN } from '@/platform/environment'
  import type { useAudioStore as usePluginAudioStore } from '@/platform/plugin/audio.store'
  import { useAudioStore } from '@/stores/audio.store'
  import { useMelodyStore } from '@/stores/melody.store'
  import { useProjectStore } from '@/stores/project.store'
  import { TAKE_CAPACITY, useTakesStore } from '@/stores/takes.store'
  import { useUiStore } from '@/stores/ui.store'
  import { formatWorkRangeLabel } from '@/utils/work-range-label'
  import TakeRow from './TakeRow.vue'
  import TakeSeedControls from './TakeSeedControls.vue'
  import TakeClearAllModal from './TakeClearAllModal.vue'

  const takesStore = useTakesStore()
  const melodyStore = useMelodyStore()
  const projectStore = useProjectStore()
  const audioStore = useAudioStore()
  const pluginAudio = IS_PLUGIN ? (audioStore as ReturnType<typeof usePluginAudioStore>) : null
  const uiStore = useUiStore()
  const isOpen = useModuleOpenState('takes')
  const status = ref('')
  const sortOrder = ref<'recent' | 'score' | 'favorites' | 'similarity'>('recent')
  const orderedTakes = computed(() => {
    const newest = [...takesStore.takes].reverse().sort((a, b) => b.createdAt - a.createdAt)
    if (sortOrder.value === 'score') return newest.sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
    if (sortOrder.value === 'favorites') return newest.sort((a, b) => Number(b.favorite) - Number(a.favorite))
    if (sortOrder.value === 'similarity') {
      return newest
        .map((take) => {
          const scope = takeScope(take.context)
          return {
            take,
            similarity: takeSimilarity(takeNoteEvents(take.notes, scope), takeNoteEvents(melodyStore.notes, scope))
          }
        })
        .sort((a, b) => b.similarity - a.similarity)
        .map(({ take }) => take)
    }
    return newest
  })
  const selectedTake = computed(() => takesStore.takes.find((take) => take.id === takesStore.selectedTakeId))
  const compNotes = computed(() => {
    const take = selectedTake.value
    return take ? notesForTakeComp(take.notes, takeScope(take.context), projectStore.workRange) : null
  })
  const canComp = computed(() => compNotes.value !== null)
  const compHint = computed(() =>
    canComp.value
      ? `Load ${formatWorkRangeLabel(projectStore.workRange)} from the selected take`
      : 'Set the work range inside the selected take’s captured range'
  )
  const canVary = computed(() => {
    const take = selectedTake.value
    return (
      !!take &&
      !takesStore.isFull &&
      melodyStore.mutationStrength > 0 &&
      Object.values(melodyStore.mutationAxes).some(Boolean) &&
      takeNoteEvents(take.notes, takeScope(take.context)).length > 0
    )
  })
  const varyHint = computed(() =>
    takesStore.isFull ? 'Free up a take slot first' : 'Create a take using the current Mutation settings'
  )
  const badgeText = computed(() => (takesStore.isFull ? 'full' : `${takesStore.takes.length} / ${TAKE_CAPACITY}`))
  const compareHelp = computed(() => {
    if (!takesStore.compareEnabled) return 'Enable A/B compare to compare your melody with a take.'
    if (!selectedTake.value) return 'Select a take for B. Your current melody is A.'
    return `B is ${selectedTake.value.name ?? selectedTake.value.seed}. Swap switches between your melody and this take.`
  })
  const swapHint = computed(() => {
    if (!takesStore.compareEnabled) return 'Enable A/B compare first'
    return selectedTake.value ? 'Switch between current melody and selected take' : 'Select a take first'
  })

  const saveTakeHint = computed(() => {
    if (takesStore.isFull) return 'Takes rack is full'
    if (!melodyStore.notes.length) return 'Generate or add notes to save a take'
    return 'Save current melody as a new take'
  })

  const compareEnabled = computed({
    get: () => takesStore.compareEnabled,
    set: (val: boolean) => takesStore.setCompareEnabled(val)
  })

  function saveCurrentTake(): void {
    if (!melodyStore.notes.length) return
    if (takesStore.isFull) {
      status.value = 'Free up a slot to save a take.'
      return
    }
    const take = takesStore.captureTake(
      melodyStore.notes,
      melodyStore.generatorParams,
      {
        key: projectStore.key,
        scale: projectStore.scale,
        bpm: projectStore.bpm,
        bars: projectStore.bars,
        rangeStartStep: 0,
        rangeEndStep: projectStore.bars * STEPS_PER_BAR
      },
      takesStore.currentSeed,
      { deduplicate: false }
    )
    if (take) {
      takesStore.selectTake(take.id)
      status.value = `Take saved (seed ${take.seed}).`
    }
  }

  function renameSelected(event: Event): void {
    if (!selectedTake.value) return
    const input = event.target as HTMLInputElement
    takesStore.renameTake(selectedTake.value.id, input.value)
    input.value = selectedTake.value.name ?? ''
  }

  function blurName(event: KeyboardEvent): void {
    const input = event.target as HTMLInputElement
    input.blur()
  }

  function comp(): void {
    if (!compNotes.value) return
    void pluginAudio?.stopTakePreview()
    melodyStore.replaceNotesInScope(compNotes.value, projectStore.workRange)
    status.value = `Loaded ${formatWorkRangeLabel(projectStore.workRange)} from the selected take.`
  }

  function varySelected(): void {
    if (!canVary.value || !selectedTake.value) return
    const variant = takesStore.captureVariant(
      selectedTake.value,
      melodyStore.mutationAxes,
      melodyStore.mutationStrength,
      uiStore.snapStep
    )
    if (!variant) {
      status.value = 'No distinct variant was saved. Check the Mutation settings and available take slots.'
      return
    }
    takesStore.selectTake(variant.id)
    status.value = `Variant available with seed ${variant.seed}.`
  }

  function getAuditionUnavailable(take: TakeSnapshot): string | undefined {
    if (!pluginAudio) return undefined
    if (pluginAudio.previewUnavailable) return pluginAudio.previewUnavailable
    if (!pluginAudio.auditionableTakes.some((candidate) => candidate.id === take.id)) {
      return 'Take has no audible notes within the project.'
    }
    return undefined
  }

  async function audition(take: TakeSnapshot): Promise<void> {
    if (pluginAudio) {
      status.value = ''
      if (pluginAudio.activePreviewTake?.id === take.id) await pluginAudio.stopTakePreview()
      else if (pluginAudio.previewRequest?.target?.side === 'B' && pluginAudio.previewRequest.target.takeId === take.id)
        await pluginAudio.stopTakePreview()
      else await pluginAudio.previewTake(take)
      return
    }
    if (audioStore.auditioningId === take.id) {
      audioStore.stopNotesAudition()
      status.value = 'Audition stopped.'
      return
    }
    try {
      const scope = takeScope(take.context)
      await audioStore.auditionNotes(notesInWorkRange(take.notes, scope).source, take.context.bpm, take.id, {
        originStep: scope.startStep,
        durationSteps: scope.endStep - scope.startStep
      })
      if (audioStore.initializationError) status.value = audioStore.initializationError
      else if (audioStore.auditioningId === take.id) status.value = 'Audition started.'
    } catch {
      status.value = 'Could not audition take. Try again.'
    }
  }

  function remove(id: string): void {
    if (audioStore.auditioningId === id) audioStore.stopNotesAudition()
    if (queuedId.value === id) cancelLoad()
    takesStore.removeTake(id)
  }

  function clearAll(): void {
    if (takesStore.takes.some((take) => take.id === audioStore.auditioningId)) audioStore.stopNotesAudition()
    cancelLoad()
    takesStore.clearAllTakes()
    status.value = 'All takes cleared. The current melody is unchanged.'
  }

  const quantizedLoad = ref(false)
  const queuedId = ref<string | null>(null)
  function cancelLoad() {
    if (!queuedId.value) return
    queuedId.value = null
    status.value = 'Queued load canceled.'
  }
  watch([() => audioStore.isPlaying, quantizedLoad, () => melodyStore.notes, () => projectStore.bars], cancelLoad)
  watch(
    () => audioStore.currentStep,
    (step, before) => {
      if (!queuedId.value || !audioStore.isPlaying) return
      if (step >= before && Math.floor(step / STEPS_PER_BAR) === Math.floor(before / STEPS_PER_BAR)) return
      const take = takesStore.takes.find((item) => item.id === queuedId.value)
      if (!take) return cancelLoad()
      applyLoad(take)
    }
  )
  function load(take: TakeSnapshot): void {
    if (quantizedLoad.value && audioStore.isPlaying) {
      queuedId.value = take.id
      status.value = 'Queued ' + (take.name ?? take.seed) + ' for the next bar.'
      return
    }
    applyLoad(take)
  }
  function applyLoad(take: TakeSnapshot): void {
    void pluginAudio?.stopTakePreview()
    queuedId.value = null
    takesStore.selectTake(take.id)
    melodyStore.replaceNotesInScope(take.notes, takeScope(take.context))
    status.value = 'Take loaded. Undo restores the previous melody.'
  }

  function swap(): void {
    if (!takesStore.compareEnabled || !selectedTake.value) return
    melodyStore.swapTake(selectedTake.value)
    status.value = 'Swapped. Swap again to return; undo is available.'
  }
</script>
