<script setup lang="ts">
// CourseManagementView.vue — « Cours & IA » (ENSEIGNANT).
// TOUT l'état (documents, conversation, génération en cours, épreuve et instructions)
// vit dans le store useTeacherWorkStore : on peut naviguer vers d'autres onglets
// et revenir SANS RIEN PERDRE — une génération de QCM lancée continue en arrière-plan.
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useSchoolStore } from '@/stores/school'
import { useDevoirsStore } from '@/stores/devoirs'
import { useTeacherWorkStore } from '@/stores/workspace'
import DocManager from '@/components/eduia/DocManager.vue'
import ChatPanel from '@/components/eduia/ChatPanel.vue'
import QcmRunner from '@/components/eduia/QcmRunner.vue'

const auth = useAuthStore()
const school = useSchoolStore()
const devoirsStore = useDevoirsStore()
const work = useTeacherWorkStore()
const router = useRouter()

const salle = computed(() => school.salleById(auth.context.salleId!))
const matiere = computed(() => school.matiereById(auth.context.matiereId!))

/* ── Épreuve : sélection du PDF du sujet ── */
const epreuveInput = ref<HTMLInputElement | null>(null)

function onEpreuvePick(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (f) work.setEpreuve(f)
  if (epreuveInput.value) epreuveInput.value.value = ''
}

/* ── Publication MULTI-SALLES : le devoir peut être envoyé à toutes les salles où
   l'enseignant dispense LA MÊME MATIÈRE (même nom). ── */
const currentMatiere = computed(() => school.matiereById(auth.context.matiereId!))

const otherSalles = computed(() => {
  const name = currentMatiere.value?.name.trim().toLowerCase()
  if (!name) return []
  const out: { salleId: string; salleName: string; matiereId: string }[] = []
  for (const a of school.assignments.filter((x) => x.teacherId === auth.user.id)) {
    if (a.salleId === auth.context.salleId) continue
    const m = school.matiereById(a.matiereId)
    if (m && m.name.trim().toLowerCase() === name && !out.some((o) => o.salleId === a.salleId))
      out.push({
        salleId: a.salleId,
        salleName: school.salleById(a.salleId)?.name ?? '?',
        matiereId: m.id,
      })
  }
  return out
})
const extraSalles = ref<string[]>([]) // salleIds cochées en plus de la salle courante

/* ── Publication ── */
const canPublish = computed(() => {
  if (!work.devoirTitle.trim()) return false
  if (work.devoirType === 'qcm') return work.questions.length > 0
  // Épreuve : le sujet PDF et les instructions sont requis.
  return !!work.epreuveDataUrl && work.instructions.trim().length > 0
})

function publish() {
  if (!canPublish.value) return
  // Cibles : la salle courante + les salles cochées (même matière) — un devoir par
  // salle, chacun avec son propre ID unique, rattaché à la matière DE CETTE salle.
  const targets = [
    { salleId: auth.context.salleId!, matiereId: auth.context.matiereId! },
    ...otherSalles.value.filter((o) => extraSalles.value.includes(o.salleId)),
  ]
  for (const t of targets) {
    devoirsStore.publishDevoir({
      type: work.devoirType,
      title: work.devoirTitle.trim(),
      deadline: work.devoirDeadline ? new Date(work.devoirDeadline).getTime() : undefined,
      teacherId: auth.user.id!,
      salleId: t.salleId,
      matiereId: t.matiereId,
      questions: work.devoirType === 'qcm' ? work.questions : undefined,
      difficulte: work.devoirType === 'qcm' ? work.difficulte : undefined,
      epreuvePdf: work.devoirType === 'epreuve' ? work.epreuveDataUrl : undefined,
      epreuveFilename: work.devoirType === 'epreuve' ? work.epreuveName : undefined,
      instructions: work.devoirType === 'epreuve' ? work.instructions.trim() : undefined,
      sourceFilename: work.docName || undefined,
    })
  }
  extraSalles.value = []
  // On vide uniquement le devoir (le document et la conversation restent utilisables).
  work.resetDevoir()
  router.push({ name: 'teacher-dashboard' })
}

const quickActions = [
  { label: 'Résume le document', prompt: 'Fais un résumé structuré du document en 5 points clés.' },
  { label: 'Concepts clés', prompt: 'Liste et explique brièvement les concepts clés du document.' },
  { label: ' Points difficiles', prompt: 'Quels sont les points les plus difficiles de ce cours pour des étudiants ? Explique-les simplement.' },
]
</script>

<template>
  <section>
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h1 class="text-2xl font-bold text-gray-800">Cours & IA</h1>
        <p class="mt-1 text-gray-600"> Cours pour <span class="font-medium text-bleu-700">{{ salle?.name }}</span> ·
          {{ matiere?.name }} — ton travail est conservé quand tu changes d'onglet.
        </p>
      </div>
      <button
        v-if="work.docFiles.length"
        class="rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-500 transition hover:border-red-200 hover:text-red-600"
        @click="work.resetAll()"
      > Nouveau document
      </button>
    </div>

    <div class="mt-6 grid gap-5 lg:grid-cols-[320px_1fr]">
      <!-- ══ PANNEAU GAUCHE ══ -->
      <aside class="space-y-4">
        <!-- 1. Document(s) du cours : un ou plusieurs PDF -->
        <div class="rounded-lg border border-gray-200 bg-white p-4">
          <p class="mb-3 text-xs font-medium uppercase tracking-wide text-gray-400">
            1 · Document(s) du cours
          </p>
          <DocManager workspace-id="teacherWork" />
        </div>

        <!-- 2. Mode -->
        <div class="rounded-lg border border-gray-200 bg-white p-4">
          <p class="mb-3 text-xs font-medium uppercase tracking-wide text-gray-400">2 · Mode</p>
          <div class="flex gap-1 rounded-lg bg-gray-100 p-1">
            <button
              class="flex-1 rounded-md py-1.5 text-sm font-medium transition"
              :class="work.tab === 'chat' ? 'bg-white text-bleu-700 shadow-sm' : 'text-gray-500'"
              @click="work.tab = 'chat'"
            > Analyse
            </button>
            <button
              class="flex-1 rounded-md py-1.5 text-sm font-medium transition"
              :class="work.tab === 'devoir' ? 'bg-white text-bleu-700 shadow-sm' : 'text-gray-500'"
              @click="work.tab = 'devoir'"
            > Devoir
            </button>
          </div>
        </div>

        <!-- 3. Paramètres du devoir -->
        <div v-if="work.tab === 'devoir'" class="rounded-lg border border-gray-200 bg-white p-4">
          <p class="mb-3 text-xs font-medium uppercase tracking-wide text-gray-400">
            3 · Paramètres du devoir
          </p>

          <label class="mb-1 block text-sm font-medium text-gray-700">Titre du devoir</label>
          <input
            v-model="work.devoirTitle"
            data-allow-paste
            type="text"
            placeholder="Ex. Devoir 1 — Chapitre 2"
            class="mb-3 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-bleu-500"
          />

          <label class="mb-1 block text-sm font-medium text-gray-700"> Date limite de rendu <span class="font-normal text-gray-400">(optionnelle)</span>
          </label>
          <input
            v-model="work.devoirDeadline"
            type="datetime-local"
            class="mb-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-bleu-500"
          />
          <p
            v-if="work.devoirDeadline && new Date(work.devoirDeadline).getTime() <= Date.now()"
            class="mb-2 text-xs text-amber-600"
          > Cette date est déjà passée — toutes les copies arriveront « en retard ».
          </p>
          <p v-else class="mb-2 text-xs text-gray-400"> Les copies envoyées après cette date/heure seront marquées <strong>en rouge</strong> dans tes réceptions.
          </p>

          <div v-if="otherSalles.length" class="mb-2">
            <label class="mb-1 block text-sm font-medium text-gray-700">
              Envoyer aussi à d'autres salles
              <span class="font-normal text-gray-400">(même matière)</span>
            </label>
            <label
              v-for="o in otherSalles"
              :key="o.salleId"
              class="flex cursor-pointer items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700 transition hover:border-bleu-300"
              :class="{ 'border-bleu-400 bg-bleu-50': extraSalles.includes(o.salleId) }"
            >
              <input v-model="extraSalles" type="checkbox" :value="o.salleId" class="accent-bleu-600" />
              {{ o.salleName }}
            </label>
          </div>

          <label class="mb-1 block text-sm font-medium text-gray-700">Type</label>
          <div class="mb-3 flex gap-1 rounded-lg bg-gray-100 p-1">
            <button
              class="flex-1 rounded-md py-1.5 text-sm font-medium transition"
              :class="work.devoirType === 'qcm' ? 'bg-white text-bleu-700 shadow-sm' : 'text-gray-500'"
              @click="work.devoirType = 'qcm'"
            > QCM
            </button>
            <button
              class="flex-1 rounded-md py-1.5 text-sm font-medium transition"
              :class="work.devoirType === 'epreuve' ? 'bg-white text-bleu-700 shadow-sm' : 'text-gray-500'"
              @click="work.devoirType = 'epreuve'"
            > Épreuve
            </button>
          </div>

          <!-- Paramètres QCM -->
          <template v-if="work.devoirType === 'qcm'">
            <label class="mb-1 block text-sm font-medium text-gray-700"> Nombre de questions :
              <span class="font-bold text-bleu-600">{{ work.nbQuestions }}</span>
            </label>
            <input
              v-model.number="work.nbQuestions"
              type="range"
              min="3"
              max="20"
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

            <label class="mb-3 flex items-start gap-2 rounded-lg bg-gray-50 p-2.5 text-xs text-gray-500">
              <input v-model="work.verifier" type="checkbox" class="mt-0.5 accent-bleu-600" /> Vérifier la cohérence des questions (plus lent, plus fiable)
            </label>

            <button
              class="w-full rounded-lg bg-bleu-600 py-2.5 text-sm font-semibold text-white transition hover:bg-bleu-700 disabled:cursor-not-allowed disabled:opacity-40"
              :disabled="!work.docFiles.length || work.genStatus === 'loading'"
              @click="work.generateQcm(work.verifier)"
            >
              {{ work.genStatus === 'loading' ? 'Génération en cours…' : 'Générer le QCM' }}
            </button>
            <p v-if="work.genStatus === 'loading'" class="mt-2 text-xs text-gray-400"> Tu peux changer d'onglet : la génération continue en arrière-plan.
            </p>
          </template>

          <!-- Paramètres ÉPREUVE : PDF du sujet -->
          <template v-else>
            <input
              ref="epreuveInput"
              type="file"
              accept="application/pdf"
              class="hidden"
              @change="onEpreuvePick"
            />
            <div
              v-if="work.epreuveDataUrl"
              class="mb-2 flex items-center gap-2 rounded-lg border border-bleu-100 bg-bleu-50 p-3 text-sm text-bleu-800"
            > Doc
              <span class="min-w-0 flex-1 truncate font-medium" :title="work.epreuveName">
                {{ work.epreuveName }}
              </span>
              <button
                class="shrink-0 text-xs text-gray-400 hover:text-red-600"
                @click="work.clearEpreuve()"
              >
                
              </button>
            </div>
            <button
              class="mb-2 w-full rounded-lg bg-bleu-600 py-2.5 text-sm font-semibold text-white transition hover:bg-bleu-700"
              @click="epreuveInput?.click()"
            >
              {{ work.epreuveDataUrl ? 'Remplacer le sujet (PDF)' : 'Charger le sujet (PDF)' }}
            </button>
            <p class="text-xs text-gray-400"> L'épreuve (PDF, max 4 Mo) sera envoyée aux étudiants avec tes instructions,
              à rédiger dans la zone de droite.
            </p>
            <p v-if="work.epreuveError" class="mt-2 text-xs text-red-600">{{ work.epreuveError }}</p>
          </template>
        </div>

        <!-- 4. Publication -->
        <div v-if="work.tab === 'devoir'" class="rounded-lg border border-gray-200 bg-white p-4">
          <p class="mb-3 text-xs font-medium uppercase tracking-wide text-gray-400">
            4 · Publication
          </p>
          <p class="mb-3 text-xs text-gray-500"> Le devoir sera visible par les
            <strong>{{ school.studentsOfSalle(auth.context.salleId!).length }} étudiant(s)</strong> de <strong>{{ salle?.name }}</strong> en {{ matiere?.name }}.
          </p>
          <button
            class="w-full rounded-lg bg-bleu-700 py-2.5 text-sm font-semibold text-white transition hover:bg-bleu-800 disabled:cursor-not-allowed disabled:opacity-40"
            :disabled="!canPublish"
            @click="publish"
          > Publier aux étudiants
          </button>
        </div>
      </aside>

      <!-- ══ PANNEAU DROIT ══ -->
      <div class="min-h-[560px]">
        <!-- Chat d'analyse (persisté dans le store) -->
        <ChatPanel
          v-if="work.tab === 'chat'"
          workspace-id="teacherWork"
          :quick-actions="quickActions"
          class="h-[560px]"
        />

        <!-- Construction du devoir -->
        <div v-else class="space-y-4">
          <!-- QCM -->
          <template v-if="work.devoirType === 'qcm'">
            <div
              v-if="work.genStatus === 'loading'"
              class="flex h-64 flex-col items-center justify-center gap-3 rounded-lg border border-gray-200 bg-white text-center"
            >
              <div class="h-8 w-8 animate-spin rounded-full border-2 border-bleu-200 border-t-bleu-600" />
              <p class="text-sm text-gray-600"> EduIA génère les questions…<br />
                <strong>Cela peut prendre 1 à 3 minutes.</strong>
              </p>
              <p class="text-xs text-gray-400"> Navigation libre : le résultat t'attendra ici à ton retour.
              </p>
            </div>

            <div
              v-else-if="work.genStatus === 'error'"
              class="rounded-lg border border-red-100 bg-red-50 p-4 text-sm text-red-700"
            >
              {{ work.genError }} — vérifie que le backend Docker tourne.
            </div>

            <template v-else-if="work.questions.length">
              <div class="flex items-center gap-2 rounded-lg border border-gray-200 bg-white p-3 text-sm">
                <span class="rounded-full bg-bleu-50 px-2.5 py-0.5 text-xs font-medium text-bleu-700"
                  >{{ work.questions.length }} questions</span
                >
                <span class="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-500">{{ work.difficulte }}</span>
                <span v-if="work.docName" class="truncate text-xs text-gray-400">{{ work.docName }}</span>
                <span class="ml-auto text-xs text-gray-400">Aperçu enseignant — bonnes réponses en vert</span>
              </div>
              <QcmRunner :questions="work.questions" preview />
            </template>

            <p v-else class="rounded-lg border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-400"> Charge un PDF puis clique sur « Générer le QCM » : l'aperçu s'affichera ici avant
              publication.
            </p>
          </template>

          <!-- ÉPREUVE : instructions + aperçu du sujet -->
          <template v-else>
            <div class="rounded-lg border border-gray-200 bg-white p-4">
              <p class="mb-2 text-sm font-medium text-gray-700"> Instructions pour les étudiants
              </p>
              <textarea
                v-model="work.instructions"
                data-allow-paste
                rows="6"
                placeholder="Ex. Traitez les exercices 1 et 3 du sujet. Rédigez des réponses complètes et justifiées. Durée conseillée : 2 h. Barème : …"
                class="w-full resize-y rounded-lg border border-gray-300 p-3 text-sm leading-relaxed outline-none focus:border-bleu-500"
              />
              <p class="mt-1 text-xs text-gray-400"> Ces consignes accompagneront le sujet — obligatoires pour publier.
              </p>
            </div>

            <div v-if="work.epreuveDataUrl" class="rounded-lg border border-gray-200 bg-white p-4">
              <p class="mb-2 text-sm font-medium text-gray-700">Aperçu du sujet</p>
              <iframe
                :src="work.epreuveDataUrl"
                class="h-96 w-full rounded-lg border border-gray-200"
                title="Aperçu du sujet"
              />
            </div>
            <p
              v-else
              class="rounded-lg border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-400"
            > Charge le PDF du sujet (panneau de gauche) : son aperçu s'affichera ici.
            </p>
          </template>
        </div>
      </div>
    </div>
  </section>
</template>
