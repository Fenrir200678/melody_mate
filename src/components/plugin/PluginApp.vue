<template>
  <div class="daw-shell" :class="{ 'plugin-focus': focus }">
    <PluginHeader v-model:focus="focus" v-model:output="output" :status="status" :host-bpm="hostBpm" :ready="ready" />
    <DawWorkspace v-if="ready" />
    <button v-if="needsReset" type="button" class="text-daw-signal p-4 text-sm underline" @click="resetInvalidState">
      Reset incompatible plugin session
    </button>
    <p v-if="!ready" class="text-daw-text-muted p-4 text-sm" role="status">{{ status }}</p>
    <DawShortcutsModal v-model="shortcutsOpen" />
    <DawAboutModal v-model="aboutOpen" />
  </div>
</template>

<script setup lang="ts">
  import { ref, watch, computed, defineAsyncComponent, onMounted, onScopeDispose } from 'vue'
  import DawWorkspace from '../layout/DawWorkspace.vue'
  import PluginHeader from './PluginHeader.vue'
  import { usePluginSession } from '@/platform/plugin/usePluginSession'
  import { isInputElement, useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts'
  import { useUiStore } from '@/stores/ui.store'
  import { nativeCall } from '@/platform/plugin/bridge'

  const DawShortcutsModal = defineAsyncComponent(() => import('../common/DawShortcutsModal.vue'))
  const DawAboutModal = defineAsyncComponent(() => import('./PluginAboutModal.vue'))
  const { ready, status, output, hostBpm, needsReset, resetInvalidState } = usePluginSession()
  const ui = useUiStore()
  const focus = ref(false)
  watch(
    () => [ui.activeStudioDock, ui.isLeftSidebarOpen, ui.isRightSidebarOpen],
    () => {
      focus.value = false
    }
  )
  const shortcutsOpen = computed({
    get: () => ui.isShortcutsOpen,
    set: (value: boolean) => {
      if (!value) ui.closeShortcuts()
    }
  })
  const aboutOpen = computed({
    get: () => ui.isAboutOpen,
    set: (value: boolean) => {
      if (!value) ui.closeAbout()
    }
  })
  useKeyboardShortcuts()

  let forwardSpace = false
  function onSpace(event: KeyboardEvent) {
    if (
      !forwardSpace ||
      event.code !== 'Space' ||
      event.repeat ||
      event.isComposing ||
      event.defaultPrevented ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      event.shiftKey
    )
      return
    const target = event.target as Element | null
    if (isInputElement(target) || isInputElement(document.activeElement)) return
    event.preventDefault()
    event.stopPropagation()
    void nativeCall('forward-space').catch(() => {})
  }
  onMounted(() => {
    window.addEventListener('keydown', onSpace, true)
    void nativeCall('space-capability')
      .then((value) => {
        forwardSpace = value === true
      })
      .catch(() => {})
  })
  onScopeDispose(() => window.removeEventListener('keydown', onSpace, true))
</script>
