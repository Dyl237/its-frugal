<script setup lang="ts">
// DashboardView.vue (Enseignant) — Vue d'ensemble du contexte courant :
// effectif de la salle, devoirs publiés (matière courante), taux de rendu.
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useSchoolStore } from '@/stores/school'
import { useDevoirsStore } from '@/stores/devoirs'
import StatCard from '@/views/StatCard.vue'
import CollapsiblePanel from '@/components/CollapsiblePanel.vue'

const auth = useAuthStore()
const school = useSchoolStore()
const devoirsStore = useDevoirsStore()
const router = useRouter()

const salle = computed(() => school.salleById(auth.context.salleId!))
const matiere = computed(() => school.matiereById(auth.context.matiereId!))
const students = computed(() => school.studentsOfSalle(auth.context.salleId!))

/* TOUS les devoirs de l'enseignant (toutes salles), CLASSÉS PAR SALLE — la salle du
   contexte courant en premier. */
const devoirs = computed(() =>
  devoirsStore.devoirs.filter((d) => d.teacherId === auth.user.id),
)
const devoirsBySalle = computed(() => {
  const groups = new Map<string, typeof devoirs.value>()
  for (const d of devoirs.value) {
    if (!groups.has(d.salleId)) groups.set(d.salleId, [])
    groups.get(d.salleId)!.push(d)
  }
  return [...groups.entries()]
    .map(([salleId, list]) => ({
      salleId,
      salleName: school.salleById(salleId)?.name ?? '?',
      devoirs: [...list].sort((a, b) => b.createdAt - a.createdAt),
    }))
    .sort((a, b) =>
      a.salleId === auth.context.salleId ? -1 : b.salleId === auth.context.salleId ? 1 : a.salleName.localeCompare(b.salleName, 'fr'),
    )
})

function rendus(devoirId: string) {
  return devoirsStore.submissionsOfDevoir(devoirId).length
}

const tauxRendu = computed(() => {
  if (!devoirs.value.length || !students.value.length) return '—'
  const total = devoirs.value.length * students.value.length
  const done = devoirs.value.reduce((n, d) => n + rendus(d.id), 0)
  return Math.round((done / total) * 100) + '%'
})

const moyenne = computed(() => {
  const subs = devoirs.value.flatMap((d) => devoirsStore.submissionsOfDevoir(d.id))
  const scored = subs
    .map((s) => (s.total ? (s.score! / s.total) * 100 : null))
    .filter((x): x is number => x !== null)
  if (!scored.length) return '—'
  return Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) + '%'
})

function fmtDate(ts: number) {
  return new Date(ts).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}
</script>

<template>
  <section>
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold text-gray-800">Tableau de bord enseignant</h1>
        <p class="mt-1 text-gray-600">
          <span class="font-medium text-bleu-700">{{ salle?.name }}</span> ·
          {{ matiere?.name }}
        </p>
      </div>
      <RouterLink
        :to="{ name: 'teacher-courses' }"
        class="rounded-lg bg-bleu-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-bleu-700"
      >
        + Nouveau cours / devoir
      </RouterLink>
    </div>

    <!-- Stats -->
    <div class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard label="Étudiants dans la salle" :value="students.length" hint="base admin" />
      <StatCard label="Devoirs publiés" :value="devoirs.length" hint="matière courante" />
      <StatCard label="Taux de rendu" :value="tauxRendu" hint="toutes copies" />
      <StatCard label="Moyenne de la classe" :value="moyenne" hint="scores QCM" />
    </div>

    <!-- Devoirs publiés -->
    <h2 class="mt-8 text-lg font-semibold text-gray-800">Devoirs publiés</h2>
    <CollapsiblePanel
      v-if="devoirs.length"
      class="mt-3"
      title="Devoirs publiés (classés par salle)"
      :hint="`${devoirs.length}`"
    >
      <div class="overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-400">
          <tr>
            <th class="px-4 py-3">ID</th>
            <th class="px-4 py-3">Devoir</th>
            <th class="px-4 py-3">Type</th>
            <th class="px-4 py-3">Publié le</th>
            <th class="px-4 py-3">Rendus</th>
            <th class="px-4 py-3"></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100">
          <template v-for="g in devoirsBySalle" :key="g.salleId">
            <tr class="bg-bleu-50/60">
              <td colspan="6" class="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-bleu-700">
                {{ g.salleName }}
                <span class="ml-1 font-normal normal-case text-bleu-500">{{ g.devoirs.length }} devoir(s)</span>
              </td>
            </tr>
            <tr v-for="d in g.devoirs" :key="d.id" class="hover:bg-gray-50">
            <td class="px-4 py-3">
              <span class="rounded bg-gray-100 px-2 py-0.5 font-mono text-xs text-gray-600">{{ d.code }}</span>
            </td>
            <td class="px-4 py-3 font-medium text-gray-800">{{ d.title }}</td>
            <td class="px-4 py-3">
              <span
                class="rounded-full px-2 py-0.5 text-xs font-medium"
                :class="d.type === 'qcm' ? 'bg-forest-50 text-forest-700' : 'bg-amber-50 text-amber-700'"
              >
                {{ d.type === 'qcm' ? 'QCM' : 'Épreuve' }}
              </span>
            </td>
            <td class="px-4 py-3 text-gray-500">{{ fmtDate(d.createdAt) }}</td>
            <td class="px-4 py-3 text-gray-700">
              {{ rendus(d.id) }}/{{ school.studentsOfSalle(d.salleId).length }}
            </td>
            <td class="px-4 py-3 text-right">
              <button
                class="text-xs font-medium text-bleu-600 hover:underline"
                @click="router.push({ name: 'teacher-analytics', query: { devoir: d.id } })"
              > Voir les copies →
              </button>
            </td>
          </tr>
          </template>
          <tr v-if="!devoirs.length">
            <td colspan="6" class="px-4 py-6 text-center text-sm text-gray-400">
              Aucun devoir publié pour l'instant.
            </td>
          </tr>
        </tbody>
      </table>
      </div>
    </CollapsiblePanel>
    <p v-else class="mt-3 rounded-lg border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-400"> Aucun devoir publié pour l'instant. Va dans « Cours & IA » pour charger un document et
      générer ton premier devoir.
    </p>
  </section>
</template>
