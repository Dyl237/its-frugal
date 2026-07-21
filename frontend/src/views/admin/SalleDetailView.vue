<script setup lang="ts">
// SalleDetailView.vue — INTÉRIEUR D'UNE SALLE (ADMINISTRATEUR).
// L'admin observe ou modifie ici toute la base de données de la salle :
//   • ÉTUDIANTS : matricule + nom (un étudiant n'appartient qu'à UNE salle) ;
//   • MATIÈRES  : les matières dispensées dans cette salle ;
//   • ENSEIGNANTS & ATTRIBUTIONS : enseignant existant OU nouveau (matricule + nom),
//     associé aux matières de la salle (un enseignant peut intervenir dans plusieurs salles).
// Bonus : indicateur « compte activé » (mot de passe créé) + réinitialisation du mot de passe.
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import * as XLSX from 'xlsx'
import { useAuthStore } from '@/stores/auth'
import { useSchoolStore, semestersOfLevel } from '@/stores/school'
import { usePresenceStore } from '@/stores/presence'
import CollapsiblePanel from '@/components/CollapsiblePanel.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const school = useSchoolStore()
const presence = usePresenceStore()

const salleId = computed(() => String(route.params.id))
// Garde : un admin n'accède qu'aux salles de SON département.
const salle = computed(() => {
  const s = school.salleById(salleId.value)
  return s && s.adminId === auth.user.id ? s : undefined
})

const students = computed(() => school.studentsOfSalle(salleId.value))
/* Matières CLASSÉES PAR SEMESTRE (puis par nom), pas par ordre d'ajout. */
const matieres = computed(() =>
  [...school.matieresOfSalle(salleId.value)].sort(
    (a, b) => a.semestre - b.semestre || a.name.localeCompare(b.name, 'fr'),
  ),
)
const assignments = computed(() => school.assignmentsOfSalle(salleId.value))

/* ── Formulaires ── */
const stuMatricule = ref('')
const stuName = ref('')
const stuError = ref('')

const newMatiere = ref('')
// Semestres autorisés : déterminés par le NIVEAU DE LA SALLE
// (niveau 1 -> S1/S2, niveau 2 -> S3/S4, ...).
const mySemesters = computed(() =>
  salle.value ? semestersOfLevel(salle.value.niveau) : ([1, 2] as [number, number]),
)
const newSemestre = ref<number | ''>('')

/* Résumé présences pour le chef : séances effectuées + taux global par enseignant. */
const presenceSummary = computed(() => presence.salleSummary(salleId.value, students.value.length).map((r) => ({
    ...r,
    teacher: school.teacherById(r.sheet.teacherId)?.name ?? '?',
    matiere: school.matiereById(r.sheet.matiereId)?.name ?? '?',
  })),
)

// Attribution : enseignant existant OU création d'un nouveau.
const selTeacher = ref('')
const selMatiere = ref('')
const asgError = ref('')

function addStudent() {
  stuError.value = ''
  const created = school.addStudent(salleId.value, stuMatricule.value, stuName.value)
  if (!created) {
    stuError.value = 'Matricule déjà utilisé (un étudiant ne peut appartenir qu\'à une seule salle) ou champs invalides.'
    return
  }
  stuMatricule.value = ''
  stuName.value = ''
}

/* ── IMPORT EN MASSE (CSV / Excel) ─────────────────────────
   Fichier attendu : une colonne MATRICULE et une colonne NOM.
   L'en-tête est détecté automatiquement (« matricule », « nom »...) ;
   sinon : colonne A = matricule, colonne B = nom. */
const importInput = ref<HTMLInputElement | null>(null)
const importReport = ref<{ added: number; skipped: { row: string; reason: string }[] } | null>(null)
const importError = ref('')

async function onImportFile(e: Event) {
  importError.value = ''
  importReport.value = null
  const file = (e.target as HTMLInputElement).files?.[0]
  if (importInput.value) importInput.value.value = ''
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

    let rows = grid
      .map((r) => ({ matricule: String(r[0] ?? '').trim(), name: String(r[1] ?? '').trim() }))
      .filter((r) => r.matricule || r.name)

    // Détection d'une ligne d'en-tête (matricule / nom / name / étudiant…)
    const first = rows[0]
    if (
      first &&
      /matricule|^id$/i.test(first.matricule) &&
      /nom|name|étudiant|etudiant/i.test(first.name)
    ) {
      rows = rows.slice(1)
    }

    if (!rows.length) throw new Error('Aucune ligne exploitable (colonne A = matricule, colonne B = nom).')
    importReport.value = school.bulkAddStudents(salleId.value, rows)
  } catch (err: unknown) {
    importError.value = err instanceof Error ? err.message : 'Fichier illisible.'
  }
}

/* ── ÉDITION EN LIGNE d'un étudiant (nom et/ou matricule) ── */
const editingStudent = ref<string | null>(null)
const editMatricule = ref('')
const editStuName = ref('')
const editStuError = ref('')

function startEditStudent(id: string) {
  const e = school.studentById(id)
  if (!e) return
  editingStudent.value = id
  editMatricule.value = e.matricule
  editStuName.value = e.name
  editStuError.value = ''
}

function saveStudent() {
  if (!editingStudent.value) return
  const err = school.updateStudent(editingStudent.value, {
    matricule: editMatricule.value,
    name: editStuName.value,
  })
  if (err) {
    editStuError.value = err
    return
  }
  editingStudent.value = null
}

function addMatiere() {
  if (newSemestre.value === '') return
  school.addMatiere(salleId.value, newMatiere.value, Number(newSemestre.value))
  newMatiere.value = ''
  // Le semestre choisi RESTE FIXE jusqu'au prochain changement manuel.
}

/* L'admin ATTRIBUE les cours aux enseignants de la base du SUPER ADMIN —
   il ne peut plus en créer lui-même. */
function addAttribution() {
  asgError.value = ''
  const teacherId = selTeacher.value
  if (!teacherId || !selMatiere.value) {
    asgError.value = 'Choisis un enseignant et une matière de la salle.'
    return
  }
  school.addAssignment(teacherId, selMatiere.value)
  selMatiere.value = ''
}

function teacherName(id: string) {
  const t = school.teacherById(id)
  return t ? `${t.name} (${t.matricule})` : '?'
}
function matiereName(id: string) {
  return school.matiereById(id)?.name ?? '?'
}

/* Réinitialisation par CODE : génère un code 6 caractères (24 h, usage unique),
   invalide l'ancien mot de passe, et affiche le code à communiquer à l'utilisateur. */
const lastCode = ref<{ name: string; code: string; expiresAt: number } | null>(null)

function resetPwd(kind: 'student' | 'teacher', id: string, name: string) {
  if (
    !confirm(
      `Réinitialiser le mot de passe de ${name} ?\nSon mot de passe actuel sera invalidé et un code de réinitialisation (valable 24 h) sera généré.`,
    )
  )
    return
  const rc = school.generateResetCode(kind, id)
  if (rc) lastCode.value = { name, code: rc.code, expiresAt: rc.expiresAt }
}

function codeActif(rc: { code: string; expiresAt: number } | null | undefined): boolean {
  return !!rc && Date.now() <= rc.expiresAt
}

function fmtExp(ts: number) {
  return new Date(ts).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}
</script>

<template>
  <section v-if="!salle">
    <p class="rounded-lg bg-red-50 p-4 text-sm text-red-700">Salle introuvable.</p>
  </section>

  <section v-else>
    <!-- En-tête -->
    <button
      class="text-sm text-gray-400 transition hover:text-bleu-600"
      @click="router.push({ name: 'admin-users' })"
    >
      ← Toutes les salles
    </button>
    <div class="mt-2 flex flex-wrap items-center gap-3">
      <h1 class="text-2xl font-bold text-gray-800">{{ salle.name }}</h1>
      <span class="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-500"> base de données de la salle
      </span>
    </div>

    <!-- Dernier code de réinitialisation généré -->
    <div
      v-if="lastCode"
      class="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4"
    >
      <span class="text-xl"></span>
      <div class="flex-1 text-sm text-amber-900"> Code de réinitialisation pour <strong>{{ lastCode.name }}</strong> — à lui communiquer
        (valable jusqu'au {{ fmtExp(lastCode.expiresAt) }}, usage unique) :
      </div>
      <span
        class="rounded-lg border border-amber-300 bg-white px-4 py-2 font-mono text-lg font-bold tracking-[0.3em] text-amber-800"
        >{{ lastCode.code }}</span
      >
      <button class="text-xs text-amber-600 hover:underline" @click="lastCode = null">fermer</button>
    </div>

    <div class="mt-6 grid gap-5 lg:grid-cols-2">
      <!-- ══ ÉTUDIANTS ══ -->
      <div class="rounded-lg border border-gray-200 bg-white p-4 lg:row-span-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-xs font-medium uppercase tracking-wide text-gray-400"> Étudiants de la salle ({{ students.length }})
          </p>
          <button
            class="rounded-lg border border-bleu-200 bg-bleu-50 px-3 py-1.5 text-xs font-semibold text-bleu-700 transition hover:bg-bleu-100"
            @click="importInput?.click()"
          > Importer CSV / Excel
          </button>
          <input
            ref="importInput"
            type="file"
            accept=".csv,.xlsx,.xls"
            class="hidden"
            @change="onImportFile"
          />
        </div>
        <p class="mt-1 text-[11px] text-gray-400"> Fichier attendu : colonne A = matricule, colonne B = nom (ligne d'en-tête détectée
          automatiquement).
        </p>

        <!-- Rapport d'import -->
        <div
          v-if="importReport"
          class="mt-2 rounded-lg border border-bleu-100 bg-bleu-50 p-3 text-xs text-bleu-800"
        >
          <strong>{{ importReport.added }}</strong> étudiant(s) importé(s).
          <template v-if="importReport.skipped.length">
            <p class="mt-1 font-medium text-amber-700">
              {{ importReport.skipped.length }} ligne(s) ignorée(s) :
            </p>
            <ul class="mt-0.5 max-h-24 list-inside list-disc overflow-y-auto text-amber-700">
              <li v-for="(sk, i) in importReport.skipped" :key="i">
                {{ sk.row }} — {{ sk.reason }}
              </li>
            </ul>
          </template>
          <button class="mt-1 text-bleu-600 hover:underline" @click="importReport = null">fermer</button>
        </div>
        <p v-if="importError" class="mt-2 text-xs text-red-600">{{ importError }}</p>

        <div class="mt-3 grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
          <input
            v-model="stuMatricule"
            data-allow-paste
            placeholder="Matricule"
            class="rounded-lg border border-gray-300 px-3 py-2 text-sm uppercase outline-none focus:border-bleu-500"
          />
          <input
            v-model="stuName"
            data-allow-paste
            placeholder="Nom complet"
            class="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-bleu-500"
            @keydown.enter="addStudent"
          />
          <button
            class="rounded-lg bg-bleu-600 px-4 text-sm font-semibold text-white hover:bg-bleu-700 disabled:opacity-40"
            :disabled="!stuMatricule.trim() || !stuName.trim()"
            @click="addStudent"
          >
            +
          </button>
        </div>
        <p v-if="stuError" class="mt-2 text-xs text-red-600">{{ stuError }}</p>

        <CollapsiblePanel class="mt-3" title="Liste des étudiants" :hint="`${students.length}`">
          <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead class="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-400">
              <tr>
                <th class="px-3 py-2.5">Matricule</th>
                <th class="px-3 py-2.5">Nom</th>
                <th class="px-3 py-2.5">Compte</th>
                <th class="px-3 py-2.5"></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="e in students" :key="e.id" class="align-top hover:bg-gray-50">
                <template v-if="editingStudent === e.id">
                  <td class="px-3 py-2">
                    <input
                      v-model="editMatricule"
                      data-allow-paste
                      class="w-full rounded-lg border border-bleu-300 px-2 py-1.5 font-mono text-xs uppercase outline-none focus:border-bleu-500"
                    />
                  </td>
                  <td class="px-3 py-2">
                    <input
                      v-model="editStuName"
                      data-allow-paste
                      class="w-full rounded-lg border border-bleu-300 px-2 py-1.5 text-sm outline-none focus:border-bleu-500"
                      @keydown.enter="saveStudent"
                    />
                    <p v-if="editStuError" class="mt-1 text-xs text-red-600">{{ editStuError }}</p>
                  </td>
                </template>
                <template v-else>
                  <td class="px-3 py-2.5 font-mono text-xs text-gray-500">{{ e.matricule }}</td>
                  <td class="px-3 py-2.5 text-gray-700">{{ e.name }}</td>
                </template>
                <td class="px-3 py-2.5">
                  <span
                    class="rounded-full px-2 py-0.5 text-[11px] font-medium"
                    :class="
                      e.password
                        ? 'bg-forest-50 text-forest-700'
                        : codeActif(e.resetCode)
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-gray-100 text-gray-400'
                    "
                  >
                    {{ e.password ? 'activé' : codeActif(e.resetCode) ? 'code actif' : 'en attente' }}
                  </span>
                </td>
                <td class="px-3 py-2.5 text-right text-xs whitespace-nowrap">
                  <template v-if="editingStudent === e.id">
                    <button class="mr-2 font-semibold text-bleu-600 hover:underline" @click="saveStudent"> enregistrer
                    </button>
                    <button class="text-gray-400 hover:underline" @click="editingStudent = null"> annuler
                    </button>
                  </template>
                  <template v-else>
                    <button class="mr-2 text-bleu-600 hover:underline" @click="startEditStudent(e.id)">
                      éditer
                    </button>
                    <button
                      v-if="e.password || e.resetCode"
                      class="mr-2 text-amber-600 hover:underline"
                      @click="resetPwd('student', e.id, e.name)"
                    >
                      {{ e.resetCode ? 'nouveau code' : 'réinit. mdp' }}
                    </button>
                    <button class="text-red-500 hover:underline" @click="school.removeStudent(e.id)"> retirer
                    </button>
                  </template>
                </td>
              </tr>
              <tr v-if="!students.length">
                <td colspan="4" class="px-3 py-4 text-center text-xs text-gray-400"> Aucun étudiant — ajoute le premier ci-dessus.
                </td>
              </tr>
            </tbody>
          </table>
          </div>
        </CollapsiblePanel>
      </div>

      <!-- ══ MATIÈRES ══ -->
      <div class="rounded-lg border border-gray-200 bg-white p-4">
        <p class="text-xs font-medium uppercase tracking-wide text-gray-400"> Matières de la salle ({{ matieres.length }})
        </p>
        <div class="mt-3 flex gap-2">
          <input
            v-model="newMatiere"
            data-allow-paste
            placeholder="Nom de la matière"
            class="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-bleu-500"
            @keydown.enter="addMatiere"
          />
          <select
            v-model="newSemestre"
            class="rounded-lg border border-gray-300 px-2 py-2 text-sm outline-none focus:border-bleu-500"
          >
            <option value="" disabled>Sem.</option>
            <option v-for="sem in mySemesters" :key="sem" :value="sem">S{{ sem }}</option>
          </select>
          <button
            class="rounded-lg bg-bleu-600 px-4 text-sm font-semibold text-white hover:bg-bleu-700 disabled:opacity-40"
            :disabled="!newMatiere.trim() || newSemestre === ''"
            @click="addMatiere"
          >
            +
          </button>
        </div>
        <p class="mt-1 text-[11px] text-gray-400"> Chef des niveaux {{ mySemesters[0] === 1 ? 1 : mySemesters[1] / 2 }} : semestres
          S{{ mySemesters[0] }} et S{{ mySemesters[1] }} uniquement.
        </p>
        <ul class="mt-3 space-y-1.5">
          <li
            v-for="m in matieres"
            :key="m.id"
            class="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2 text-sm"
          >
            <span class="text-gray-700">
              {{ m.name }}
              <span class="ml-1 rounded-full bg-bleu-50 px-2 py-0.5 text-[11px] font-medium text-bleu-700">S{{ m.semestre }}</span>
            </span>
            <span class="flex items-center gap-3">
              <span class="text-xs text-gray-400">
                {{ school.teachersOfMatiere(m.id).length }} ens.
              </span>
              <button class="text-xs text-red-500 hover:underline" @click="school.removeMatiere(m.id)"> supprimer
              </button>
            </span>
          </li>
          <li v-if="!matieres.length" class="text-xs text-gray-400"> Aucune matière — les enseignants ne pourront pas être attribués.
          </li>
        </ul>
      </div>

      <!-- ══ PRÉSENCES (résumé pour le chef de département) ══ -->
      <div class="rounded-lg border border-gray-200 bg-white p-4 lg:col-span-2">
        <p class="text-xs font-medium uppercase tracking-wide text-gray-400"> Présences — séances effectuées et taux global de la salle
        </p>
        <div v-if="presenceSummary.length" class="mt-3 overflow-hidden rounded-lg border border-gray-200">
          <table class="w-full text-sm">
            <thead class="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-400">
              <tr>
                <th class="px-4 py-2.5">Enseignant</th>
                <th class="px-4 py-2.5">Matière</th>
                <th class="px-4 py-2.5">Séances effectuées</th>
                <th class="px-4 py-2.5">Taux de présence des étudiants</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="r in presenceSummary" :key="r.sheet.id">
                <td class="px-4 py-2.5 text-gray-800">{{ r.teacher }}</td>
                <td class="px-4 py-2.5 text-gray-600">{{ r.matiere }}</td>
                <td class="px-4 py-2.5 text-gray-700">{{ r.seances }}</td>
                <td class="px-4 py-2.5">
                  <span
                    class="rounded-full px-2.5 py-0.5 text-xs font-bold"
                    :class="
                      r.rate === null
                        ? 'bg-gray-100 text-gray-400'
                        : r.rate >= 70
                          ? 'bg-forest-50 text-forest-700'
                          : r.rate >= 40
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-red-50 text-red-600'
                    "
                  >
                    {{ r.rate === null ? '—' : r.rate + '%' }}
                  </span>
                  <span v-if="r.rate !== null" class="ml-2 text-xs text-gray-500">
                    {{ r.avgPresent }}/{{ r.effectif }} présent(s) en moyenne
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="mt-3 text-xs text-gray-400"> Aucune séance de présence enregistrée dans cette salle pour l'instant.
        </p>
      </div>

      <!-- ══ ENSEIGNANTS & ATTRIBUTIONS ══ -->
      <div class="rounded-lg border border-gray-200 bg-white p-4">
        <p class="text-xs font-medium uppercase tracking-wide text-gray-400"> Enseignants de la salle & attributions
        </p>

        <p class="mt-1 text-[11px] text-gray-400">
          Les enseignants sont créés par le SUPER ADMIN — choisis ici dans sa base, puis
          attribue une matière de la salle.
        </p>

        <div class="mt-2 grid gap-2">
          <select
            v-model="selTeacher"
            class="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-bleu-500"
          >
            <option value="" disabled>
              {{ school.teachers.length ? 'Choisir un enseignant…' : 'Aucun enseignant — à créer par le super admin' }}
            </option>
            <option v-for="t in school.teachers" :key="t.id" :value="t.id">
              {{ t.name }} ({{ t.matricule }})
            </option>
          </select>

          <div class="flex gap-2">
            <select
              v-model="selMatiere"
              class="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-bleu-500"
            >
              <option value="" disabled>Matière de cette salle…</option>
              <option v-for="m in matieres" :key="m.id" :value="m.id">{{ m.name }}</option>
            </select>
            <button
              class="rounded-lg bg-bleu-600 px-4 text-sm font-semibold text-white hover:bg-bleu-700 disabled:opacity-40"
              :disabled="!selMatiere || !selTeacher"
              @click="addAttribution"
            > Attribuer
            </button>
          </div>
        </div>
        <p v-if="asgError" class="mt-2 text-xs text-red-600">{{ asgError }}</p>

        <!-- Attributions existantes -->
        <ul class="mt-3 space-y-1.5">
          <li
            v-for="a in assignments"
            :key="a.id"
            class="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2 text-xs"
          >
            <span class="text-gray-700">
              {{ teacherName(a.teacherId) }} → <strong>{{ matiereName(a.matiereId) }}</strong>
            </span>
            <span class="flex items-center gap-2 whitespace-nowrap">
              <button
                v-if="school.teacherById(a.teacherId)?.password || school.teacherById(a.teacherId)?.resetCode"
                class="text-amber-600 hover:underline"
                @click="resetPwd('teacher', a.teacherId, teacherName(a.teacherId))"
              >
                {{ school.teacherById(a.teacherId)?.resetCode ? 'nouveau code' : 'réinit. mdp' }}
              </button>
              <button class="text-red-500 hover:underline" @click="school.removeAssignment(a.id)"> retirer
              </button>
            </span>
          </li>
          <li v-if="!assignments.length" class="text-xs text-gray-400"> Aucun enseignant attribué dans cette salle.
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>
