<script setup lang="ts">
// DashboardView.vue (Étudiant) — Devoirs reçus pour SA salle : à faire / rendus,
// avec accès direct à la composition et rappel de la performance obtenue.
import { computed } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useSchoolStore } from '@/stores/school'
import { useDevoirsStore } from '@/stores/devoirs'
import { usePresenceStore } from '@/stores/presence'
import PresenceScanner from '@/components/PresenceScanner.vue'
import StatCard from '@/views/StatCard.vue'

const auth = useAuthStore()
const school = useSchoolStore()
const store = useDevoirsStore()

const presence = usePresenceStore()

const salle = computed(() => school.salleById(auth.user.salleId!))
const devoirs = computed(() => store.devoirsOfSalle(auth.user.salleId!))

/* Taux de présence de l'étudiant, PAR MATIÈRE. */
const presByMatiere = computed(() =>
  presence
    .studentStatsByMatiere(auth.user.id!, auth.user.salleId!)
    .map((r) => ({ ...r, matiere: school.matiereById(r.matiereId)?.name ?? '?' })),
)
const presGlobal = computed(() => {
  const rows = presByMatiere.value
  const total = rows.reduce((n, r) => n + r.total, 0)
  const present = rows.reduce((n, r) => n + r.present, 0)
  return total ? Math.round((present / total) * 100) : null
})

function deadlineInfo(d: { deadline?: number }): { label: string; late: boolean } | null {
  if (!d.deadline) return null
  const date = new Date(d.deadline).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
  return { label: date, late: Date.now() > d.deadline }
}

const aFaire = computed(() => devoirs.value.filter((d) => !store.submissionOf(d.id, auth.user.id!)))
const rendus = computed(() => devoirs.value.filter((d) => store.submissionOf(d.id, auth.user.id!)))

function matiereName(id: string) {
  return school.matiereById(id)?.name ?? ''
}
function teacherName(id: string) {
  return school.teacherById(id)?.name ?? ''
}
function myPerf(devoirId: string): string {
  const s = store.submissionOf(devoirId, auth.user.id!)
  if (!s) return ''
  if (typeof s.total === 'number' && s.total > 0) return Math.round((s.score! / s.total) * 100) + '%'
  return 'rendu '
}
function fmtDate(ts: number) {
  return new Date(ts).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })
}
</script>

<template>
  <section>
    <h1 class="text-2xl font-bold text-gray-800">Bonjour, {{ auth.user.name }} </h1>
    <p class="mt-1 text-gray-600"> Salle <span class="font-medium text-bleu-700">{{ salle?.name }}</span> — voici tes devoirs.
    </p>

    <!-- Appel en cours : bouton « Faire acte de présence » -->
    <PresenceScanner class="mt-5" />

    <!-- Taux de présence PAR MATIÈRE -->
    <div v-if="presByMatiere.length" class="mt-5 rounded-lg border border-gray-200 bg-white p-4">
      <p class="text-xs font-medium uppercase tracking-wide text-gray-400">
        Mon taux de présence par matière
      </p>
      <div class="mt-2 grid gap-2 sm:grid-cols-2">
        <div
          v-for="r in presByMatiere"
          :key="r.matiereId"
          class="flex items-center justify-between rounded-lg border border-gray-100 bg-gray-50 px-3 py-2"
        >
          <span class="text-sm text-gray-700">{{ r.matiere }}</span>
          <span class="text-xs text-gray-500">{{ r.present }}/{{ r.total }} séance(s)</span>
          <span
            class="rounded-full px-2.5 py-0.5 text-xs font-bold"
            :class="
              r.rate >= 70
                ? 'bg-forest-50 text-forest-700'
                : r.rate >= 40
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-red-50 text-red-600'
            "
            >{{ r.rate }}%</span
          >
        </div>
      </div>
    </div>

    <div class="mt-6 grid gap-4 sm:grid-cols-4">
      <StatCard label="Devoirs reçus" :value="devoirs.length" hint="toutes matières" />
      <StatCard label="À faire" :value="aFaire.length" hint="en attente" />
      <StatCard label="Rendus" :value="rendus.length" hint="copies envoyées" />
      <StatCard
        label="Mon taux de présence"
        :value="presGlobal === null ? '—' : presGlobal + '%'"
        hint="détail par matière ci-dessous"
      />
    </div>

    <!-- À faire -->
    <h2 class="mt-8 text-lg font-semibold text-gray-800">À faire</h2>
    <div v-if="aFaire.length" class="mt-3 space-y-2">
      <RouterLink
        v-for="d in aFaire"
        :key="d.id"
        :to="{ name: 'student-devoir', params: { id: d.id } }"
        class="flex items-center gap-3 rounded-lg border border-gray-200 bg-white p-4 transition hover:border-bleu-400"
      >
        <span class="text-xl">{{ d.type === 'qcm' ? 'QCM' : 'Doc' }}</span>
        <span class="flex-1">
          <span class="block text-sm font-medium text-gray-800">
            {{ d.title }}
            <span class="ml-1 rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[11px] font-normal text-gray-500">{{ d.code }}</span>
          </span>
          <span class="block text-xs text-gray-400">
            {{ matiereName(d.matiereId) }} · {{ teacherName(d.teacherId) }} · publié le
            {{ fmtDate(d.createdAt) }}
            <template v-if="deadlineInfo(d)">
              ·
              <span :class="deadlineInfo(d)!.late ? 'font-semibold text-red-600' : 'text-amber-700'">
                à rendre avant le {{ deadlineInfo(d)!.label }}
                {{ deadlineInfo(d)!.late ? '(délai dépassé)' : '' }}
              </span>
            </template>
          </span>
        </span>
        <span
          class="rounded-full px-2.5 py-1 text-xs font-medium"
          :class="d.type === 'qcm' ? 'bg-forest-50 text-forest-700' : 'bg-amber-50 text-amber-700'"
        >
          {{ d.type === 'qcm' ? 'QCM' : 'Épreuve' }}
        </span>
        <span class="text-sm font-medium text-bleu-600">Composer →</span>
      </RouterLink>
    </div>
    <p v-else class="mt-3 rounded-lg border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-400"> Rien à faire pour l'instant. Profites-en pour t'entraîner avec le tuteur IA !
    </p>

    <!-- Rendus -->
    <h2 class="mt-8 text-lg font-semibold text-gray-800">Déjà rendus</h2>
    <div v-if="rendus.length" class="mt-3 space-y-2">
      <div
        v-for="d in rendus"
        :key="d.id"
        class="flex items-center gap-3 rounded-lg border border-gray-200 bg-white p-4"
      >
        <span class="text-xl">{{ d.type === 'qcm' ? 'QCM' : 'Doc' }}</span>
        <span class="flex-1">
          <span class="block text-sm font-medium text-gray-800">{{ d.title }}</span>
          <span class="block text-xs text-gray-400">{{ matiereName(d.matiereId) }}</span>
        </span>
        <span class="rounded-full bg-bleu-50 px-2.5 py-1 text-xs font-bold text-bleu-700">
          {{ myPerf(d.id) }}
        </span>
      </div>
    </div>
    <p v-else class="mt-3 text-sm text-gray-400">Aucune copie rendue pour l'instant.</p>
  </section>
</template>
