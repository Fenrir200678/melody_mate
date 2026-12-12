<template>
  <div class="flex min-h-0 flex-col gap-1.5">
    <label class="sr-only" for="rhythm-preset-search">Search rhythm presets</label>
    <input
      id="rhythm-preset-search"
      v-model="searchQuery"
      type="search"
      class="bg-daw-surface border-daw-border text-daw-text placeholder:text-daw-text-muted focus:border-daw-pulse rounded-control h-7 w-full border px-2 text-xs focus:outline-none"
      placeholder="Search presets, styles, or tags…"
      autocomplete="off"
    />
    <DawPresetList
      v-model:selected-category="categoryFilter"
      label="Rhythm presets"
      variant="pulse"
      :rows="presetRows"
      :selected-id="melodyStore.generatorParams.rhythmPresetId"
      :categories="categories"
      :on-dice="pickRandom"
      @select="melodyStore.setRhythmPreset"
    />
  </div>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import DawPresetList, { type PresetRow } from '@/components/common/DawPresetList.vue'
  import { getRhythmPresets, type RhythmCategory, type RhythmPreset } from '@/core/rhythm/presets'
  import { useMelodyStore } from '@/stores/melody.store'

  const melodyStore = useMelodyStore()

  type PresetCategoryFilter = 'all' | RhythmCategory

  const categoryFilter = ref<PresetCategoryFilter>('all')
  const searchQuery = ref('')

  const categories: readonly { label: string; value: PresetCategoryFilter }[] = [
    { label: 'All', value: 'all' },
    { label: 'Melody', value: 'melody' },
    { label: 'Bass', value: 'bass' },
    { label: 'World', value: 'world' }
  ]

  const filteredPresets = computed<readonly RhythmPreset[]>(() => {
    const all = getRhythmPresets()
    const query = searchQuery.value.trim().toLocaleLowerCase()
    return all.filter((preset) => {
      if (categoryFilter.value !== 'all' && preset.category !== categoryFilter.value) return false
      if (!query) return true
      return [preset.name, preset.description ?? '', preset.category, preset.subdivision]
        .join(' ')
        .toLocaleLowerCase()
        .includes(query)
    })
  })

  const presetRows = computed<PresetRow[]>(() =>
    filteredPresets.value.map((preset) => ({
      id: preset.id,
      name: preset.name,
      detail: `${preset.subdivision} · ${countHits(preset)} hits`,
      suggestion: describePreset(preset)
    }))
  )

  function countHits(preset: RhythmPreset): number {
    return preset.steps.filter((step) => step.isNote).length
  }

  function describePreset(preset: RhythmPreset): string {
    const headline = `${preset.name} — ${preset.subdivision}, ${countHits(preset)} hits`
    return preset.description ? `${headline}\n${preset.description}` : headline
  }

  function pickRandom(): void {
    melodyStore.pickRandomRhythmPreset(filteredPresets.value)
  }
</script>
