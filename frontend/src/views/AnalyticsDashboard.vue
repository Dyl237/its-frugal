<script setup lang="ts">
// AnalyticsDashboard.vue — « Vue globale » (ADMINISTRATEUR).
// Contrairement à la version d'origine (données factices), toutes les statistiques
// sont désormais CALCULÉES en direct depuis les stores : établissement + devoirs.
import { computed } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useSchoolStore } from '@/stores/school'
import { useDevoirsStore } from '@/stores/devoirs'
import StatCard from '@/views/StatCard.vue'

const auth = useAuthStore()
const school = useSchoolStore()
const devoirs = useDevoirsStore()

/* Périmètre : uniquement le DÉPARTEMENT de l'admin connecté. */
const me = computed(() => (auth.user.id ? school.adminById(auth.user.id) : undefined))
const mySalles = computed(() => (auth.user.id ? school.sallesOfAdmin(auth.user.id) : []))
const mySalleIds = computed(() => mySalles.value.map((x) => x.id))
const myDevoirs = computed(() => devoirs.devoirs.filter((d) => mySalleIds.value.includes(d.salleId)))
const myStudents = computed(() => (auth.user.id ? school.studentsOfAdmin(auth.user.id) : []))
const myTeachers = computed(() => (auth.user.id ? school.teachersOfAdmin(auth.user.id) : []))

function perfOf(s: { score?: number; total?: number }): number | null {
  return typeof s.total === 'number' && s.total > 0 ? (s.score! / s.total) * 100 : null
}

const totalDevoirs = computed(() => myDevoirs.value.length)
const mySubs = computed(() => myDevoirs.value.flatMap((d) => devoirs.submissionsOfDevoir(d.id)))
const totalSubs = computed(() => mySubs.value.length)

const tauxRendu = computed(() => {
  const attendu = myDevoirs.value.reduce(
    (n, d) => n + school.studentsOfSalle(d.salleId).length,
    0,
  )
  if (!attendu) return '—'
  return Math.round((totalSubs.value / attendu) * 100) + '%'
})

const moyenneGlobale = computed(() => {
  const vals = mySubs.value.map(perfOf).filter((x): x is number => x !== null)
  if (!vals.length) return '—'
  return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) + '%'
})

/* Ligne de suivi par salle du département : effectif, devoirs, copies, moyenne QCM. */
const rows = computed(() => mySalles.value.map((salle) => {
    const ds = myDevoirs.value.filter((d) => d.salleId === salle.id)
    const subs = ds.flatMap((d) => devoirs.submissionsOfDevoir(d.id))
    const vals = subs.map(perfOf).filter((x): x is number => x !== null)
    const moyenne = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null
    const attendu = ds.length * school.studentsOfSalle(salle.id).length
    return {
      salle,
      effectif: school.studentsOfSalle(salle.id).length,
      nbDevoirs: ds.length,
      nbCopies: subs.length,
      taux: attendu ? Math.round((subs.length / attendu) * 100) : null,
      moyenne,
    }
  }),
)

function badge(m: number | null) {
  if (m === null) return 'bg-gray-100 text-gray-400'
  if (m >= 70) return 'bg-forest-50 text-forest-700'
  if (m >= 40) return 'bg-amber-50 text-amber-700'
  return 'bg-red-50 text-red-600'
}
</script>

<template>
  <section>
    <h1 class="text-2xl font-bold text-gray-800">Vue globale — {{ me?.department }}</h1>
    <p class="mt-1 text-gray-600">État de ton département en temps réel.</p>

    <!-- Rappel de sécurité : mot de passe admin encore par défaut -->
    <RouterLink
      v-if="me && me.password === null"
      :to="{ name: 'security' }"
      class="mt-4 flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 transition hover:border-amber-400"
    >
      <span class="text-lg"></span>
      <span> Le mot de passe administrateur est encore celui <strong>par défaut</strong> —
        clique ici pour le changer dans « Sécurité ».
      </span>
    </RouterLink>

    <div class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard label="Étudiants inscrits" :value="myStudents.length" hint="mon département" />
      <StatCard
        label="Enseignants / salles"
        :value="`${myTeachers.length} / ${mySalles.length}`"
        hint="mon département"
      />
      <StatCard label="Devoirs publiés" :value="totalDevoirs" :hint="`${totalSubs} copie(s) reçue(s)`" />
      <StatCard label="Taux de rendu" :value="tauxRendu" :hint="`moyenne QCM ${moyenneGlobale}`" />
    </div>

    <h2 class="mt-8 text-lg font-semibold text-gray-800">Suivi par salle</h2>
    <div class="mt-3 overflow-hidden rounded-lg border border-gray-200 bg-white">
      <table class="w-full text-sm">
        <thead class="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-400">
          <tr>
            <th class="px-4 py-3">Salle</th>
            <th class="px-4 py-3">Effectif</th>
            <th class="px-4 py-3">Devoirs</th>
            <th class="px-4 py-3">Copies</th>
            <th class="px-4 py-3">Taux de rendu</th>
            <th class="px-4 py-3">Moyenne</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100">
          <tr v-for="r in rows" :key="r.salle.id" class="hover:bg-gray-50">
            <td class="px-4 py-3 font-medium text-gray-800">{{ r.salle.name }}</td>
            <td class="px-4 py-3 text-gray-600">{{ r.effectif }}</td>
            <td class="px-4 py-3 text-gray-600">{{ r.nbDevoirs }}</td>
            <td class="px-4 py-3 text-gray-600">{{ r.nbCopies }}</td>
            <td class="px-4 py-3 text-gray-600">{{ r.taux === null ? '—' : r.taux + '%' }}</td>
            <td class="px-4 py-3">
              <span class="rounded-full px-2.5 py-0.5 text-xs font-bold" :class="badge(r.moyenne)">
                {{ r.moyenne === null ? '—' : r.moyenne + '%' }}
              </span>
            </td>
          </tr>
          <tr v-if="!rows.length">
            <td colspan="6" class="px-4 py-6 text-center text-sm text-gray-400"> Aucune salle dans ton département — commence par l'espace « Département ».
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
