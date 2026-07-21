# GUIDE D'EXÉCUTION — ITS Frugal (Système Tutoriel Intelligent)

Système Tutoriel Intelligent assisté par IA locale, livré comme **UN SEUL projet complet** :

```
tinytutor-eduia/
├── docker-compose.yml   ← tout démarrer en UNE commande
├── frontend/            ← application Vue 3 (fusion tinytutor + interface EduIA)
├── backend/             ← API FastAPI EduIA (upload PDF, chat RAG, génération QCM)
└── GUIDE_EXECUTION.md   ← ce guide
```

Origine de la fusion :

| Projet d'origine | Ce qu'il apporte |
|---|---|
| **tinytutor** (Vue 3 + Tailwind) | Structure : rôles (étudiant / enseignant / admin), routing sécurisé, anti-copie, style « forest » (conservé partout) |
| **model_IA / EduIA** (frontend HTML) | Fonctionnalités IA : chat sur PDF en streaming + génération de QCM — réécrites en composants Vue au thème tinytutor |
| **backend/** (nouveau) | Le zip `model_IA` ne contenait que le frontend ; ce backend FastAPI + Ollama a été créé pour respecter exactement le contrat d'API attendu |

---

## 1. Démarrage rapide (recommandé) — Docker uniquement

**Prérequis : Docker Desktop** (moteur Linux sous Windows), rien d'autre.

```bash
cd tinytutor-eduia
docker compose up -d --build
```

Ce que ça lance :

| Service | URL | Rôle |
|---|---|---|
| `frontend` | **http://localhost:8080** | Interface TinyTutor × EduIA |
| `api` | http://localhost:8000 | Backend EduIA (docs auto : http://localhost:8000/docs) |
| `ollama` | http://localhost:11434 | Modèles IA locaux |
| `ollama-init` | (ponctuel) | Télécharge `nomic-embed-text` + `llama3.2:3b` puis s'arrête |

⚠️ **Premier lancement** : `ollama-init` télécharge ~2,3 Go de modèles. Suivre la progression :

```bash
docker logs -f eduia-ollama-init
```

Tant que les modèles ne sont pas prêts, le badge en haut de l'interface affiche
« IA hors ligne » ; il passe à « **IA connectée** » automatiquement (vérification toutes les 15 s).

Commandes utiles :

```bash
docker compose ps            # état des services
docker compose logs -f api   # logs du backend
docker compose down          # tout arrêter
docker compose down -v       # tout arrêter + supprimer les modèles téléchargés
```

> **Important** : lancer `docker compose` **depuis le dossier `tinytutor-eduia/`**
> (là où se trouve `docker-compose.yml`), sinon Docker affiche
> `no configuration file provided: not found`.

## 2. Déploiement sur serveur (PRODUCTION)

Configuration dédiée : **`docker-compose.prod.yml`** — un seul port public (80),
architecture sécurisée :

```
navigateur ──► frontend (nginx :80) ──► /api ──► api (FastAPI) ──► ollama
```

- **Ollama et l'API ne sont jamais exposés publiquement** (réseau interne Docker) ;
- le frontend est construit avec `VITE_API_URL=/api` (chemin **relatif**) : nginx fait
  reverse proxy vers le backend → **aucun CORS**, fonctionne quel que soit le domaine
  ou l'IP du serveur, streaming du chat préservé (`proxy_buffering off`).

Sur le serveur (VPS Ubuntu/Debian avec Docker installé) :

```bash
# 1) Copier le projet sur le serveur (git clone, scp, rsync…)
scp -r tinytutor-eduia user@SERVEUR:~/

# 2) Lancer en mode production
cd ~/tinytutor-eduia
docker compose -f docker-compose.prod.yml up -d --build

# 3) Suivre le téléchargement des modèles (premier lancement)
docker logs -f eduia-ollama-init
```

L'application est alors disponible sur `http://IP_DU_SERVEUR` (ou ton domaine).

**Dimensionnement** : `llama3.2:3b` demande ~4 Go de RAM libres (8 Go de RAM serveur
recommandés) ; CPU suffisant, GPU optionnel (si GPU NVIDIA : décommenter la section
`deploy` du service ollama et installer le NVIDIA Container Toolkit).

**HTTPS (recommandé)** : placer un Caddy ou un certbot devant le port 80 — par exemple
Caddy en deux lignes de `Caddyfile` (`mondomaine.com { reverse_proxy localhost:80 }`)
gère les certificats automatiquement. Si le port 80 est pris par Caddy, changer le
mapping du frontend en `"8080:80"` dans `docker-compose.prod.yml`.

**Mises à jour** : `git pull` (ou re-copie) puis
`docker compose -f docker-compose.prod.yml up -d --build`. Les modèles Ollama sont
conservés dans le volume `ollama_models`.

> ✅ **Multi-utilisateurs** : toutes les données pédagogiques (comptes, salles, devoirs,
> copies, présences) sont dans la **base PostgreSQL partagée** côté serveur — un devoir
> publié par le professeur atteint immédiatement les étudiants sur tous les appareils.



Utile pour modifier le code frontend avec rechargement instantané.

```bash
# 1) Backend + IA via Docker (sans le frontend conteneurisé)
docker compose up -d ollama ollama-init api

# 2) Frontend en mode dev (Node.js ≥ 20.19 requis)
cd frontend
npm install
npm run dev        # → http://localhost:5173
```

L'URL du backend est configurable : copier `frontend/.env.example` en `frontend/.env`
et ajuster `VITE_API_URL` (défaut : `http://localhost:8000`).

Autres scripts frontend : `npm run build` (production, type-check inclus),
`npm run test:unit` (Vitest), `npm run lint`.

## 4. Contrat d'API du backend

| Méthode | Endpoint | Rôle |
|---|---|---|
| GET | `/health` | 200 si Ollama répond, 503 sinon (pilote le badge frontend) |
| POST | `/document/upload` | **un ou plusieurs** PDF (`files[]`) fusionnés → `{doc_id, filenames, word_count}` |
| POST | `/chat` | `{doc_id, message, history}` → réponse **streamée** ancrée sur le document |
| POST | `/qcm/generate` | FormData `files[], difficulte, nb_questions, verifier` → `{job_id}` |
| GET | `/qcm/jobs/{job_id}` | `{status: pending\|done\|error, result?, error?}` |

Le chat utilise un RAG léger : découpage du PDF en passages, embeddings
`nomic-embed-text`, sélection des passages les plus pertinents, génération `llama3.2:3b`.
L'option « vérifier la cohérence » fait relire chaque question par le modèle.

## 5. Authentification & rôles

**Hiérarchie** : Super Admin → Administrateurs (un par **département**) → Enseignants → Étudiants.
Tous les mots de passe sont stockés **hachés** (SHA-256 + sel), jamais en clair.

| Rôle | Identifiant | Mot de passe |
|---|---|---|
| **Super Admin** | onglet « 🛡️ Super Admin » | `superadmin` par défaut — modifiable dans « 🔒 Sécurité » |
| **Administrateur** | son **matricule** (défini par le super admin) | `admin` par défaut (octroyé par le super admin) — modifiable dans « 🔒 Sécurité » |
| **Enseignant** | son **matricule** | créé par lui-même à la 1re connexion |
| **Étudiant** | son **matricule** | créé par lui-même à la 1re connexion |

Le rôle est détecté automatiquement depuis le matricule (connexion unifiée).

**Réinitialisations :**
- Étudiants/enseignants : l'admin génère un **code temporaire** (6 caractères, 24 h,
  usage unique) depuis la salle ; l'utilisateur le saisit puis crée un nouveau mot de passe.
- Administrateurs : le **super admin** remet leur mot de passe au défaut « admin ».

**Plateforme VIERGE** : aucune donnée pré-remplie. Au premier démarrage, seul le
**Super Admin** peut se connecter (mot de passe par défaut `superadmin`, à changer dans
« Sécurité »). Chaîne de mise en route : Super Admin → crée les chefs de département
(mdp par défaut `admin`) → chaque chef crée ses salles (avec niveau), étudiants
(saisie ou import CSV/Excel — fichier d'exemple fourni : `exemple_import_etudiants.csv`),
matières et enseignants.

> **BASE PARTAGÉE (PostgreSQL)** : toutes les données (comptes, salles, matières,
> devoirs, présences) sont stockées **côté serveur** dans PostgreSQL — chaque appareil
> (PC, téléphones) voit la MÊME base, synchronisée automatiquement toutes les 4 s.
> Au premier démarrage, la base est VIDE (aucune donnée de démonstration). Les clés de
> données sont VERSIONNÉES (« school.v2 », …) : un appareil resté sur une ancienne
> version en cache ne peut pas réinjecter d'anciennes données. Remise à zéro totale de
> la base à tout moment : `docker exec eduia-db psql -U eduia -d eduia -c "TRUNCATE kv;"`
> Les données survivent aux redémarrages (volume Docker `pg_data`).

## 6. Parcours complet (scénario de test)

### 6.1 Super Admin
1. Onglet « 🛡️ Super Admin », mot de passe `superadmin`.
2. « Administrateurs » : définir un admin (matricule + nom + **département** — un admin est
   chef d'un seul département) → mot de passe par défaut « admin » octroyé automatiquement.
3. Droits d'**édition** (nom, département) et de **suppression** (cascade sur le
   département) ; **réinit. mdp** remet le défaut « admin » ; effectifs (enseignants,
   étudiants) affichés par département.

### 6.2 Administrateur (de département)
1. Connexion par **matricule** + mot de passe (`admin` par défaut) —
   à personnaliser dans « 🔒 Sécurité ».
2. « Département » : créer une salle puis **entrer dedans** : étudiants (matricule + nom),
   matières, enseignants & attributions, codes de réinitialisation.
   - **Import en masse** : bouton « 📥 Importer CSV / Excel » — fichier avec colonne A =
     matricule, colonne B = nom (en-tête détecté automatiquement) ; rapport d'import avec
     lignes ignorées (doublons/invalides). Un fichier d'exemple est fourni :
     `exemple_import_etudiants.csv`.
   - **Édition** : bouton ✏️ sur chaque étudiant pour modifier son nom et/ou son matricule
     (unicité vérifiée).
3. « Enseignants » : **base de données des enseignants** du département — identité éditable,
   **matières dispensées salle par salle** (attributions retirables), état du compte et
   codes de réinitialisation.
4. « Vue globale » / « Suivi & Rapports » : limités à SON département.

### 6.3 Enseignant
1. Connexion par matricule — création du mot de passe à la 1re fois.
2. Contexte : salle → matière (badge 📍 pour changer).
3. « Cours & IA » : **un ou plusieurs PDF** → analyse (chat) ou devoir :
   - **QCM** : 3–20 questions, difficulté, vérification → aperçu → publier ;
   - **Épreuve** : charger le **sujet (PDF, max 4 Mo)** + rédiger les **instructions** →
     aperçu du sujet → publier.
   Le travail survit aux changements d'onglets ; une génération lancée continue en fond.
   Chaque devoir publié reçoit automatiquement un **identifiant unique** lisible
   (ex. `QCM-K3F9ZA`, `EPR-M2X81B`), affiché partout (tableaux de bord, performances,
   journal, en-tête du devoir étudiant, fichier de réponses téléchargé).
4. « Performances » : rendus/non-rendus ; QCM notés automatiquement (taux d'échec par
   question + suggestions) ; copies d'épreuve lisibles (correction manuelle).

### 6.4 Étudiant
1. Connexion par matricule — création du mot de passe à la 1re fois.
2. « Entraînement IA » : ses propres PDF, chat + QCM d'entraînement (jamais publié).
3. Devoirs (depuis le tableau de bord — l'onglet redondant a été supprimé) :
   - **QCM** : ① cliquer la réponse, ② rédiger la phrase « question + réponse » —
     la phrase est **validée** : elle doit reprendre le contenu de la réponse choisie
     (bordure ambre + message tant que ce n'est pas le cas) ;
   - **Épreuve** : instructions du professeur + **sujet PDF consultable et téléchargeable** ;
     réponses rédigées dans la zone de saisie (copier-coller interdit) ; bouton
     « 📥 Télécharger mes réponses » (.txt) disponible ;
   - bouton d'envoi activé **automatiquement** quand tout est rempli — envoi définitif.

### 6.4 bis Nouveautés de gestion
- **Salles classées par NIVEAU** : le chef de département choisit le **niveau (1 à 5)**
  à la création de chaque salle (il peut donc gérer plusieurs niveaux) ; les salles sont
  regroupées par niveau, et les matières d'une salle se classent par **semestre** parmi
  les deux du niveau (niveau n : S2n-1 et S2n). Le champ semestre **reste fixe** après
  chaque ajout de matière.
- **Éditions** : l'admin modifie nom/matricule des étudiants (salle) et des enseignants
  (onglet « Enseignants ») ; le super admin modifie nom/matricule des administrateurs.
- **Export** : l'enseignant télécharge sa liste de présence en **CSV**
  (Matricule;Nom;P1..Pn;Total).
- **Taux de présence** : l'étudiant voit son taux **par matière** ; le chef de
  département voit, par enseignant, les séances effectuées et le **taux de présence des
  étudiants** (taux + nombre moyen de présents / effectif de la salle).

### 6.4 ter Rôles affinés & multi-salles
- **Enseignants créés par le SUPER ADMIN uniquement** (section « Base des enseignants » :
  ajout, édition nom/matricule, suppression avec retrait des attributions). Le chef de
  département ne crée plus d'enseignant : il ATTRIBUE les cours en choisissant dans
  cette base (salle → « Enseignants & attributions »).
- **Super admin — étudiants par département** : sélecteur de département → liste
  complète (matricule, nom, salle, état du compte).
- **Matières classées par SEMESTRE** (puis par nom), partout — plus par ordre d'ajout.
- **Devoir multi-salles** : à la publication, l'enseignant peut cocher les autres salles
  où il dispense LA MÊME matière — un devoir (ID unique) est créé par salle. Les
  réceptions (tableau de bord et Performances) sont CLASSÉES PAR SALLE.

### 6.4 quater Confort d'affichage
- **Filtres des listes (super admin)** : la liste des étudiants s'affiche au choix —
  « Ne rien afficher », « Toute la plateforme » (globalité), par département, puis
  filtrable par salle.
- **Tableaux réductibles** : chaque long tableau (administrateurs, enseignants,
  étudiants, feuille de présence, devoirs publiés) se réduit d'un clic
  (« Réduire / Afficher ») et, une fois ouvert, sa hauteur est plafonnée avec un
  défilement interne — la page ne s'allonge plus.

### 6.5 Présence par QR code
- **Enseignant** (onglet « Présence », contexte salle · matière) : « Démarrer la séance »
  affiche un QR code **régénéré toutes les 15 s** (+ code manuel de secours) et crée
  automatiquement une colonne Pn. Le tableau montre 1/0 par étudiant, le total de chaque
  étudiant sur le nombre de séances, et permet uniquement de **supprimer une colonne**
  (renumérotation automatique : supprimer P2 fait de P3 le nouveau P2) — jamais de
  modifier une valeur.
- **Étudiant** : dès qu'une séance est active dans sa salle, le bouton « Faire acte de
  présence » apparaît sur son tableau de bord ; il active le scanner caméra (ou saisit le
  code manuel si la caméra est indisponible) ; si le code correspond à celui du prof à cet
  instant, il est marqué présent et le scanner se referme. Son **taux de présence** est
  affiché sur son tableau de bord.
- **Chef de département** : dans chaque salle, tableau « Présences » — nombre de séances
  effectuées par enseignant et taux de présence global de la salle.
- Note : la caméra exige un contexte sécurisé (localhost ou HTTPS) ; sur http://IP en
  réseau local, utiliser le code manuel.
- **Multi-appareils** : grâce à la base partagée PostgreSQL, le scénario réel fonctionne :
  le prof affiche le QR sur le PC, l'étudiant se connecte depuis son téléphone
  (http://IP-du-PC:8080, même Wi-Fi) et fait acte de présence.
  Le frontend proxifie /api vers le backend (nginx) : UN SEUL port public (8080).
  Une seule règle pare-feu suffit :
  `netsh advfirewall firewall add rule name="ITS Frugal" dir=in action=allow protocol=TCP localport=8080`
- **Suppression en cascade** : supprimer une salle (ou un chef de département, qui
  entraîne ses salles) purge aussi côté serveur toutes les métadonnées associées :
  devoirs, copies, feuilles et séances de présence.

### 6.6 Dates limites & retards
L'enseignant peut fixer une **date limite (date + heure)** à la publication. L'étudiant la
voit sur son tableau de bord et dans le devoir (alerte si dépassée) ; les copies envoyées
après la limite apparaissent **en rouge** avec le badge « EN RETARD » dans les réceptions
du professeur.

### 6.7 Niveaux & semestres
Le super admin attribue à chaque chef de département un **niveau (1 à 5)** ; les matières
qu'il crée sont classées par **semestre** parmi les deux de son niveau (niveau 1 : S1/S2,
niveau 2 : S3/S4, … niveau 5 : S9/S10).

### 6.8 Vérification IA des phrases (QCM)
La phrase « question + réponse » de l'étudiant est **analysée par l'IA** (bouton
« Vérifier ma phrase (IA) ») : elle doit reformuler la question et reprendre la réponse
choisie ; verdict et commentaire s'affichent, et l'envoi n'est possible que si toutes les
phrases sont validées (repli heuristique local si l'IA est hors ligne). Le rapport de
l'enseignant porte uniquement sur les **QCM** : compréhension des notions, question par
question.

## 6.9 COMPILATION PAS À PAS (procédure sans conflit)

1. **Arrêter et retirer l'ancienne pile** (les données des volumes sont conservées) :
   ```powershell
   cd <dossier-du-projet>\its-frugal
   docker compose down
   docker rm -f eduia-frontend eduia-api eduia-ollama eduia-ollama-init eduia-db eduia-postgres 2>$null
   ```
2. **Construire et lancer** :
   ```powershell
   docker compose up -d --build
   ```
3. **Vérifier les modèles IA** (premier lancement : téléchargement ~2,3 Go) :
   ```powershell
   docker logs -f eduia-ollama-init     # attendre « Modèles prêts. »
   docker exec eduia-ollama ollama list # doit lister llama3.2:3b et nomic-embed-text
   ```
4. **Vérifier l'API et la base** :
   ```powershell
   curl http://localhost:8080/api/health   # {"status":"ok",...}
   docker logs eduia-api --tail 5
   ```
5. **Ouvrir l'application** : http://localhost:8080 puis **Ctrl+F5** (vider le cache).
6. **Accès téléphone** (même Wi-Fi) : `ipconfig` → IPv4 du PC ; une seule règle pare-feu
   (PowerShell administrateur) :
   ```powershell
   netsh advfirewall firewall add rule name="ITS Frugal" dir=in action=allow protocol=TCP localport=8080
   ```
   puis http://IP-du-PC:8080 sur le téléphone.

**Si l'IA ne répond pas** : `docker exec eduia-ollama ollama list` (modèles présents ?),
`docker logs eduia-api --tail 20` (warmup/connexion Ollama), et patienter ~30 s après le
démarrage (préchargement du modèle). Après une veille de Windows, si la page ne charge
plus : `docker compose down` → `wsl --shutdown` → relancer Docker Desktop →
`docker compose up -d`.

## 7. Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| `no configuration file provided: not found` | `docker compose` lancé hors du dossier du projet | `cd tinytutor-eduia` puis relancer |
| Badge « IA hors ligne » | Modèles en cours de téléchargement ou Ollama arrêté | `docker logs -f eduia-ollama-init`, puis `docker compose ps` |
| Génération QCM en erreur | Modèles absents | `docker compose run --rm ollama-init` |
| Port 8080/8000/11434 déjà pris | Autre service local | Modifier le mapping de ports dans `docker-compose.yml` |
| Enseignant sans salle proposée | Aucune attribution | Admin → Établissement → Attributions |
| Étudiant absent à la connexion | Non enregistré dans la salle | Admin → Établissement → Base des étudiants |
| PDF refusé à l'upload | PDF scanné (image, sans texte) | Utiliser un PDF avec texte sélectionnable |

## 8. Limites connues & pistes

- **Authentification** : hachage SHA-256 + sel côté client, sessions locales par appareil ;
  piste production : jetons de session côté serveur (JWT) + HTTPS.
- **Caméra du scanner QR** : nécessite un contexte sécurisé (localhost ou HTTPS) ; en
  HTTP réseau local, la saisie du code manuel prend le relais — piste : certificat TLS.
- **Synchronisation** : interrogation périodique (4 s) ; piste : WebSocket pour du temps réel.
- **IA locale (CPU)** : `llama3.2:3b` est un bon compromis frugalité/qualité ; sur une
  machine avec GPU, un modèle plus grand améliorerait les QCM et l'analyse des phrases.
