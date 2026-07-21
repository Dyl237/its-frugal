# TinyTutor × EduIA

Plateforme pédagogique assistée par IA — fusion de **tinytutor** (structure Vue 3 multi-rôles,
style « forest ») et **model_IA / EduIA** (chat sur PDF + génération de QCM via le backend
local `qcm_llama` : FastAPI + Ollama).

- **Enseignant** : choisit sa salle puis sa matière → charge le PDF du cours → l'analyse avec
  l'IA → génère un devoir (**QCM** au nombre de questions désiré, ou **recopie**) → le publie
  aux étudiants de la salle → suit les rendus, performances et un rapport de difficultés.
- **Étudiant** : s'entraîne librement sur ses propres PDF (chat + QCM, sans publication) et
  compose les devoirs reçus (recopie anti-copie, ou QCM « clic + phrase question/réponse »).
- **Administrateur** : gère salles, matières, enseignants, attributions et la base des
  étudiants de chaque salle.

➡️ **Voir `GUIDE_EXECUTION.md` pour l'installation, le backend IA, les comptes de démo et le
scénario de test complet.**

## Démarrage rapide

```sh
npm install
npm run dev        # http://localhost:5173  (backend IA attendu sur http://localhost:8000)
```

## Scripts

```sh
npm run build      # production (type-check inclus)
npm run test:unit  # Vitest
npm run lint       # oxlint + eslint
```
