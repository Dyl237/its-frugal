// services/persist.ts — Persistance frugale des stores dans localStorage.
// Pas de backend de données dans cette version : les salles, étudiants,
// devoirs et copies sont conservés localement dans le navigateur.
// À terme, il suffira de remplacer load/save par des appels API.

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Stockage plein ou indisponible : on continue sans bloquer l'UI.
  }
}

export function uid(prefix = ''): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
}
