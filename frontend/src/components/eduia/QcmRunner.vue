<script setup lang="ts">
// QcmRunner.vue — QCM interactif en mode ENTRAÎNEMENT (correction immédiate + score).
// Repris d'EduIA, restylé au thème ENSPD (bleu). Utilisé par :
//   • l'étudiant en entraînement libre (sur son propre PDF)
//   • l'enseignant en PRÉVISUALISATION avant publication (prop preview).
import { computed, ref } from 'vue'
import type { QcmQuestion } from '@/services/api'

const props = defineProps<{
  questions: QcmQuestion[]
  // preview : montre la bonne réponse directement (relecture enseignant).
  preview?: boolean
}>()

const picked = ref<Record<number, string>>({})
const answered = computed(() => Object.keys(picked.value).length)
const score = computed(
  () => Object.entries(picked.value).filter(
      ([i, k]) => props.questions[Number(i)]?.reponse_correcte === k,
    ).length,
)
const pct = computed(() => props.questions.length ? Math.round((score.value / props.questions.length) * 100) : 0,
)

function pick(qi: number, key: string) {
  if (props.preview) return
  if (picked.value[qi] !== undefined) return
  picked.value[qi] = key
}

function optClass(qi: number, key: string) {
  const q = props.questions[qi]
  const chosen = picked.value[qi]
  const isCorrect = q?.reponse_correcte === key
  if (props.preview) {
    return isCorrect
      ? 'border-bleu-500 bg-bleu-50 text-bleu-800'
      : 'border-gray-200 bg-white text-gray-700'
  }
  if (chosen === undefined)
    return 'border-gray-200 bg-white text-gray-700 hover:border-bleu-400 cursor-pointer'
  if (isCorrect) return 'border-bleu-500 bg-bleu-50 text-bleu-800'
  if (chosen === key) return 'border-red-300 bg-red-50 text-red-700'
  return 'border-gray-200 bg-white text-gray-400'
}
</script>

<template>
  <div class="space-y-4">
    <!-- Score (entraînement uniquement) -->
    <div
      v-if="!preview && answered > 0"
      class="flex items-center gap-4 rounded-lg border border-gray-200 bg-white p-4"
    >
      <div
        class="text-2xl font-bold"
        :class="pct >= 70 ? 'text-bleu-600' : pct >= 40 ? 'text-amber-600' : 'text-red-600'"
      >
        {{ score }}/{{ questions.length }}
      </div>
      <div class="flex-1">
        <p class="text-xs font-medium uppercase tracking-wide text-gray-400">Score</p>
        <div class="mt-1 h-2 overflow-hidden rounded-full bg-gray-100">
          <div
            class="h-full rounded-full transition-all"
            :class="pct >= 70 ? 'bg-bleu-500' : pct >= 40 ? 'bg-amber-500' : 'bg-red-500'"
            :style="{ width: pct + '%' }"
          />
        </div>
      </div>
    </div>

    <!-- Questions -->
    <div
      v-for="(q, qi) in questions"
      :key="qi"
      class="rounded-lg border border-gray-200 bg-white p-4"
    >
      <div class="flex items-start gap-3">
        <span
          class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-bleu-600 text-sm font-bold text-white"
          >{{ qi + 1 }}</span
        >
        <p class="flex-1 pt-0.5 text-sm font-medium text-gray-800">{{ q.question }}</p>
        <span
          v-if="q.difficulte"
          class="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-500"
          >{{ q.difficulte }}</span
        >
      </div>

      <div class="mt-3 space-y-2">
        <button
          v-for="(txt, key) in q.options"
          :key="key"
          class="flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition"
          :class="optClass(qi, String(key))"
          :disabled="preview || picked[qi] !== undefined"
          @click="pick(qi, String(key))"
        >
          <span
            class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-current text-xs font-bold"
            >{{ key }}</span
          >
          {{ txt }}
        </button>
      </div>

      <div
        v-if="q.explication && (preview || picked[qi] !== undefined)"
        class="mt-3 rounded-lg bg-bleu-50 p-3 text-xs leading-relaxed text-bleu-800"
      >
        <strong>Explication :</strong> {{ q.explication }}
      </div>
      <div
        v-if="q.verification && !q.verification.coherente"
        class="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-700"
      > Question potentiellement ambiguë — à relire.
      </div>
    </div>
  </div>
</template>
