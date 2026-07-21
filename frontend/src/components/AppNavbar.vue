<script setup lang="ts">
// AppNavbar.vue — Navigation adaptative selon le rôle.
// Nouveauté fusion : l'enseignant voit son CONTEXTE courant (salle · matière)
// et peut en changer d'un clic ; l'état du backend IA est affiché en continu.
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore, ROLES } from '@/stores/auth'
import { useSchoolStore } from '@/stores/school'
import ApiHealthBadge from '@/components/eduia/ApiHealthBadge.vue'
import { useTeacherWorkStore, useStudentTrainingStore } from '@/stores/workspace'

const auth = useAuthStore()
const school = useSchoolStore()
const router = useRouter()
const mobileOpen = ref(false)

const linksByRole = {
  [ROLES.STUDENT]: [
    { to: { name: 'student-dashboard' }, label: 'Tableau de bord' },
    { to: { name: 'student-training' }, label: 'Entraînement IA' },
    { to: { name: 'security' }, label: 'Sécurité' },
  ],
  [ROLES.TEACHER]: [
    { to: { name: 'teacher-dashboard' }, label: 'Tableau de bord' },
    { to: { name: 'teacher-courses' }, label: 'Cours & IA' },
    { to: { name: 'teacher-presence' }, label: 'Présence' },
    { to: { name: 'teacher-analytics' }, label: 'Performances' },
    { to: { name: 'security' }, label: 'Sécurité' },
  ],
  [ROLES.ADMIN]: [
    { to: { name: 'admin-dashboard' }, label: 'Vue globale' },
    { to: { name: 'admin-users' }, label: 'Département' },
    { to: { name: 'admin-teachers' }, label: 'Enseignants' },
    { to: { name: 'admin-reports' }, label: 'Suivi & Rapports' },
    { to: { name: 'security' }, label: 'Sécurité' },
  ],
  [ROLES.SUPERADMIN]: [
    { to: { name: 'super-admins' }, label: 'Administrateurs' },
    { to: { name: 'security' }, label: 'Sécurité' },
  ],
}

const links = computed(() => {
  const role = auth.user.role as keyof typeof linksByRole | null
  return role ? (linksByRole[role] ?? []) : []
})

const roleLabel = computed(() => {
  const roles: Record<string, string> = {
    student: 'Espace Étudiant',
    teacher: 'Espace Enseignant',
    admin: 'Administration',
    superadmin: 'Super Administration',
  }
  return auth.user.role ? (roles[auth.user.role] ?? '') : ''
})

// Contexte de l'enseignant : « Salle · Matière ».
const contextLabel = computed(() => {
  if (!auth.isTeacher || !auth.hasContext) return ''
  const s = school.salleById(auth.context.salleId!)
  const m = school.matiereById(auth.context.matiereId!)
  return s && m ? `${s.name} · ${m.name}` : ''
})

// Salle de l'étudiant.
const studentSalle = computed(() => {
  if (!auth.isStudent || !auth.user.salleId) return ''
  return school.salleById(auth.user.salleId)?.name ?? ''
})

function changeContext() {
  router.push({ name: 'teacher-context' })
}

function logout() {
  // On vide les espaces de travail IA : l'utilisateur suivant repart de zéro.
  useTeacherWorkStore().resetAll()
  useStudentTrainingStore().resetAll()
  auth.logout()
  router.push({ name: 'login' })
}
</script>

<template>
  <header class="sticky top-0 z-20 border-b border-gray-200 bg-white">
    <nav class="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
      <!-- Marque + rôle -->
      <div class="flex items-center gap-3">
        <span
          class="flex h-7 w-7 items-center justify-center rounded bg-bleu-700 text-sm font-bold text-white"
          >ITS</span
        >
        <div class="leading-tight">
          <p class="text-sm font-bold text-gray-800">ITS <span class="text-bleu-600">Frugal</span></p>
          <p class="text-[11px] text-gray-400">{{ roleLabel }}</p>
        </div>

        <!-- Contexte enseignant -->
        <button
          v-if="contextLabel"
          class="ml-2 hidden items-center gap-1.5 rounded-full border border-bleu-100 bg-bleu-50 px-3 py-1 text-xs font-medium text-bleu-700 transition hover:border-bleu-400 md:inline-flex"
          title="Changer de salle / matière"
          @click="changeContext"
        >
          {{ contextLabel }}
          <span class="text-bleu-400">↔</span>
        </button>

        <!-- Salle étudiant -->
        <span
          v-else-if="studentSalle"
          class="ml-2 hidden rounded-full border border-gray-200 bg-gray-50 px-3 py-1 text-xs font-medium text-gray-500 md:inline-flex"
        >
          {{ studentSalle }}
        </span>
      </div>

      <!-- Liens desktop -->
      <div class="hidden items-center gap-1 md:flex">
        <RouterLink
          v-for="l in links"
          :key="l.label"
          :to="l.to"
          class="rounded px-3 py-1.5 text-sm text-gray-600 transition hover:bg-gray-50 hover:text-bleu-700"
          active-class="bg-bleu-50 font-medium text-bleu-700"
        >
          {{ l.label }}
        </RouterLink>
      </div>

      <!-- Zone droite -->
      <div class="flex items-center gap-3">
        <ApiHealthBadge class="hidden sm:inline-flex" />
        <div
          class="flex h-8 w-8 items-center justify-center rounded-full bg-bleu-100 text-xs font-bold text-bleu-700"
          :title="auth.user.name"
        >
          {{ auth.initials || '?' }}
        </div>
        <button
          class="rounded border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-500 transition hover:border-red-200 hover:text-red-600"
          @click="logout"
        > Déconnexion
        </button>
        <!-- Burger mobile -->
        <button
          class="flex h-8 w-8 items-center justify-center rounded border border-gray-200 text-gray-500 md:hidden"
          @click="mobileOpen = !mobileOpen"
        > Menu
        </button>
      </div>
    </nav>

    <!-- Menu mobile -->
    <div v-if="mobileOpen" class="border-t border-gray-100 bg-white px-4 py-2 md:hidden">
      <button
        v-if="contextLabel"
        class="mb-1 w-full rounded bg-bleu-50 px-3 py-2 text-left text-sm font-medium text-bleu-700"
        @click="changeContext(); mobileOpen = false"
      >
        {{ contextLabel }} — changer
      </button>
      <RouterLink
        v-for="l in links"
        :key="l.label"
        :to="l.to"
        class="block rounded px-3 py-2 text-sm text-gray-600"
        active-class="bg-bleu-50 font-medium text-bleu-700"
        @click="mobileOpen = false"
      >
        {{ l.label }}
      </RouterLink>
    </div>
  </header>
</template>
