<script setup lang="ts">
// DevoirView.vue — Composition d'un devoir reçu (ÉTUDIANT).
//
//   • ÉPREUVE : l'étudiant reçoit le SUJET (PDF, consultable et téléchargeable) et les
//     INSTRUCTIONS du professeur ; il rédige ses réponses dans la zone de saisie
//     (copier/coller toujours interdit) et peut TÉLÉCHARGER ses réponses et le sujet.
//
//   • QCM : ① cliquer la réponse jugée juste, ② rédiger une phrase « question + réponse ».
//     La phrase est VALIDÉE : elle doit avoir un rapport avec la réponse choisie
//     (elle doit reprendre des mots significatifs de l'option cliquée), sinon le champ
//     reste invalide et l'envoi bloqué.
//
//   Le bouton d'envoi s'active AUTOMATIQUEMENT quand tout est correctement rempli.
import { computed, ref, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useSchoolStore } from '@/stores/school'
import { useDevoirsStore, type QcmAnswer } from '@/stores/devoirs'
import { verifyPhrase } from '@/services/api'
import { useAntiCopy } from '@/services/useAntiCopy'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const school = useSchoolStore()
const store = useDevoirsStore()
const { protectedBlock, protectedInput } = useAntiCopy()

const devoir = computed(() => store.devoirById(String(route.params.id)))
const existing = computed(() => devoir.value ? store.submissionOf(devoir.value.id, auth.user.id!) : undefined,
)
const matiere = computed(() => (devoir.value ? school.matiereById(devoir.value.matiereId) : null))
const teacher = computed(() => (devoir.value ? school.teacherById(devoir.value.teacherId) : null))

/* PDF du sujet : chargé à la demande depuis la base partagée (les listes n'en
   contiennent pas pour rester légères). */
const epreuvePdf = ref('')
const epreuveLoading = ref(false)

watchEffect(async () => {
  const d = devoir.value
  if (!d || d.type !== 'epreuve') return
  if (d.epreuvePdf) {
    epreuvePdf.value = d.epreuvePdf
    return
  }
  if (!d.hasPdf || epreuvePdf.value || epreuveLoading.value) return
  epreuveLoading.value = true
  try {
    const r = await store.getEpreuvePdf(d.id)
    epreuvePdf.value = r.epreuvePdf
  } catch {
    /* sujet indisponible */
  } finally {
    epreuveLoading.value = false
  }
})

const pasteBlocked = ref(false)
function onPasteAttempt(e: ClipboardEvent) {
  e.preventDefault()
  pasteBlocked.value = true
  setTimeout(() => (pasteBlocked.value = false), 2500)
}

/* ══ ÉPREUVE ══════════════════════════════════════════════ */
const typed = ref('')
const wordCount = computed(() => typed.value.trim().split(/\s+/).filter(Boolean).length)
const canSubmitEpreuve = computed(() => typed.value.trim().length > 20)

/* Téléchargements : le sujet (PDF) et les réponses (.txt). */
function downloadSujet() {
  const d = devoir.value
  if (!d || !epreuvePdf.value) return
  const a = document.createElement('a')
  a.href = epreuvePdf.value
  a.download = d.epreuveFilename || 'sujet.pdf'
  a.click()
}

function downloadReponses() {
  const d = devoir.value
  if (!d) return
  const contenu =
    `${d.title} [${d.code}]\n${matiere.value?.name ?? ''} — ${teacher.value?.name ?? ''}\n` +
    `Étudiant : ${auth.user.name} (${auth.user.matricule})\n` +
    `${'='.repeat(50)}\n\n${typed.value}`
  const blob = new Blob([contenu], { type: 'text/plain;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `reponses_${(auth.user.matricule || 'etudiant').toLowerCase()}.txt`
  a.click()
  URL.revokeObjectURL(a.href)
}

/* ══ QCM ══════════════════════════════════════════════════ */
const selections = ref<Record<number, string>>({})
const phrases = ref<Record<number, string>>({})

const questions = computed(() => devoir.value?.questions ?? [])
const nbAnswered = computed(() => Object.keys(selections.value).length)

/* Validation de la phrase : ANALYSE PAR L'IA (backend). L'étudiant clique
   « Vérifier » : l'IA juge si sa phrase reformule la question ET reprend la réponse
   choisie, avec un commentaire. Repli : si l'IA est hors ligne, une heuristique
   locale (mots significatifs de l'option) prend le relais. */
type Verdict = { status: 'idle' | 'checking' | 'ok' | 'ko'; comment: string; checkedPhrase: string }
const verdicts = ref<Record<number, Verdict>>({})

function verdictOf(qi: number): Verdict {
  return verdicts.value[qi] ?? { status: 'idle', comment: '', checkedPhrase: '' }
}

async function checkPhrase(qi: number) {
  const phrase = (phrases.value[qi] ?? '').trim()
  const sel = selections.value[qi]
  const q = questions.value[qi]
  if (!phrase || sel === undefined || !q) return
  verdicts.value[qi] = { status: 'checking', comment: '', checkedPhrase: phrase }
  try {
    const res = await verifyPhrase(q.question, q.options[sel] ?? '', phrase)
    verdicts.value[qi] = {
      status: res.valide ? 'ok' : 'ko',
      comment: res.commentaire,
      checkedPhrase: phrase,
    }
  } catch {
    // IA hors ligne : heuristique locale.
    const ok = heuristicValide(qi)
    verdicts.value[qi] = {
      status: ok ? 'ok' : 'ko',
      comment: ok ? '' : "Ta phrase doit reprendre le contenu de la réponse choisie.",
      checkedPhrase: phrase,
    }
  }
}

/* Heuristique de secours (hors ligne) : la phrase doit reprendre des mots
   significatifs de l'option cliquée. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

const STOPWORDS = new Set([
  'dans', 'avec', 'pour', 'sans', 'sous', 'vers', 'chez', 'cette', 'cela', 'sont',
  'être', 'etre', 'elle', 'elles', 'nous', 'vous', 'leur', 'leurs', 'plus', 'moins',
  'tout', 'tous', 'toute', 'toutes', 'donc', 'ainsi', 'alors', 'aussi', 'comme', 'entre',
])

function keywordsOf(text: string): string[] {
  return normalize(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w))
}

function heuristicValide(qi: number): boolean {
  const phrase = phrases.value[qi] ?? ''
  const sel = selections.value[qi]
  if (sel === undefined) return false
  if (phrase.trim().length < 15) return false
  const option = questions.value[qi]?.options?.[sel] ?? ''
  const p = normalize(phrase)
  const kws = keywordsOf(option)
  if (kws.length === 0) return p.includes(normalize(option).trim())
  return kws.some((k) => p.includes(k))
}

/* Une phrase est VALIDE si l'IA l'a approuvée ET qu'elle n'a pas été modifiée depuis. */
function phraseValide(qi: number): boolean {
  const v = verdictOf(qi)
  return v.status === 'ok' && v.checkedPhrase === (phrases.value[qi] ?? '').trim()
}

const nbPhrased = computed(
  () => questions.value.filter((_, qi) => phraseValide(qi)).length,
)

const canSubmitQcm = computed(
  () => nbAnswered.value === questions.value.length && nbPhrased.value === questions.value.length,
)

/* ══ ENVOI ════════════════════════════════════════════════ */
const sent = ref(false)

function submit() {
  const d = devoir.value
  if (!d) return

  if (d.type === 'qcm') {
    if (!canSubmitQcm.value) return
    const answers: QcmAnswer[] = questions.value.map((q, i) => ({
      selected: selections.value[i] ?? '',
      phrase: (phrases.value[i] ?? '').trim(),
      correct: q.reponse_correcte === selections.value[i],
    }))
    const score = answers.filter((a) => a.correct).length
    store.submit({
      devoirId: d.id,
      studentId: auth.user.id!,
      answers,
      score,
      total: questions.value.length,
    })
  } else {
    if (!canSubmitEpreuve.value) return
    store.submit({
      devoirId: d.id,
      studentId: auth.user.id!,
      texte: typed.value,
      wordCount: wordCount.value,
    })
  }
  sent.value = true
  setTimeout(() => router.push({ name: 'student-dashboard' }), 1600)
}
</script>

<template>
  <section v-if="!devoir">
    <p class="rounded-lg bg-red-50 p-4 text-sm text-red-700">Devoir introuvable.</p>
  </section>

  <!-- Déjà rendu -->
  <section v-else-if="existing && !sent" class="mx-auto max-w-xl text-center">
    <div class="rounded-lg border border-bleu-100 bg-bleu-50 p-8">
      <p class="text-3xl">OK</p>
      <h1 class="mt-2 text-xl font-bold text-gray-800">Copie déjà envoyée</h1>
      <p class="mt-2 text-sm text-gray-600"> Tu as déjà rendu « {{ devoir.title }} » au professeur {{ teacher?.name }}.
      </p>
      <button
        v-if="devoir.type === 'epreuve' && epreuvePdf"
        class="mt-4 mr-2 inline-block rounded-lg border border-bleu-200 bg-white px-4 py-2 text-sm font-semibold text-bleu-700"
        @click="downloadSujet"
      > Télécharger le sujet
      </button>
      <RouterLink
        :to="{ name: 'student-dashboard' }"
        class="mt-4 inline-block rounded-lg bg-bleu-600 px-4 py-2 text-sm font-semibold text-white"
      >
        ← Retour au tableau de bord
      </RouterLink>
    </div>
  </section>

  <section v-else>
    <!-- En-tête -->
    <div class="flex flex-wrap items-center gap-3">
      <h1 class="text-2xl font-bold text-gray-800">{{ devoir.title }}</h1>
      <span class="rounded bg-gray-100 px-2 py-0.5 font-mono text-xs text-gray-600">{{ devoir.code }}</span>
      <span
        class="rounded-full px-2.5 py-1 text-xs font-medium"
        :class="devoir.type === 'qcm' ? 'bg-forest-50 text-forest-700' : 'bg-amber-50 text-amber-700'"
      >
        {{ devoir.type === 'qcm' ? 'QCM' : 'Épreuve' }}
      </span>
    </div>
    <p class="mt-1 text-sm text-gray-500">
      {{ matiere?.name }} · {{ teacher?.name }} — le copier-coller est désactivé pendant la
      composition.
    </p>
    <p
      v-if="devoir.deadline"
      class="mt-2 rounded-lg p-2.5 text-xs font-medium"
      :class="Date.now() > devoir.deadline ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'"
    > Date limite :
      {{ new Date(devoir.deadline).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit' }) }}
      <template v-if="Date.now() > devoir.deadline">
        — délai dépassé : ta copie sera marquée EN RETARD chez le professeur.
      </template>
    </p>

    <!-- ══════════ ÉPREUVE ══════════ -->
    <template v-if="devoir.type === 'epreuve'">
      <!-- Instructions du professeur -->
      <div class="mt-5 rounded-lg border border-bleu-100 bg-bleu-50 p-4">
        <p class="mb-1 text-xs font-medium uppercase tracking-wide text-bleu-600"> Instructions du professeur
        </p>
        <p class="whitespace-pre-wrap text-sm leading-relaxed text-bleu-900">
          {{ devoir.instructions || 'Aucune instruction particulière.' }}
        </p>
      </div>

      <div class="mt-4 grid gap-4 lg:grid-cols-2">
        <!-- Sujet (PDF) -->
        <div class="rounded-lg border border-gray-200 bg-white p-4">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p class="text-xs font-medium uppercase tracking-wide text-gray-400"> Sujet de l'épreuve
            </p>
            <button
              class="rounded-lg border border-bleu-200 bg-bleu-50 px-3 py-1.5 text-xs font-semibold text-bleu-700 transition hover:bg-bleu-100"
              @click="downloadSujet"
            > Télécharger le sujet
            </button>
          </div>
          <iframe
            v-if="epreuvePdf"
            :src="epreuvePdf"
            class="h-[480px] w-full rounded-lg border border-gray-200"
            title="Sujet de l'épreuve"
          />
          <p v-else-if="epreuveLoading" class="py-16 text-center text-sm text-gray-400">
            Chargement du sujet…
          </p>
        </div>

        <!-- Réponses -->
        <div class="flex flex-col rounded-lg border border-gray-200 bg-white p-4">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p class="text-xs font-medium uppercase tracking-wide text-gray-400"> Mes réponses (collage interdit)
            </p>
            <button
              class="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-600 transition hover:border-bleu-300 hover:text-bleu-700 disabled:opacity-40"
              :disabled="!typed.trim()"
              @click="downloadReponses"
            > Télécharger mes réponses
            </button>
          </div>
          <textarea
            v-model="typed"
            v-bind="protectedInput"
            rows="18"
            placeholder="Rédige ici tes réponses aux questions du sujet, en suivant les instructions du professeur…"
            class="flex-1 resize-y rounded-lg border border-gray-300 p-3 text-sm leading-relaxed outline-none focus:border-bleu-500"
            @paste="onPasteAttempt"
          />
          <p class="mt-2 text-xs text-gray-400">{{ wordCount }} mot(s) rédigé(s).</p>
        </div>
      </div>
    </template>

    <!-- ══════════ QCM ══════════ -->
    <template v-else>
      <div class="mt-2 rounded-lg border border-bleu-100 bg-bleu-50 p-3 text-sm text-bleu-800"> Pour chaque question : <strong>1)</strong> clique sur la réponse juste, puis
        <strong>2)</strong> rédige une phrase complète reformulant la question et ta réponse —
        <strong>ta phrase doit reprendre le contenu de la réponse que tu as choisie</strong>
        (ex. « La photosynthèse se déroule dans les chloroplastes. »), puis fais-la vérifier par l'IA.
      </div>

      <div class="mt-4 space-y-4">
        <div
          v-for="(q, qi) in questions"
          :key="qi"
          class="rounded-lg border border-gray-200 bg-white p-4"
        >
          <!-- Énoncé (non copiable) -->
          <div v-bind="protectedBlock" class="flex items-start gap-3">
            <span
              class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-bleu-600 text-sm font-bold text-white"
              >{{ qi + 1 }}</span
            >
            <p class="flex-1 pt-0.5 text-sm font-medium text-gray-800">{{ q.question }}</p>
          </div>

          <!-- Étape 1 : options -->
          <div class="mt-3 space-y-2">
            <button
              v-for="(txt, key) in q.options"
              :key="key"
              class="flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition"
              :class="
                selections[qi] === String(key)
                  ? 'border-bleu-500 bg-bleu-50 text-bleu-800'
                  : 'border-gray-200 bg-white text-gray-700 hover:border-bleu-400'
              "
              @click="selections[qi] = String(key)"
            >
              <span
                class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-current text-xs font-bold"
                >{{ key }}</span
              >
              {{ txt }}
            </button>
          </div>

          <!-- Étape 2 : phrase question + réponse (validée) -->
          <div v-if="selections[qi] !== undefined" class="mt-3">
            <label class="mb-1 block text-xs font-medium text-gray-500"> Ma phrase (question + réponse reformulées) :
            </label>
            <textarea
              v-model="phrases[qi]"
              v-bind="protectedInput"
              rows="2"
              placeholder="Rédige une phrase complète intégrant la question et ta réponse…"
              class="w-full resize-y rounded-lg border p-2.5 text-sm outline-none transition"
              :class="
                phraseValide(qi)
                  ? 'border-bleu-400 bg-bleu-50/40 focus:border-bleu-500'
                  : verdictOf(qi).status === 'ko' && verdictOf(qi).checkedPhrase === (phrases[qi] ?? '').trim()
                    ? 'border-amber-400 bg-amber-50/40 focus:border-amber-500'
                    : 'border-gray-300 focus:border-bleu-500'
              "
              @paste="onPasteAttempt"
            />
            <div class="mt-1.5 flex items-start gap-2">
              <button
                class="rounded-lg bg-bleu-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-bleu-700 disabled:opacity-40"
                :disabled="!phrases[qi]?.trim() || verdictOf(qi).status === 'checking' || phraseValide(qi)"
                @click="checkPhrase(qi)"
              >
                {{ verdictOf(qi).status === 'checking' ? 'Analyse IA…' : 'Vérifier ma phrase (IA)' }}
              </button>
              <p v-if="phraseValide(qi)" class="pt-1 text-xs text-bleu-600"> Phrase validée par l'IA. {{ verdictOf(qi).comment }}
              </p>
              <p
                v-else-if="verdictOf(qi).status === 'ko' && verdictOf(qi).checkedPhrase === (phrases[qi] ?? '').trim()"
                class="pt-1 text-xs text-amber-700"
              > Phrase refusée : {{ verdictOf(qi).comment || 'elle doit reprendre la réponse choisie.' }}
              </p>
              <p
                v-else-if="verdictOf(qi).status !== 'idle' && verdictOf(qi).checkedPhrase !== (phrases[qi] ?? '').trim()"
                class="pt-1 text-xs text-gray-400"
              > Phrase modifiée — à re-vérifier.
              </p>
            </div>
          </div>
        </div>
      </div>
    </template>

    <p v-if="pasteBlocked" class="mt-3 text-center text-xs font-medium text-red-600"> Collage bloqué : les réponses doivent être rédigées à la main.
    </p>

    <!-- ══════════ ZONE D'ENVOI (commune) ══════════ -->
    <div class="mt-6 rounded-lg border border-gray-200 bg-white p-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="text-sm font-medium text-gray-700">Envoyer ma copie au professeur</p>
          <p class="mt-1 text-xs text-gray-400">
            <template v-if="devoir.type === 'qcm'">
              {{ nbAnswered }}/{{ questions.length }} réponses choisies ·
              {{ nbPhrased }}/{{ questions.length }} phrases validées par l'IA.
            </template>
            <template v-else>{{ wordCount }} mot(s) rédigé(s).</template> L'envoi est définitif : une seule copie par devoir.
          </p>
        </div>
        <button
          class="rounded-lg px-6 py-2.5 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-40"
          :class="sent ? 'bg-bleu-500' : 'bg-bleu-700 hover:bg-bleu-800'"
          :disabled="sent || (devoir.type === 'qcm' ? !canSubmitQcm : !canSubmitEpreuve)"
          @click="submit"
        >
          {{ sent ? 'Copie envoyée !' : 'Envoyer les réponses' }}
        </button>
      </div>
      <div v-if="devoir.type === 'qcm' && !sent" class="mt-3 h-1.5 overflow-hidden rounded-full bg-gray-100">
        <div
          class="h-full rounded-full bg-bleu-500 transition-all"
          :style="{
            width: questions.length
              ? Math.round(((nbAnswered + nbPhrased) / (questions.length * 2)) * 100) + '%'
              : '0%',
          }"
        />
      </div>
    </div>
  </section>
</template>
