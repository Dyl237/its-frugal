<script setup lang="ts">
// ChatPanel.vue — Tuteur conversationnel sur le document chargé (streaming).
// La conversation est stockée dans un STORE d'espace de travail (stores/workspace.ts) :
// elle SURVIT aux changements d'onglets/vues, contrairement à la première version
// où tout était perdu en quittant la page.
import { computed, nextTick, ref } from 'vue'
import { chatStream } from '@/services/api'
import {
  useTeacherWorkStore,
  useStudentTrainingStore,
  type ChatMsg,
} from '@/stores/workspace'

const props = defineProps<{
  // Espace de travail à utiliser (persistance inter-onglets).
  workspaceId: 'teacherWork' | 'studentTraining'
  quickActions?: { label: string; prompt: string }[]
  placeholder?: string
}>()

const work = props.workspaceId === 'teacherWork' ? useTeacherWorkStore() : useStudentTrainingStore()

const messages = computed(() => work.chatMessages)
const docId = computed(() => work.docId)

const input = ref('')
const sending = ref(false)
const listRef = ref<HTMLElement | null>(null)

function esc(s: string) {
  return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
// Mini-rendu Markdown (gras, italique, titres, listes) — hérité d'EduIA.
function formatMD(text: string) {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/^#{1,3} (.+)$/gm, '<strong>$1</strong>')
    .replace(/^[-•] (.+)$/gm, '• $1')
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br/>')
    .replace(/^/, '<p>')
    .replace(/$/, '</p>')
}

async function scrollDown() {
  await nextTick()
  if (listRef.value) listRef.value.scrollTop = listRef.value.scrollHeight
}

function addAI(text: string) {
  work.chatMessages.push({ role: 'ai', html: formatMD(text) })
  scrollDown()
}

async function send(preset?: string) {
  const msg = (preset ?? input.value).trim()
  if (!msg || sending.value) return
  if (!docId.value) {
    addAI("Charge d'abord un PDF pour que je puisse t'aider !")
    return
  }

  sending.value = true
  input.value = ''
  work.chatMessages.push({ role: 'user', html: esc(msg) })

  const aiMsg: ChatMsg = {
    role: 'ai',
    html: '<span class="animate-pulse">▍</span>',
    streaming: true,
  }
  work.chatMessages.push(aiMsg)
  const live = work.chatMessages[work.chatMessages.length - 1]!
  scrollDown()

  try {
    const full = await chatStream(docId.value, msg, work.chatHistory, (fullText) => {
      live.html = formatMD(fullText) + '<span class="animate-pulse">▍</span>'
      scrollDown()
    })
    live.html = formatMD(full)
    live.streaming = false
    work.chatHistory.push({ role: 'user', content: msg }, { role: 'assistant', content: full })
  } catch (e: unknown) {
    live.html = `Erreur : ${esc(e instanceof Error ? e.message : String(e))}`
    live.streaming = false
  } finally {
    sending.value = false
    scrollDown()
  }
}

function autoGrow(e: Event) {
  const el = e.target as HTMLTextAreaElement
  el.style.height = '44px'
  el.style.height = Math.min(el.scrollHeight, 120) + 'px'
}
</script>

<template>
  <div class="flex h-full flex-col rounded-lg border border-gray-200 bg-white">
    <!-- Fil de discussion -->
    <div ref="listRef" class="flex-1 space-y-4 overflow-y-auto p-4">
      <!-- Accueil -->
      <div
        v-if="messages.length === 0"
        class="flex h-full flex-col items-center justify-center gap-3 text-center text-gray-400"
      >
        <div
          class="flex h-14 w-14 items-center justify-center rounded-xl bg-bleu-600 text-2xl text-white"
        > IA
        </div>
        <p class="text-base font-semibold text-gray-700">Tuteur EduIA</p>
        <p class="max-w-xs text-sm leading-relaxed"> Charge un PDF puis pose tes questions : je réponds uniquement à partir du contenu du
          document. La conversation est conservée même si tu changes d'onglet.
        </p>
      </div>

      <!-- Messages -->
      <div
        v-for="(m, i) in messages"
        :key="i"
        class="flex max-w-[85%] gap-2"
        :class="m.role === 'user' ? 'ml-auto flex-row-reverse' : ''"
      >
        <div
          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold"
          :class="m.role === 'ai' ? 'bg-bleu-600 text-white' : 'bg-gray-100 text-gray-500'"
        >
          {{ m.role === 'ai' ? 'IA' : 'Moi' }}
        </div>
        <div
          class="rounded-lg px-3.5 py-2.5 text-sm leading-relaxed [&_p+p]:mt-2 [&_ul]:mt-1 [&_ul]:pl-4"
          :class="
            m.role === 'ai'
              ? 'rounded-tl-sm border border-gray-200 bg-gray-50 text-gray-800'
              : 'rounded-tr-sm bg-bleu-600 text-white'
          "
          v-html="m.html"
        />
      </div>
    </div>

    <!-- Actions rapides -->
    <div v-if="quickActions?.length" class="flex flex-wrap gap-2 border-t border-gray-100 p-2">
      <button
        v-for="qa in quickActions"
        :key="qa.label"
        class="rounded-full border border-gray-200 bg-white px-3 py-1 text-xs text-gray-600 transition hover:border-bleu-400 hover:text-bleu-700"
        :disabled="sending"
        @click="send(qa.prompt)"
      >
        {{ qa.label }}
      </button>
    </div>

    <!-- Saisie -->
    <div class="flex items-end gap-2 border-t border-gray-200 p-3">
      <textarea
        v-model="input"
        data-allow-paste
        rows="1"
        class="h-[44px] max-h-[120px] flex-1 resize-none rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none transition focus:border-bleu-500"
        :placeholder="placeholder || 'Pose une question sur le document…'"
        @keydown.enter.exact.prevent="send()"
        @input="autoGrow"
      />
      <button
        class="rounded-lg bg-bleu-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-bleu-700 disabled:cursor-not-allowed disabled:opacity-40"
        :disabled="sending || !input.trim()"
        @click="send()"
      > Envoyer
      </button>
    </div>
  </div>
</template>
