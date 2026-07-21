<script setup lang="ts">
// LoginView.vue — AUTHENTIFICATION UNIFIÉE (un seul champ « matricule » pour tous les rôles).
//   • Étudiant / Enseignant / Administrateur / Super Admin : IDENTIFIANT = MATRICULE.
//       - le super admin a le matricule RÉSERVÉ « SUPERADMIN » (voir school.ts) ;
//       - 1re connexion (étudiant/enseignant) : matricule reconnu mais sans mot de passe →
//         formulaire de CRÉATION du mot de passe (sauvegardé en base) ;
//       - admin/super admin : mot de passe par défaut existe toujours (« admin » /
//         « superadmin »), jamais de création — juste connexion, puis personnalisable
//         dans « Sécurité ».
//     Le rôle est détecté AUTOMATIQUEMENT depuis le matricule saisi.
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import type { AccountKind } from '@/stores/auth'
import type { Student, Teacher, Admin, SuperAccount } from '@/stores/school'

const auth = useAuthStore()
const router = useRouter()

// Connexion UNIFIÉE : un seul champ matricule pour tous les rôles
// (étudiant, enseignant, administrateur, super admin) — le rôle est détecté automatiquement.
// Étapes : matricule → mot de passe | création | code de réinitialisation.
const step = ref<'matricule' | 'password' | 'create' | 'reset-code'>('matricule')

const matricule = ref('')
const password = ref('')
const confirm = ref('')
const resetCode = ref('')
const error = ref('')
const isLoading = ref(false)

const account = ref<Student | Teacher | Admin | SuperAccount | null>(null)
const accountKind = ref<AccountKind>('student')

const kindLabel = computed(() => accountKind.value === 'student'
    ? 'Étudiant'
    : accountKind.value === 'teacher'
      ? 'Enseignant'
      : accountKind.value === 'admin'
        ? 'Administrateur'
        : 'Super Administrateur',
)
// Le compte utilise-t-il encore son mot de passe PAR DÉFAUT (admin / superadmin) ?
const adminDefaultPwd = computed(
  () =>
    (accountKind.value === 'admin' || accountKind.value === 'superadmin') &&
    account.value?.password === null,
)

function resetFlow() {
  step.value = 'matricule'
  password.value = ''
  confirm.value = ''
  resetCode.value = ''
  error.value = ''
  account.value = null
}

/* Étape 1 : vérifier le matricule dans la base. */
function checkMatricule() {
  error.value = ''
  const res = auth.lookupMatricule(matricule.value)
  if (res.status === 'not-found') {
    error.value =
      "Matricule inconnu. Il doit d'abord être enregistré par votre chef de département."
    return
  }
  account.value = res.account
  accountKind.value = res.kind
  step.value =
    res.status === 'needs-reset-code'
      ? 'reset-code'
      : res.status === 'needs-password-creation'
        ? 'create'
        : 'password'
}

/* Validation du code de réinitialisation fourni par l'administrateur. */
function submitResetCode() {
  if (!account.value || accountKind.value === 'admin' || accountKind.value === 'superadmin') return
  error.value = ''
  const err = auth.validateResetCode(accountKind.value, account.value.id, resetCode.value)
  if (err) {
    error.value = err
    return
  }
  step.value = 'create' // code valide → création du nouveau mot de passe
}

/* Étape 2 : connexion ou création du mot de passe. */
async function submitUser() {
  if (!account.value) return
  isLoading.value = true
  error.value = ''
  const err =
    step.value === 'create' && accountKind.value !== 'admin' && accountKind.value !== 'superadmin'
      ? await auth.registerPassword(accountKind.value, account.value.id, password.value, confirm.value)
      : await auth.loginWithPassword(accountKind.value, account.value.id, password.value)
  isLoading.value = false
  if (err) {
    error.value = err
    return
  }
  router.push({
    name:
      accountKind.value === 'teacher'
        ? 'teacher-context'
        : accountKind.value === 'admin'
          ? 'admin-dashboard'
          : accountKind.value === 'superadmin'
            ? 'super-admins'
            : 'student-dashboard',
  })
}
</script>

<template>
  <div
    class="flex min-h-screen items-center justify-center bg-linear-to-br from-bleu-600 to-bleu-800 px-4"
  >
    <div class="w-full max-w-md rounded-lg bg-white p-8 shadow-lg">
      <!-- Marque -->
      <div class="mb-8 text-center">
        <div class="mb-3 flex justify-center">
          <div
            class="flex h-12 w-12 items-center justify-center rounded-lg bg-bleu-700 text-lg font-bold text-white"
          > ITS
          </div>
        </div>
        <h1 class="text-xl font-bold text-gray-800"> ITS <span class="text-bleu-600">Frugal</span>
        </h1>
        <p class="mt-1 text-sm text-gray-500">Système Tutoriel Intelligent</p>
      </div>

      <!-- ══ CONNEXION PAR MATRICULE (unique — tous rôles) ══ -->
        <!-- Étape 1 : matricule -->
        <div v-if="step === 'matricule'" class="space-y-3">
          <div>
            <label class="mb-1 block text-sm font-medium text-gray-700">Mon matricule</label>
            <input
              v-model="matricule"
              data-allow-paste
              type="text"
              placeholder="Entrer votre matricule"
              class="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm uppercase outline-none focus:border-bleu-500"
              @keydown.enter="checkMatricule"
            />
          </div>
          <button
            class="w-full rounded-lg bg-bleu-600 py-3 text-sm font-semibold text-white transition hover:bg-bleu-700 disabled:cursor-not-allowed disabled:opacity-40"
            :disabled="!matricule.trim()"
            @click="checkMatricule"
          > Continuer →
          </button>
        </div>

        <!-- Étape 2 : compte reconnu -->
        <div v-else class="space-y-3">
          <div class="flex items-center gap-3 rounded-lg border border-bleu-100 bg-bleu-50 p-3">
            <span
              class="flex h-9 w-9 items-center justify-center rounded-full bg-bleu-600 text-xs font-bold text-white"
            >
              {{ account?.name.split(' ').map((p) => p[0]).slice(0, 2).join('') }}
            </span>
            <div class="flex-1 leading-tight">
              <p class="text-sm font-medium text-gray-800">{{ account?.name }}</p>
              <p class="text-xs text-gray-500">{{ account?.matricule }} · {{ kindLabel }}</p>
            </div>
            <button class="text-xs text-gray-400 hover:text-bleu-600" @click="resetFlow"> changer
            </button>
          </div>

          <!-- Code de réinitialisation (fourni par l'administrateur) -->
          <template v-if="step === 'reset-code'">
            <p class="rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-800">
               <strong>Réinitialisation en cours :</strong> l'administrateur a réinitialisé
              ton mot de passe. Saisis le <strong>code</strong> qu'il t'a communiqué
              (valable 24 h) pour en créer un nouveau.
            </p>
            <div>
              <label class="mb-1 block text-sm font-medium text-gray-700">Code de réinitialisation</label>
              <input
                v-model="resetCode"
                data-allow-paste
                type="text"
                maxlength="6"
                placeholder="Ex. K7R2MP"
                class="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-center font-mono text-lg uppercase tracking-[0.3em] outline-none focus:border-bleu-500"
                @keydown.enter="submitResetCode"
              />
            </div>
            <button
              class="w-full rounded-lg bg-bleu-600 py-3 text-sm font-semibold text-white transition hover:bg-bleu-700 disabled:cursor-not-allowed disabled:opacity-40"
              :disabled="resetCode.trim().length < 6"
              @click="submitResetCode"
            > Valider le code →
            </button>
          </template>

          <!-- Création du mot de passe (1re connexion ou après code validé) -->
          <template v-else-if="step === 'create'">
            <p class="rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-800">
               <strong>Première connexion :</strong> crée ton mot de passe personnel.
              Il sera enregistré et te servira pour toutes tes prochaines connexions.
            </p>
            <div>
              <label class="mb-1 block text-sm font-medium text-gray-700">Nouveau mot de passe</label>
              <input
                v-model="password"
                type="password"
                placeholder="Au moins 4 caractères"
                class="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-bleu-500"
              />
            </div>
            <div>
              <label class="mb-1 block text-sm font-medium text-gray-700">Confirmer le mot de passe</label>
              <input
                v-model="confirm"
                type="password"
                placeholder="Retape le même mot de passe"
                class="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-bleu-500"
                @keydown.enter="submitUser"
              />
            </div>
            <button
              class="w-full rounded-lg bg-bleu-600 py-3 text-sm font-semibold text-white transition hover:bg-bleu-700 disabled:cursor-not-allowed disabled:opacity-40"
              :disabled="isLoading || password.length < 4 || confirm.length < 4"
              @click="submitUser"
            >
              {{ isLoading ? 'Création…' : 'Créer mon mot de passe et me connecter' }}
            </button>
          </template>

          <!-- Mot de passe existant -->
          <template v-else>
            <p
              v-if="adminDefaultPwd"
              class="rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-800"
            >
              <strong>{{ kindLabel }} :</strong> ton mot de passe par défaut est
              « {{ accountKind === 'superadmin' ? 'superadmin' : 'admin' }} ». Change-le
              ensuite dans « Sécurité ».
            </p>
            <div>
              <label class="mb-1 block text-sm font-medium text-gray-700">Mon mot de passe</label>
              <input
                v-model="password"
                type="password"
                placeholder="••••••"
                class="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-bleu-500"
                @keydown.enter="submitUser"
              />
            </div>
            <button
              class="w-full rounded-lg bg-bleu-600 py-3 text-sm font-semibold text-white transition hover:bg-bleu-700 disabled:cursor-not-allowed disabled:opacity-40"
              :disabled="isLoading || !password"
              @click="submitUser"
            >
              {{ isLoading ? 'Connexion…' : 'Se connecter' }}
            </button>
            <p class="text-center text-xs text-gray-400"> Mot de passe oublié ? L'administrateur peut le réinitialiser depuis la salle.
            </p>
          </template>
        </div>

      <p v-if="error" class="mt-4 rounded-lg bg-red-50 p-3 text-center text-xs text-red-600">
        {{ error }}
      </p>
    </div>
  </div>
</template>
