<template>
  <canvas ref="canvas" width="64" height="24" class="take-sparkline shrink-0" aria-hidden="true" />
</template>

<script setup lang="ts">
  import { onMounted, ref, watch } from 'vue'
  import { useRafFn } from '@vueuse/core'
  import type { AppNote } from '@/core/schemas/note.schema'
  import type { TakeScope } from '@/core/takes/scope'
  import { drawTakeSparkline } from '@/composables/takes/sparklineRender'

  const props = defineProps<{ notes: AppNote[]; scope: TakeScope }>()
  const canvas = ref<HTMLCanvasElement | null>(null)
  const { pause, resume } = useRafFn(
    () => {
      if (canvas.value) drawTakeSparkline(canvas.value, props.notes, props.scope)
      pause()
    },
    { immediate: false }
  )
  watch([() => props.notes, () => props.scope], resume)
  onMounted(resume)
</script>
