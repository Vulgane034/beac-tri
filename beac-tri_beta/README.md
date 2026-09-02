# SORTEX — BEAC · Gestion Salle de Tri v2.0
## Direction Nationale Yaoundé

Application web full-stack pour la gestion quotidienne de la salle de tri des billets :
saisie du rendement des agents, utilisation des machines, différences par établissement,
absences, rapports PDF, tableau de bord et analyses IA/ML.

---

## 🏗️ Architecture réelle

```
beac-version_beta/
├── sortex_v2.html          # 🖥️ FRONTEND — application complète (SPA monolithique, ~200 Ko)
├── index.html              # Redirection automatique vers sortex_v2.html
├── assets/                 # Logo BEAC, images
│
├── backend/                # ⚙️ API Node.js / Express (ESM) / Prisma / MySQL
│   ├── src/
│   │   ├── server.js       # Point d'entrée (écoute le port 4000)
│   │   ├── app.js          # Middlewares (helmet, cors, rate-limit, audit) + montage des routes
│   │   ├── config.js       # Lecture des variables d'environnement
│   │   ├── db.js           # Client Prisma
│   │   ├── routes/
│   │   │   ├── auth.js         # Login JWT, gestion des utilisateurs
│   │   │   ├── agents.js       # CRUD agents
│   │   │   ├── days.js         # Journées / mois de travail
│   │   │   ├── entries.js      # Saisie quotidienne par agent
│   │   │   ├── machines.js     # Utilisation des machines
│   │   │   ├── differences.js  # Différences par établissement / agent
│   │   │   ├── absences.js     # Gestion des absences
│   │   │   ├── scan.js         # Upload + OCR local (Tesseract)
│   │   │   ├── reports.js      # Rapports PDF / export
│   │   │   ├── dashboard.js    # KPIs
│   │   │   ├── settings.js     # Paramètres de calcul (formules métier)
│   │   │   ├── audit.js        # Journal d'audit chaîné (traçabilité + /verify)
│   │   │   ├── ml.js           # Analyses & prédictions IA/ML
│   │   │   └── import.js       # Import VBA (.xls/.xlsx/CSV) : preview + apply/*
│   │   ├── services/           # calculations.js · ml.js · pdf.js
│   │   ├── repositories/
│   │   │   └── statsRepo.js    # Séries agent en 1 requête (agrégation + fenêtrage SQL)
│   │   ├── utils/              # logger · metrics · auditChain · loginGuard · passwordPolicy · workday
│   │   └── middleware/
│   │       ├── auth.js         # JWT + RBAC        ├── audit.js  # audit auto (chaîné)
│   │       ├── requestLog.js   # request-id + logs JSON + métriques
│   │       └── error.js        # gestion d'erreurs structurée
│   ├── prisma/
│   │   ├── schema.prisma       # Modèles MySQL (prod)
│   │   ├── schema.dev.prisma   # Modèles SQLite (dev)
│   │   └── seed.js             # Données initiales (comptes, agents, machines…)
│   ├── scripts/                # reset-db · seed · backup · restore · seal-audit
│   ├── test/                   # tests unitaires + intégration (node:test)
│   └── uploads/                # Fichiers scannés (auto-créé)
│
├── docker-compose.yml      # 🐳 Stack complète : MySQL 8 + Backend + Nginx (80/443)
├── nginx.conf              # Nginx : HTTPS/TLS + HSTS, sert le front + proxy /api
├── certs/                  # Certificats TLS (voir certs/README.md ; clés gitignorées)
└── .env.production         # Variables de déploiement Docker (ne pas commiter)
```

> ℹ️ Le frontend est un **fichier HTML unique** (`sortex_v2.html`), sans build ni framework à compiler.
> Il consomme l'API backend via `fetch`.

---

## 🚀 Démarrage rapide (développement local)

### Prérequis
- Node.js 18+
- **Dev** : rien de plus (SQLite intégré) — **Prod** : MySQL 8
- *(optionnel)* Le microservice OCR Python `ocr_server.py` pour le scan de fiches (voir plus bas)

> Le schéma existe en deux versions : `prisma/schema.prisma` (**MySQL, prod**) et
> `prisma/schema.dev.prisma` (**SQLite, dev**). Les commandes `dev:*` ciblent le schéma dev.

### 1) Backend (API)

```bash
cd backend
cp .env.example .env
# Dev  : DATABASE_URL="file:./dev.db"   (déjà par défaut dans .env.example commenté)
# Prod : DATABASE_URL="mysql://USER:PASSWORD@host:3306/beac_tri"

npm install

# — Développement (SQLite) —
npm run dev:setup       # generate + db push + seed (schéma dev SQLite)
npm run dev             # API sur http://localhost:4000  (mode --watch)

# — Production (MySQL) — schéma versionné (prisma/migrations/)
npx prisma generate && npm run db:deploy && npm run db:seed
# ⚠️ En production, TOUJOURS `db:deploy` (migrations versionnées, historisées),
#    jamais `db push`. Nouvelle évolution de schéma : `npm run db:migrate:new -- --name <nom>`
#    au labo, puis `db:deploy` sur chaque environnement (test → prod → agences).

npm test                # 58 tests (unitaires + intégration)
```

### 2) Frontend

Le frontend est un simple fichier statique. Servez-le avec n'importe quel serveur HTTP :

```bash
# Depuis la racine du projet
npx serve -p 5500 .
# → App sur http://localhost:5500  (redirige vers sortex_v2.html)
```

> Un profil de lancement Claude Code est déjà fourni dans `.claude/launch.json`
> (`npx serve -p 5500 .`).

---

## 🐳 Déploiement en production (Docker)

Toute la stack se lance en une commande :

```bash
docker compose up -d
```

| Service | Image | Port | Rôle |
|---|---|---|---|
| `db`       | mysql:8.0        | 3306 | Base de données `beac_tri` |
| `backend`  | build ./backend  | 4000 | API Node.js/Express |
| `frontend` | nginx:1.25-alpine | 80  | Sert `sortex_v2.html` + proxy `/api` |

Variables configurables (via `.env` ou l'environnement) : `DB_ROOT_PASSWORD`, `DB_PASSWORD`,
`JWT_SECRET`, `SERVER_IP`. Voir `docker-compose.yml`.

---

## 🔑 Comptes initiaux (après `npm run db:seed`)

| Utilisateur  | Mot de passe  | Rôle        |
|---|---|---|
| admin        | Admin@2026    | ADMIN       |
| superviseur  | Super@2026    | SUPERVISOR  |
| saisie       | Saisie@2026   | DATA_ENTRY  |

> ⚠️ Changez ces mots de passe et `JWT_SECRET` avant toute mise en production.

---

## 📷 Module Scan — OCR 100 % local · ⏸️ DÉSACTIVÉ VOLONTAIREMENT

> **Statut : hors périmètre pour le moment.** La première implémentation (Tesseract)
> fournissait un taux d'extraction insuffisant pour le niveau d'exigence métier
> (une extraction erronée = une erreur de saisie déguisée). Le module est désactivé
> en attendant une alternative à fortes performances et cohérence métier élevée.
> L'API `/api/scan` reste en place et se dégrade proprement (message explicite).

Principe cible (inchangé) : microservice OCR **local** (`ocr_server.py`), **non** une
API externe. 👉 **Aucune donnée ne sort du réseau BEAC.**

1. **Photographiez / scannez** une fiche papier BEAC (saisie, absences, machines, différences)
2. **Sélectionnez** le type de fiche dans l'application
3. **Uploadez** l'image (JPG, PNG, WEBP ou PDF, max 15 Mo)
4. Le service **Tesseract** analyse l'image et extrait les données
5. **Vérifiez** les données extraites avant application
6. **Appliquez** pour enregistrer en base

### Configuration
- Le backend contacte le service OCR à l'URL définie par `OCR_SERVICE_URL`
  (par défaut `http://localhost:5050`).
- Lancez le microservice `ocr_server.py` séparément pour activer le scan.

---

## 📋 Principaux groupes d'endpoints

Toutes les routes sont préfixées par `/api`.

| Base | Description |
|---|---|
| `/api/health`      | Liveness (le process répond) |
| `/api/ready`       | Readiness (ping base de données) |
| `/api/metrics`     | Métriques Prometheus (à restreindre au réseau interne) |
| `/api/auth`        | Connexion (JWT), gestion des utilisateurs |
| `/api/import`      | Import de fichiers VBA (.xls/.xlsx/CSV) : aperçu + application |
| `/api/agents`      | CRUD agents |
| `/api/days`        | Journées / mois de travail |
| `/api/entries`     | Saisie quotidienne par agent |
| `/api/machines`    | Utilisation des machines |
| `/api/differences` | Différences par établissement / agent |
| `/api/absences`    | Gestion des absences (+ récap mensuel) |
| `/api/scan`        | Upload et OCR local des fiches |
| `/api/reports`     | Rapports et export PDF |
| `/api/dashboard`   | KPIs du tableau de bord |
| `/api/settings`    | Paramètres de calcul (formules métier) |
| `/api/audit`       | Journal d'audit / traçabilité |
| `/api/ml`          | Analyses IA/ML : analyse salle, analyse agent, prédiction |

---

## 🛡️ Rôles et permissions

| Action | VIEWER | DATA_ENTRY | SUPERVISOR | ADMIN |
|---|---|---|---|---|
| Consulter | ✅ | ✅ | ✅ | ✅ |
| Saisir (entries, machines, diff.) | ❌ | ✅ | ✅ | ✅ |
| Scanner & appliquer | ❌ | ✅ | ✅ | ✅ |
| Valider une journée | ❌ | ❌ | ✅ | ✅ |
| Supprimer une absence | ❌ | ❌ | ✅ | ✅ |
| Gérer agents / utilisateurs / paramètres | ❌ | ❌ | ❌ | ✅ |

---

## 🔒 Sécurité intégrée (modèle DICP)

**Confidentialité**
- **TLS/HTTPS** (Nginx) : redirection 80→443, TLS 1.2/1.3, **HSTS** — voir `certs/README.md`
- Authentification **JWT** + contrôle des rôles (**RBAC**), mots de passe **bcrypt**
- **Politique de mot de passe** (≥10, maj/min/chiffre/spécial) + **verrouillage de compte** (5 échecs → 15 min)
- **Helmet** + **CORS** configurable ; secrets hors code (`.env`, `.gitignore`)
- OCR **local** : aucune donnée sensible envoyée à un service tiers

**Intégrité**
- **Validation Zod** sur toutes les écritures ; requêtes **paramétrées** (Prisma)
- **Verrou** des journées validées/clôturées ; imports **transactionnels** (tout ou rien)

**Preuve / Traçabilité**
- **Journal d'audit inaltérable** : chaînage cryptographique (SHA-256), vérifiable via
  `GET /api/audit/verify` (complet) ou `?fromId=` (incrémental). Sceller au déploiement : `npm run audit:seal`

**Disponibilité**
- **Rate limiting** (login 15/15min, global 300/min), readiness DB, arrêt propre, sauvegardes

---

## 📥 Import depuis l'application VBA

Migration des données de l'ancien système (`.xls` / `.xlsx` / CSV) via l'onglet **Import VBA** :
**aperçu** du classeur → **mapping visuel** des colonnes (avec auto-détection) → **intégration transactionnelle**.

Types pris en charge : saisies quotidiennes, agents (référentiel), machines, différences, absences.
Endpoints : `POST /api/import/preview`, `POST /api/import/apply/{entries|agents|machines|differences|absences}`.
Mode **strict** (défaut) : la moindre erreur annule tout l'import.

---

## 📈 Observabilité & exploitation

- **Logs structurés JSON** (niveau via `LOG_LEVEL`) avec **identifiant de requête** (`X-Request-Id`, repris s'il est fourni) — corrélation client ↔ serveur ↔ audit.
- **Métriques** Prometheus sur `GET /api/metrics` (compteurs par statut, durées, uptime, mémoire).
- **Sauvegarde / restauration** : `npm run backup` / `node scripts/restore.js <fichier>` (SQLite dev & MySQL prod). Runbook + cron : `backend/BACKUP.md`.

---

## ✅ Tests

```bash
cd backend && npm test     # 58 tests (unitaires + intégration)
```
Couvre : formules métier (briques, rendement, absentéisme, différences), ML (z-score, WMA,
prédiction salle), chaînage d'audit, politique/verrouillage mot de passe, routes (auth, RBAC,
validation, verrou journée) et import VBA (preview, apply, rollback strict).
