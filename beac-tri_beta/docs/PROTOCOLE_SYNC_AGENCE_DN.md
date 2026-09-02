# Protocole de synchronisation Agence → Direction Nationale (DN)

**SORTEX v2 — Déploiement national multi-agences**
Version 1.2 — Juillet 2026

> **Historique**
> - v1.0 : conception initiale (local-first, paquets chaînés, mode valise)
> - v1.1 : paquets ABSENCE dédiés avec suppression tracée · synchronisation des
>   paramètres de calcul · gestion des horloges · transfert résumable par chunks ·
>   procédure de quarantaine · mobilité des agents · référentiel établissements
>   national · chiffrement post-quantique (TLS hybride ML-KEM)
> - v1.2 : **missions de complément d'effectif** (déploiement partiel d'un agent
>   dans une autre agence, rendement attribué à l'agence d'origine) — §3.2, §4.4,
>   §7.2

---

## 1. Objectifs et principes directeurs

| # | Principe | Conséquence technique |
|---|---|---|
| P1 | **Local-first** : chaque agence est la source de vérité de ses propres données | L'agence fonctionne à 100 % sans réseau. La DN ne fait que **recevoir** (lecture seule sur les données agences) |
| P2 | **Jamais de goulot d'étranglement** : aucune opération métier (saisie, validation, rapport) ne dépend de la DN | Synchronisation **asynchrone** en tâche de fond, jamais dans le chemin critique |
| P3 | **Résilience réseau** (instabilité sous-régionale) | File d'attente locale persistante (outbox), reprise automatique, transferts résumables par chunks, mode dégradé par fichier |
| P4 | **Intégrité prouvable** | Paquets chaînés SHA-256 (même principe que l'audit existant), vérification **avant** toute écriture — une coupure brutale ne peut jamais produire de données corrompues, seulement un paquet re-demandé |
| P5 | **Idempotence** : renvoyer un paquet déjà reçu est sans effet | Clés métier + numéro de séquence, jamais les IDs auto-incrémentés locaux |
| P6 | **Pas de conflits par construction** | Les données sont partitionnées par agence ; deux agences ne modifient jamais la même ligne |
| P7 | **Confidentialité durable** (menace *harvest now, decrypt later*) | TLS hybride post-quantique + AES-256 pour les fichiers (voir §8) |

---

## 2. Topologie

```
   Agence Douala          Agence Garoua         Agence Bafoussam   ...
  ┌──────────────┐       ┌──────────────┐      ┌──────────────┐
  │ Stack Docker │       │ Stack Docker │      │ Stack Docker │
  │ MySQL local  │       │ MySQL local  │      │ MySQL local  │
  │ + Outbox     │       │ + Outbox     │      │ + Outbox     │
  └──────┬───────┘       └──────┬───────┘      └──────┬───────┘
         │ push HTTPS (async, retry)  │                │
         └──────────────┬─────────────┴────────────────┘
                        ▼
              ┌───────────────────────┐
              │   DN Yaoundé (hub)    │
              │  /api/sync/ingest     │
              │  Inbox + consolidation│
              │  Dashboards nationaux │
              └───────────────────────┘
```

- **Sens montant (obligatoire)** : agence → DN. Données métier consolidées.
- **Sens descendant (optionnel, phase 2)** : DN → agences. Référentiels partagés
  (liste des établissements, paramètres de calcul harmonisés). Versionné, appliqué
  à la prochaine connexion.
- L'agence pilote (Yaoundé) tourne sur sa **propre instance agence**, distincte de
  l'instance DN, même si elles sont hébergées sur le même site.

---

## 3. Prérequis : dimension « agence » dans le schéma

Nouveau modèle et champs à ajouter **avant** toute synchronisation :

```prisma
model agence {
  id        Int      @id @default(autoincrement())
  code      String   @unique   // "YDE", "DLA", "GOU", "BAF", "NGD", "BER"
  name      String
  isPilote  Boolean  @default(false)
  isActive  Boolean  @default(true)
  createdAt DateTime @default(now())
}
```

- Chaque instance agence connaît son identité via `AGENCE_CODE` (variable d'environnement).
- Sur l'instance **agence**, les tables locales n'ont pas besoin de porter `agenceId`
  (tout appartient à l'agence). C'est le **paquet de synchronisation** qui porte le code.
- Sur l'instance **DN**, toutes les tables consolidées portent `agenceId` et les
  contraintes d'unicité deviennent composites :
  `@@unique([agenceId, matricule])` (agents), `@@unique([agenceId, workMonthId, workDate])`
  (journées), etc.
- `user.agenceId` côté DN : un utilisateur DN a un périmètre (une agence ou `NATIONAL`).
- **Absences** : ajout d'un identifiant stable `absenceUid` (UUID généré à la création,
  côté agence) — nécessaire pour tracer modifications et suppressions (§4.3).

### 3.1 Cas particuliers des référentiels

- **Agents — mobilité inter-agences** : le matricule BEAC est **national**. Un agent
  muté (ex. DLA → GOU) apparaît légitimement sous deux agences avec le même matricule.
  La DN le traite comme une **mobilité** (deux affectations successives du même agent),
  pas comme un doublon : l'identité nationale est le matricule, l'affectation est
  `(agenceId, matricule, isActive)`. Les rapports nationaux par agent agrègent par
  matricule toutes agences confondues. Deux formes de mobilité, à ne pas confondre :
  la **mutation** (définitive, changement d'affectation) et la **mission** (temporaire,
  bornée par des dates, rendement attribué à l'agence d'origine — voir §3.2).
- **Établissements — référentiel national** : les établissements (banques remettantes)
  sont les mêmes dans tout le pays. Côté DN, le référentiel est **dédupliqué par nom**
  (unicité nationale sur `name`), pas par agence. Une divergence d'orthographe entre
  agences (« AFRILAND » / « Afriland First Bank ») est signalée à l'application comme
  anomalie à arbitrer, pas fusionnée silencieusement.
- **Paramètres de calcul (`calculationsetting`)** : chaque agence pousse ses settings
  actifs dans ses paquets REFERENTIAL. La DN les conserve **par agence** et affiche un
  **avertissement de comparabilité** sur tout rapport consolidé lorsque deux agences
  divergent sur une formule (des rendements calculés différemment ne sont pas
  comparables — la DN doit le savoir et le montrer).

### 3.2 Missions de complément d'effectif (déploiement partiel)

Un agent peut être envoyé temporairement dans une autre agence pour renforcer
l'effectif. Règle métier : **la production est physiquement réalisée dans l'agence
d'accueil, mais le rendement individuel de l'agent est attribué à son agence
d'origine.** Le protocole sépare donc strictement deux dimensions :

| Dimension | Attribuée à | Justification |
|---|---|---|
| Volumes de la salle (billets traités, utilisation machines, différences) | Agence d'**accueil** | Réalité physique de la salle de tri — les billets ont été triés là |
| Rendement individuel de l'agent (et son absentéisme) | Agence d'**origine** | Réalité RH — l'agent appartient à son agence d'origine, sa hiérarchie y évalue sa performance |

Chaque billet n'est ainsi compté **qu'une seule fois** dans les totaux nationaux.

**Modèle `mission`** (présent sur les deux instances concernées + DN) :

```prisma
model mission {
  id            Int      @id @default(autoincrement())
  missionUid    String   @unique          // UUID généré par l'agence qui crée l'enregistrement
  matricule     String                    // identité nationale de l'agent
  agenceOrigine String                    // code agence d'origine
  agenceAccueil String                    // code agence d'accueil
  sens          String                    // "DEPART" (saisi à l'origine) | "ARRIVEE" (saisi à l'accueil)
  refOrdre      String   @default("")     // référence de l'ordre de mission papier
  debutAt       DateTime
  finAt         DateTime?                 // null = mission en cours, fin non connue
  motif         String   @default("Complément d'effectif")
  status        String   @default("ACTIVE")  // PLANNED | ACTIVE | CLOSED
  createdAt     DateTime @default(now())
}
```

**Déroulement — conçu pour fonctionner sans réseau :**

1. **Départ (agence d'origine)** : sur la base de l'ordre de mission, un SUPERVISOR
   enregistre la mission (`sens: "DEPART"`). L'agent passe localement en statut
   « en mission » : il n'apparaît plus dans la saisie quotidienne de l'origine, et
   ses journées de mission ne comptent **ni** en absence **ni** en présence locale
   (catégorie propre dans les rapports d'absentéisme : « en mission »).
2. **Arrivée (agence d'accueil)** : un SUPERVISOR enregistre l'arrivée
   (`sens: "ARRIVEE"`) avec le matricule national — cela crée (ou réactive)
   localement la fiche de l'agent, marquée `enMission: true, agenceOrigine: "DLA"`.
   **Aucune des deux agences n'a besoin du réseau ni de l'autre pour démarrer.**
3. **Saisie** : l'agent en mission est saisi normalement dans les journées de
   l'agence d'accueil. Ses lignes `dailyentry` et `differenceagent` portent le
   `missionUid` de l'enregistrement ARRIVEE — l'attribution est ainsi explicite
   et insensible aux modifications ultérieures des dates de mission.
4. **Synchronisation** : les enregistrements de mission voyagent en paquets
   `kind: "MISSION"` (§4.4) ; les saisies voyagent dans les paquets WORKDAY normaux
   de l'agence d'accueil, avec leur `missionUid`.
5. **Rapprochement (DN)** : la DN lie les deux moitiés (DEPART/ARRIVEE) par
   `matricule + chevauchement de dates` — voir §7.2. Un écart (arrivée sans départ,
   dates incohérentes, saisies hors période de mission) est une **anomalie signalée**,
   jamais bloquante.
6. **Retour du rendement vers l'origine** : la DN redescend vers l'agence d'origine
   les lignes de rendement de ses agents en mission (paquets `MISSION_FEEDBACK`,
   canal descendant). Les rapports locaux de l'origine affichent alors ces lignes
   marquées « en mission à GOU » ; tant que le réseau n'a pas permis la redescente,
   ils affichent « en mission — données en attente de consolidation ».
7. **Clôture** : au retour de l'agent, chaque agence clôt sa moitié (statut CLOSED,
   `finAt` renseigné). L'agent redevient saisissable à l'origine, désactivé à l'accueil.

---

## 4. Unités de synchronisation

### 4.1 Paquet WORKDAY — la journée validée

L'unité principale est la **journée de travail validée** (`workday.status ∈ {VALIDATED, CLOSED}`).
C'est le point de contrôle métier naturel : les données d'une journée validée sont
figées (verrou existant), donc stables et cohérentes.

```jsonc
{
  "protocol": "sortex-sync/1",
  "agence": "DLA",
  "seq": 142,                        // n° de séquence monotone, propre à l'agence
  "prevHash": "sha256:…",            // hash du paquet seq 141 → chaînage
  "kind": "WORKDAY",                 // WORKDAY | ABSENCE | REFERENTIAL | MISSION | AUDIT | FULL_EXPORT
  "generatedAt": "2026-07-22T18:05:00Z",   // horloge locale — indicatif (voir §4.5)
  "appVersion": "2.0.3",
  "payload": {
    "workday":     { "workDate": "2026-07-22", "status": "VALIDATED",
                     "validatedAt": "…", "validatedBy": "superviseur_dla" },
    "workmonth":   { "year": 2026, "month": 7, "label": "Juillet 2026" },
    "entries":     [ { "matricule": "A0123", "recognized": 41500, "sortedState": …,
                       "legalHours": 8, "notes": "" },
                     { "matricule": "B0789", "missionUid": "e7d4…",   // agent en mission (§3.2)
                       "recognized": 38200, … }, … ],
    "machineUsages":       [ { "machineCode": "BPS-01", "bills10000": …, … }, … ],
    "differenceAgents":    [ { "matricule": "A0123", "minus10000": …, … }, … ],
    "differenceEstablishments": [ { "establishmentName": "AFRILAND", "nbDifferences": …, … }, … ]
  },
  "hash": "sha256:…"                 // SHA-256 du paquet canonique (hors champ hash)
}
```

**Règles de contenu :**
- **Jamais d'ID auto-incrémenté local** dans le payload. Les références utilisent les
  **clés métier** : `agent.matricule`, `machine.code`, `establishment.name`.
- Un paquet re-généré pour la même journée (cas : journée réouverte par un ADMIN puis
  revalidée) reçoit un **nouveau seq** ; côté DN il **remplace** la version précédente
  (upsert par clé métier `agence + workDate`), l'historique des versions restant tracé
  dans l'inbox.

### 4.2 Paquet REFERENTIAL

Émis dès qu'un référentiel change (agents, machines, établissements, **paramètres de
calcul**), et **avant** tout paquet WORKDAY qui en dépend (garanti par l'ordre des
séquences). Contient l'état complet du référentiel concerné (snapshot, pas de delta —
plus simple et idempotent par nature).

### 4.3 Paquet ABSENCE — cycle de vie complet, indépendant des journées

Les absences ont un `debutAt`/`finAt` qui peut chevaucher plusieurs jours ou mois :
elles n'appartiennent à aucune journée. Elles voyagent donc dans des paquets dédiés,
déclenchés à la **création, modification ou suppression** :

```jsonc
{
  "kind": "ABSENCE",
  "payload": {
    "ops": [
      { "op": "upsert", "absenceUid": "b3f2…", "matricule": "A0456",
        "motif": "…", "debutAt": "…", "finAt": "…", "minutes": 0, "jours": 2,
        "comment": "", "createdBy": "saisie_dla" },
      { "op": "delete", "absenceUid": "c9a1…", "deletedBy": "superviseur_dla",
        "deletedAt": "…" }                       // tombstone : la suppression est un fait tracé
    ]
  }
}
```

- L'`absenceUid` (UUID généré localement à la création) est la clé stable — le couple
  `(matricule, debutAt)` ne convient pas car il peut changer lors d'une correction.
- Une suppression est une **opération à part entière** (tombstone), appliquée et
  auditée côté DN — jamais une disparition silencieuse.

### 4.4 Paquet MISSION — déploiement partiel d'un agent (§3.2)

Émis à la création, modification ou clôture d'un enregistrement de mission
(DEPART côté origine, ARRIVEE côté accueil) :

```jsonc
{
  "kind": "MISSION",
  "payload": {
    "ops": [
      { "op": "upsert", "missionUid": "e7d4…", "matricule": "B0789",
        "agenceOrigine": "DLA", "agenceAccueil": "GOU", "sens": "ARRIVEE",
        "refOrdre": "OM-2026-0147", "debutAt": "…", "finAt": null,
        "motif": "Complément d'effectif", "status": "ACTIVE" }
    ]
  }
}
```

- Les **deux** agences émettent chacune leur moitié (DEPART / ARRIVEE) par leur
  propre flux — la DN rapproche (§7.2).
- Les saisies de l'agent en mission voyagent dans les paquets **WORKDAY normaux de
  l'agence d'accueil**, chaque ligne portant le `missionUid` (cf. exemple §4.1) —
  pas de paquet spécial pour les saisies.
- Sens descendant : la DN émet des paquets `MISSION_FEEDBACK` vers l'agence
  d'origine (rendement de ses agents en mission), via le canal descendant.

### 4.5 Paquet AUDIT (recommandé)

Extraits du journal d'audit chaîné de l'agence. Permet à la DN de vérifier à distance
l'intégrité de la chaîne d'audit de chaque agence (double niveau de preuve).

### 4.6 Horloges

Les horloges d'agence ne sont **pas de confiance** :
- L'ordre des données est porté par `seq` (monotone, attribué en transaction locale —
  jamais deux paquets avec le même seq même en cas de validations simultanées).
- Côté DN, la date de référence d'un paquet est `receivedAt` (horloge DN).
  `generatedAt` est conservé à titre indicatif.
- Un écart `|receivedAt − generatedAt|` > 10 min (hors période hors-ligne connue)
  est journalisé comme **anomalie d'horloge** et visible sur l'écran de supervision.
- Recommandation d'exploitation : NTP sur toutes les instances (serveur NTP interne BEAC).

### 4.7 Déclenchement

1. **À la validation d'une journée** (hook sur `PATCH /api/days/:id/validate`) →
   génération immédiate du paquet WORKDAY dans l'outbox.
2. **À chaque écriture** sur absences / référentiels / settings / missions → paquet
   ABSENCE, REFERENTIAL ou MISSION (avec regroupement : les écritures rapprochées
   < 5 min sont regroupées dans un seul paquet).
3. **Cron quotidien** (ex. 18h30) → rattrapage : toute donnée modifiée non encore
   empaquetée est empaquetée.
4. **Manuel** : bouton « Synchroniser maintenant » (rôle SUPERVISOR+).

La génération du paquet est une **transaction locale** ; elle n'implique aucun appel réseau.

---

## 5. Files locales : outbox / inbox

### 5.1 Côté agence — `syncoutbox`

```prisma
model syncoutbox {
  id          Int      @id @default(autoincrement())
  seq         Int      @unique          // monotone, sans trou (attribué en transaction)
  kind        String                    // WORKDAY | ABSENCE | REFERENTIAL | MISSION | AUDIT
  refKey      String                    // ex. "2026-07-22" ou "referential:agents"
  payload     String   @db.LongText     // paquet JSON complet
  hash        String
  prevHash    String
  status      String   @default("PENDING")  // PENDING | SENT | ACKED | FAILED
  attempts    Int      @default(0)
  lastError   String   @default("")
  createdAt   DateTime @default(now())
  ackedAt     DateTime?
}
```

Rétention : les paquets ACKED sont purgés après 90 jours (configurable). Rien n'est
jamais purgé avant ACK. L'outbox vit dans la même base MySQL locale → couverte par
les sauvegardes existantes (`npm run backup`).

### 5.2 Côté DN — `syncinbox` + `syncstate`

```prisma
model syncinbox {
  id         Int      @id @default(autoincrement())
  agenceId   Int
  seq        Int
  kind       String
  refKey     String
  payload    String   @db.LongText
  hash       String
  status     String   @default("RECEIVED") // RECEIVED | APPLIED | REJECTED | QUARANTINED
  errorMsg   String   @default("")
  receivedAt DateTime @default(now())
  appliedAt  DateTime?

  @@unique([agenceId, seq])              // idempotence : un seq ne s'applique qu'une fois
}

model syncstate {
  agenceId     Int      @id
  lastSeq      Int      @default(0)      // dernier seq appliqué (ou mis en quarantaine)
  lastHash     String   @default("")     // pour vérifier le chaînage du prochain paquet
  lastSyncAt   DateTime?
  lagDays      Int      @default(0)      // calculé : retard en journées non reçues
  clockSkewMs  Int      @default(0)      // dernier écart d'horloge observé
}
```

**Séparation réception / application** : l'endpoint d'ingestion écrit dans `syncinbox`
et répond immédiatement (ACK). L'**application** en base consolidée est un worker
séparé. Ainsi, même une erreur d'application côté DN ne bloque jamais l'envoi des
agences (P2).

---

## 6. Transport

### 6.1 Mode nominal : push HTTPS

```
POST https://dn.beac.local/api/sync/ingest
Authorization: Bearer <token-agence>        (JWT de service, ou mTLS — voir §8)
Content-Type: application/json
```

Réponses :

| Code | Signification | Action agence |
|---|---|---|
| `200 {acked: seq}` | Paquet reçu et enregistré | Marquer ACKED, envoyer le suivant |
| `200 {acked: seq, duplicate: true}` | Déjà reçu (renvoi) | Marquer ACKED — idempotence |
| `409 {expectedSeq: n}` | Trou de séquence (la DN attend n < seq) | Renvoyer à partir de n |
| `422` | Paquet invalide (schéma/hash) | Marquer FAILED, alerte des deux côtés ; la file de l'agence est bloquée sur ce seq (l'ordre prime) → **procédure de quarantaine §7.1** |
| `426` | Version de protocole trop ancienne | Alerte locale explicite ; paquets conservés en attente (aucune perte) |
| `5xx / timeout` | DN indisponible | Retry avec backoff exponentiel (1 min → 2 → 5 → 15 → 60, plafond 1 h), sans limite de durée |

**Émetteur** (worker dans le backend agence) :
- Envoie les paquets **dans l'ordre des seq**, un par un (ou par lots de N avec ordre garanti).
- `GET /api/sync/cursor` sur la DN retourne `{lastSeq}` pour l'agence → permet la
  reprise exacte après toute coupure, même longue.
- Un paquet est marqué SENT à l'envoi, ACKED **uniquement** à réception de l'accusé.
  Une coupure entre les deux → le paquet est renvoyé au cycle suivant, et la DN le
  déduplique (`duplicate: true`). **Aucune fenêtre de perte ni de doublon.**

**Intégrité face aux coupures brutales** : un paquet tronqué par une coupure réseau
échoue à la vérification `sha256(paquet) === hash` côté DN et n'est **jamais écrit**
en base — il est simplement re-demandé. La corruption par arrêt brutal est
structurellement impossible : c'est l'atomicité paquet + hash qui protège, pas la
chance.

### 6.2 Transferts volumineux : upload résumable par chunks

Pour les objets dépassant **10 Mo** (bootstrap FULL_EXPORT — potentiellement des
centaines de Mo —, gros paquets AUDIT), l'envoi monolithique sur lien instable risque
le « transfert qui n'aboutit jamais » (chaque coupure fait tout recommencer). Ces
objets passent par un canal résumable, inspiré du protocole standard *tus* :

```
POST   /api/sync/upload                 → crée une session { uploadId, chunkSize: 5 Mo,
                                          totalSize, globalHash }
PATCH  /api/sync/upload/:id/chunk/:n    → envoie le chunk n (avec son hash SHA-256 propre)
GET    /api/sync/upload/:id/status      → { received: [0..47], missing: [48..93] }
POST   /api/sync/upload/:id/complete    → assemblage + vérification du hash global
```

- Chaque chunk (~5 Mo) porte son **propre SHA-256**, vérifié à réception : un chunk
  corrompu par une coupure est rejeté individuellement et renvoyé seul.
- Après toute coupure, l'émetteur interroge `/status` et **reprend au premier chunk
  manquant** — jamais de retour à zéro (équivalent de `curl -C -`, mais avec
  intégrité vérifiée par morceau, ce que la reprise byte-level seule ne garantit pas).
- L'assemblage final n'est accepté que si le hash global correspond ; le fichier
  assemblé entre ensuite dans le pipeline normal (§7).
- Les sessions d'upload inachevées expirent après 30 jours.

Les paquets incrémentaux quotidiens (quelques dizaines de Ko) n'utilisent **pas** ce
canal : à cette taille, l'atomicité tout-ou-rien du §6.1 est plus simple et aussi sûre.

### 6.3 Mode dégradé : export/import fichier (« valise »)

Pour une agence coupée du réseau plusieurs jours (réalité sous-régionale) :

1. Agence : `npm run sync:export` → fichier `sortex-sync_DLA_seq120-142.ssx`
   (archive JSON des paquets PENDING, **chiffrée** AES-256-GCM avec la clé partagée
   agence↔DN, hash global signé).
2. Transfert par tout moyen (clé USB dans la valise courrier BEAC, e-mail interne).
3. DN : import du fichier via l'écran « Synchronisation » (ou `npm run sync:import <fichier>`).
   Le fichier passe par **le même pipeline** que le mode HTTPS (mêmes contrôles seq,
   hash, chaînage) — un paquet importé par fichier puis re-reçu par HTTPS est
   simplement dédupliqué.
4. Au retour du réseau, l'agence interroge `GET /api/sync/cursor` et constate que
   ses paquets sont déjà ACKED côté DN → outbox mise à jour.

### 6.4 Initialisation d'une agence (bootstrap)

- **Agence pilote (données existantes)** : `npm run sync:bootstrap` génère un paquet
  `kind: "FULL_EXPORT"` (tous les référentiels + toutes les journées validées
  historiques), transféré par le canal résumable §6.2 (ou par fichier §6.3), puis la
  synchro incrémentale prend le relais à partir du seq suivant.
- **Nouvelle agence** : seq démarre à 1, premier paquet = REFERENTIAL complet.

---

## 7. Application côté DN (worker de consolidation)

Pour chaque paquet de `syncinbox` en statut RECEIVED, dans l'ordre `(agenceId, seq)` :

1. **Vérifier le chaînage** : `paquet.prevHash === syncstate.lastHash`, et
   `sha256(paquet) === paquet.hash`. Échec → REJECTED + alerte (tentative d'altération
   ou corruption).
2. **Valider le schéma** (Zod, comme le reste du backend).
3. **Résoudre les clés métier → IDs DN** : upsert des référentiels
   (`agenceId + matricule` pour agents, `agenceId + code` pour machines, `name`
   national pour établissements — cf. §3.1).
4. **Appliquer en transaction** :
   - WORKDAY : upsert `workmonth`, `workday`, puis remplacement intégral des lignes
     filles de la journée (delete + insert dans la transaction — sémantique « la
     dernière version validée de la journée fait foi »).
   - ABSENCE : application des `ops` dans l'ordre (upsert par `absenceUid`,
     delete = tombstone tracé).
   - REFERENTIAL : upsert du snapshot ; détection des divergences de settings (§3.1).
   - MISSION : upsert par `missionUid`, puis rapprochement (§7.2).
5. Marquer APPLIED, avancer `syncstate.lastSeq / lastHash`, journaliser dans
   l'audit DN (`action: "SYNC_APPLY", entity: "DLA/2026-07-22"`).

Une erreur à l'étape 3–4 → REJECTED + alerte, le worker **passe à l'agence suivante**
(une agence en erreur ne bloque pas les autres), mais reste bloqué pour cette agence
jusqu'à résolution.

### 7.1 Procédure de quarantaine (déblocage d'une file)

Un paquet définitivement invalide (bug de version, donnée corrompue à la source)
bloquerait indéfiniment la file de son agence. Procédure de sortie, **réservée à un
ADMIN DN**, entièrement auditée :

1. L'ADMIN DN examine le paquet REJECTED (payload conservé dans l'inbox).
2. S'il est irrécupérable : action « **mettre en quarantaine** » → statut QUARANTINED,
   le curseur `syncstate` avance (`lastSeq = seq`, `lastHash = hash du paquet
   quarantainé` — le chaînage des paquets suivants reste donc vérifiable).
3. Le paquet quarantainé est conservé indéfiniment pour analyse (jamais supprimé).
4. L'agence est notifiée : elle **ré-émet les données concernées sous un nouveau seq**
   après correction locale (ex. réouverture + revalidation de la journée).
5. **Jamais de ré-émission sous le même seq** : un seq consommé l'est définitivement
   (le chaînage l'exige).

Entrées d'audit générées : `SYNC_QUARANTINE` (DN) et `SYNC_REEMIT` (agence).

### 7.2 Rapprochement et attribution des missions

À réception des paquets MISSION et des WORKDAY contenant des lignes à `missionUid`,
la DN applique :

1. **Liaison des moitiés** : un DEPART (origine) et une ARRIVEE (accueil) sont liés
   par `matricule` + chevauchement de dates + codes agences croisés. Les deux
   `missionUid` sont associés dans une table de liaison DN.
2. **Attribution** (cf. tableau §3.2) :
   - Les lignes `dailyentry`/`differenceagent` portant un `missionUid` comptent dans
     les **volumes de salle** de l'agence d'accueil, et dans le **rendement
     individuel** rattaché à l'agence d'origine (marquage « en mission à X »).
   - Les rapports nationaux par agent (agrégation par matricule) restent inchangés :
     ils voient toutes les lignes de l'agent, où qu'elles aient été produites.
   - L'absentéisme de l'agent pendant la mission (constaté à l'accueil) est
     rattaché de la même façon à l'agence d'origine.
3. **Redescente** : la DN génère les paquets `MISSION_FEEDBACK` vers l'agence
   d'origine (lignes de rendement consolidées de ses agents en mission), via le
   canal descendant. Idempotents, chaînés par agence destinataire, mêmes garanties
   que le flux montant.
4. **Anomalies signalées (jamais bloquantes)** :
   - ARRIVEE sans DEPART correspondant après 7 jours (ou l'inverse) ;
   - saisies d'un même matricule dans **deux agences le même jour** (double
     comptage potentiel — l'alerte prime, les données restent visibles) ;
   - saisies à `missionUid` hors de la période `debutAt`/`finAt` de la mission ;
   - mission ACTIVE au-delà de `finAt` + 7 jours sans clôture.

---

## 8. Sécurité

### 8.1 Authentification et autorisation

| Aspect | Mesure |
|---|---|
| Authentification | Un **compte de service par agence** (`sync_dla`, …) avec rôle dédié `SYNC_AGENT`, JWT longue durée renouvelé, ou **mTLS** si l'infra PKI BEAC le permet (préférable) |
| Autorisation | Le token de l'agence X ne peut pousser **que** des paquets `agence: X` (contrôle strict à l'ingestion) |
| Rotation | Clés/tokens de service renouvelés annuellement ou sur incident ; procédure documentée dans le runbook |
| Rate limiting | L'endpoint `/api/sync/ingest` a son propre bucket (ex. 60 paquets/min/agence), hors du rate limit global |
| Non-rejeu | Unicité `(agenceId, seq)` + chaînage `prevHash` |

### 8.2 Chiffrement — y compris post-quantique

La menace dimensionnante pour une banque centrale est *harvest now, decrypt later* :
du trafic capturé aujourd'hui, déchiffré dans 10–15 ans par un ordinateur quantique.
Les données d'émission monétaire ayant une durée de confidentialité longue, le
protocole intègre la protection post-quantique **là où elle est utile** — et
uniquement là :

| Composant | Vulnérabilité quantique | Mesure |
|---|---|---|
| Fichiers valise (§6.3) | ❌ Aucune — AES-256-GCM à clé pré-partagée résiste (Grover : sécurité effective ~128 bits, suffisante) | Déjà post-quantique, rien à changer |
| Chaînage SHA-256 (paquets + audit) | ❌ Aucune en pratique | Rien à changer |
| **TLS — échange de clés** (ECDHE/RSA) | ✅ **Le maillon faible** | **Hybride X25519 + ML-KEM-768** (Kyber, NIST FIPS 203) au niveau Nginx — supporté nativement par OpenSSL ≥ 3.5 / Nginx récent, par simple configuration |
| Signatures (JWT, mTLS) | ✅ À terme seulement | Migration ML-DSA (Dilithium, FIPS 204) en phase ultérieure — non urgent : une signature ne protège pas de la capture passive, et sa falsification exige l'ordinateur quantique *au moment* de l'attaque |

**Principes non négociables :**
- Mode **hybride** obligatoire (classique + post-quantique combinés) : si l'un des
  deux algorithmes se révélait faible, l'autre protège seul.
- **Jamais d'implémentation cryptographique maison** : uniquement les primitives
  standardisées NIST via OpenSSL/bibliothèques éprouvées, activées par configuration.
- Les instances dont la pile ne supporte pas encore ML-KEM négocient le TLS classique
  (dégradation contrôlée, journalisée) — la mise à niveau de la pile est un objectif
  d'exploitation, pas un prérequis bloquant.

### 8.3 Intégrité de bout en bout

Double chaînage indépendant : chaîne des **paquets** (§4) et chaîne d'**audit**
interne de chaque agence (existante), vérifiable par la DN via les paquets AUDIT.
Altérer une donnée a posteriori exigerait de casser les deux chaînes de manière
cohérente, côté agence et côté DN.

---

## 9. Supervision de la synchronisation (écran DN)

Tableau de bord « État du réseau » à la DN :

| Agence | Dernier paquet reçu | Dernière journée consolidée | Retard (j) | Chaîne | Horloge | État |
|---|---|---|---|---|---|---|
| YDE (pilote) | il y a 2 h | 2026-07-22 | 0 | ✅ | ✅ | 🟢 |
| DLA | il y a 5 h | 2026-07-21 | 1 | ✅ | ✅ | 🟢 |
| GOU | il y a 4 j | 2026-07-17 | 4 | ✅ | ⚠️ +14 min | 🟠 retard |
| BER | il y a 12 j | 2026-07-09 | 12 | ✅ | ✅ | 🔴 alerte |

- Seuils configurables (`calculationsetting`) : 🟠 > 2 j, 🔴 > 7 j.
- Alerte visible sur le dashboard DN + entrée d'audit. (Phase 2 : notification e-mail.)
- Les rapports consolidés DN affichent **toujours** la date de fraîcheur par agence
  (« données DLA arrêtées au 21/07 ») — jamais de consolidation silencieusement partielle.
- Avertissement de **comparabilité** si des agences divergent sur les formules de calcul (§3.1).
- **Missions en cours** : liste nationale des agents en mission (origine → accueil,
  dates, état du rapprochement DEPART/ARRIVEE), avec les anomalies du §7.2.
- **Métriques Prometheus** (`/api/metrics`, existant) enrichies des deux côtés :
  `sync_packets_pending`, `sync_packets_acked_total`, `sync_packets_failed_total`,
  `sync_lag_days{agence=…}`, `sync_last_success_timestamp` — exploitables par la
  supervision infra BEAC indépendamment de l'écran applicatif.

---

## 10. Compatibilité des versions

- Chaque paquet porte `protocol` et `appVersion`.
- La DN accepte la version de protocole courante **et** la précédente (n, n-1) pour
  tolérer des agences en retard de mise à jour.
- Une agence dont le protocole est trop ancien reçoit `426 Upgrade Required` → alerte
  locale explicite chez l'agence, les paquets restent en attente (aucune perte).

---

## 11. Ce que le protocole garantit / ne garantit pas

**Garantit :**
- Aucune activité d'agence n'est jamais bloquée par la DN ou le réseau (P1, P2).
- Toute journée validée, absence et référentiel finit par arriver à la DN, exactement
  une fois, dans l'ordre, intègre et vérifiable — quel que soit le nombre de coupures.
- Une coupure brutale ne peut produire **aucune corruption** : un transfert interrompu
  est soit invisible (hash invalide → re-demandé), soit repris chunk par chunk (§6.2).
- La DN sait toujours précisément ce qui lui manque, par agence.
- La confidentialité du trafic résiste à la capture passive longue durée (§8.2).

**Ne garantit pas (choix assumés) :**
- Le **temps réel** : la consolidation DN est à J ou J+n selon le réseau. C'est le prix
  de la fluidité en agence — assumé et affiché (fraîcheur par agence).
- La **modification des données d'agence depuis la DN** : interdite par construction.
  La DN qui détecte une anomalie la signale à l'agence, qui corrige localement
  (réouverture de journée) — la correction redescend par le flux normal.

---

## 12. Plan de mise en œuvre

| Phase | Contenu | Dépend de |
|---|---|---|
| **0** | Migration schéma : modèles `agence` et `mission`, `absenceUid`, `AGENCE_CODE` en config, tag des données pilote | — |
| **1** | Outbox + génération de paquets (WORKDAY, ABSENCE, REFERENTIAL, MISSION) + `sync:export` fichier | 0 |
| **2** | Instance DN : schéma consolidé (`agenceId` partout), `/api/sync/ingest`, inbox, worker d'application, quarantaine, `sync:import` | 0 |
| **3** | Émetteur HTTPS avec retry/backoff + cursor de reprise + métriques | 1, 2 |
| **4** | Canal résumable par chunks (§6.2) + bootstrap pilote (FULL_EXPORT) | 3 |
| **5** | Écran de supervision DN + fraîcheur sur les rapports consolidés + TLS hybride ML-KEM sur le Nginx DN | 2 |
| **6** | Déploiement 2ᵉ agence, puis généralisation | 1–5 |
| **7** | Canal descendant : `MISSION_FEEDBACK` (rendement des agents en mission vers l'origine) + référentiels harmonisés | 6 |
| **8** | (Phase 2) Paquets AUDIT, alertes e-mail, ML-DSA | 7 |

Chaque phase est testable indépendamment (les tests `node:test` existants servent de
modèle : hash de paquets, idempotence d'ingestion, reprise sur trou de séquence,
rejet d'un paquet altéré, quarantaine + ré-émission, reprise de chunks).
