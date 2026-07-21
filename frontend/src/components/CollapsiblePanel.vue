<script setup lang="ts">
// CollapsiblePanel.vue — Panneau RÉDUCTIBLE pour les longs tableaux.
// Deux protections contre l'allongement de la page :
//   1) bouton « Réduire / Afficher » qui masque tout le contenu ;
//   2) une fois ouvert, hauteur PLAFONNÉE avec défilement interne.
import { ref } from 'vue'

const props = defineProps<{
  title: string
  hint?: string
  startOpen?: boolean
}>()

const open = ref(props.startOpen ?? true)
</script>

<template>
  <div class="rounded-lg border border-gray-200 bg-white">
    <button
      class="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition hover:bg-gray-50"
      @click="open = !open"
    >
      <span class="text-xs font-medium uppercase tracking-wide text-gray-400">
        {{ title }}
        <span v-if="hint" class="ml-1 font-normal normal-case text-gray-400">— {{ hint }}</span>
      </span>
      <span class="shrink-0 text-xs font-semibold text-bleu-600">
        {{ open ? 'Réduire ▲' : 'Afficher ▼' }}
      </span>
    </button>
    <div v-show="open" class="max-h-[420px] overflow-y-auto border-t border-gray-100">
      <slot />
    </div>
  </div>
</template>
