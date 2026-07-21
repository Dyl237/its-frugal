<script setup lang="ts">
// TrainingView.vue — « Entraînement IA » (ÉTUDIANT).
// Même principe que côté enseignant : tout l'état vit dans useStudentTrainingStore,
// donc le document, la conversation et un QCM en cours de génération SURVIVENT
// aux allers-retours entre les onglets. Aucune publication possible.
import { useStudentTrainingStore } from '@/stores/workspace'
import DocManager from '@/components/eduia/DocManager.vue'
import ChatPanel from '@/components/eduia/ChatPanel.vue'
import QcmRunner from '@/components/eduia/QcmRunner.vue'

const work = useStudentTrainingStore()

const quickActions = [
  { label: 'Résumé', prompt: 'Résume le document en 5 points clés.' },
  { label: 'Explique simplement', prompt: 'Explique les concepts clés du document avec des mots simples et des exemples.' },
  { label: ' Questions de révision', prompt: 'Pose-moi 3 questions ouvertes de révision sur le document (sans les réponses).' },
]
</script>

<template>
  <section>
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h1 class="text-2xl font-bold text-gray-800">Entraînement IA</h1>
        <p class="mt-1 text-gray-600"> Charge ton propre PDF pour réviser : chat tuteur + QCM d'entraînement.
        </p>
      </div>
      <span class="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700"> Mode entraînement — rien n'est publié ni envoyé au professeur
      </span>
    </div>

    <div class="mt-6 grid gap-5 lg:grid-cols-[300px_1fr]">
      <!-- Panneau gauche -->
      <aside class="space-y-4">
        <div class="rounded-lg border border-gray-200 bg-white p-4">
          <div class="mb-3 flex items-center justify-between">
            <p class="text-xs font-medium uppercase tracking-wide text-gray-400"> Mes documents
            </p>
            <button
              v-if="work.docFiles.length"
              class="text-xs text-gray-400 hover:text-red-600"
              @click="work.resetAll()"
            > tout retirer
            </button>
          </div>
          <DocManager workspace-id="studentTraining" />
        </div>

        <div class="rounded-lg border border-gray-200 bg-white p-4">
          <p class="mb-3 text-xs font-medium uppercase tracking-wide text-gray-400">Mode</p>
          <div class="flex gap-1 rounded-lg bg-gray-100 p-1">
            <button
              class="flex-1 rounded-md py-1.5 text-sm font-medium transition"
              :class="work.tab === 'chat' ? 'bg-white text-bleu-700 shadow-sm' : 'text-gray-500'"
              @click="work.tab = 'chat'"
            > Tuteur
            </button>
            <button
              class="flex-1 rounded-md py-1.5 text-sm font-medium transition"
              :class="work.tab === 'qcm' ? 'bg-white text-bleu-700 shadow-sm' : 'text-gray-500'"
              @click="work.tab = 'qcm'"
            > QCM
            </button>
          </div>
        </div>

        <div v-if="work.tab === 'qcm'" class="rounded-lg border border-gray-200 bg-white p-4">
          <p class="mb-3 text-xs font-medium uppercase tracking-wide text-gray-400">Paramètres</p>
          <label class="mb-1 block text-sm font-medium text-gray-700"> Questions : <span class="font-bold text-bleu-600">{{ work.nbQuestions }}</span>
          </label>
          <input
            v-model.number="work.nbQuestions"
            type="range"
            min="3"
            max="15"
            class="mb-3 w-full accent-bleu-600"
          />
          <label class="mb-1 block text-sm font-medium text-gray-700">Difficulté</label>
          <select
            v-model="work.difficulte"
            class="mb-3 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-bleu-500"
          >
            <option value="facile">Facile</option>
            <option value="moyen">Moyen</option>
            <option value="difficile">Difficile</option>
          </select>
          <button
            class="w-full rounded-lg bg-bleu-600 py-2.5 text-sm font-semibold text-white transition hover:bg-bleu-700 disabled:cursor-not-allowed disabled:opacity-40"
            :disabled="!work.docFiles.length || work.genStatus === 'loading'"
            @click="work.generateQcm(false)"
          >
            {{ work.genStatus === 'loading' ? 'Génération…' : "Générer un QCM d'entraînement" }}
          </button>
          <p v-if="work.genStatus === 'loading'" class="mt-2 text-xs text-gray-400"> Tu peux naviguer : la génération continue en arrière-plan.
          </p>
        </div>
      </aside>

      <!-- Panneau droit -->
      <div class="min-h-[540px]">
        <ChatPanel
          v-if="work.tab === 'chat'"
          workspace-id="studentTraining"
          :quick-actions="quickActions"
          placeholder="Pose une question à ton tuteur…"
          class="h-[540px]"
        />

        <div v-else>
          <div
            v-if="work.genStatus === 'loading'"
            class="flex h-64 flex-col items-center justify-center gap-3 rounded-lg border border-gray-200 bg-white text-center"
          >
            <div class="h-8 w-8 animate-spin rounded-full border-2 border-bleu-200 border-t-bleu-600" />
            <p class="text-sm text-gray-600"> Génération des questions…<br /><strong>1 à 3 minutes.</strong>
            </p>
          </div>
          <div
            v-else-if="work.genStatus === 'error'"
            class="rounded-lg border border-red-100 bg-red-50 p-4 text-sm text-red-700"
          >
            {{ work.genError }}
          </div>
          <QcmRunner
            v-else-if="work.questions.length"
            :key="work.qcmRunKey"
            :questions="work.questions"
          />
          <p
            v-else
            class="rounded-lg border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-400"
          > Charge un PDF puis génère ton QCM d'entraînement : correction immédiate et score.
          </p>
        </div>
      </div>
    </div>
  </section>
</template>
