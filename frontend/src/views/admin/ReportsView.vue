<script setup lang="ts">
// ReportsView.vue — « Suivi & Rapports » (ADMINISTRATEUR).
// Journal chronologique de l'activité pédagogique : chaque devoir publié et
// chaque copie rendue, avec filtre par salle. Utile pour l'audit global.
import { computed, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useSchoolStore } from '@/stores/school'
import { useDevoirsStore } from '@/stores/devoirs'

const auth = useAuthStore()
const school = useSchoolStore()
const devoirs = useDevoirsStore()

/* Périmètre : uniquement les salles du DÉPARTEMENT de l'admin connecté. */
const mySalles = computed(() => (auth.user.id ? school.sallesOfAdmin(auth.user.id) : []))
const mySalleIds = computed(() => mySalles.value.map((x) => x.id))

const filterSalle = ref('')

interface LogEntry {
  ts: number
  icon: string
  text: string
  tag: string
  tagClass: string
  salleId: string
}

const log = computed<LogEntry[]>(() => {
  const entries: LogEntry[] = []

  for (const d of devoirs.devoirs.filter((x) => mySalleIds.value.includes(x.salleId))) {
    entries.push({
      ts: d.createdAt,
      icon: '',
      text: `${school.teacherById(d.teacherId)?.name ?? 'Enseignant'} a publié « ${d.title} » [${d.code}] (${
        d.type === 'qcm' ? 'QCM' : 'Épreuve'
      }) — ${school.salleById(d.salleId)?.name ?? '?'} · ${
        school.matiereById(d.matiereId)?.name ?? '?'
      }`,
      tag: 'Publication',
      tagClass: 'bg-forest-50 text-forest-700',
      salleId: d.salleId,
    })
  }

  for (const s of devoirs.submissions) {
    const d = devoirs.devoirById(s.devoirId)
    if (!d || !mySalleIds.value.includes(d.salleId)) continue
    const perf =
      typeof s.total === 'number' && s.total > 0
        ? `score ${s.score}/${s.total}`
        : typeof s.wordCount === 'number'
          ? `${s.wordCount} mot(s)`
          : ''
    entries.push({
      ts: s.submittedAt,
      icon: '',
      text: `${school.studentById(s.studentId)?.name ?? 'Étudiant'} a rendu « ${d.title} » [${d.code}]${
        perf ? ` — ${perf}` : ''
      }`,
      tag: 'Copie',
      tagClass: 'bg-gray-100 text-gray-600',
      salleId: d.salleId,
    })
  }

  return entries
    .filter((e) => !filterSalle.value || e.salleId === filterSalle.value)
    .sort((a, b) => b.ts - a.ts)
})

function fmt(ts: number) {
  return new Date(ts).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}
</script>

<template>
  <section>
    <h1 class="text-2xl font-bold text-gray-800">Suivi & Rapports</h1>
    <p class="mt-1 text-gray-600"> Journal chronologique des publications de devoirs et des copies rendues.
    </p>

    <div class="mt-5 flex items-center gap-2">
      <label class="text-sm text-gray-600">Filtrer par salle :</label>
      <select
        v-model="filterSalle"
        class="rounded-lg border border-gray-300 px-3 py-1.5 text-sm outline-none focus:border-bleu-500"
      >
        <option value="">Toutes</option>
        <option v-for="s in mySalles" :key="s.id" :value="s.id">{{ s.name }}</option>
      </select>
    </div>

    <div v-if="log.length" class="mt-4 space-y-2">
      <div
        v-for="(e, i) in log"
        :key="i"
        class="flex items-start gap-3 rounded-lg border border-gray-200 bg-white p-3.5"
      >
        <span class="text-lg">{{ e.icon }}</span>
        <div class="flex-1">
          <p class="text-sm text-gray-700">{{ e.text }}</p>
          <p class="mt-0.5 text-xs text-gray-400">{{ fmt(e.ts) }}</p>
        </div>
        <span class="rounded-full px-2.5 py-0.5 text-xs font-medium" :class="e.tagClass">
          {{ e.tag }}
        </span>
      </div>
    </div>
    <p
      v-else
      class="mt-4 rounded-lg border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-400"
    > Aucune activité enregistrée pour l'instant.
    </p>
  </section>
</template>
