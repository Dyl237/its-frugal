// stores/devoirs.ts — Cycle de vie des devoirs :
//   ENSEIGNANT : génère (QCM via l'IA, ou texte de recopiage) → publie vers une salle + matière.
//   ÉTUDIANT   : reçoit les devoirs de SA salle → compose → renvoie sa copie.
//   ENSEIGNANT : consulte le tableau de bord (rendus / non-rendus, performances, rapport).
//
// Persisté en localStorage — un même navigateur permet de dérouler tout le flux
// (se connecter en prof, publier, se reconnecter en étudiant, répondre, etc.).

import { defineStore } from 'pinia'
import { uid } from '@/services/persist'
import { post, del } from '@/services/remote'
import type { QcmQuestion } from '@/services/api'

/* Génère un code de devoir unique et lisible : PRÉFIXE-BASE36(temps)+aléa. */
function makeDevoirCode(type: DevoirType, existing: string[]): string {
  const prefix = type === 'qcm' ? 'QCM' : 'EPR'
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  for (;;) {
    const stamp = Date.now().toString(36).toUpperCase().slice(-4)
    let rand = ''
    const bytes = new Uint8Array(2)
    crypto.getRandomValues(bytes)
    for (const b of bytes) rand += alphabet[b % alphabet.length]
    const code = `${prefix}-${stamp}${rand}`
    if (!existing.includes(code)) return code
  }
}

export type DevoirType = 'qcm' | 'epreuve'

export interface Devoir {
  id: string
  // Identifiant unique LISIBLE, généré automatiquement à la publication
  // (ex. QCM-K3F9ZA, EPR-M2X81B) — affiché partout et utilisable comme référence.
  code: string
  type: DevoirType
  title: string
  teacherId: string
  salleId: string
  matiereId: string
  createdAt: number
  // Date limite de rendu (timestamp ms) — optionnelle. Les copies envoyées après
  // cette date restent acceptées mais sont marquées EN RETARD (en rouge chez le prof).
  deadline?: number
  // QCM
  questions?: QcmQuestion[]
  difficulte?: string
  // Épreuve : PDF du sujet (base64) + instructions du professeur
  epreuvePdf?: string // data URL du PDF (vide dans les listes : chargé à la demande)
  hasPdf?: boolean
  epreuveFilename?: string
  instructions?: string
  sourceFilename?: string
}

// Réponse à UNE question de QCM : l'option cliquée + la phrase reformulée
// (« question + réponse » rédigée par l'étudiant).
export interface QcmAnswer {
  selected: string
  phrase: string
  correct: boolean
}

export interface Submission {
  id: string
  devoirId: string
  studentId: string
  submittedAt: number
  // QCM
  answers?: QcmAnswer[]
  score?: number // nb de bonnes réponses
  total?: number
  // Épreuve : réponses rédigées par l'étudiant
  texte?: string
  wordCount?: number
}


interface DevoirsState {
  devoirs: Devoir[]
  submissions: Submission[]
}

export const useDevoirsStore = defineStore('devoirs', {
  // Alimenté par la BASE PARTAGÉE (services/sync.ts) ; les PDF d'épreuve sont
  // retirés des listes et récupérés à la demande (getEpreuvePdf).
  state: (): DevoirsState => ({ devoirs: [], submissions: [] }),

  getters: {
    devoirById: (s) => (id: string) => s.devoirs.find((d) => d.id === id),

    // Devoirs visibles par une salle (côté étudiant).
    devoirsOfSalle: (s) => (salleId: string) => s.devoirs.filter((d) => d.salleId === salleId).sort((a, b) => b.createdAt - a.createdAt),

    // Devoirs publiés par un enseignant dans un contexte salle+matière donné.
    devoirsOfContext: (s) => (teacherId: string, salleId: string, matiereId: string) => s.devoirs
        .filter(
          (d) => d.teacherId === teacherId && d.salleId === salleId && d.matiereId === matiereId,
        )
        .sort((a, b) => b.createdAt - a.createdAt),

    submissionsOfDevoir: (s) => (devoirId: string) => s.submissions.filter((x) => x.devoirId === devoirId),

    submissionOf: (s) => (devoirId: string, studentId: string) => s.submissions.find((x) => x.devoirId === devoirId && x.studentId === studentId),
  },

  actions: {
    publishDevoir(d: Omit<Devoir, 'id' | 'code' | 'createdAt'>): Devoir {
      const devoir: Devoir = {
        ...d,
        id: uid('d'),
        code: makeDevoirCode(d.type, this.devoirs.map((x) => x.code)),
        createdAt: Date.now(),
      }
      // Affichage immédiat local + écriture serveur (append transactionnel).
      this.devoirs.push({ ...devoir, epreuvePdf: '', hasPdf: !!devoir.epreuvePdf })
      post('/devoirs/publish', { devoir }).catch(() => {})
      return devoir
    },

    deleteDevoir(id: string) {
      this.devoirs = this.devoirs.filter((d) => d.id !== id)
      this.submissions = this.submissions.filter((s) => s.devoirId !== id)
      del(`/devoirs/${id}`)
    },

    submit(sub: Omit<Submission, 'id' | 'submittedAt'>): Submission {
      const submission: Submission = { ...sub, id: uid('c'), submittedAt: Date.now() }
      this.submissions = this.submissions.filter(
        (s) => !(s.devoirId === sub.devoirId && s.studentId === sub.studentId),
      )
      this.submissions.push(submission)
      post('/devoirs/submit', { submission }).catch(() => {})
      return submission
    },

    /* PDF du sujet, chargé à la demande depuis la base partagée. */
    async getEpreuvePdf(devoirId: string): Promise<{ epreuvePdf: string; epreuveFilename: string }> {
      const r = await fetch(`${(await import('@/services/api')).API_URL}/devoirs/${devoirId}/pdf`)
      if (!r.ok) throw new Error('Sujet introuvable.')
      return r.json()
    },
  },
})
