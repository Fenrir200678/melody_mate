<template>
  <DawModule v-model="open" title="Quick Generate" data-module-key="ideas" role-dot="signal" :badge="request.mode">
    <div class="ideas text-2xs">
      <label
        >Apply style
        <select aria-label="Apply musical style" value="" @change="applyStyle">
          <option value="" disabled>Choose preset…</option>
          <option v-for="(preset, index) in IDEA_PRESETS" :key="preset.name" :value="index">{{ preset.name }}</option>
          <optgroup v-if="library.length" label="My presets">
            <option v-for="(preset, index) in library" :key="preset.name" :value="IDEA_PRESETS.length + index">
              {{ preset.name }}
            </option>
          </optgroup>
        </select>
      </label>
      <details>
        <summary class="text-daw-text-muted cursor-pointer">My presets · {{ library.length }}</summary>
        <div class="mt-2 flex gap-1">
          <input
            v-model.trim="presetName"
            maxlength="36"
            placeholder="Preset name"
            aria-label="New preset name"
            class="min-w-0 flex-1"
            @keydown.enter.prevent="saveStyle"
          />
          <DawButton
            size="xs"
            :disabled="!presetName || library.some((item) => item.name === presetName)"
            @click="saveStyle"
            >Save</DawButton
          >
        </div>
        <p>Saves generator and idea settings locally. Custom rhythm events stay in Rhythm Studio.</p>
        <div v-for="(preset, index) in library" :key="preset.name" class="mt-1 flex items-center justify-between gap-1">
          <span class="truncate">{{ preset.name }}</span>
          <DawButton size="xs" @click="updateLibrary(library.filter((_, i) => i !== index))">Remove</DawButton>
        </div>
      </details>
      <label
        >Idea
        <select v-model="request.mode">
          <option value="hook">Hook</option>
          <option value="standard">Current settings</option>
          <option value="continue">Continue phrase</option>
          <option value="counter">Countermelody</option>
          <option value="bass">Bass line</option>
        </select>
      </label>
      <p v-if="request.mode === 'continue'">
        Set the target after your melody. The last notes before it seed the next phrase.
      </p>
      <p v-if="companion">Uses the lead in the target. Results go to Takes and leave your lead intact.</p>
      <template v-if="(request.mode === 'hook' || request.mode === 'continue') && effectiveKeep !== 'pitch'">
        <label
          >Hook length<select v-model.number="request.length">
            <option v-for="n in [3, 4, 5, 6]" :key="n" :value="n">{{ n }} notes</option>
          </select></label
        >
        <label
          >Strength {{ Math.round(request.strength * 100) }}%
          <input v-model.number="request.strength" type="range" min="0" max="1" step=".05"
        /></label>
      </template>
      <label v-if="request.mode !== 'continue' && !companion"
        >Keep
        <select v-model="request.keep">
          <option value="none">Nothing</option>
          <option value="rhythm">Rhythm</option>
          <option value="pitch">Pitch sequence</option>
          <option value="accents">Rhythm + accents</option>
        </select>
      </label>
      <label v-if="effectiveKeep !== 'pitch'"
        >Ending
        <select v-model="request.ending" :disabled="store.generatorParams.endWithRoot">
          <option value="natural">Natural</option>
          <option value="loop">Seamless loop</option>
          <option value="resolved">Resolved</option>
          <option value="open">Open</option>
          <option value="suspense">Suspense</option>
        </select>
      </label>
      <p v-if="store.generatorParams.endWithRoot">End with root takes priority.</p>
      <label
        >Candidates
        <select v-model.number="request.count">
          <option :value="1">Instant · 1</option>
          <option :value="8">Balanced · 8</option>
          <option :value="24">Quality · 24</option>
          <option :value="48">Explore · 48</option>
        </select>
      </label>
      <div class="flex gap-1">
        <DawButton
          size="xs"
          appearance="surface"
          :disabled="!store.selectedNoteIds.length"
          @click="store.toggleLocks(store.selectedNoteIds)"
          >{{ allLocked ? 'Unlock' : 'Lock' }} selection</DawButton
        >
        <DawButton size="xs" appearance="ghost" :disabled="!store.lockedIds.length" @click="store.lockedIds = []"
          >Clear locks ({{ store.lockedIds.length }})</DawButton
        >
      </div>
      <DawButton variant="signal" appearance="primary" size="sm" :disabled="store.isGenerating" @click="run">{{
        companion ? 'Create takes' : request.count === 1 ? 'Generate idea' : 'Generate & keep best'
      }}</DawButton>
      <MidiImport />
      <p role="status">
        {{
          store.generationStatus ||
          'Up to four distinct ideas go into Takes. Locks protect notes during melody generation.'
        }}
      </p>
    </div>
  </DawModule>
</template>
<script setup lang="ts">
  import { ref, computed } from 'vue'
  import { storeToRefs } from 'pinia'
  import { IS_PLUGIN } from '@/platform/environment'
  import { useMelodyStore } from '@/stores/melody.store'
  import { useModuleOpenState } from '@/composables/useModuleOpenState'
  import MidiImport from '../MidiImport.vue'
  import DawModule from '@/components/common/DawModule.vue'
  import DawButton from '@/components/common/DawButton.vue'
  import { IDEA_PRESETS } from '@/config/idea-presets'

  import { saveStyles } from '@/services/idea-library'
  import type { SavedStyle } from '@/core/schemas/idea.schema'
  const presetName = ref('')
  function updateLibrary(styles: SavedStyle[]) {
    if (!IS_PLUGIN && !saveStyles(styles)) {
      store.generationStatus = 'Could not save your presets. Check local storage.'
      return
    }
    library.value = styles
    presetName.value = ''
  }
  function saveStyle() {
    if (!presetName.value || library.value.some((item) => item.name === presetName.value)) return
    updateLibrary([
      ...library.value,
      { name: presetName.value, params: { ...store.generatorParams }, idea: { ...request.value } }
    ])
  }
  const store = useMelodyStore()
  const open = useModuleOpenState('ideas')
  const { savedStyles: library, ideaRequest: request } = storeToRefs(store)
  const companion = computed(() => request.value.mode === 'counter' || request.value.mode === 'bass')
  const effectiveKeep = computed(() =>
    companion.value || request.value.mode === 'continue' ? 'none' : request.value.keep
  )
  const allLocked = computed(
    () => store.selectedNoteIds.length > 0 && store.selectedNoteIds.every((id) => store.lockedIds.includes(id))
  )
  function applyStyle(event: Event) {
    const select = event.target as HTMLSelectElement
    const index = Number(select.value)
    const saved = library.value[index - IDEA_PRESETS.length]
    const preset = saved ?? IDEA_PRESETS[index]
    if (saved) Object.assign(request.value, saved.idea)
    store.setGeneratorParams(preset.params)
    store.generationStatus = preset.name + ' applied. Adjust the generator settings to taste.'
    select.value = ''
  }
  async function run() {
    await store.generate({ ...request.value, keep: effectiveKeep.value })
  }
</script>
<style scoped>
  .ideas {
    display: grid;
    gap: 8px;
  }
  label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
  }
  select,
  input {
    width: 55%;
    min-width: 0;
    accent-color: var(--color-daw-signal);
  }
  select {
    background: var(--color-daw-bg, #15171e);
    border: 1px solid var(--color-daw-border);
    padding: 4px;
    border-radius: 5px;
  }
  p {
    color: var(--color-daw-text-muted);
    line-height: 1.45;
  }
</style>
