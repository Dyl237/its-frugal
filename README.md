# ITS Frugal — Système Tutoriel Intelligent

Plateforme pédagogique assistée par IA — **un seul projet complet** (frontend Vue 3 +
backend FastAPI + IA locale Ollama), avec hiérarchie complète des rôles :
**Super Admin → Administrateurs de département → Enseignants → Étudiants**.

## Démarrage en une commande

```sh
docker compose up -d --build
```

puis ouvrir **http://localhost:8080** (premier lancement : téléchargement des modèles IA,
voir `docker logs -f eduia-ollama-init`).

- **Super Admin** (mdp par défaut `superadmin`) : définit les administrateurs de
  département (mdp par défaut `admin`), édite, supprime, suit les effectifs.
- **Administrateur** (matricule + mdp) : gère les salles de SON département — étudiants,
  matières, enseignants, attributions, codes de réinitialisation.
- **Enseignant** (matricule + mdp) : choisit salle → matière, charge un ou plusieurs PDF,
  analyse IA, publie des **QCM** générés par l'IA ou des **épreuves** (sujet PDF +
  instructions), suit rendus, performances et rapport de difficultés.
- **Étudiant** (matricule + mdp) : entraînement IA libre ; QCM avec phrases validées
  (en rapport avec la réponse choisie) ; épreuves avec sujet téléchargeable, réponses
  rédigées (anti-copie) et téléchargeables.

➡️ **Tout est détaillé dans `GUIDE_EXECUTION.md`** (installation, déploiement production,
authentification, scénario de test, dépannage).
