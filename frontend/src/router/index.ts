import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore, ROLES } from '@/stores/auth'

// Chargement paresseux (lazy) : essentiel en environnement frugal.
const routes = [
  {
    path: '/',
    component: () => import('@/layouts/MainLayout.vue'),
    children: [
      // --- COMMUN (tous rôles authentifiés) ---
      {
        path: 'securite',
        name: 'security',
        component: () => import('@/views/SecurityView.vue'),
      },
      // --- ÉTUDIANT ---
      {
        path: 'etudiant',
        meta: { role: ROLES.STUDENT },
        children: [
          {
            path: '',
            name: 'student-dashboard',
            component: () => import('@/views/student/DashboardView.vue'),
          },
          {
            path: 'entrainement',
            name: 'student-training',
            component: () => import('@/views/student/TrainingView.vue'),
          },
          {
            path: 'devoirs/:id',
            name: 'student-devoir',
            component: () => import('@/views/student/DevoirView.vue'),
            props: true,
          },
        ],
      },
      // --- ENSEIGNANT ---
      {
        path: 'enseignant',
        meta: { role: ROLES.TEACHER },
        children: [
          {
            path: 'contexte',
            name: 'teacher-context',
            component: () => import('@/views/teacher/ContextSelectView.vue'),
          },
          {
            path: '',
            name: 'teacher-dashboard',
            component: () => import('@/views/teacher/DashboardView.vue'),
            meta: { needsContext: true },
          },
          {
            path: 'cours',
            name: 'teacher-courses',
            component: () => import('@/views/CourseManagementView.vue'),
            meta: { needsContext: true },
          },
          {
            path: 'performances',
            name: 'teacher-analytics',
            component: () => import('@/views/teacher/AnalyticsView.vue'),
            meta: { needsContext: true },
          },
          {
            path: 'presence',
            name: 'teacher-presence',
            component: () => import('@/views/teacher/PresenceView.vue'),
            meta: { needsContext: true },
          },
        ],
      },
      // --- SUPER ADMINISTRATEUR ---
      {
        path: 'super',
        meta: { role: ROLES.SUPERADMIN },
        children: [
          {
            path: '',
            name: 'super-admins',
            component: () => import('@/views/admin/SuperAdminView.vue'),
          },
        ],
      },
      // --- ADMINISTRATEUR ---
      {
        path: 'admin',
        meta: { role: ROLES.ADMIN },
        children: [
          {
            path: '',
            name: 'admin-dashboard',
            component: () => import('@/views/AnalyticsDashboard.vue'),
          },
          {
            path: 'etablissement',
            name: 'admin-users',
            component: () => import('@/views/admin/UserManagementView.vue'),
          },
          {
            path: 'etablissement/salle/:id',
            name: 'admin-salle',
            component: () => import('@/views/admin/SalleDetailView.vue'),
          },
          {
            path: 'enseignants',
            name: 'admin-teachers',
            component: () => import('@/views/admin/TeachersView.vue'),
          },
          {
            path: 'rapports',
            name: 'admin-reports',
            component: () => import('@/views/admin/ReportsView.vue'),
          },
        ],
      },
    ],
  },
  { path: '/connexion', name: 'login', component: () => import('@/views/LoginView.vue') },
  { path: '/:pathMatch(.*)*', redirect: { name: 'login' } },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})

// Gardes de navigation : authentification, rôle, et contexte enseignant.
router.beforeEach((to, from, next) => {
  const auth = useAuthStore()

  // 1) Authentification requise partout sauf login.
  if (!auth.isAuthenticated && to.name !== 'login') {
    next({ name: 'login' })
    return
  }

  // 2) Vérification du rôle (héritée des routes parentes).
  const requiredRole = to.matched.map((r) => r.meta.role).find(Boolean) as string | undefined
  if (requiredRole && auth.user.role !== requiredRole) {
    next({ name: 'login' })
    return
  }

  // 3) L'enseignant doit avoir choisi sa salle et sa matière avant de travailler.
  if (to.meta.needsContext && auth.isTeacher && !auth.hasContext) {
    next({ name: 'teacher-context' })
    return
  }

  next()
})

export default router
