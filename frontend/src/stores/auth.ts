// stores/auth.ts — Session et AUTHENTIFICATION.
//
//   • ADMIN       : mot de passe « admin ».
//   • ÉTUDIANT /
//     ENSEIGNANT  : identifiant = MATRICULE attribué par l'admin dans la base.
//                   1re connexion : création de son propre mot de passe (formulaire),
//                   sauvegardé en base pour les connexions futures.
//
// La vérification s'appuie sur stores/school.ts (la « base de données »).
// Session persistée en localStorage pour survivre au rechargement de page.

import { defineStore } from 'pinia'
import { load, save } from '@/services/persist'
import { useSchoolStore, type Student, type Teacher, type Admin, type SuperAccount } from '@/stores/school'

export const ROLES = {
  STUDENT: 'student',
  TEACHER: 'teacher',
  ADMIN: 'admin',
  SUPERADMIN: 'superadmin',
} as const

const KEY = 'eduia.session.v4'

interface SessionState {
  user: {
    id: string | null
    name: string
    matricule: string | null
    role: string | null
    salleId: string | null // salle de l'étudiant — null pour prof/admin
  }
  context: { salleId: string | null; matiereId: string | null } // contexte de cours du prof
  isAuthenticated: boolean
}

const empty = (): SessionState => ({
  user: { id: null, name: '', matricule: null, role: null, salleId: null },
  context: { salleId: null, matiereId: null },
  isAuthenticated: false,
})

export type AccountKind = 'student' | 'teacher' | 'admin' | 'superadmin'

export type LookupResult =
  | { status: 'not-found' }
  | { status: 'needs-password-creation'; kind: AccountKind; account: Student | Teacher | Admin }
  // Admin/super admin inclus : mot de passe existe TOUJOURS (défaut octroyé au départ).
  | { status: 'needs-password'; kind: AccountKind; account: Student | Teacher | Admin | SuperAccount }
  // Réinitialisation en cours : l'utilisateur doit saisir le CODE fourni par l'admin.
  | { status: 'needs-reset-code'; kind: AccountKind; account: Student | Teacher | Admin }

export const useAuthStore = defineStore('auth', {
  state: (): SessionState => load<SessionState>(KEY, empty()),

  getters: {
    role: (s) => s.user.role,
    isStudent: (s) => s.user.role === ROLES.STUDENT,
    isTeacher: (s) => s.user.role === ROLES.TEACHER,
    isAdmin: (s) => s.user.role === ROLES.ADMIN,
    isSuperAdmin: (s) => s.user.role === ROLES.SUPERADMIN,
    hasContext: (s) => !!(s.context.salleId && s.context.matiereId),
    initials: (s) => s.user.name
        .split(' ')
        .map((p) => p[0])
        .slice(0, 2)
        .join('')
        .toUpperCase(),
  },

  actions: {
    persist() {
      save(KEY, this.$state)
    },

    /* Étape 1 : recherche du matricule dans la base.
       Connexion UNIFIÉE : un seul champ matricule pour étudiant, enseignant,
       administrateur ET super admin (matricule réservé « SUPERADMIN »). */
    lookupMatricule(matricule: string): LookupResult {
      const school = useSchoolStore()
      const found = school.findByMatricule(matricule)
      if (!found) return { status: 'not-found' }
      // ADMIN / SUPER ADMIN : mot de passe toujours défini (défaut) → jamais de création.
      if (found.kind === 'admin' || found.kind === 'superadmin')
        return { status: 'needs-password', kind: found.kind, account: found.account }
      const acc = found.account as Student | Teacher
      if (acc.resetCode !== null)
        return { status: 'needs-reset-code', kind: found.kind, account: acc }
      return acc.password === null
        ? { status: 'needs-password-creation', kind: found.kind, account: acc }
        : { status: 'needs-password', kind: found.kind, account: acc }
    },

    /* Validation du code de réinitialisation (avant création du nouveau mot de passe). */
    validateResetCode(kind: 'student' | 'teacher', accountId: string, code: string): string | null {
      return useSchoolStore().validateResetCode(kind, accountId, code)
    },

    /* Étape 2a : création du mot de passe (1re connexion OU après réinitialisation). */
    async registerPassword(
      kind: 'student' | 'teacher',
      accountId: string,
      password: string,
      confirm: string,
    ): Promise<string | null> {
      if (password.length < 4) return 'Le mot de passe doit contenir au moins 4 caractères.'
      if (password !== confirm) return 'Les deux mots de passe ne correspondent pas.'
      const school = useSchoolStore()
      if (!(await school.setPassword(kind, accountId, password))) return 'Compte introuvable.'
      return this.loginWithPassword(kind, accountId, password)
    },

    /* Étape 2b : connexion avec mot de passe existant (vérification du hachage). */
    async loginWithPassword(
      kind: AccountKind,
      accountId: string,
      password: string,
    ): Promise<string | null> {
      const school = useSchoolStore()

      if (kind === 'superadmin') return this.loginSuper(password)

      if (kind === 'admin') {
        const admin = school.adminById(accountId)
        if (!admin) return 'Compte introuvable.'
        if (!(await school.verifyAdminPassword(accountId, password)))
          return 'Mot de passe incorrect.'
        this.user = {
          id: admin.id,
          name: admin.name,
          matricule: admin.matricule,
          role: ROLES.ADMIN,
          salleId: null,
        }
        this.context = { salleId: null, matiereId: null }
        this.isAuthenticated = true
        this.persist()
        return null
      }

      const account =
        kind === 'student' ? school.studentById(accountId) : school.teacherById(accountId)
      if (!account) return 'Compte introuvable.'
      if (!(await school.checkPassword(kind, accountId, password)))
        return 'Mot de passe incorrect.'

      this.user = {
        id: account.id,
        name: account.name,
        matricule: account.matricule,
        role: kind === 'student' ? ROLES.STUDENT : ROLES.TEACHER,
        salleId: kind === 'student' ? (account as Student).salleId : null,
      }
      this.context = { salleId: null, matiereId: null }
      this.isAuthenticated = true
      this.persist()
      return null
    },

    /* Connexion SUPER ADMIN (mot de passe par défaut « superadmin », modifiable). */
    async loginSuper(password: string): Promise<string | null> {
      const school = useSchoolStore()
      if (!(await school.verifySuperPassword(password)))
        return 'Mot de passe super administrateur incorrect.'
      this.user = {
        id: null,
        name: 'Super Administrateur',
        matricule: null,
        role: ROLES.SUPERADMIN,
        salleId: null,
      }
      this.context = { salleId: null, matiereId: null }
      this.isAuthenticated = true
      this.persist()
      return null
    },

    /* Contexte de cours de l'enseignant. */
    setContext(salleId: string, matiereId: string) {
      this.context = { salleId, matiereId }
      this.persist()
    },
    clearContext() {
      this.context = { salleId: null, matiereId: null }
      this.persist()
    },

    logout() {
      this.$patch(empty())
      this.persist()
    },
  },
})
