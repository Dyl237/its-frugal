<script setup lang="ts">
// SuperAdminView.vue — « Administrateurs » (SUPER ADMIN).
// Le super admin DÉFINIT les administrateurs : nom, département (un admin = chef d'UN
// seul département), matricule de connexion, et leur octroie le mot de passe PAR DÉFAUT
// « admin » (modifiable ensuite par l'admin dans « Sécurité »).
// Sa base affiche aussi les EFFECTIFS par département (enseignants, étudiants), et il
// dispose des droits d'ÉDITION et de SUPPRESSION (suppression = cascade sur le département).
import { computed, ref } from 'vue'
import * as XLSX from 'xlsx'
import { useSchoolStore } from '@/stores/school'
import StatCard from '@/views/StatCard.vue'
import CollapsiblePanel from '@/components/CollapsiblePanel.vue'

const school = useSchoolStore()

/* ── Ajout d'un administrateur (matricule ATTRIBUÉ AUTOMATIQUEMENT) ── */
const newName = ref('')
const newDepartment = ref('')
const addError = ref('')
const lastCreatedAdmin = ref<{ name: string; matricule: string } | null>(null)

function addAdmin() {
  addError.value = ''
  const created = school.addAdmin(newName.value, newDepartment.value)
  if (!created) {
    addError.value =
      'Impossible : ce département a déjà un chef (un admin = un seul département), ou champs invalides.'
    return
  }
  lastCreatedAdmin.value = { name: created.name, matricule: created.matricule }
  newName.value = ''
  newDepartment.value = ''
}

/* ── Édition en ligne ── */
const editingId = ref<string | null>(null)
const editMatricule = ref('')
const editName = ref('')
const editDepartment = ref('')
const editError = ref('')

function startEdit(id: string) {
  const a = school.adminById(id)
  if (!a) return
  editingId.value = id
  editMatricule.value = a.matricule
  editName.value = a.name
  editDepartment.value = a.department
  editError.value = ''
}

function saveEdit() {
  if (!editingId.value) return
  const err = school.updateAdmin(editingId.value, {
    matricule: editMatricule.value,
    name: editName.value,
    department: editDepartment.value,
  })
  if (err) {
    editError.value = err
    return
  }
  editingId.value = null
}

/* ── Suppression / réinitialisation ── */
function removeAdmin(id: string, name: string, department: string) {
  const nb = school.sallesOfAdmin(id).length
  if (
    confirm(
      `Supprimer l'administrateur ${name} ?\nLe département « ${department} » et ses ${nb} salle(s) (étudiants, matières, attributions) seront supprimés.`,
    )
  )
    school.removeAdmin(id)
}

function resetPwd(id: string, name: string) {
  if (
    confirm(
      `Remettre le mot de passe de ${name} au mot de passe PAR DÉFAUT (« admin ») ?\nIl pourra le personnaliser à nouveau dans « Sécurité ».`,
    )
  )
    school.resetAdminPassword(id)
}

/* ── Base GLOBALE des enseignants (créés par le SUPER ADMIN uniquement).
   Matricule ATTRIBUÉ AUTOMATIQUEMENT — le super admin ne saisit que le nom. ── */
const tName = ref('')
const tError = ref('')
const lastCreatedTeacher = ref<{ name: string; matricule: string } | null>(null)

function addTeacher() {
  tError.value = ''
  const t = school.addTeacher(tName.value)
  if (!t) {
    tError.value = 'Nom requis.'
    return
  }
  lastCreatedTeacher.value = { name: t.name, matricule: t.matricule }
  tName.value = ''
}

/* ── Import EN MASSE d'enseignants (CSV / Excel) ──
   Fichier attendu : une colonne NOM (en-tête « nom »/« name » détecté automatiquement,
   sinon colonne A). Le matricule est attribué automatiquement pour chacun. */
const teacherImportInput = ref<HTMLInputElement | null>(null)
const teacherImportReport = ref<{ added: number; skipped: { row: string; reason: string }[] } | null>(null)
const teacherImportError = ref('')

async function onImportTeachersFile(e: Event) {
  teacherImportError.value = ''
  teacherImportReport.value = null
  const file = (e.target as HTMLInputElement).files?.[0]
  if (teacherImportInput.value) teacherImportInput.value.value = ''
  if (!file) return
  try {
    const wb = XLSX.read(await file.arrayBuffer())
    const sheetName = wb.SheetNames[0]
    const sheet = sheetName ? wb.Sheets[sheetName] : undefined
    if (!sheet) throw new Error('Fichier vide.')
    const grid = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, {
      header: 1,
      defval: '',
    }) as (string | number)[][]

    let names = grid.map((r) => String(r[0] ?? '').trim()).filter((n) => n)

    // Détection d'une ligne d'en-tête (nom / name / enseignant...)
    if (names[0] && /nom|name|enseignant/i.test(names[0])) {
      names = names.slice(1)
    }

    if (!names.length) throw new Error('Aucune ligne exploitable (colonne A = nom).')
    teacherImportReport.value = school.bulkAddTeachers(names)
  } catch (err: unknown) {
    teacherImportError.value = err instanceof Error ? err.message : 'Fichier illisible.'
  }
}

/* ── Style des matricules générés automatiquement (préfixes) ── */
const prefixAdmin = ref(school.matriculePrefixes.admin)
const prefixTeacher = ref(school.matriculePrefixes.teacher)
const prefixError = ref('')
const prefixSaved = ref(false)

function savePrefixes() {
  prefixError.value = ''
  prefixSaved.value = false
  const err = school.setMatriculePrefixes(prefixAdmin.value, prefixTeacher.value)
  if (err) {
    prefixError.value = err
    return
  }
  prefixAdmin.value = school.matriculePrefixes.admin
  prefixTeacher.value = school.matriculePrefixes.teacher
  prefixSaved.value = true
}

const editingTeacher = ref<string | null>(null)
const editTMat = ref('')
const editTName = ref('')
const editTError = ref('')

function startEditTeacher(id: string) {
  const t = school.teacherById(id)
  if (!t) return
  editingTeacher.value = id
  editTMat.value = t.matricule
  editTName.value = t.name
  editTError.value = ''
}

function saveTeacher() {
  if (!editingTeacher.value) return
  const err = school.updateTeacher(editingTeacher.value, {
    matricule: editTMat.value,
    name: editTName.value,
  })
  if (err) {
    editTError.value = err
    return
  }
  editingTeacher.value = null
}

function removeTeacher(id: string, name: string) {
  const nb = school.assignments.filter((a) => a.teacherId === id).length
  if (
    confirm(
      `Supprimer l'enseignant ${name} ?\nSes ${nb} attribution(s) de cours seront retirées dans toutes les salles.`,
    )
  )
    school.removeTeacher(id)
}

function assignmentsLabel(teacherId: string): string {
  const list = school.assignments
    .filter((a) => a.teacherId === teacherId)
    .map((a) => {
      const salle = school.salleById(a.salleId)
      const mat = school.matiereById(a.matiereId)
      return salle && mat ? `${salle.name} · ${mat.name}` : ''
    })
    .filter(Boolean)
  return list.length ? list.join(' — ') : 'aucune attribution'
}

/* ── Listes des ÉTUDIANTS : rien / globalité / par département, puis par salle ── */
const selDept = ref('none') // 'none' = ne rien afficher | 'all' = toute la plateforme | adminId
const selSalle = ref('all') // 'all' = toutes les salles du périmètre | salleId

/* Salles disponibles selon le périmètre choisi (pour le second filtre). */
const scopeSalles = computed(() => {
  if (selDept.value === 'none') return []
  if (selDept.value === 'all') return school.salles
  return school.sallesOfAdmin(selDept.value)
})

const deptStudents = computed(() => {
  if (selDept.value === 'none') return []
  let list =
    selDept.value === 'all' ? school.students : school.studentsOfAdmin(selDept.value)
  if (selSalle.value !== 'all') list = list.filter((e) => e.salleId === selSalle.value)
  return list.map((e) => ({ ...e, salle: school.salleById(e.salleId)?.name ?? '?' }))
})

const totals = computed(() => ({
  admins: school.admins.length,
  salles: school.salles.length,
  teachers: school.teachers.length,
  students: school.students.length,
}))
</script>

<template>
  <section>
    <h1 class="text-2xl font-bold text-gray-800">Administrateurs de départements</h1>

    <div class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard label="Administrateurs" :value="totals.admins" hint="départements" />
      <StatCard label="Salles" :value="totals.salles" hint="toutes confondues" />
      <StatCard label="Enseignants" :value="totals.teachers" hint="plateforme entière" />
      <StatCard label="Étudiants" :value="totals.students" hint="plateforme entière" />
    </div>

    <!-- Ajout d'un administrateur (matricule attribué automatiquement) -->
    <div class="mt-6 rounded-lg border border-gray-200 bg-white p-4">
      <p class="mb-3 text-xs font-medium uppercase tracking-wide text-gray-400"> Définir un administrateur — matricule attribué automatiquement (préfixe «
        {{ school.matriculePrefixes.admin }} »), mot de passe par défaut : « admin »
      </p>
      <div class="grid gap-2 sm:grid-cols-[1.3fr_1.3fr_auto]">
        <input
          v-model="newName"
          data-allow-paste
          placeholder="Nom complet"
          class="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-bleu-500"
        />
        <input
          v-model="newDepartment"
          data-allow-paste
          placeholder="Département (ex. Génie Civil)"
          class="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-bleu-500"
          @keydown.enter="addAdmin"
        />
        <button
          class="rounded-lg bg-bleu-600 px-5 text-sm font-semibold text-white hover:bg-bleu-700 disabled:opacity-40"
          :disabled="!newName.trim() || !newDepartment.trim()"
          @click="addAdmin"
        > Ajouter
        </button>
      </div>
      <p v-if="addError" class="mt-2 text-xs text-red-600">{{ addError }}</p>
      <p v-if="lastCreatedAdmin" class="mt-2 text-xs text-bleu-700">
        <strong>{{ lastCreatedAdmin.name }}</strong> créé — matricule attribué :
        <span class="rounded bg-bleu-50 px-1.5 py-0.5 font-mono font-semibold">{{ lastCreatedAdmin.matricule }}</span>
      </p>
    </div>

    <!-- Base des administrateurs -->
    <CollapsiblePanel
      class="mt-5"
      title="Administrateurs"
      :hint="`${school.admins.length} département(s)`"
    >
      <div class="overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-400">
          <tr>
            <th class="px-4 py-3">Matricule</th>
            <th class="px-4 py-3">Nom</th>
            <th class="px-4 py-3">Département</th>
            <th class="px-4 py-3">Enseignants</th>
            <th class="px-4 py-3">Étudiants</th>
            <th class="px-4 py-3">Mot de passe</th>
            <th class="px-4 py-3"></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100">
          <tr v-for="a in school.admins" :key="a.id" class="align-top hover:bg-gray-50">
            <!-- Identité : lecture ou édition -->
            <template v-if="editingId === a.id">
              <td class="px-4 py-2">
                <input
                  v-model="editMatricule"
                  data-allow-paste
                  class="w-full rounded-lg border border-bleu-300 px-2 py-1.5 font-mono text-xs uppercase outline-none focus:border-bleu-500"
                />
              </td>
              <td class="px-4 py-2">
                <input
                  v-model="editName"
                  data-allow-paste
                  class="w-full rounded-lg border border-bleu-300 px-2 py-1.5 text-sm outline-none focus:border-bleu-500"
                />
              </td>
              <td class="px-4 py-2">
                <input
                  v-model="editDepartment"
                  data-allow-paste
                  class="w-full rounded-lg border border-bleu-300 px-2 py-1.5 text-sm outline-none focus:border-bleu-500"
                  @keydown.enter="saveEdit"
                />
                <p v-if="editError" class="mt-1 text-xs text-red-600">{{ editError }}</p>
              </td>
            </template>
            <template v-else>
              <td class="px-4 py-3 font-mono text-xs text-gray-500">{{ a.matricule }}</td>
              <td class="px-4 py-3 font-medium text-gray-800">{{ a.name }}</td>
              <td class="px-4 py-3 text-gray-600">
                {{ a.department }}
                <span class="block text-xs text-gray-400">
                  {{ school.sallesOfAdmin(a.id).length }} salle(s)
                </span>
              </td>
            </template>

            <td class="px-4 py-3 text-gray-700">{{ school.teachersOfAdmin(a.id).length }}</td>
            <td class="px-4 py-3 text-gray-700">{{ school.studentsOfAdmin(a.id).length }}</td>
            <td class="px-4 py-3">
              <span
                class="rounded-full px-2 py-0.5 text-[11px] font-medium"
                :class="a.password ? 'bg-forest-50 text-forest-700' : 'bg-amber-50 text-amber-700'"
              >
                {{ a.password ? 'personnalisé' : 'défaut (admin)' }}
              </span>
            </td>
            <td class="px-4 py-3 text-right text-xs whitespace-nowrap">
              <template v-if="editingId === a.id">
                <button class="mr-2 font-semibold text-bleu-600 hover:underline" @click="saveEdit"> enregistrer
                </button>
                <button class="text-gray-400 hover:underline" @click="editingId = null">annuler</button>
              </template>
              <template v-else>
                <button class="mr-2 text-bleu-600 hover:underline" @click="startEdit(a.id)">
                  éditer
                </button>
                <button
                  v-if="a.password"
                  class="mr-2 text-amber-600 hover:underline"
                  @click="resetPwd(a.id, a.name)"
                > réinit. mdp
                </button>
                <button
                  class="text-red-500 hover:underline"
                  @click="removeAdmin(a.id, a.name, a.department)"
                > supprimer
                </button>
              </template>
            </td>
          </tr>
          <tr v-if="!school.admins.length">
            <td colspan="7" class="px-4 py-6 text-center text-sm text-gray-400"> Aucun administrateur — définis le premier ci-dessus.
            </td>
          </tr>
        </tbody>
      </table>
      </div>
    </CollapsiblePanel>

    <!-- ══ BASE GLOBALE DES ENSEIGNANTS ══ -->
    <h2 class="mt-10 text-lg font-semibold text-gray-800">Base des enseignants</h2>
    
    <div class="mt-3 rounded-lg border border-gray-200 bg-white p-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-xs font-medium uppercase tracking-wide text-gray-400">Ajouter un enseignant</p>
        <button
          class="rounded-lg border border-bleu-200 bg-bleu-50 px-3 py-1.5 text-xs font-semibold text-bleu-700 transition hover:bg-bleu-100"
          @click="teacherImportInput?.click()"
        > Importer CSV / Excel
        </button>
        <input
          ref="teacherImportInput"
          type="file"
          accept=".csv,.xlsx,.xls"
          class="hidden"
          @change="onImportTeachersFile"
        />
      </div>
      <p class="mt-1 mb-2 text-[11px] text-gray-400"> Fichier attendu : une colonne NOM (colonne A ; ligne d'en-tête détectée
        automatiquement). Un matricule est attribué automatiquement à chaque enseignant.
      </p>
      <div class="grid gap-2 sm:grid-cols-[1.6fr_auto]">
        <input
          v-model="tName"
          data-allow-paste
          placeholder="Nom complet de l'enseignant"
          class="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-bleu-500"
          @keydown.enter="addTeacher"
        />
        <button
          class="rounded-lg bg-bleu-600 px-5 text-sm font-semibold text-white hover:bg-bleu-700 disabled:opacity-40"
          :disabled="!tName.trim()"
          @click="addTeacher"
        >
          Ajouter
        </button>
      </div>
      <p v-if="tError" class="mt-2 text-xs text-red-600">{{ tError }}</p>
      <p v-if="lastCreatedTeacher" class="mt-2 text-xs text-bleu-700">
        <strong>{{ lastCreatedTeacher.name }}</strong> créé — matricule attribué :
        <span class="rounded bg-bleu-50 px-1.5 py-0.5 font-mono font-semibold">{{ lastCreatedTeacher.matricule }}</span>
      </p>

      <!-- Rapport d'import -->
      <div
        v-if="teacherImportReport"
        class="mt-3 rounded-lg border border-bleu-100 bg-bleu-50 p-3 text-xs text-bleu-800"
      >
        <strong>{{ teacherImportReport.added }}</strong> enseignant(s) importé(s).
        <template v-if="teacherImportReport.skipped.length">
          {{ teacherImportReport.skipped.length }} ligne(s) ignorée(s) :
          <ul class="mt-1 list-inside list-disc">
            <li v-for="(sk, i) in teacherImportReport.skipped" :key="i">{{ sk.row }} — {{ sk.reason }}</li>
          </ul>
        </template>
      </div>
      <p v-if="teacherImportError" class="mt-2 text-xs text-red-600">{{ teacherImportError }}</p>
    </div>
    <CollapsiblePanel
      class="mt-3"
      title="Enseignants"
      :hint="`${school.teachers.length} enregistré(s)`"
    >
      <div class="overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-400">
          <tr>
            <th class="px-4 py-3">Matricule</th>
            <th class="px-4 py-3">Nom</th>
            <th class="px-4 py-3">Cours attribués (par les chefs)</th>
            <th class="px-4 py-3"></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100">
          <tr v-for="t in school.teachers" :key="t.id" class="align-top hover:bg-gray-50">
            <template v-if="editingTeacher === t.id">
              <td class="px-4 py-2">
                <input
                  v-model="editTMat"
                  data-allow-paste
                  class="w-full rounded-lg border border-bleu-300 px-2 py-1.5 font-mono text-xs uppercase outline-none focus:border-bleu-500"
                />
              </td>
              <td class="px-4 py-2">
                <input
                  v-model="editTName"
                  data-allow-paste
                  class="w-full rounded-lg border border-bleu-300 px-2 py-1.5 text-sm outline-none focus:border-bleu-500"
                  @keydown.enter="saveTeacher"
                />
                <p v-if="editTError" class="mt-1 text-xs text-red-600">{{ editTError }}</p>
              </td>
            </template>
            <template v-else>
              <td class="px-4 py-3 font-mono text-xs text-gray-500">{{ t.matricule }}</td>
              <td class="px-4 py-3 font-medium text-gray-800">{{ t.name }}</td>
            </template>
            <td class="px-4 py-3 text-xs text-gray-500">{{ assignmentsLabel(t.id) }}</td>
            <td class="px-4 py-3 text-right text-xs whitespace-nowrap">
              <template v-if="editingTeacher === t.id">
                <button class="mr-2 font-semibold text-bleu-600 hover:underline" @click="saveTeacher">
                  enregistrer
                </button>
                <button class="text-gray-400 hover:underline" @click="editingTeacher = null">annuler</button>
              </template>
              <template v-else>
                <button class="mr-2 text-bleu-600 hover:underline" @click="startEditTeacher(t.id)">
                  éditer
                </button>
                <button class="text-red-500 hover:underline" @click="removeTeacher(t.id, t.name)">
                  supprimer
                </button>
              </template>
            </td>
          </tr>
          <tr v-if="!school.teachers.length">
            <td colspan="4" class="px-4 py-6 text-center text-sm text-gray-400">
              Aucun enseignant — ajoute le premier ci-dessus.
            </td>
          </tr>
        </tbody>
      </table>
      </div>
    </CollapsiblePanel>

    <!-- ══ ÉTUDIANTS PAR DÉPARTEMENT ══ -->
    <h2 class="mt-10 text-lg font-semibold text-gray-800">Étudiants par département</h2>
    <div class="mt-3 rounded-lg border border-gray-200 bg-white p-4">
      <div class="flex flex-wrap gap-2">
        <select
          v-model="selDept"
          class="w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-bleu-500"
          @change="selSalle = 'all'"
        >
          <option value="none">— Ne rien afficher —</option>
          <option value="all">Toute la plateforme ({{ school.students.length }} étudiant(s))</option>
          <option v-for="a in school.admins" :key="a.id" :value="a.id">
            {{ a.department }} ({{ school.studentsOfAdmin(a.id).length }} étudiant(s))
          </option>
        </select>
        <select
          v-if="selDept !== 'none'"
          v-model="selSalle"
          class="w-full max-w-xs rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-bleu-500"
        >
          <option value="all">Toutes les salles</option>
          <option v-for="sa in scopeSalles" :key="sa.id" :value="sa.id">
            {{ sa.name }} (niveau {{ sa.niveau }})
          </option>
        </select>
      </div>
      <CollapsiblePanel
        v-if="selDept !== 'none'"
        class="mt-3"
        title="Étudiants"
        :hint="`${deptStudents.length} affiché(s)`"
      >
        <div class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-400">
            <tr>
              <th class="px-4 py-2.5">Matricule</th>
              <th class="px-4 py-2.5">Nom</th>
              <th class="px-4 py-2.5">Salle</th>
              <th class="px-4 py-2.5">Compte</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            <tr v-for="e in deptStudents" :key="e.id" class="hover:bg-gray-50">
              <td class="px-4 py-2.5 font-mono text-xs text-gray-500">{{ e.matricule }}</td>
              <td class="px-4 py-2.5 text-gray-800">{{ e.name }}</td>
              <td class="px-4 py-2.5 text-gray-600">{{ e.salle }}</td>
              <td class="px-4 py-2.5">
                <span
                  class="rounded-full px-2 py-0.5 text-[11px] font-medium"
                  :class="e.password ? 'bg-forest-50 text-forest-700' : 'bg-gray-100 text-gray-400'"
                  >{{ e.password ? 'activé' : 'en attente' }}</span
                >
              </td>
            </tr>
            <tr v-if="!deptStudents.length">
              <td colspan="4" class="px-4 py-5 text-center text-xs text-gray-400">
                Aucun étudiant dans ce périmètre.
              </td>
            </tr>
          </tbody>
        </table>
        </div>
      </CollapsiblePanel>
    </div>

    <!-- ══ STYLE DES MATRICULES GÉNÉRÉS AUTOMATIQUEMENT ══ -->
    <h2 class="mt-10 text-lg font-semibold text-gray-800">Style des matricules</h2>
    <div class="mt-3 max-w-lg rounded-lg border border-gray-200 bg-white p-4">
      <div class="grid gap-3 sm:grid-cols-2">
        <div>
          <label class="mb-1 block text-xs font-medium uppercase tracking-wide text-gray-400"> Préfixe administrateurs
          </label>
          <input
            v-model="prefixAdmin"
            data-allow-paste
            placeholder="ex. AD"
            maxlength="6"
            class="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm uppercase outline-none focus:border-bleu-500"
          />
        </div>
        <div>
          <label class="mb-1 block text-xs font-medium uppercase tracking-wide text-gray-400"> Préfixe enseignants
          </label>
          <input
            v-model="prefixTeacher"
            data-allow-paste
            placeholder="ex. ENS"
            maxlength="6"
            class="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm uppercase outline-none focus:border-bleu-500"
          />
        </div>
      </div>
      <button
        class="mt-3 rounded-lg bg-bleu-600 px-5 py-2 text-sm font-semibold text-white hover:bg-bleu-700 disabled:opacity-40"
        :disabled="!prefixAdmin.trim() || !prefixTeacher.trim()"
        @click="savePrefixes"
      > Enregistrer
      </button>
      <p v-if="prefixError" class="mt-2 text-xs text-red-600">{{ prefixError }}</p>
      <p v-if="prefixSaved" class="mt-2 text-xs text-bleu-700">Préfixes mis à jour.</p>
    </div>
  </section>
</template>
