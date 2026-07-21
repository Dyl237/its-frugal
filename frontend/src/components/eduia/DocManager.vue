<script setup lang="ts">
// DocManager.vue — Gestion des documents du cours : UN OU PLUSIEURS PDF.
// Glisser-déposer ou sélection multiple ; on peut ajouter des fichiers à tout moment
// ou en retirer : l'ensemble est (ré)indexé côté backend en un seul document fusionné.
// L'état vit dans le store workspace → il survit aux changements d'onglets.
import { computed, ref } from 'vue'
import { useTeacherWorkStore, useStudentTrainingStore } from '@/stores/workspace'

const props = defineProps<{ workspaceId: 'teacherWork' | 'studentTraining' }>()
const work = props.workspaceId === 'teacherWork' ? useTeacherWorkStore() : useStudentTrainingStore()

const drag = ref(false)
const inputRef = ref<HTMLInputElement | null>(null)

const hasFiles = computed(() => work.docFiles.length > 0)

function onPick(e: Event) {
  const files = (e.target as HTMLInputElement).files
  if (files?.length) work.addFiles(Array.from(files))
  if (inputRef.value) inputRef.value.value = '' // permettre de re-choisir le même fichier
}

function onDrop(e: DragEvent) {
  e.preventDefault()
  drag.value = false
  const files = e.dataTransfer?.files
  if (files?.length) work.addFiles(Array.from(files))
}

function fmtSize(bytes: number) {
  return bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' Mo' : Math.round(bytes / 1024) + ' Ko'
}
</script>

<template>
  <div>
    <input
      ref="inputRef"
      type="file"
      accept="application/pdf"
      multiple
      class="hidden"
      @change="onPick"
    />

    <!-- Zone de dépôt -->
    <div
      class="cursor-pointer rounded-lg border-2 border-dashed p-4 text-center transition"
      :class="[
        drag ? 'border-bleu-500 bg-bleu-50' : 'border-gray-300 bg-white hover:border-bleu-400',
      ]"
      @dragover.prevent="drag = true"
      @dragleave="drag = false"
      @drop="onDrop"
      @click="inputRef?.click()"
    >
      <div class="text-2xl">{{ work.uploading ? '…' : 'Doc' }}</div>
      <p class="mt-1 text-sm text-gray-500">
        <template v-if="work.uploading">Indexation des documents…</template>
        <template v-else-if="!hasFiles"> Glisse <strong class="text-bleu-600">un ou plusieurs PDF</strong> ici, ou clique pour
          choisir
        </template>
        <template v-else>Ajouter d'autres fichiers</template>
      </p>
    </div>

    <p v-if="work.uploadError" class="mt-2 text-xs text-red-600">{{ work.uploadError }}</p>

    <!-- Liste des fichiers chargés -->
    <ul v-if="hasFiles" class="mt-3 space-y-1.5">
      <li
        v-for="(f, i) in work.docFiles"
        :key="f.name + f.size"
        class="flex items-center gap-2 rounded-lg border border-bleu-100 bg-bleu-50 px-3 py-2 text-sm"
      >
        <span>PDF</span>
        <span class="min-w-0 flex-1 truncate font-medium text-bleu-800" :title="f.name">
          {{ f.name }}
        </span>
        <span class="shrink-0 text-xs text-bleu-600">{{ fmtSize(f.size) }}</span>
        <button
          class="shrink-0 text-xs text-gray-400 transition hover:text-red-600"
          :disabled="work.uploading"
          title="Retirer ce fichier"
          @click.stop="work.removeFile(i)"
        >
          
        </button>
      </li>
    </ul>

    <p v-if="hasFiles && work.docId" class="mt-2 text-xs text-gray-400">
      {{ work.docFiles.length }} fichier(s) indexé(s) · {{ work.wordCount }} mots au total —
      l'IA travaille sur l'ensemble fusionné.
    </p>
  </div>
</template>
