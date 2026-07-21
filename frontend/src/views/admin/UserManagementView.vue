<script setup lang="ts">
// UserManagementView.vue — « Établissement » (ADMINISTRATEUR), version salle-centrique.
// L'admin crée les salles ici, puis ENTRE dans une salle pour gérer sa base de données :
// étudiants (nom + matricule), matières de la salle, enseignants et leurs attributions.
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useSchoolStore } from '@/stores/school'

const auth = useAuthStore()
const school = useSchoolStore()
const router = useRouter()

const me = computed(() => (auth.user.id ? school.adminById(auth.user.id) : undefined))
const mySalles = computed(() => (auth.user.id ? school.sallesOfAdmin(auth.user.id) : []))

const newSalle = ref('')
const newNiveau = ref<number>(1)

/* Salles CLASSÉES PAR NIVEAU (1 à 5). */
const sallesByNiveau = computed(() => {
  const groups: { niveau: number; salles: typeof mySalles.value }[] = []
  for (let n = 1; n <= 5; n++) {
    const list = mySalles.value.filter((s) => s.niveau === n)
    if (list.length) groups.push({ niveau: n, salles: list })
  }
  return groups
})

function addSalle() {
  const salle = school.addSalle(auth.user.id!, newSalle.value, newNiveau.value)
  newSalle.value = ''
  // On entre directement dans la salle créée pour la remplir.
  if (salle) router.push({ name: 'admin-salle', params: { id: salle.id } })
}

function openSalle(id: string) {
  router.push({ name: 'admin-salle', params: { id } })
}

function removeSalle(id: string, name: string) {
  if (confirm(`Supprimer la salle « ${name} » et toute sa base (étudiants, matières, attributions) ?`))
    school.removeSalle(id)
}
</script>

<template>
  <section>
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold text-gray-800">Département — {{ me?.department }}</h1>
        <p class="mt-1 text-gray-600"> Crée une salle de ton département, puis entre à l'intérieur pour remplir sa base :
          étudiants, matières et enseignants.
        </p>
      </div>
    </div>

    <!-- Création de salle -->
    <div class="mt-6 rounded-lg border border-gray-200 bg-white p-4">
      <p class="mb-3 text-xs font-medium uppercase tracking-wide text-gray-400"> Créer une salle de classe
      </p>
      <div class="flex gap-2">
        <input
          v-model="newSalle"
          data-allow-paste
          placeholder="Nom de la salle (ex. GIT 3 — Salle A)"
          class="flex-1 rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-bleu-500"
          @keydown.enter="addSalle"
        />
        <select
          v-model.number="newNiveau"
          class="rounded-lg border border-gray-300 px-2 py-2.5 text-sm outline-none focus:border-bleu-500"
          title="Niveau de la classe : détermine les semestres des matières (niveau n = S2n-1 et S2n)"
        >
          <option v-for="n in 5" :key="n" :value="n">Niveau {{ n }}</option>
        </select>
        <button
          class="rounded-lg bg-bleu-600 px-5 text-sm font-semibold text-white transition hover:bg-bleu-700 disabled:opacity-40"
          :disabled="!newSalle.trim()"
          @click="addSalle"
        > Créer et remplir →
        </button>
      </div>
    </div>

    <!-- Salles existantes -->
    <h2 class="mt-8 text-lg font-semibold text-gray-800">Mes salles</h2>
    <template v-if="mySalles.length">
      <div v-for="g in sallesByNiveau" :key="g.niveau" class="mt-5">
        <h2 class="flex items-center gap-2 text-sm font-semibold text-gray-700">
          Niveau {{ g.niveau }}
          <span class="rounded-full bg-bleu-50 px-2 py-0.5 text-[11px] font-medium text-bleu-700">
            S{{ g.niveau * 2 - 1 }}–S{{ g.niveau * 2 }}
          </span>
          <span class="text-xs font-normal text-gray-400">{{ g.salles.length }} salle(s)</span>
        </h2>
        <div class="mt-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="s in g.salles"
            :key="s.id"
            class="group cursor-pointer rounded-lg border border-gray-200 bg-white p-5 transition hover:border-bleu-400"
            @click="openSalle(s.id)"
          >
            <div class="flex items-start justify-between">
              <span class="rounded-full bg-bleu-50 px-2 py-0.5 text-[11px] font-medium text-bleu-700">
                Niveau {{ s.niveau }}
              </span>
              <button
                class="text-xs text-gray-300 transition hover:text-red-500"
                @click.stop="removeSalle(s.id, s.name)"
              >
                supprimer
              </button>
            </div>
            <p class="mt-2 font-semibold text-gray-800">{{ s.name }}</p>
            <p class="mt-1 text-xs text-gray-400">
              {{ school.studentsOfSalle(s.id).length }} étudiant(s) ·
              {{ school.matieresOfSalle(s.id).length }} matière(s) ·
              {{ school.assignmentsOfSalle(s.id).length }} attribution(s)
            </p>
            <p class="mt-3 text-xs font-medium text-bleu-600 opacity-0 transition group-hover:opacity-100">
              Entrer dans la salle →
            </p>
          </div>
        </div>
      </div>
    </template>
    <p
      v-else
      class="mt-3 rounded-lg border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-400"
    > Aucune salle pour l'instant — crée la première ci-dessus.
    </p>
  </section>
</template>
