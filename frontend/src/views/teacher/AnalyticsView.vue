<script setup lang="ts">
// AnalyticsView.vue — « Performances » (ENSEIGNANT).
// Tableau de bord de la salle et de la matière courantes :
//   • sélection d'un devoir publié,
//   • qui a rendu / qui n'a pas rendu,
//   • performances individuelles (score QCM ou fidélité de recopie),
//   • lecture des copies (phrases « question + réponse » de chaque étudiant),
//   • RAPPORT automatique : questions les plus échouées + suggestions pédagogiques.
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useSchoolStore } from '@/stores/school'
import { useDevoirsStore, type Submission } from '@/stores/devoirs'
import StatCard from '@/views/StatCard.vue'

const auth = useAuthStore()
const school = useSchoolStore()
const store = useDevoirsStore()
const route = useRoute()

/* IMPORTANT : salle, matière et étudiants sont dérivés du DEVOIR SÉLECTIONNÉ (qui peut
   viser une AUTRE salle que celle du contexte courant, cas des devoirs multi-salles). */
const salle = computed(() =>
  devoir.value ? school.salleById(devoir.value.salleId) : school.salleById(auth.context.salleId!),
)
const matiere = computed(() =>
  devoir.value
    ? school.matiereById(devoir.value.matiereId)
    : school.matiereById(auth.context.matiereId!),
)
const students = computed(() =>
  devoir.value ? school.studentsOfSalle(devoir.value.salleId) : [],
)

/* Tous les devoirs de l'enseignant, CLASSÉS PAR SALLE puis par date. */
const devoirs = computed(() =>
  store.devoirs
    .filter((d) => d.teacherId === auth.user.id)
    .sort((a, b) => {
      const sa = school.salleById(a.salleId)?.name ?? ''
      const sb = school.salleById(b.salleId)?.name ?? ''
      return sa.localeCompare(sb, 'fr') || b.createdAt - a.createdAt
    }),
)

const selectedId = ref<string>((route.query.devoir as string) || '')
watch(
  devoirs,
  (list) => {
    if (!selectedId.value && list.length) selectedId.value = list[0]!.id
  },
  { immediate: true },
)

const devoir = computed(() => store.devoirById(selectedId.value))
const subs = computed(() => (devoir.value ? store.submissionsOfDevoir(devoir.value.id) : []))

/* ── Rendus / non rendus ── */
const rendu = computed(() => students.value.filter((e) => subs.value.some((s) => s.studentId === e.id)),
)
const nonRendu = computed(() => students.value.filter((e) => !subs.value.some((s) => s.studentId === e.id)),
)

function subOf(studentId: string): Submission | undefined {
  return subs.value.find((s) => s.studentId === studentId)
}

/* Copie en retard : rendue APRÈS la date limite fixée par le prof. */
function isLate(s: Submission): boolean {
  return !!devoir.value?.deadline && s.submittedAt > devoir.value.deadline
}

function perf(s: Submission): number | null {
  // Note automatique uniquement pour les QCM ; les épreuves sont corrigées par le prof.
  if (typeof s.total === 'number' && s.total > 0) return Math.round((s.score! / s.total) * 100)
  return null
}

const moyenne = computed(() => {
  const vals = subs.value.map(perf).filter((x): x is number => x !== null)
  if (!vals.length) return null
  return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
})

/* ── Rapport : questions échouées + suggestions ── */
interface QStat {
  index: number
  question: string
  failRate: number
}
const questionStats = computed<QStat[]>(() => {
  const d = devoir.value
  if (!d || d.type !== 'qcm' || !d.questions || !subs.value.length) return []
  return d.questions.map((q, i) => {
    const answered = subs.value.filter((s) => s.answers?.[i])
    const fails = answered.filter((s) => !s.answers![i]!.correct).length
    return {
      index: i + 1,
      question: q.question,
      failRate: answered.length ? Math.round((fails / answered.length) * 100) : 0,
    }
  })
})

/* RAPPORT — uniquement pour les QCM : niveau de COMPRÉHENSION DES NOTIONS.
   Le taux d'échec de chaque question mesure la compréhension de la notion qu'elle
   teste ; les questions les plus échouées font l'objet d'un signalement explicite. */
const suggestions = computed<string[]>(() => {
  const out: string[] = []
  const d = devoir.value
  if (!d || d.type !== 'qcm' || !subs.value.length) return out

  if (moyenne.value !== null) {
    if (moyenne.value < 50)
      out.push(
        `Compréhension globale faible (moyenne ${moyenne.value}%) : les notions de ce chapitre sont mal assimilées — une séance de remédiation est recommandée avant d'avancer.`,
      )
    else if (moyenne.value < 70)
      out.push(
        `Compréhension partielle (moyenne ${moyenne.value}%) : cibler les notions des questions les plus échouées ci-dessous.`,
      )
    else
      out.push(`Bonne compréhension générale (moyenne ${moyenne.value}%) : la classe assimile les notions du chapitre.`)
  }

  const hard = questionStats.value.filter((q) => q.failRate >= 50)
  for (const q of hard)
    out.push(
      `Question ${q.index} échouée par ${q.failRate}% de la classe — la notion « ${q.question} » n'est pas comprise : à reprendre en cours en priorité.`,
    )
  const medium = questionStats.value.filter((q) => q.failRate >= 25 && q.failRate < 50)
  if (medium.length)
    out.push(
      `Compréhension fragile sur : ${medium.map((q) => `question ${q.index} (${q.failRate}% d'échec)`).join(', ')} — prévoir des exercices de consolidation.`,
    )

  if (!out.length) out.push('Toutes les notions du QCM sont correctement comprises par la classe.')
  return out
})

/* ── Lecture d'une copie ── */
const openedCopy = ref<string | null>(null)

function fmtDate(ts: number) {
  return new Date(ts).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}
</script>

<template>
  <section>
    <h1 class="text-2xl font-bold text-gray-800">Performances des étudiants</h1>
    <p class="mt-1 text-gray-600">
      <span class="font-medium text-bleu-700">{{ salle?.name }}</span> · {{ matiere?.name }}
    </p>

    <p
      v-if="!devoirs.length"
      class="mt-6 rounded-lg border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-400"
    > Aucun devoir publié dans ce contexte pour l'instant.
    </p>

    <template v-else>
      <!-- Sélecteur de devoir -->
      <div class="mt-5 flex flex-wrap items-center gap-3">
        <label class="text-sm font-medium text-gray-700">Devoir :</label>
        <select
          v-model="selectedId"
          class="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-bleu-500"
        >
          <option v-for="d in devoirs" :key="d.id" :value="d.id">
            [{{ d.code }}] {{ d.title }} — {{ school.salleById(d.salleId)?.name ?? '?' }}
          </option>
        </select>
      </div>

      <template v-if="devoir">
        <!-- Stats -->
        <div class="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Ont rendu"
            :value="`${rendu.length}/${students.length}`"
            :hint="
              devoir.deadline
                ? 'limite : ' + new Date(devoir.deadline).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
                : 'sans date limite'
            "
          />
          <StatCard label="N'ont pas rendu" :value="nonRendu.length" hint="à relancer" />
          <StatCard
            label="Moyenne"
            :value="moyenne === null ? '—' : moyenne + '%'"
            :hint="devoir.type === 'qcm' ? 'score QCM' : 'correction manuelle'"
          />
          <StatCard
            label="Type de devoir"
            :value="devoir.type === 'qcm' ? 'QCM' : 'Épreuve'"
            :hint="devoir.code"
          />
        </div>

        <div class="mt-6 grid gap-5 lg:grid-cols-2">
          <!-- Colonne rendus -->
          <div>
            <h2 class="text-lg font-semibold text-gray-800">Copies reçues</h2>
            <div v-if="rendu.length" class="mt-3 space-y-2">
              <div
                v-for="e in rendu"
                :key="e.id"
                class="rounded-lg border bg-white"
                :class="isLate(subOf(e.id)!) ? 'border-red-300 bg-red-50/40' : 'border-gray-200'"
              >
                <button
                  class="flex w-full items-center gap-3 p-3 text-left"
                  @click="openedCopy = openedCopy === e.id ? null : e.id"
                >
                  <span
                    class="flex h-8 w-8 items-center justify-center rounded-full bg-bleu-100 text-xs font-bold text-bleu-700"
                  >
                    {{ e.name.split(' ').map((p) => p[0]).slice(0, 2).join('') }}
                  </span>
                  <span class="flex-1">
                    <span
                      class="block text-sm font-medium"
                      :class="isLate(subOf(e.id)!) ? 'text-red-700' : 'text-gray-800'"
                      >{{ e.name }}</span
                    >
                    <span
                      class="block text-xs"
                      :class="isLate(subOf(e.id)!) ? 'text-red-500' : 'text-gray-400'"
                    >
                      {{ e.matricule }} · rendu le {{ fmtDate(subOf(e.id)!.submittedAt) }}
                    </span>
                  </span>
                  <span
                    v-if="isLate(subOf(e.id)!)"
                    class="rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-600"
                    >EN RETARD</span
                  >
                  <span
                    v-if="perf(subOf(e.id)!) !== null"
                    class="rounded-full px-2.5 py-1 text-xs font-bold"
                    :class="
                      perf(subOf(e.id)!)! >= 70
                        ? 'bg-forest-50 text-forest-700'
                        : perf(subOf(e.id)!)! >= 40
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-red-50 text-red-600'
                    "
                  >
                    {{ perf(subOf(e.id)!) }}%
                  </span>
                  <span class="text-gray-300">{{ openedCopy === e.id ? '▴' : '▾' }}</span>
                </button>

                <!-- Détail de la copie -->
                <div v-if="openedCopy === e.id" class="border-t border-gray-100 p-3">
                  <!-- QCM : réponses + phrases -->
                  <template v-if="devoir.type === 'qcm'">
                    <div
                      v-for="(a, i) in subOf(e.id)!.answers"
                      :key="i"
                      class="mb-2 rounded-lg bg-gray-50 p-2.5 text-xs"
                    >
                      <p class="font-medium text-gray-700"> Q{{ i + 1 }} — réponse choisie :
                        <span :class="a.correct ? 'text-forest-700' : 'text-red-600'">
                          {{ a.selected }} {{ a.correct ? '' : '' }}
                        </span>
                      </p>
                      <p class="mt-1 italic text-gray-600">« {{ a.phrase || '(phrase non rédigée)' }} »</p>
                    </div>
                  </template>
                  <!-- Épreuve : réponses rédigées -->
                  <template v-else>
                    <p class="mb-1 text-xs text-gray-400">
                      {{ subOf(e.id)!.wordCount ?? 0 }} mot(s) rédigé(s) — correction manuelle.
                    </p>
                    <p class="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg bg-gray-50 p-2.5 text-xs leading-relaxed text-gray-700">{{ subOf(e.id)!.texte }}</p>
                  </template>
                </div>
              </div>
            </div>
            <p v-else class="mt-3 text-sm text-gray-400">Aucune copie reçue pour l'instant.</p>

            <!-- Non rendus -->
            <h2 class="mt-6 text-lg font-semibold text-gray-800">N'ont pas rendu</h2>
            <div v-if="nonRendu.length" class="mt-3 space-y-1.5">
              <div
                v-for="e in nonRendu"
                :key="e.id"
                class="flex items-center gap-3 rounded-lg border border-gray-200 bg-white p-3"
              >
                <span class="h-2 w-2 rounded-full bg-red-400" />
                <span class="text-sm text-gray-700">{{ e.name }}</span>
                <span class="text-xs text-gray-400">{{ e.matricule }}</span>
                <span class="ml-auto rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-600">en attente</span>
              </div>
            </div>
            <p v-else class="mt-3 text-sm text-bleu-600">Toute la classe a rendu.</p>
          </div>

          <!-- Colonne rapport -->
          <div>
            <h2 class="text-lg font-semibold text-gray-800">Rapport & suggestions</h2>

            <!-- Questions échouées -->
            <div v-if="questionStats.length" class="mt-3 rounded-lg border border-gray-200 bg-white p-4">
              <p class="mb-3 text-xs font-medium uppercase tracking-wide text-gray-400"> Taux d'échec par question
              </p>
              <div v-for="q in questionStats" :key="q.index" class="mb-2.5">
                <div class="flex items-center justify-between text-xs">
                  <span class="mr-2 truncate text-gray-600">Q{{ q.index }}. {{ q.question }}</span>
                  <span
                    class="font-bold"
                    :class="q.failRate >= 50 ? 'text-red-600' : q.failRate >= 25 ? 'text-amber-600' : 'text-bleu-600'"
                  >
                    {{ q.failRate }}%
                  </span>
                </div>
                <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100">
                  <div
                    class="h-full rounded-full"
                    :class="q.failRate >= 50 ? 'bg-red-500' : q.failRate >= 25 ? 'bg-amber-500' : 'bg-bleu-500'"
                    :style="{ width: q.failRate + '%' }"
                  />
                </div>
              </div>
            </div>

            <!-- Suggestions : compréhension des notions (QCM uniquement) -->
            <div v-if="devoir.type === 'qcm'" class="mt-3 rounded-lg border border-bleu-100 bg-bleu-50 p-4">
              <p class="mb-2 text-xs font-medium uppercase tracking-wide text-bleu-600"> Rapport — compréhension des notions (QCM)
              </p>
              <ul class="space-y-2">
                <li
                  v-for="(s, i) in suggestions"
                  :key="i"
                  class="flex gap-2 text-sm leading-relaxed text-bleu-800"
                >
                  <span class="font-bold text-bleu-500">-</span>
                  <span>{{ s }}</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </template>
    </template>
  </section>
</template>
