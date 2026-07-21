// stores/school.ts — Base « établissement », entièrement gérée par l'ADMINISTRATEUR.
//
// RÉORGANISATION (v2) — gestion CENTRÉE SUR LA SALLE :
//   • L'admin crée une salle, puis « entre » dedans pour remplir :
//       - les ÉTUDIANTS de la salle (nom + matricule) — un étudiant appartient à UNE seule salle ;
//       - les MATIÈRES de la salle (chaque matière appartient à une salle) ;
//       - les ENSEIGNANTS (nom + matricule, entités GLOBALES : un enseignant peut donner
//         plusieurs cours dans une ou plusieurs salles) et leurs ATTRIBUTIONS aux matières.
//   • AUTHENTIFICATION : étudiants et enseignants se connectent avec leur MATRICULE ;
//     au premier accès ils créent leur mot de passe, sauvegardé ici pour les connexions futures.
//
// Persisté en localStorage (couche remplaçable par une API serveur : mêmes interfaces).

import { defineStore } from 'pinia'
import { uid } from '@/services/persist'
import { putState, post } from '@/services/remote'
import { makePwdRecord, verifyPassword, type PwdRecord } from '@/services/crypto'

/* Code de réinitialisation temporaire (généré par l'admin, valable 24 h, usage unique). */
export interface ResetCode {
  code: string
  expiresAt: number
}
const RESET_CODE_TTL = 24 * 60 * 60 * 1000
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // sans caractères ambigus

function generateCode(): string {
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('')
}

/* Matricule RÉSERVÉ du super administrateur — permet la connexion UNIFIÉE
   (un seul champ « matricule » sur la page de connexion, qui détecte aussi
   le super admin). Ce matricule ne peut jamais être attribué à un compte. */
export const SUPER_ADMIN_MATRICULE = 'SUPERADMIN'

/* Compte virtuel du super admin, retourné par findByMatricule (pas stocké
   dans une liste : un seul super admin, son mot de passe vit dans superPassword). */
export interface SuperAccount {
  id: string
  matricule: string
  name: string
  password: PwdRecord | null
}

/* Préfixes utilisés pour la génération AUTOMATIQUE des matricules
   (chefs de département et enseignants). Modifiables par le super admin. */
export interface MatriculePrefixes {
  admin: string
  teacher: string
}

export interface Salle {
  id: string
  name: string
  adminId: string // département : chaque salle appartient au département d'UN admin
  // NIVEAU de la classe (1 à 5), choisi par le chef à la création : détermine les
  // semestres des matières de la salle (niveau n -> semestres 2n-1 et 2n).
  niveau: number
}
/* Administrateur de DÉPARTEMENT — défini par le SUPER ADMIN.
   password null = mot de passe PAR DÉFAUT « admin » encore actif (modifiable ensuite). */
export interface Admin {
  id: string
  matricule: string
  name: string
  department: string
  password: PwdRecord | null
}

export function semestersOfLevel(level: number): [number, number] {
  return [level * 2 - 1, level * 2]
}
// Une matière appartient à UNE salle.
export interface Matiere {
  id: string
  name: string
  salleId: string
  semestre: number // 1 à 10, contraint par le niveau du chef de département
}
// Enseignant : entité globale (peut intervenir dans plusieurs salles).
export interface Teacher {
  id: string
  matricule: string
  name: string
  password: PwdRecord | null // null = pas encore créé (1re connexion) — HACHÉ, jamais en clair
  resetCode: ResetCode | null
}
export interface Student {
  id: string
  matricule: string
  name: string
  salleId: string
  password: PwdRecord | null
  resetCode: ResetCode | null
}
// Attribution : un enseignant dispense UNE matière (donc dans la salle de cette matière).
export interface Assignment {
  id: string
  teacherId: string
  matiereId: string
  salleId: string // = salle de la matière (dénormalisé pour les requêtes)
}


interface SchoolState {
  salles: Salle[]
  matieres: Matiere[]
  teachers: Teacher[]
  students: Student[]
  assignments: Assignment[]
  admins: Admin[]
  // Mot de passe SUPER ADMIN ; null = défaut « superadmin » encore actif.
  superPassword: PwdRecord | null
  // Préfixes de génération automatique des matricules (chefs de département, enseignants).
  matriculePrefixes: MatriculePrefixes
}

/* Plateforme VIERGE : aucune donnée pré-remplie. Au premier démarrage, seul le
   SUPER ADMIN peut se connecter (mot de passe par défaut « superadmin ») ; il crée
   les chefs de département, qui créent salles, étudiants, matières et enseignants. */
function emptyState(): SchoolState {
  return {
    salles: [],
    matieres: [],
    teachers: [],
    students: [],
    assignments: [],
    admins: [],
    superPassword: null, // défaut « superadmin », à changer dans « Sécurité »
    matriculePrefixes: { admin: 'AD', teacher: 'ENS' },
  }
}

export const useSchoolStore = defineStore('school', {
  // État initial VIDE ; remplacé par la BASE PARTAGÉE dès la 1re synchro
  // (services/sync.ts).
  state: (): SchoolState => emptyState(),

  getters: {
    salleById: (s) => (id: string) => s.salles.find((x) => x.id === id),
    matiereById: (s) => (id: string) => s.matieres.find((x) => x.id === id),
    teacherById: (s) => (id: string) => s.teachers.find((x) => x.id === id),
    studentById: (s) => (id: string) => s.students.find((x) => x.id === id),

    /* Contenu d'une salle */
    studentsOfSalle: (s) => (salleId: string) => s.students.filter((e) => e.salleId === salleId),
    matieresOfSalle: (s) => (salleId: string) => s.matieres.filter((m) => m.salleId === salleId),
    assignmentsOfSalle: (s) => (salleId: string) => s.assignments.filter((a) => a.salleId === salleId),

    /* Authentification par matricule (insensible à la casse et aux espaces).
       Détecte automatiquement : étudiant, enseignant, administrateur OU super admin
       (connexion UNIFIÉE — un seul champ matricule pour tous les rôles). */
    findByMatricule:
      (s) =>
      (
        matricule: string,
      ): {
        kind: 'student' | 'teacher' | 'admin' | 'superadmin'
        account: Student | Teacher | Admin | SuperAccount
      } | null => {
        const m = matricule.trim().toUpperCase()
        if (m === SUPER_ADMIN_MATRICULE) {
          return {
            kind: 'superadmin',
            account: {
              id: 'superadmin',
              matricule: SUPER_ADMIN_MATRICULE,
              name: 'Super Administrateur',
              password: s.superPassword,
            },
          }
        }
        const student = s.students.find((e) => e.matricule.toUpperCase() === m)
        if (student) return { kind: 'student', account: student }
        const teacher = s.teachers.find((t) => t.matricule.toUpperCase() === m)
        if (teacher) return { kind: 'teacher', account: teacher }
        const admin = s.admins.find((a) => a.matricule.toUpperCase() === m)
        if (admin) return { kind: 'admin', account: admin }
        return null
      },

    /* Prochain matricule DISPONIBLE pour un rôle donné (préfixe + numéro sur 3 chiffres,
       incrémenté tant qu'un matricule identique existe déjà — y compris après suppressions). */
    nextMatricule(): (kind: 'admin' | 'teacher') => string {
      return (kind) => {
        const prefix = this.matriculePrefixes[kind]
        let n = (kind === 'admin' ? this.admins.length : this.teachers.length) + 1
        let candidate = `${prefix}${String(n).padStart(3, '0')}`
        while (this.findByMatricule(candidate)) {
          n++
          candidate = `${prefix}${String(n).padStart(3, '0')}`
        }
        return candidate
      }
    },

    adminById: (s) => (id: string) => s.admins.find((a) => a.id === id),

    /* Périmètre d'un DÉPARTEMENT (= d'un admin) */
    sallesOfAdmin: (s) => (adminId: string) => s.salles.filter((x) => x.adminId === adminId),

    studentsOfAdmin(): (adminId: string) => Student[] {
      return (adminId: string) => {
        const ids = this.sallesOfAdmin(adminId).map((x) => x.id)
        return this.students.filter((e) => ids.includes(e.salleId))
      }
    },

    teachersOfAdmin(): (adminId: string) => Teacher[] {
      return (adminId: string) => {
        const salleIds = this.sallesOfAdmin(adminId).map((x) => x.id)
        const tIds = [
          ...new Set(
            this.assignments.filter((a) => salleIds.includes(a.salleId)).map((a) => a.teacherId),
          ),
        ]
        return this.teachers.filter((t) => tIds.includes(t.id))
      }
    },

    /* Côté enseignant : ses salles et matières (déduites de ses attributions) */
    assignmentsOfTeacher: (s) => (teacherId: string) => s.assignments.filter((a) => a.teacherId === teacherId),

    sallesOfTeacher(): (teacherId: string) => Salle[] {
      return (teacherId: string) => {
        const ids = [...new Set(this.assignmentsOfTeacher(teacherId).map((a) => a.salleId))]
        return this.salles.filter((s) => ids.includes(s.id))
      }
    },

    matieresOfTeacherInSalle(): (teacherId: string, salleId: string) => Matiere[] {
      return (teacherId: string, salleId: string) => {
        const ids = this.assignmentsOfTeacher(teacherId)
          .filter((a) => a.salleId === salleId)
          .map((a) => a.matiereId)
        return this.matieres.filter((m) => ids.includes(m.id))
      }
    },

    teachersOfMatiere(): (matiereId: string) => Teacher[] {
      return (matiereId: string) => {
        const ids = this.assignments.filter((a) => a.matiereId === matiereId).map((a) => a.teacherId)
        return this.teachers.filter((t) => ids.includes(t.id))
      }
    },
  },

  actions: {
    persist() {
      // Écriture dans la base PARTAGÉE (PostgreSQL via l'API) — plus de localStorage.
      putState('school', JSON.parse(JSON.stringify(this.$state)))
    },

    /* ── Mots de passe (hachés) ── */
    _account(kind: 'student' | 'teacher', id: string): Student | Teacher | undefined {
      return kind === 'student'
        ? this.students.find((x) => x.id === id)
        : this.teachers.find((x) => x.id === id)
    },

    async setPassword(kind: 'student' | 'teacher', id: string, password: string): Promise<boolean> {
      if (password.length < 4) return false
      const acc = this._account(kind, id)
      if (!acc) return false
      acc.password = await makePwdRecord(password)
      acc.resetCode = null // le code éventuel est consommé
      this.persist()
      return true
    },

    async checkPassword(kind: 'student' | 'teacher', id: string, password: string): Promise<boolean> {
      const acc = this._account(kind, id)
      if (!acc?.password) return false
      return verifyPassword(password, acc.password)
    },

    /* Changement volontaire (utilisateur connecté) : ancien → nouveau. */
    async changeOwnPassword(
      kind: 'student' | 'teacher',
      id: string,
      oldPassword: string,
      newPassword: string,
    ): Promise<string | null> {
      const acc = this._account(kind, id)
      if (!acc?.password) return 'Compte introuvable ou sans mot de passe.'
      if (!(await verifyPassword(oldPassword, acc.password))) return 'Mot de passe actuel incorrect.'
      if (newPassword.length < 4) return 'Le nouveau mot de passe doit contenir au moins 4 caractères.'
      acc.password = await makePwdRecord(newPassword)
      this.persist()
      return null
    },

    /* ── Réinitialisation par CODE TEMPORAIRE (généré par l'admin) ── */
    generateResetCode(kind: 'student' | 'teacher', id: string): ResetCode | null {
      const acc = this._account(kind, id)
      if (!acc) return null
      const rc: ResetCode = { code: generateCode(), expiresAt: Date.now() + RESET_CODE_TTL }
      acc.resetCode = rc
      acc.password = null // l'ancien mot de passe est invalidé immédiatement
      this.persist()
      return rc
    },

    validateResetCode(kind: 'student' | 'teacher', id: string, code: string): string | null {
      const acc = this._account(kind, id)
      if (!acc?.resetCode) return 'Aucune réinitialisation en cours pour ce compte.'
      if (Date.now() > acc.resetCode.expiresAt)
        return "Code expiré — demande un nouveau code à l'administrateur."
      if (acc.resetCode.code !== code.trim().toUpperCase()) return 'Code incorrect.'
      return null
    },

    /* ── ADMINISTRATEURS (gérés par le SUPER ADMIN : édition et suppression) ──
       Le matricule est ATTRIBUÉ AUTOMATIQUEMENT (préfixe configurable + numéro),
       le super admin n'a plus qu'à saisir le nom et le département. */
    addAdmin(name: string, department: string): Admin | null {
      if (!name.trim() || !department.trim()) return null
      // Un admin est le chef d'UN SEUL département : département unique.
      if (this.admins.some((a) => a.department.toLowerCase() === department.trim().toLowerCase()))
        return null
      const admin: Admin = {
        id: uid('ad'),
        matricule: this.nextMatricule('admin'),
        name: name.trim(),
        department: department.trim(),
        password: null, // ← mot de passe PAR DÉFAUT « admin »
      }
      this.admins.push(admin)
      this.persist()
      return admin
    },

    updateAdmin(
      id: string,
      fields: { name?: string; department?: string; matricule?: string },
    ): string | null {
      const admin = this.adminById(id)
      if (!admin) return 'Administrateur introuvable.'
      if (fields.matricule !== undefined) {
        const mat = fields.matricule.trim().toUpperCase()
        if (!mat) return 'Matricule requis.'
        const taken = this.findByMatricule(mat)
        if (taken && taken.account.id !== id) return 'Ce matricule est déjà utilisé.'
        admin.matricule = mat
      }
      if (fields.department !== undefined) {
        const dep = fields.department.trim()
        if (!dep) return 'Département requis.'
        if (
          this.admins.some(
            (a) => a.id !== id && a.department.toLowerCase() === dep.toLowerCase(),
          )
        )
          return 'Ce département a déjà un chef (un admin = un seul département).'
        admin.department = dep
      }
      if (fields.name !== undefined && fields.name.trim()) admin.name = fields.name.trim()
      this.persist()
      return null
    },

    removeAdmin(id: string) {
      // Suppression en cascade : le département disparaît avec ses salles.
      for (const salle of this.sallesOfAdmin(id)) this.removeSalle(salle.id)
      this.admins = this.admins.filter((a) => a.id !== id)
      this.persist()
    },

    /* Le super admin remet le mot de passe d'un admin au DÉFAUT « admin ». */
    resetAdminPassword(id: string) {
      const admin = this.adminById(id)
      if (admin) {
        admin.password = null
        this.persist()
      }
    },

    async verifyAdminPassword(adminId: string, password: string): Promise<boolean> {
      const admin = this.adminById(adminId)
      if (!admin) return false
      if (admin.password === null) return password === 'admin' // défaut octroyé par le super admin
      return verifyPassword(password, admin.password)
    },

    async changeAdminPasswordFor(
      adminId: string,
      current: string,
      next: string,
    ): Promise<string | null> {
      if (!(await this.verifyAdminPassword(adminId, current))) return 'Mot de passe actuel incorrect.'
      if (next.length < 4) return 'Le nouveau mot de passe doit contenir au moins 4 caractères.'
      const admin = this.adminById(adminId)!
      admin.password = await makePwdRecord(next)
      this.persist()
      return null
    },

    /* ── SUPER ADMINISTRATEUR ── */
    async verifySuperPassword(password: string): Promise<boolean> {
      if (this.superPassword === null) return password === 'superadmin' // défaut initial
      return verifyPassword(password, this.superPassword)
    },

    async changeSuperPassword(current: string, next: string): Promise<string | null> {
      if (!(await this.verifySuperPassword(current))) return 'Mot de passe actuel incorrect.'
      if (next.length < 4) return 'Le nouveau mot de passe doit contenir au moins 4 caractères.'
      this.superPassword = await makePwdRecord(next)
      this.persist()
      return null
    },

    /* ── Salles (rattachées au département + classées par NIVEAU) ── */
    addSalle(adminId: string, name: string, niveau: number): Salle | null {
      if (!name.trim() || !adminId) return null
      if (!Number.isInteger(niveau) || niveau < 1 || niveau > 5) return null
      const salle: Salle = { id: uid('s'), name: name.trim(), adminId, niveau }
      this.salles.push(salle)
      this.persist()
      return salle
    },
    removeSalle(id: string) {
      // Cascade LOCALE (étudiants, matières, attributions)...
      this.salles = this.salles.filter((s) => s.id !== id)
      this.students = this.students.filter((e) => e.salleId !== id)
      this.matieres = this.matieres.filter((m) => m.salleId !== id)
      this.assignments = this.assignments.filter((a) => a.salleId !== id)
      this.persist()
      // ...et cascade SERVEUR : devoirs, copies, feuilles et séances de présence de la
      // salle. Vaut aussi quand le super admin supprime un chef de département
      // (removeAdmin boucle sur removeSalle) : TOUTES ses métadonnées disparaissent.
      post('/purge/salle', { salleId: id }).catch(() => {})
    },

    /* ── Matières (dans une salle, classées par SEMESTRE) ── */
    addMatiere(salleId: string, name: string, semestre: number) {
      if (!name.trim() || !salleId) return
      if (!Number.isInteger(semestre) || semestre < 1 || semestre > 10) return
      this.matieres.push({ id: uid('m'), name: name.trim(), salleId, semestre })
      this.persist()
    },
    removeMatiere(id: string) {
      this.matieres = this.matieres.filter((m) => m.id !== id)
      this.assignments = this.assignments.filter((a) => a.matiereId !== id)
      this.persist()
    },

    /* ── Enseignants (globaux) ── Matricule ATTRIBUÉ AUTOMATIQUEMENT (préfixe configurable). */
    addTeacher(name: string): Teacher | null {
      if (!name.trim()) return null
      const t: Teacher = {
        id: uid('t'),
        matricule: this.nextMatricule('teacher'),
        name: name.trim(),
        password: null,
        resetCode: null,
      }
      this.teachers.push(t)
      this.persist()
      return t
    },

    /* Import EN MASSE d'enseignants (fichier CSV/Excel déjà parsé : une colonne NOM).
       Matricule attribué automatiquement pour chacun. */
    bulkAddTeachers(names: string[]): { added: number; skipped: { row: string; reason: string }[] } {
      const skipped: { row: string; reason: string }[] = []
      let added = 0
      for (const raw of names) {
        const name = (raw || '').trim()
        if (!name) {
          skipped.push({ row: raw, reason: 'nom manquant' })
          continue
        }
        this.teachers.push({
          id: uid('t'),
          matricule: this.nextMatricule('teacher'),
          name,
          password: null,
          resetCode: null,
        })
        added++
      }
      if (added) this.persist()
      return { added, skipped }
    },

    /* Changer le STYLE des matricules générés automatiquement (ex. AD → DIR, ENS → PROF).
       N'affecte que les PROCHAINS matricules attribués ; les existants sont inchangés. */
    setMatriculePrefixes(admin: string, teacher: string): string | null {
      const a = admin.trim().toUpperCase()
      const t = teacher.trim().toUpperCase()
      if (!/^[A-Z]{1,6}$/.test(a) || !/^[A-Z]{1,6}$/.test(t))
        return 'Préfixes invalides : lettres uniquement, de 1 à 6 caractères.'
      if (a === t) return 'Les deux préfixes doivent être différents.'
      this.matriculePrefixes = { admin: a, teacher: t }
      this.persist()
      return null
    },
    removeTeacher(id: string) {
      this.teachers = this.teachers.filter((t) => t.id !== id)
      this.assignments = this.assignments.filter((a) => a.teacherId !== id)
      this.persist()
    },

    /* ── Étudiants (dans une salle — UNE seule salle par étudiant) ── */
    addStudent(salleId: string, matricule: string, name: string): Student | null {
      const mat = matricule.trim().toUpperCase()
      if (!mat || !name.trim() || !salleId) return null
      if (this.findByMatricule(mat)) return null // un étudiant n'appartient qu'à une salle
      const e: Student = { id: uid('e'), matricule: mat, name: name.trim(), salleId, password: null, resetCode: null }
      this.students.push(e)
      this.persist()
      return e
    },
    removeStudent(id: string) {
      this.students = this.students.filter((e) => e.id !== id)
      this.persist()
    },

    /* Modification d'un étudiant (nom et/ou matricule, unicité vérifiée). */
    updateStudent(id: string, fields: { matricule?: string; name?: string }): string | null {
      const e = this.students.find((x) => x.id === id)
      if (!e) return 'Étudiant introuvable.'
      if (fields.matricule !== undefined) {
        const mat = fields.matricule.trim().toUpperCase()
        if (!mat) return 'Matricule requis.'
        const taken = this.findByMatricule(mat)
        if (taken && taken.account.id !== id) return 'Ce matricule est déjà utilisé.'
        e.matricule = mat
      }
      if (fields.name !== undefined) {
        if (!fields.name.trim()) return 'Nom requis.'
        e.name = fields.name.trim()
      }
      this.persist()
      return null
    },

    /* Modification d'un enseignant (nom et/ou matricule, unicité vérifiée). */
    updateTeacher(id: string, fields: { matricule?: string; name?: string }): string | null {
      const t = this.teachers.find((x) => x.id === id)
      if (!t) return 'Enseignant introuvable.'
      if (fields.matricule !== undefined) {
        const mat = fields.matricule.trim().toUpperCase()
        if (!mat) return 'Matricule requis.'
        const taken = this.findByMatricule(mat)
        if (taken && taken.account.id !== id) return 'Ce matricule est déjà utilisé.'
        t.matricule = mat
      }
      if (fields.name !== undefined) {
        if (!fields.name.trim()) return 'Nom requis.'
        t.name = fields.name.trim()
      }
      this.persist()
      return null
    },

    /* Import EN MASSE d'étudiants (fichier CSV/Excel déjà parsé en lignes).
       Retourne le bilan : ajoutés + lignes ignorées (doublons / invalides). */
    bulkAddStudents(
      salleId: string,
      rows: { matricule: string; name: string }[],
    ): { added: number; skipped: { row: string; reason: string }[] } {
      const skipped: { row: string; reason: string }[] = []
      let added = 0
      for (const r of rows) {
        const mat = (r.matricule || '').trim().toUpperCase()
        const name = (r.name || '').trim()
        if (!mat || !name) {
          skipped.push({ row: `${r.matricule} / ${r.name}`, reason: 'champs manquants' })
          continue
        }
        if (this.findByMatricule(mat)) {
          skipped.push({ row: `${mat} — ${name}`, reason: 'matricule déjà utilisé' })
          continue
        }
        this.students.push({
          id: uid('e'),
          matricule: mat,
          name,
          salleId,
          password: null,
          resetCode: null,
        })
        added++
      }
      if (added) this.persist()
      return { added, skipped }
    },

    /* ── Attributions (enseignant → matière d'une salle) ── */
    addAssignment(teacherId: string, matiereId: string) {
      const matiere = this.matiereById(matiereId)
      if (!teacherId || !matiere) return
      const exists = this.assignments.some(
        (a) => a.teacherId === teacherId && a.matiereId === matiereId,
      )
      if (exists) return
      this.assignments.push({ id: uid('a'), teacherId, matiereId, salleId: matiere.salleId })
      this.persist()
    },
    removeAssignment(id: string) {
      this.assignments = this.assignments.filter((a) => a.id !== id)
      this.persist()
    },

  },
})
