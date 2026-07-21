<script setup lang="ts">
// TeachersView.vue — « Enseignants » (ADMINISTRATEUR).
// Base de données des enseignants intervenant dans le DÉPARTEMENT de l'admin :
//   • identité (matricule + nom, ÉDITABLES),
//   • les MATIÈRES qu'ils dispensent, salle par salle (attributions retirables),
//   • état du compte + réinitialisation par code temporaire.
import { computed, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useSchoolStore } from '@/stores/school'
import CollapsiblePanel from '@/components/CollapsiblePanel.vue'

const auth = useAuthStore()
const school = useSchoolStore()

const mySalleIds = computed(() => auth.user.id ? school.sallesOfAdmin(auth.user.id).map((s) => s.id) : [],
)

/* Enseignants du département + leurs attributions locales. */
const rows = computed(() =>
  (auth.user.id ? school.teachersOfAdmin(auth.user.id) : []).map((t) => ({
    teacher: t,
    assignments: school.assignments
      .filter((a) => a.teacherId === t.id && mySalleIds.value.includes(a.salleId))
      .map((a) => ({
        id: a.id,
        salle: school.salleById(a.salleId)?.name ?? '?',
        matiere: school.matiereById(a.matiereId)?.name ?? '?',
      })),
  })),
)

/* ── Réinitialisation par code (identique aux salles) ── */
const lastCode = ref<{ name: string; code: string; expiresAt: number } | null>(null)

function resetPwd(id: string, name: string) {
  if (
    !confirm(
      `Réinitialiser le mot de passe de ${name} ?\nSon mot de passe actuel sera invalidé et un code (24 h) sera généré.`,
    )
  )
    return
  const rc = school.generateResetCode('teacher', id)
  if (rc) lastCode.value = { name, code: rc.code, expiresAt: rc.expiresAt }
}

function fmtExp(ts: number) {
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
    <h1 class="text-2xl font-bold text-gray-800">Base des enseignants</h1>
    <p class="mt-1 text-gray-600"> Les enseignants de ton département, avec les matières qu'ils dispensent dans chaque
      salle. (Les attributions se créent depuis l'intérieur des salles.)
    </p>

    <!-- Dernier code de réinitialisation -->
    <div
      v-if="lastCode"
      class="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4"
    >
      <span class="text-xl"></span>
      <div class="flex-1 text-sm text-amber-900"> Code de réinitialisation pour <strong>{{ lastCode.name }}</strong> — à lui communiquer
        (valable jusqu'au {{ fmtExp(lastCode.expiresAt) }}, usage unique) :
      </div>
      <span
        class="rounded-lg border border-amber-300 bg-white px-4 py-2 font-mono text-lg font-bold tracking-[0.3em] text-amber-800"
        >{{ lastCode.code }}</span
      >
      <button class="text-xs text-amber-600 hover:underline" @click="lastCode = null">fermer</button>
    </div>

    <CollapsiblePanel class="mt-5" title="Enseignants du département" :hint="`${rows.length}`">
      <div class="overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-400">
          <tr>
            <th class="px-4 py-3">Matricule</th>
            <th class="px-4 py-3">Nom</th>
            <th class="px-4 py-3">Matières dispensées (salle · matière)</th>
            <th class="px-4 py-3">Compte</th>
            <th class="px-4 py-3"></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100">
          <tr v-for="r in rows" :key="r.teacher.id" class="align-top hover:bg-gray-50">
            <td class="px-4 py-3 font-mono text-xs text-gray-500">{{ r.teacher.matricule }}</td>
            <td class="px-4 py-3 font-medium text-gray-800">{{ r.teacher.name }}</td>

            <!-- Attributions -->
            <td class="px-4 py-3">
              <div class="flex flex-wrap gap-1.5">
                <span
                  v-for="a in r.assignments"
                  :key="a.id"
                  class="inline-flex items-center gap-1.5 rounded-full border border-bleu-100 bg-bleu-50 px-2.5 py-1 text-xs text-bleu-800"
                >
                  {{ a.salle }} · <strong>{{ a.matiere }}</strong>
                  <button
                    class="text-bleu-400 transition hover:text-red-500"
                    title="Retirer cette attribution"
                    @click="school.removeAssignment(a.id)"
                  >
                    
                  </button>
                </span>
                <span v-if="!r.assignments.length" class="text-xs text-gray-400"> aucune attribution dans ton département
                </span>
              </div>
            </td>

            <td class="px-4 py-3">
              <span
                class="rounded-full px-2 py-0.5 text-[11px] font-medium"
                :class="
                  r.teacher.password
                    ? 'bg-forest-50 text-forest-700'
                    : r.teacher.resetCode
                      ? 'bg-amber-50 text-amber-700'
                      : 'bg-gray-100 text-gray-400'
                "
              >
                {{ r.teacher.password ? 'activé' : r.teacher.resetCode ? 'code actif' : 'en attente' }}
              </span>
            </td>

            <td class="px-4 py-3 text-right text-xs whitespace-nowrap">
              <button
                v-if="r.teacher.password || r.teacher.resetCode"
                class="text-amber-600 hover:underline"
                @click="resetPwd(r.teacher.id, r.teacher.name)"
              >
                {{ r.teacher.resetCode ? 'nouveau code' : 'réinit. mdp' }}
              </button>
            </td>
          </tr>
          <tr v-if="!rows.length">
            <td colspan="5" class="px-4 py-6 text-center text-sm text-gray-400"> Aucun enseignant dans ton département — ajoute-les depuis l'intérieur d'une salle
              (section « Enseignants & attributions »).
            </td>
          </tr>
        </tbody>
      </table>
      </div>
    </CollapsiblePanel>
  </section>
</template>
