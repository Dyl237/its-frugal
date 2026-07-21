<script setup lang="ts">
// PresenceView.vue — « Présence » (ENSEIGNANT).
// Démarre une séance : un QR code s'affiche et se RÉGÉNÈRE toutes les 15 s.
// Les étudiants de la salle voient immédiatement le bouton « Faire acte de présence ».
// En dessous : la base de présence (colonnes P1..Pn en lecture seule, 1 = présent,
// 0 = absent), le total de chaque étudiant, et la suppression de colonnes
// (renumérotation automatique).
import { computed, onUnmounted, ref, watch } from 'vue'
import QRCode from 'qrcode'
import { useAuthStore } from '@/stores/auth'
import { useSchoolStore } from '@/stores/school'
import { usePresenceStore, TOKEN_TTL } from '@/stores/presence'
import CollapsiblePanel from '@/components/CollapsiblePanel.vue'

const auth = useAuthStore()
const school = useSchoolStore()
const presence = usePresenceStore()

const salle = computed(() => school.salleById(auth.context.salleId!))
const matiere = computed(() => school.matiereById(auth.context.matiereId!))
const students = computed(() => school.studentsOfSalle(auth.context.salleId!))

const session = computed(() => presence.sessionOfTeacher(auth.user.id!))
const sheet = computed(() => presence.sheetOf(auth.user.id!, auth.context.salleId!, auth.context.matiereId!),
)

/* ── QR rotatif ── */
const qrDataUrl = ref('')
const countdown = ref(15)
let rotateTimer: ReturnType<typeof setInterval> | null = null
let countTimer: ReturnType<typeof setInterval> | null = null

async function renderQr() {
  if (!session.value) return
  qrDataUrl.value = await QRCode.toDataURL(session.value.token, {
    width: 260,
    margin: 1,
    color: { dark: '#14532d', light: '#ffffff' },
  })
}

function startTimers() {
  stopTimers()
  countdown.value = Math.round(TOKEN_TTL / 1000)
  rotateTimer = setInterval(() => {
    if (session.value) {
      presence.rotateToken(auth.user.id!)
      countdown.value = Math.round(TOKEN_TTL / 1000)
    }
  }, TOKEN_TTL)
  countTimer = setInterval(() => {
    if (countdown.value > 0) countdown.value--
  }, 1000)
}
function stopTimers() {
  if (rotateTimer) clearInterval(rotateTimer)
  if (countTimer) clearInterval(countTimer)
  rotateTimer = null
  countTimer = null
}

watch(() => session.value?.token, renderQr, { immediate: true })
onUnmounted(stopTimers)

async function start() {
  await presence.startSession(auth.user.id!, auth.context.salleId!, auth.context.matiereId!)
  startTimers()
}
async function stop() {
  stopTimers()
  await presence.endSession(auth.user.id!)
}

/* TÉLÉCHARGEMENT de la liste de présence (CSV : Matricule;Nom;P1..Pn;Total). */
function downloadCsv() {
  const cols = columns.value
  const head = ['Matricule', 'Nom', ...cols.map((_, i) => `P${i + 1}`), 'Total'].join(';')
  const lines = students.value.map((e) =>
    [
      e.matricule,
      e.name,
      ...cols.map((_, i) => mark(e.id, i)),
      `${totalOf(e.id)}/${cols.length}`,
    ].join(';'),
  )
  const csv = [head, ...lines].join('\n')
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `presence_${(matiere.value?.name ?? 'matiere').replace(/\s+/g, '_').toLowerCase()}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}

/* Nombre de présents dans la séance en cours. */
const livePresent = computed(() => {
  const s = session.value
  if (!s) return 0
  const col = sheet.value?.columns.find((c) => c.id === s.columnId)
  return col?.presentIds.length ?? 0
})

/* ── Tableau ── */
const columns = computed(() => sheet.value?.columns ?? [])

function mark(studentId: string, colIndex: number): number {
  const col = columns.value[colIndex]
  return col && col.presentIds.includes(studentId) ? 1 : 0
}
function totalOf(studentId: string): number {
  return columns.value.filter((c) => c.presentIds.includes(studentId)).length
}
function removeColumn(columnId: string, index: number) {
  if (
    confirm(
      `Supprimer la colonne P${index + 1} ?\nLes colonnes suivantes seront renumérotées automatiquement. Les valeurs ne sont jamais modifiables.`,
    )
  )
    presence.deleteColumn(sheet.value!.id, columnId)
}
function fmtDate(ts: number) {
  return new Date(ts).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })
}
</script>

<template>
  <section>
    <h1 class="text-2xl font-bold text-gray-800">Présence</h1>
    <p class="mt-1 text-gray-600">
      <span class="font-medium text-bleu-700">{{ salle?.name }}</span> · {{ matiere?.name }} —
      liste de présence de la salle créée par le chef de département.
    </p>

    <!-- ── Séance ── -->
    <div class="mt-6 rounded-lg border border-gray-200 bg-white p-5">
      <template v-if="!session">
        <p class="text-sm text-gray-600"> Démarre une séance : un QR code s'affichera (régénéré toutes les 15 s) et le bouton
          « Faire acte de présence » apparaîtra immédiatement chez les étudiants de la salle.
          Une nouvelle colonne P{{ columns.length + 1 }} sera créée.
        </p>
        <button
          class="mt-3 rounded-lg bg-bleu-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-bleu-700"
          @click="start"
        > Démarrer la séance (créer le QR code)
        </button>
      </template>

      <template v-else>
        <div class="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
          <div class="text-center">
            <img v-if="qrDataUrl" :src="qrDataUrl" alt="QR de présence" class="mx-auto rounded-lg border border-gray-200" />
            <p class="mt-2 text-xs text-gray-400"> Nouveau code dans <strong class="text-bleu-700">{{ countdown }} s</strong>
            </p>
            <p class="mt-1 text-xs text-gray-400"> Code manuel : <span class="font-mono font-bold tracking-widest text-gray-700">{{ session.token }}</span>
            </p>
          </div>
          <div class="flex-1">
            <p class="text-sm font-medium text-gray-800">Séance en cours — colonne P{{ columns.length }}</p>
            <p class="mt-1 text-sm text-gray-600"> Présents pour l'instant :
              <strong class="text-bleu-700">{{ livePresent }}/{{ students.length }}</strong>
            </p>
            <p class="mt-2 text-xs text-gray-400"> Le QR change toutes les 15 s : une capture d'écran partagée devient inutilisable
              presque immédiatement.
            </p>
            <button
              class="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-100"
              @click="stop"
            > Terminer la séance
            </button>
          </div>
        </div>
      </template>
    </div>

    <!-- ── Base de présence ── -->
    <div class="mt-8 flex flex-wrap items-center justify-between gap-2">
      <h2 class="text-lg font-semibold text-gray-800">Base de présence</h2>
      <button
        class="rounded-lg border border-bleu-200 bg-bleu-50 px-3 py-1.5 text-xs font-semibold text-bleu-700 transition hover:bg-bleu-100 disabled:opacity-40"
        :disabled="!columns.length"
        @click="downloadCsv"
      >
        Télécharger la liste (CSV)
      </button>
    </div>
    <p class="mt-1 text-xs text-gray-400"> Colonnes générées automatiquement à chaque séance — valeurs non modifiables ; seule la
      suppression d'une colonne est possible (renumérotation automatique).
    </p>
    <CollapsiblePanel
      class="mt-3"
      title="Feuille de présence"
      :hint="`${students.length} étudiant(s) · ${columns.length} séance(s)`"
    >
      <div class="overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-400">
          <tr>
            <th class="px-4 py-3">Étudiant</th>
            <th v-for="(c, i) in columns" :key="c.id" class="px-3 py-3 text-center">
              <span class="block">P{{ i + 1 }}</span>
              <span class="block font-normal normal-case text-gray-300">{{ fmtDate(c.date) }}</span>
              <button
                class="mt-0.5 text-[10px] font-normal normal-case text-red-400 hover:underline"
                @click="removeColumn(c.id, i)"
              > supprimer
              </button>
            </th>
            <th class="px-4 py-3 text-center">Total</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100">
          <tr v-for="e in students" :key="e.id" class="hover:bg-gray-50">
            <td class="px-4 py-2.5">
              <span class="font-medium text-gray-800">{{ e.name }}</span>
              <span class="ml-1 font-mono text-xs text-gray-400">{{ e.matricule }}</span>
            </td>
            <td v-for="(c, i) in columns" :key="c.id" class="px-3 py-2.5 text-center">
              <span
                class="inline-block w-6 rounded font-mono text-sm font-bold"
                :class="mark(e.id, i) ? 'text-forest-700' : 'text-red-400'"
                >{{ mark(e.id, i) }}</span
              >
            </td>
            <td class="px-4 py-2.5 text-center">
              <span class="rounded-full bg-bleu-50 px-2.5 py-0.5 text-xs font-bold text-bleu-700">
                {{ totalOf(e.id) }}/{{ columns.length }}
              </span>
            </td>
          </tr>
          <tr v-if="!students.length">
            <td :colspan="columns.length + 2" class="px-4 py-6 text-center text-xs text-gray-400"> Aucun étudiant dans cette salle.
            </td>
          </tr>
        </tbody>
      </table>
      </div>
    </CollapsiblePanel>
  </section>
</template>
