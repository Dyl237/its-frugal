// services/api.ts — Client centralisé du backend EduIA (pipeline qcm_llama / Ollama).
// Tous les appels réseau vers l'IA passent par ici : santé, upload de document,
// chat en streaming, génération de QCM asynchrone (job + polling).
//
// L'URL est configurable via la variable d'environnement VITE_API_URL :
//   • dev            : http://localhost:8000 (défaut)
//   • production     : /api  (chemin relatif servi par le reverse proxy nginx)

const raw = import.meta.env.VITE_API_URL as string | undefined
// Si VITE_API_URL n'est pas défini, l'API est jointe sur LA MÊME MACHINE que la page,
// port 8000 : « localhost » sur le PC, mais l'IP du PC quand on ouvre depuis un
// téléphone (http://192.168.x.x:8080 -> API http://192.168.x.x:8000). Indispensable
// pour la synchronisation multi-appareils.
export const API_URL =
  raw !== undefined && raw !== ''
    ? raw
    : `${window.location.protocol}//${window.location.hostname}:8000`

export interface UploadResult {
  doc_id: string
  filename: string
  filenames?: string[]
  word_count: number
}

export interface QcmQuestion {
  question: string
  options: Record<string, string>
  reponse_correcte: string
  explication?: string
  difficulte?: string
  verification?: { coherente: boolean }
}

export interface ChatTurn {
  role: 'user' | 'assistant'
  content: string
}

/* ── SANTÉ ─────────────────────────────────────────────── */
export async function checkHealth(): Promise<boolean> {
  try {
    const r = await fetch(`${API_URL}/health`, { signal: AbortSignal.timeout(4000) })
    return r.ok
  } catch {
    return false
  }
}

/* ── DOCUMENT(S) ───────────────────────────────────────── */
// Accepte UN OU PLUSIEURS PDF : le backend les fusionne en un seul document indexé.
export async function uploadDocuments(files: File[]): Promise<UploadResult> {
  const fd = new FormData()
  for (const f of files) fd.append('files', f)
  const r = await fetch(`${API_URL}/document/upload`, { method: 'POST', body: fd })
  if (!r.ok) {
    let detail = `Erreur ${r.status}`
    try {
      const e = await r.json()
      detail = e.detail || detail
    } catch {
      /* corps non-JSON */
    }
    throw new Error(detail)
  }
  return r.json()
}

/* ── CHAT (streaming) ──────────────────────────────────── */
// onChunk est appelé à chaque fragment reçu (effet machine à écrire).
// Retourne le texte complet à la fin.
export async function chatStream(
  docId: string,
  message: string,
  history: ChatTurn[],
  onChunk: (fullText: string) => void,
): Promise<string> {
  const r = await fetch(`${API_URL}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ doc_id: docId, message, history: history.slice(-10) }),
  })
  if (!r.ok) {
    let detail = `Erreur ${r.status}`
    try {
      const e = await r.json()
      detail = e.detail || detail
    } catch {
      /* corps non-JSON */
    }
    throw new Error(detail)
  }
  if (!r.body) throw new Error('Réponse vide du serveur.')

  const reader = r.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let fullText = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    fullText += decoder.decode(value, { stream: true })
    onChunk(fullText)
  }
  return fullText
}

/* ── Vérification IA de la phrase de l'étudiant (QCM) ──── */
export async function verifyPhrase(
  question: string,
  reponse: string,
  phrase: string,
): Promise<{ valide: boolean; commentaire: string }> {
  const r = await fetch(`${API_URL}/phrase/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, reponse, phrase }),
  })
  if (!r.ok) throw new Error('IA indisponible')
  return r.json()
}

/* ── QCM (génération asynchrone) ───────────────────────── */
export async function startQcmGeneration(
  files: File[],
  difficulte: string,
  nbQuestions: number,
  verifier: boolean,
): Promise<string> {
  const fd = new FormData()
  for (const f of files) fd.append('files', f)
  fd.append('difficulte', difficulte)
  fd.append('nb_questions', String(nbQuestions))
  fd.append('verifier', verifier ? 'true' : 'false')
  const r = await fetch(`${API_URL}/qcm/generate`, { method: 'POST', body: fd })
  if (!r.ok) throw new Error(`Erreur ${r.status} — vérifie que le backend Docker tourne.`)
  const { job_id } = await r.json()
  return job_id
}

// Interroge le job toutes les 3 s jusqu'à complétion (ou erreur).
export function pollQcmJob(
  jobId: string,
  onDone: (questions: QcmQuestion[]) => void,
  onError: (msg: string) => void,
): () => void {
  let stopped = false
  const tick = async () => {
    if (stopped) return
    try {
      const r = await fetch(`${API_URL}/qcm/jobs/${jobId}`)
      const job = await r.json()
      if (job.status === 'done') onDone(job.result || [])
      else if (job.status === 'error') onError(job.error || 'Erreur de génération.')
      else setTimeout(tick, 3000)
    } catch {
      onError('Connexion au backend perdue pendant la génération.')
    }
  }
  tick()
  return () => {
    stopped = true
  }
}
