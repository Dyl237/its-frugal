// services/sync.ts — SYNCHRONISATION périodique avec la base partagée.
// Toutes les 4 s, l'état serveur (école, devoirs, présences) remplace l'état local :
// une publication faite sur le PC apparaît sur le téléphone, un scan de présence
// fait au téléphone apparaît chez le prof, etc.
import { fetchState } from '@/services/remote'
import { useSchoolStore } from '@/stores/school'
import { useDevoirsStore } from '@/stores/devoirs'
import { usePresenceStore } from '@/stores/presence'

let timer: ReturnType<typeof setInterval> | null = null
export const syncStatus = { online: false, ready: false }

async function pull() {
  const school = useSchoolStore()
  const devoirs = useDevoirsStore()
  const presence = usePresenceStore()
  try {
    const [sc, dv, pr] = await Promise.all([
      fetchState<typeof school.$state>('school'),
      fetchState<typeof devoirs.$state>('devoirs', true),
      fetchState<typeof presence.$state>('presence'),
    ])
    // Plateforme vierge : si le serveur n'a encore rien (null), on ne pousse RIEN —
    // la base ne se remplit que par les actions réelles (super admin, chefs, etc.).
    if (sc !== null) school.$patch((st) => Object.assign(st, sc))
    if (dv) devoirs.$patch((st) => Object.assign(st, dv))
    if (pr) presence.$patch((st) => Object.assign(st, pr))
    syncStatus.online = true
    syncStatus.ready = true
  } catch {
    syncStatus.online = false
  }
}

export function startSync() {
  if (timer) return
  // Nettoyage des clés localStorage des ANCIENNES versions (données locales obsolètes).
  try {
    for (const k of Object.keys(localStorage)) {
      if (/^eduia\.(school|devoirs|presence)/.test(k)) localStorage.removeItem(k)
    }
  } catch {
    /* stockage indisponible */
  }
  pull()
  timer = setInterval(pull, 4000)
}
