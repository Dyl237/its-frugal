// stores/workspace.ts — Espace de travail IA PERSISTANT ENTRE LES ONGLETS.
//
// Problème corrigé : l'état (document chargé, conversation, génération de QCM en cours)
// vivait dans les composants et était DÉTRUIT à chaque changement de vue. Il vit désormais
// ici, en mémoire au niveau de l'application :
//   • on peut naviguer librement (Tableau de bord ↔ Cours & IA ↔ Performances…)
//     sans perdre le document, le chat, ni interrompre une génération en cours ;
//   • le POLLING du job QCM est géré par le store : il continue même si la vue
//     « Cours & IA » n'est pas affichée, et le résultat est là au retour.
//
// Deux espaces indépendants : 'teacherWork' (enseignant) et 'studentTraining' (étudiant).
// (En mémoire uniquement : un rechargement complet de la page réinitialise l'espace.)

import { defineStore } from 'pinia'
import {
  uploadDocuments,
  startQcmGeneration,
  pollQcmJob,
  type QcmQuestion,
} from '@/services/api'

export interface ChatMsg {
  role: 'user' | 'ai'
  html: string
  streaming?: boolean
}

function createWorkspaceStore(storeId: string) {
  return defineStore(storeId, {
    state: () => ({
      /* Document(s) chargé(s) — UN OU PLUSIEURS PDF fusionnés côté backend */
      docId: null as string | null,
      docFiles: [] as File[],
      docName: '',
      wordCount: 0,
      uploading: false,
      uploadError: '',

      /* Conversation avec le tuteur */
      chatMessages: [] as ChatMsg[],
      chatHistory: [] as { role: 'user' | 'assistant'; content: string }[],

      /* Onglet et paramètres du devoir / de l'entraînement */
      tab: 'chat' as string,
      devoirType: 'qcm' as 'qcm' | 'epreuve',
      devoirTitle: '',
      devoirDeadline: '', // valeur du champ datetime-local ('' = pas de date limite)
      nbQuestions: 5,
      difficulte: 'moyen',
      verifier: true,

      /* Génération QCM (le polling survit aux changements de vue) */
      genStatus: 'idle' as 'idle' | 'loading' | 'done' | 'error',
      genError: '',
      questions: [] as QcmQuestion[],
      qcmRunKey: 0, // force la réinitialisation du QCM d'entraînement

      /* Épreuve (enseignant) : PDF du sujet + instructions à suivre */
      epreuveName: '',
      epreuveDataUrl: '',
      epreuveSize: 0,
      epreuveError: '',
      instructions: '',

      _stopPoll: null as null | (() => void),
    }),

    actions: {
      /* Ajoute un ou plusieurs fichiers à l'ensemble, puis (ré)indexe le tout. */
      async addFiles(newFiles: File[]) {
        const merged = [...this.docFiles]
        for (const f of newFiles) {
          if (f.type !== 'application/pdf') {
            this.uploadError = `« ${f.name} » ignoré : seuls les PDF sont acceptés.`
            continue
          }
          if (!merged.some((x) => x.name === f.name && x.size === f.size)) merged.push(f)
        }
        if (!merged.length) return
        await this._upload(merged)
      },

      /* Retire un fichier de l'ensemble et réindexe le reste. */
      async removeFile(index: number) {
        const rest = this.docFiles.filter((_, i) => i !== index)
        if (!rest.length) {
          this.docFiles = []
          this.docId = null
          this.docName = ''
          this.wordCount = 0
          this.uploadError = ''
          return
        }
        await this._upload(rest)
      },

      async _upload(files: File[]) {
        this.uploading = true
        this.uploadError = ''
        try {
          const data = await uploadDocuments(files)
          this.docFiles = files
          this.docId = data.doc_id
          this.docName = data.filename
          this.wordCount = data.word_count
        } catch (e: unknown) {
          this.uploadError = e instanceof Error ? e.message : 'Erreur de chargement.'
        } finally {
          this.uploading = false
        }
      },

      /* Lance la génération : le suivi continue en arrière-plan quoi qu'il arrive. */
      async generateQcm(withVerification: boolean) {
        if (!this.docFiles.length || this.genStatus === 'loading') return
        this.genStatus = 'loading'
        this.genError = ''
        this.questions = []
        try {
          const jobId = await startQcmGeneration(
            this.docFiles,
            this.difficulte,
            this.nbQuestions,
            withVerification,
          )
          this._stopPoll = pollQcmJob(
            jobId,
            (result) => {
              this.questions = result
              this.qcmRunKey++
              this.genStatus = result.length ? 'done' : 'error'
              if (!result.length)
                this.genError = 'Aucune question générée — essaie un PDF plus riche en texte.'
            },
            (msg) => {
              this.genStatus = 'error'
              this.genError = msg
            },
          )
        } catch (e: unknown) {
          this.genStatus = 'error'
          this.genError = e instanceof Error ? e.message : 'Erreur de génération.'
        }
      },

      /* Charge le PDF de l'ÉPREUVE (sujet) — stocké en data URL pour la publication.
         Limite 4 Mo : la base locale (localStorage) ne supporte pas plus. */
      setEpreuve(file: File) {
        this.epreuveError = ''
        if (file.type !== 'application/pdf') {
          this.epreuveError = 'Seuls les PDF sont acceptés pour le sujet.'
          return
        }
        if (file.size > 4 * 1024 * 1024) {
          this.epreuveError = 'Sujet trop volumineux (max 4 Mo) — compresse le PDF.'
          return
        }
        const reader = new FileReader()
        reader.onload = () => {
          this.epreuveDataUrl = String(reader.result || '')
          this.epreuveName = file.name
          this.epreuveSize = file.size
        }
        reader.onerror = () => {
          this.epreuveError = 'Lecture du fichier impossible.'
        }
        reader.readAsDataURL(file)
      },

      clearEpreuve() {
        this.epreuveName = ''
        this.epreuveDataUrl = ''
        this.epreuveSize = 0
        this.epreuveError = ''
      },

      /* Réinitialise l'espace (après publication d'un devoir, ou volontairement). */
      resetDevoir() {
        this._stopPoll?.()
        this.genStatus = 'idle'
        this.genError = ''
        this.questions = []
        this.devoirTitle = ''
        this.devoirDeadline = ''
        this.instructions = ''
        this.clearEpreuve()
      },
      resetAll() {
        this.resetDevoir()
        this.docId = null
        this.docFiles = []
        this.docName = ''
        this.wordCount = 0
        this.uploading = false
        this.uploadError = ''
        this.chatMessages = []
        this.chatHistory = []
        this.tab = 'chat'
      },
    },
  })
}

/* Espace de l'ENSEIGNANT (Cours & IA). */
export const useTeacherWorkStore = createWorkspaceStore('teacherWork')
/* Espace d'ENTRAÎNEMENT de l'ÉTUDIANT. */
export const useStudentTrainingStore = createWorkspaceStore('studentTraining')
