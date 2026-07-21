<script setup lang="ts">
// SecurityView.vue — « Sécurité » (TOUS LES RÔLES).
//   • ADMIN : change le mot de passe administrateur (défaut « admin » tant que non modifié,
//     avec avertissement visible). Sauvegardé HACHÉ en base.
//   • ENSEIGNANT / ÉTUDIANT : changement volontaire de son mot de passe
//     (mot de passe actuel + nouveau + confirmation).
// Rappel : tous les mots de passe sont stockés hachés (SHA-256 + sel), jamais en clair.
import { computed, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useSchoolStore } from '@/stores/school'

const auth = useAuthStore()
const school = useSchoolStore()

const current = ref('')
const next = ref('')
const confirmNext = ref('')
const error = ref('')
const success = ref('')
const isLoading = ref(false)

const isDefaultAdmin = computed(
  () =>
    (auth.isAdmin && auth.user.id !== null && school.adminById(auth.user.id)?.password === null) ||
    (auth.isSuperAdmin && school.superPassword === null),
)
const canSubmit = computed(
  () => current.value.length > 0 && next.value.length >= 4 && confirmNext.value.length >= 4,
)

async function submit() {
  error.value = ''
  success.value = ''
  if (next.value !== confirmNext.value) {
    error.value = 'Les deux nouveaux mots de passe ne correspondent pas.'
    return
  }
  if (next.value === current.value) {
    error.value = "Le nouveau mot de passe doit être différent de l'actuel."
    return
  }
  isLoading.value = true

  let err: string | null
  if (auth.isSuperAdmin) {
    err = await school.changeSuperPassword(current.value, next.value)
  } else if (auth.isAdmin) {
    err = await school.changeAdminPasswordFor(auth.user.id!, current.value, next.value)
  } else {
    const kind = auth.isTeacher ? 'teacher' : 'student'
    err = await school.changeOwnPassword(kind, auth.user.id!, current.value, next.value)
  }

  isLoading.value = false
  if (err) {
    error.value = err
    return
  }
  success.value = 'Mot de passe modifié — il sera exigé dès ta prochaine connexion.'
  current.value = ''
  next.value = ''
  confirmNext.value = ''
}
</script>

<template>
  <section class="mx-auto max-w-lg">
    <h1 class="text-2xl font-bold text-gray-800">Sécurité</h1>
    <p class="mt-1 text-gray-600">
      {{
        auth.isSuperAdmin
          ? 'Gestion du mot de passe super administrateur.'
          : auth.isAdmin
            ? 'Gestion de ton mot de passe administrateur.'
            : 'Changement de ton mot de passe personnel.'
      }}
    </p>

    <!-- Avertissement : mot de passe admin par défaut -->
    <div
      v-if="isDefaultAdmin"
      class="mt-4 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
    >
      <span class="text-lg"></span>
      <p> Tu utilises encore le mot de passe <strong>par défaut</strong>
        ({{ auth.isSuperAdmin ? '« superadmin »' : '« admin »' }}). Change-le dès
        maintenant, surtout avant tout déploiement.
      </p>
    </div>

    <div class="mt-5 rounded-lg border border-gray-200 bg-white p-5">
      <div class="space-y-3">
        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">Mot de passe actuel</label>
          <input
            v-model="current"
            type="password"
            :placeholder="isDefaultAdmin ? (auth.isSuperAdmin ? 'superadmin (par défaut)' : 'admin (par défaut)') : '••••••'"
            class="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-bleu-500"
          />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700">Nouveau mot de passe</label>
          <input
            v-model="next"
            type="password"
            placeholder="Au moins 4 caractères"
            class="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-bleu-500"
          />
        </div>
        <div>
          <label class="mb-1 block text-sm font-medium text-gray-700"> Confirmer le nouveau mot de passe
          </label>
          <input
            v-model="confirmNext"
            type="password"
            placeholder="Retape le nouveau mot de passe"
            class="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-bleu-500"
            @keydown.enter="canSubmit && submit()"
          />
        </div>

        <button
          class="w-full rounded-lg bg-bleu-600 py-3 text-sm font-semibold text-white transition hover:bg-bleu-700 disabled:cursor-not-allowed disabled:opacity-40"
          :disabled="!canSubmit || isLoading"
          @click="submit"
        >
          {{ isLoading ? 'Modification…' : 'Changer le mot de passe' }}
        </button>

        <p v-if="error" class="rounded-lg bg-red-50 p-3 text-center text-xs text-red-600">
          {{ error }}
        </p>
        <p v-if="success" class="rounded-lg bg-bleu-50 p-3 text-center text-xs text-bleu-700">
          {{ success }}
        </p>
      </div>
    </div>

    <p v-if="!auth.isAdmin" class="mt-4 text-center text-xs text-gray-400"> Mot de passe oublié ? L'administrateur peut générer un code de réinitialisation
      depuis ta salle.
    </p>
    <p class="mt-2 text-center text-xs text-gray-400"> Les mots de passe sont stockés hachés (SHA-256 + sel), jamais en clair.
    </p>
  </section>
</template>
