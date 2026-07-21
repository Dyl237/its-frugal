<script setup lang="ts">
// ContextSelectView.vue — Première étape OBLIGATOIRE de la session enseignant :
//   1) choisir la SALLE dans laquelle il fait cours,
//   2) puis la MATIÈRE qu'il y dispense.
// Les choix proposés proviennent des ATTRIBUTIONS décidées par l'administrateur.
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useSchoolStore } from '@/stores/school'

const auth = useAuthStore()
const school = useSchoolStore()
const router = useRouter()

const teacherId = computed(() => auth.user.id || '')
const salles = computed(() => school.sallesOfTeacher(teacherId.value))

const salleId = ref(auth.context.salleId || '')
const matiereId = ref(auth.context.matiereId || '')

// Matières CLASSÉES PAR SEMESTRE (puis par nom).
const matieres = computed(() =>
  salleId.value
    ? [...school.matieresOfTeacherInSalle(teacherId.value, salleId.value)].sort(
        (a, b) => a.semestre - b.semestre || a.name.localeCompare(b.name, 'fr'),
      )
    : [],
)

function selectSalle(id: string) {
  salleId.value = id
  matiereId.value = ''
}

function confirm() {
  if (!salleId.value || !matiereId.value) return
  auth.setContext(salleId.value, matiereId.value)
  router.push({ name: 'teacher-dashboard' })
}
</script>

<template>
  <section class="mx-auto max-w-2xl">
    <h1 class="text-2xl font-bold text-gray-800">Bonjour, {{ auth.user.name }} </h1>
    <p class="mt-2 text-gray-600"> Avant de commencer, choisis la salle dans laquelle tu fais cours, puis la matière que tu y
      dispenses.
    </p>

    <!-- Étape 1 : salle -->
    <div class="mt-6 rounded-lg border border-gray-200 bg-white p-5">
      <p class="text-xs font-medium uppercase tracking-wide text-gray-400">Étape 1 — Ma salle</p>
      <div v-if="salles.length" class="mt-3 grid gap-2 sm:grid-cols-2">
        <button
          v-for="s in salles"
          :key="s.id"
          class="rounded-lg border px-4 py-3 text-left text-sm font-medium transition"
          :class="
            salleId === s.id
              ? 'border-forest-500 bg-forest-50 text-forest-700'
              : 'border-gray-200 text-gray-600 hover:border-bleu-400'
          "
          @click="selectSalle(s.id)"
        >
          {{ s.name }}
          <span class="mt-1 block text-xs font-normal text-gray-400">
            {{ school.studentsOfSalle(s.id).length }} étudiant(s)
          </span>
        </button>
      </div>
      <p v-else class="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-700"> Aucune salle ne t'est attribuée pour le moment. L'administrateur doit d'abord créer ton
        attribution (salle + matière) dans l'espace « Établissement ».
      </p>
    </div>

    <!-- Étape 2 : matière -->
    <div v-if="salleId" class="mt-4 rounded-lg border border-gray-200 bg-white p-5">
      <p class="text-xs font-medium uppercase tracking-wide text-gray-400"> Étape 2 — Ma matière dans cette salle
      </p>
      <div v-if="matieres.length" class="mt-3 grid gap-2 sm:grid-cols-2">
        <button
          v-for="m in matieres"
          :key="m.id"
          class="rounded-lg border px-4 py-3 text-left text-sm font-medium transition"
          :class="
            matiereId === m.id
              ? 'border-forest-500 bg-forest-50 text-forest-700'
              : 'border-gray-200 text-gray-600 hover:border-bleu-400'
          "
          @click="matiereId = m.id"
        >
          {{ m.name }}
        </button>
      </div>
      <p v-else class="mt-3 text-sm text-gray-400">Aucune matière attribuée dans cette salle.</p>
    </div>

    <button
      class="mt-6 w-full rounded-lg bg-bleu-600 py-3 text-sm font-semibold text-white transition hover:bg-bleu-700 disabled:cursor-not-allowed disabled:opacity-40"
      :disabled="!salleId || !matiereId"
      @click="confirm"
    > Commencer le cours →
    </button>
  </section>
</template>
