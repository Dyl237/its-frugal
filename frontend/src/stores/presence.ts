// stores/presence.ts — LISTES DE PRÉSENCE par QR code.
//
//   ENSEIGNANT (onglet « Présence », dans son contexte salle · matière) :
//     • démarre une séance -> un jeton est généré et TOURNE toutes les 15 s (QR affiché) ;
//     • chaque séance crée automatiquement une nouvelle colonne (P1, P2, ...) ;
//     • il peut SUPPRIMER une colonne (jamais modifier une valeur) ; la numérotation
//       se RECOMPACTE automatiquement (supprimer P2 -> l'ancienne P3 devient P2) car
//       les libellés sont calculés depuis la position, pas stockés.
//
//   ÉTUDIANT : dès qu'une séance est active dans SA salle, un bouton « Faire acte de
//   présence » apparaît ; il scanne le QR (ou saisit le code) ; si le jeton correspond
//   à celui du prof À CET INSTANT (tolérance : jeton précédent, pour la rotation),
//   il est marqué présent (1), sinon rien.
//
//   CHEF DE DÉPARTEMENT : nombre de séances par enseignant + taux de présence global.

import { defineStore } from 'pinia'
import { post } from '@/services/remote'

export const TOKEN_TTL = 15000 // rotation du jeton : 15 s

/* Une colonne = une séance : date + ensemble des étudiants présents. */
export interface PresenceColumn {
  id: string
  date: number
  presentIds: string[]
}
/* Une feuille de présence par (enseignant, salle, matière). */
export interface PresenceSheet {
  id: string
  teacherId: string
  salleId: string
  matiereId: string
  columns: PresenceColumn[]
}
/* Séance en cours (au plus une par enseignant). */
export interface PresenceSession {
  id: string
  sheetId: string
  columnId: string
  teacherId: string
  salleId: string
  matiereId: string
  token: string
  prevToken: string
  tokenAt: number
  startedAt: number
}

interface PresenceState {
  sheets: PresenceSheet[]
  sessions: PresenceSession[]
}

export const usePresenceStore = defineStore('presence', {
  // Alimenté par la BASE PARTAGÉE (services/sync.ts) ; toutes les écritures passent
  // par des endpoints serveur transactionnels (scans concurrents sûrs).
  state: (): PresenceState => ({ sheets: [], sessions: [] }),

  getters: {
    sheetOf: (s) => (teacherId: string, salleId: string, matiereId: string) => s.sheets.find(
        (x) => x.teacherId === teacherId && x.salleId === salleId && x.matiereId === matiereId,
      ),

    sessionOfTeacher: (s) => (teacherId: string) => s.sessions.find((x) => x.teacherId === teacherId),

    /* Séance active visible par un étudiant de cette salle. */
    activeSessionForSalle: (s) => (salleId: string) => s.sessions.find((x) => x.salleId === salleId),

    /* Taux de présence d'un étudiant PAR MATIÈRE (une entrée par feuille de sa salle). */
    studentStatsByMatiere() {
      return (studentId: string, salleId: string) =>
        this.sheets
          .filter((x) => x.salleId === salleId && x.columns.length > 0)
          .map((sheet) => {
            const total = sheet.columns.length
            const present = sheet.columns.filter((c) => c.presentIds.includes(studentId)).length
            return {
              matiereId: sheet.matiereId,
              teacherId: sheet.teacherId,
              present,
              total,
              rate: Math.round((present / total) * 100),
            }
          })
    },

    /* Pour le chef de département : séances effectuées + TAUX DE PRÉSENCE DES ÉTUDIANTS
       (taux, puis nombre moyen de présents rapporté à l'effectif total de la salle). */
    salleSummary() {
      return (salleId: string, studentCount: number) => this.sheets
          .filter((x) => x.salleId === salleId)
          .map((sheet) => {
            const seances = sheet.columns.length
            const marks = sheet.columns.reduce((n, c) => n + c.presentIds.length, 0)
            const expected = seances * studentCount
            return {
              sheet,
              seances,
              rate: expected ? Math.round((marks / expected) * 100) : null,
              avgPresent: seances ? Math.round(marks / seances) : 0,
              effectif: studentCount,
            }
          })
    },
  },

  actions: {
    /* Démarre une séance CÔTÉ SERVEUR (colonne Pn+1 + jeton) puis rafraîchit l'état. */
    async startSession(teacherId: string, salleId: string, matiereId: string): Promise<void> {
      const session = await post<PresenceSession>('/presence/start', {
        teacherId,
        salleId,
        matiereId,
      })
      this.sessions = this.sessions.filter((x) => x.teacherId !== teacherId)
      this.sessions.push(session)
    },

    /* Rotation du jeton (toutes les 15 s) — le serveur fait foi. */
    async rotateToken(teacherId: string): Promise<void> {
      try {
        const sess = await post<PresenceSession>('/presence/rotate', { teacherId })
        const i = this.sessions.findIndex((x) => x.teacherId === teacherId)
        if (i >= 0) this.sessions[i] = sess
      } catch {
        /* séance terminée entre-temps */
      }
    },

    async endSession(teacherId: string): Promise<void> {
      this.sessions = this.sessions.filter((x) => x.teacherId !== teacherId)
      await post('/presence/end', { teacherId }).catch(() => {})
    },

    /* Scan de l'étudiant : VALIDATION SERVEUR (le jeton du prof y fait foi). */
    async recordScan(salleId: string, studentId: string, scanned: string): Promise<string | null> {
      try {
        const r = await post<{ ok: boolean; error?: string }>('/presence/scan', {
          salleId,
          studentId,
          code: scanned,
        })
        return r.ok ? null : (r.error ?? 'Scan refusé.')
      } catch {
        return 'Serveur injoignable — réessaie.'
      }
    },

    /* Suppression d'une colonne (renumérotation automatique par position). */
    async deleteColumn(sheetId: string, columnId: string): Promise<void> {
      const sheet = this.sheets.find((x) => x.id === sheetId)
      if (sheet) sheet.columns = sheet.columns.filter((c) => c.id !== columnId)
      await post('/presence/delete-column', { sheetId, columnId }).catch(() => {})
    },
  },
})
