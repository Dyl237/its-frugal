// services/remote.ts — Accès à la BASE PARTAGÉE côté serveur (PostgreSQL via l'API).
// Tous les appareils (PC, téléphones) lisent et écrivent la MÊME base :
//   • GET/PUT /state/{key} : état complet (école : salles, comptes, matières…)
//   • endpoints dédiés (concurrence sûre) : devoirs (publier/rendre) et présence.
import { API_URL } from '@/services/api'

// VERSION des clés de la base partagée : les clients restés sur une ancienne version
// (cache navigateur non vidé) écrivent sur les anciennes clés — ils ne peuvent pas
// polluer les données de cette version. Incrémenter en cas de changement de schéma.
const V = '.v2'

export async function fetchState<T>(key: string, light = false): Promise<T | null> {
  const r = await fetch(`${API_URL}/state/${key}${V}${light ? '?light=1' : ''}`)
  if (!r.ok) throw new Error('serveur indisponible')
  const j = await r.json()
  return (j.data as T) ?? null
}

// File d'écriture : une seule requête PUT à la fois, la dernière version gagne.
const queues: Record<string, Promise<void>> = {}
export function putState(key: string, data: unknown): void {
  const run = async () => {
    try {
      await fetch(`${API_URL}/state/${key}${V}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data }),
      })
    } catch {
      /* hors ligne : la prochaine écriture réessaiera */
    }
  }
  queues[key] = (queues[key] ?? Promise.resolve()).then(run)
}

export async function post<T = unknown>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!r.ok) throw new Error(`Erreur ${r.status}`)
  return r.json()
}

export async function del(path: string): Promise<void> {
  await fetch(`${API_URL}${path}`, { method: 'DELETE' })
}
