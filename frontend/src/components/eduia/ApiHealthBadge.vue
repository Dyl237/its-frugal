<script setup lang="ts">
// ApiHealthBadge.vue — Indique en continu si le backend IA (qcm_llama) répond.
// Vérification toutes les 15 s, comme dans EduIA d'origine.
import { onMounted, onUnmounted, ref } from 'vue'
import { checkHealth } from '@/services/api'

const online = ref<boolean | null>(null)
let timer: ReturnType<typeof setInterval> | null = null

async function refresh() {
  online.value = await checkHealth()
}

onMounted(() => {
  refresh()
  timer = setInterval(refresh, 15000)
})
onUnmounted(() => {
  if (timer) clearInterval(timer)
})

defineExpose({ online })
</script>

<template>
  <span
    class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium"
    :class="
      online === null
        ? 'border-gray-200 bg-gray-50 text-gray-400'
        : online
          ? 'border-forest-100 bg-forest-50 text-forest-700'
          : 'border-red-100 bg-red-50 text-red-600'
    "
  >
    <span
      class="h-1.5 w-1.5 rounded-full"
      :class="online === null ? 'bg-gray-300' : online ? 'bg-bleu-500' : 'bg-red-500'"
    />
    {{ online === null ? 'Vérification…' : online ? 'IA connectée' : 'IA hors ligne' }}
  </span>
</template>
