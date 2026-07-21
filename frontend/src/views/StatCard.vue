<script setup lang="ts">
// StatCard.vue — Carte de statistique sobre et réutilisable (Admin / Enseignant).
// Frugale : pas d'icône externe, tendance optionnelle, couleurs limitées.
defineProps({
  label: { type: String, required: true },
  value: { type: [String, Number], required: true },
  hint: { type: String, default: '' },
  // 'up' | 'down' | null — colore la variation sans surcharger visuellement.
  trend: { type: String, default: null },
  delta: { type: String, default: '' },
})
</script>

<template>
  <div class="rounded-lg border border-gray-200 bg-white p-4">
    <p class="text-xs font-medium uppercase tracking-wide text-gray-400">{{ label }}</p>
    <p class="mt-1 text-2xl font-semibold text-gray-800">{{ value }}</p>

    <div class="mt-1 flex items-center gap-2 text-xs">
      <span
        v-if="delta"
        :class="trend === 'down' ? 'text-red-600' : 'text-bleu-600'"
        class="font-medium"
      >
        {{ trend === 'down' ? '▾' : '▴' }} {{ delta }}
      </span>
      <span v-if="hint" class="text-gray-400">{{ hint }}</span>
    </div>
  </div>
</template>
