<script setup lang="ts">
// PresenceScanner.vue — « Faire acte de présence » (ÉTUDIANT).
// Apparaît dès qu'une séance est active dans la salle de l'étudiant.
// Au clic : le SCANNER caméra s'active (décodage jsQR) ; dès qu'un code est lu et
// correspond au jeton du professeur À CET INSTANT, l'étudiant est marqué présent,
// le scanner se désactive et tout revient comme avant.
// Secours : si la caméra est indisponible (HTTP non sécurisé, pas de webcam),
// saisie manuelle du code affiché sous le QR du professeur.
import { computed, onUnmounted, ref } from 'vue'
import jsQR from 'jsqr'
import { useAuthStore } from '@/stores/auth'
import { useSchoolStore } from '@/stores/school'
import { usePresenceStore } from '@/stores/presence'

const auth = useAuthStore()
const school = useSchoolStore()
const presence = usePresenceStore()

const session = computed(() => auth.user.salleId ? presence.activeSessionForSalle(auth.user.salleId) : undefined,
)
const sessionInfo = computed(() => {
  const s = session.value
  if (!s) return ''
  const t = school.teacherById(s.teacherId)?.name ?? ''
  const m = school.matiereById(s.matiereId)?.name ?? ''
  return `${m} — ${t}`
})

/* Déjà marqué présent pour la séance en cours ? */
const alreadyMarked = computed(() => {
  const s = session.value
  if (!s) return false
  const sheet = presence.sheets.find((x) => x.id === s.sheetId)
  const col = sheet?.columns.find((c) => c.id === s.columnId)
  return !!col?.presentIds.includes(auth.user.id!)
})

const scanning = ref(false)
const cameraError = ref('')
const manualCode = ref('')
const feedback = ref<{ ok: boolean; msg: string } | null>(null)
const videoRef = ref<HTMLVideoElement | null>(null)

let stream: MediaStream | null = null
let rafId = 0
const canvas = document.createElement('canvas')

function stopScanner() {
  scanning.value = false
  cancelAnimationFrame(rafId)
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
}
onUnmounted(stopScanner)

let busy = false
async function submitCode(code: string): Promise<boolean> {
  if (busy) return false
  busy = true
  feedback.value = null
  // Validation CÔTÉ SERVEUR : le jeton du professeur y fait foi (base partagée).
  const err = await presence.recordScan(auth.user.salleId!, auth.user.id!, code)
  busy = false
  if (err) {
    feedback.value = { ok: false, msg: err }
    return false
  }
  // Présence validée : le scanner se désactive, tout revient comme avant.
  stopScanner()
  manualCode.value = ''
  feedback.value = { ok: true, msg: 'Présence enregistrée. Bonne séance !' }
  return true
}

async function startScanner() {
  feedback.value = null
  cameraError.value = ''
  scanning.value = true
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
    const video = videoRef.value!
    video.srcObject = stream
    await video.play()
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const tick = async () => {
      if (!scanning.value) return
      if (video.readyState === video.HAVE_ENOUGH_DATA && !busy) {
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        ctx.drawImage(video, 0, 0)
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
        const qr = jsQR(img.data, img.width, img.height)
        if (qr?.data && (await submitCode(qr.data))) return
      }
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
  } catch {
    cameraError.value =
      "Caméra indisponible (autorisation refusée ou connexion non sécurisée) — saisis le code manuel affiché sous le QR du professeur."
  }
}
</script>

<template>
  <!-- Visible uniquement quand une séance est active dans la salle de l'étudiant -->
  <div v-if="session" class="rounded-lg border border-bleu-200 bg-bleu-50 p-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p class="text-sm font-semibold text-bleu-900">Appel en cours — {{ sessionInfo }}</p>
        <p class="mt-0.5 text-xs text-bleu-700">
          {{
            alreadyMarked
              ? 'Ta présence est déjà enregistrée pour cette séance.'
              : 'Scanne le QR code affiché par le professeur pour être marqué présent.'
          }}
        </p>
      </div>
      <button
        v-if="!alreadyMarked && !scanning"
        class="rounded-lg bg-bleu-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-bleu-800"
        @click="startScanner"
      > Faire acte de présence
      </button>
    </div>

    <!-- Scanner actif -->
    <div v-if="scanning && !alreadyMarked" class="mt-3">
      <video
        v-show="!cameraError"
        ref="videoRef"
        class="mx-auto w-full max-w-xs rounded-lg border border-bleu-200"
        muted
        playsinline
      />
      <!-- Secours : saisie manuelle -->
      <div class="mx-auto mt-3 flex max-w-xs gap-2">
        <input
          v-model="manualCode"
          data-allow-paste
          maxlength="6"
          placeholder="Code manuel (6 caractères)"
          class="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-center font-mono text-sm uppercase tracking-[0.3em] outline-none focus:border-bleu-500"
          @keydown.enter="submitCode(manualCode)"
        />
        <button
          class="rounded-lg bg-bleu-600 px-4 text-sm font-semibold text-white hover:bg-bleu-700 disabled:opacity-40"
          :disabled="manualCode.trim().length < 6"
          @click="submitCode(manualCode)"
        > Valider
        </button>
      </div>
      <p v-if="cameraError" class="mt-2 text-center text-xs text-amber-700">{{ cameraError }}</p>
      <p class="mt-2 text-center">
        <button class="text-xs text-gray-400 hover:underline" @click="stopScanner">annuler</button>
      </p>
    </div>

    <p
      v-if="feedback"
      class="mt-3 rounded-lg p-2.5 text-center text-xs font-medium"
      :class="feedback.ok ? 'bg-bleu-100 text-bleu-800' : 'bg-red-50 text-red-600'"
    >
      {{ feedback.msg }}
    </p>
  </div>
</template>
