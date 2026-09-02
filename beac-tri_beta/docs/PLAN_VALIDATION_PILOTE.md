# Plan de validation du pilote SORTEX
## Recette métier en situation réelle + Benchmark VBA → Go/No-Go pilote

**Version 1.0 — Juillet 2026**
Prérequis techniques vérifiés le 23/07/2026 : 58/58 tests automatisés ✅ · démarrage API ✅ · base de données ✅ · authentification ✅

---

## 1. Vue d'ensemble — les trois étapes vers l'expansion

```
┌─────────────────┐    ┌─────────────────┐    ┌──────────────┐    ┌────────────┐
│  ÉTAPE A        │    │  ÉTAPE B        │    │  GO / NO-GO  │    │  PILOTE    │
│  Recette métier │ →  │  Benchmark VBA  │ →  │  Décision    │ →  │  réel puis │
│  (2 semaines)   │    │  (fonctionnement│    │  formelle    │    │  EXPANSION │
│  agents+superv. │    │  parallèle 1 mois)│  │              │    │  (6 agences)│
└─────────────────┘    └─────────────────┘    └──────────────┘    └────────────┘
```

**Principe directeur : pendant toute la validation, le VBA reste le système de
référence officiel.** SORTEX fonctionne en double — aucun risque pour la production
réglementaire de la salle de tri. SORTEX ne devient référence qu'après le Go.

---

## 2. ÉTAPE A — Recette métier en situation réelle (2 semaines)

### 2.1 Objectif

Faire utiliser SORTEX par les **vrais utilisateurs** (agents de saisie + superviseur)
sur les **vraies données du jour**, pour valider que la logique métier est cohérente :
circuits de saisie, formules, verrous, rapports. On ne teste pas la technique (déjà
couverte par les tests automatisés) — on teste **l'adéquation au métier réel**.

### 2.2 Participants et rôles

| Participant | Compte SORTEX | Rôle testé |
|---|---|---|
| 2 agents de saisie (minimum) | `saisie` (ou comptes nominatifs — recommandé) | DATA_ENTRY |
| 1 superviseur | `superviseur` | SUPERVISOR |
| 1 administrateur (toi) | `admin` | ADMIN — support + observation |

> ⚠️ **Avant le premier jour** : changer les mots de passe par défaut et créer des
> comptes **nominatifs** (un par personne) — indispensable pour que le journal
> d'audit ait un sens pendant la recette.

### 2.3 Checklist de préparation (J−3)

- [ ] Référentiel **agents** complet et à jour (matricules, grades, cellules)
- [ ] Référentiel **machines** complet (codes, vitesses, objectifs)
- [ ] Référentiel **établissements** complet (toutes les banques remettantes)
- [ ] **Paramètres de calcul** vérifiés contre les formules officielles en vigueur
- [ ] Comptes nominatifs créés, mots de passe conformes à la politique
- [ ] Poste(s) de saisie identifié(s) dans la salle (navigateur + accès au serveur)
- [ ] Sauvegarde automatique configurée (`npm run backup` + cron — cf. BACKUP.md)
- [ ] Séance de prise en main : **1 h** avec les agents, **1 h** avec le superviseur
- [ ] Cahier d'anomalies imprimé ou partagé (modèle §2.6)
- [ ] *(Optionnel)* Service OCR `ocr_server.py` lancé si le scan de fiches est testé

### 2.4 Scénarios de recette — par rôle

Chaque scénario est joué **sur les données réelles du jour**, chaque jour ouvré
pendant 2 semaines (≈ 10 journées de tri).

**S1 — Agent de saisie (DATA_ENTRY), quotidien :**
1. Connexion, ouverture de la journée du jour
2. Saisie du rendement de chaque agent de tri (reconnus, état trié, qualité, contrôle)
3. Saisie de l'utilisation des machines (coupures, heures, pannes, rejets)
4. Saisie des différences par établissement et par agent
5. Enregistrement d'une absence (si survenue réellement)
6. Vérification : les totaux affichés correspondent-ils au comptage manuel habituel ?

**S2 — Superviseur (SUPERVISOR), quotidien :**
1. Revue des saisies du jour (exhaustivité, vraisemblance)
2. Validation de la journée → vérifier que la journée se **verrouille** (plus de modification possible par la saisie)
3. Génération du rapport journalier PDF → comparer visuellement au rapport habituel
4. Consultation du tableau de bord (KPIs du jour et du mois)

**S3 — Cas limites (à provoquer au moins une fois chacun pendant les 2 semaines) :**
- [ ] Correction d'une erreur de saisie **avant** validation
- [ ] Tentative de modification **après** validation (doit être refusée) → réouverture par l'ADMIN → correction → revalidation
- [ ] Agent absent toute la journée (0 production + absence enregistrée) → vérifier le taux d'absentéisme
- [ ] Machine en panne toute la journée → vérifier le rapport machines
- [ ] Journée sans différences (aucun écart) → vérifier que les rapports l'affichent proprement
- [ ] Double session simultanée (2 agents de saisie en même temps) → pas d'écrasement mutuel
- [ ] Coupure de courant / fermeture brutale du navigateur en cours de saisie → vérifier ce qui est conservé
- [ ] Tentative d'action interdite par rôle (saisie qui essaie de valider) → refus propre
- [ ] *(Si OCR testé)* Scan d'une fiche réelle → vérification → application

**S4 — Fin de période (superviseur + admin) :**
- [ ] Récapitulatif mensuel : totaux du mois = somme des journées
- [ ] Rapport de rendement par agent sur la période
- [ ] Récap absentéisme mensuel
- [ ] `GET /api/audit/verify` → chaîne d'audit intègre après 2 semaines d'usage réel

### 2.5 Critères de réussite de l'étape A

| Critère | Seuil |
|---|---|
| Anomalies **bloquantes** (empêchent le travail, faussent un chiffre) | **0** non résolue |
| Anomalies **majeures** (contournement possible mais gênant) | ≤ 3, toutes corrigées avant l'étape B |
| Anomalies mineures (ergonomie, libellés) | Listées, planifiées, non bloquantes |
| Temps de saisie d'une journée complète | ≤ temps actuel VBA (à chronométrer les deux) |
| Verdict des agents de saisie | « Je peux travailler avec » (recueilli formellement) |
| Verdict du superviseur | « Les chiffres et rapports sont conformes au métier » |
| Chaîne d'audit | Intègre sur toute la période |

### 2.6 Cahier d'anomalies (modèle)

| # | Date | Rapporteur | Écran/Module | Description | Gravité (B/M/m) | Statut | Résolution |
|---|---|---|---|---|---|---|---|
| 1 | | | | | | Ouvert | |

Chaque anomalie bloquante ou majeure est corrigée puis **rejouée par la personne qui
l'a signalée** avant clôture.

---

## 3. ÉTAPE B — Benchmark contre le prédécesseur VBA (1 mois en parallèle)

### 3.1 Objectif et méthode : le fonctionnement en double (« parallel run »)

Pendant **un mois calendaire complet** (pour couvrir un cycle mensuel entier, récap
compris), la salle travaille **dans les deux systèmes** :

- Le **VBA reste le système officiel** (rien ne change pour la production réglementaire) ;
- Les mêmes données du jour sont saisies dans **SORTEX** (par les agents, désormais
  formés — c'est la continuité de l'étape A) ;
- **Chaque fin de semaine**, comparaison chiffre à chiffre des deux systèmes.

Deux voies d'alimentation de SORTEX, au choix selon la charge :
- **Voie 1 (préférée)** : double saisie quotidienne — teste aussi l'ergonomie en rythme réel ;
- **Voie 2 (allègement)** : import du fichier VBA via le module **Import VBA** existant
  (`/api/import`) — teste au passage la migration des données historiques.
  Recommandation : voie 1 les 2 premières semaines, voie 2 ensuite, pour tester les deux.

### 3.2 Grandeurs comparées et tolérances

| Grandeur | Tolérance | Justification |
|---|---|---|
| Comptages bruts (billets reconnus, triés, par coupure) | **0** — identité stricte | Ce sont des entiers saisis ; tout écart = erreur de saisie ou de report, à tracer |
| Totaux journaliers et mensuels (sommes) | **0** | Arithmétique exacte |
| Valorisations FCFA (différences, valeur faciale) | **0** | Multiplications entières |
| Rendements, scores, taux (%, ratios) | Écart ≤ 0,1 point **ou** écart expliqué | Différences d'arrondi possibles entre VBA et SORTEX — chaque écart doit être **compris et documenté** |
| Taux d'absentéisme | idem ratios | idem |
| Effectifs, présences | **0** | Dénombrements |

**Règle d'or : aucun écart n'est ignoré.** Chaque écart est classé :
1. **Erreur de saisie** (l'un des deux systèmes a reçu une donnée fausse) → corrigée, re-comparée ;
2. **Différence d'arrondi/méthode** → documentée dans une **table des écarts de méthode**
   signée par le superviseur (ex. « le VBA arrondit le rendement à l'entier, SORTEX à 1 décimale ») ;
3. **Bug SORTEX** → corrigé, journée re-comparée ;
4. **Bug VBA** (ça arrive !) → documenté — c'est un argument pour la bascule, pas contre.

### 3.3 Protocole hebdomadaire de comparaison

1. Export/impression des états VBA de la semaine (rapports journaliers + cumuls)
2. Génération des rapports SORTEX équivalents (PDF) sur les mêmes journées
3. Comparaison ligne à ligne (agent par agent, machine par machine, établissement par établissement)
4. Consignation dans le **tableau de bord de benchmark** (modèle §3.5)
5. Traitement des écarts selon la règle d'or

### 3.4 Critères de réussite de l'étape B

- [ ] **100 %** des comptages et totaux identiques (après correction des erreurs de saisie)
- [ ] **100 %** des écarts de ratios expliqués et documentés dans la table des écarts de méthode
- [ ] Le récapitulatif **mensuel** SORTEX est validé conforme par le superviseur
- [ ] L'import VBA (voie 2) restitue fidèlement au moins 2 semaines de classeurs réels
- [ ] Aucune anomalie bloquante nouvelle apparue pendant le mois
- [ ] Temps de production du rapport journalier SORTEX < temps VBA

### 3.5 Tableau de bord de benchmark (modèle)

| Semaine | Journées comparées | Lignes comparées | Écarts détectés | → Saisie | → Méthode | → Bug SORTEX | → Bug VBA | Restant inexpliqué |
|---|---|---|---|---|---|---|---|---|
| S1 | 5 | | | | | | | **doit être 0** |

---

## 4. GO / NO-GO — décision d'amorce du pilote

Réunion formelle (toi + superviseur + hiérarchie selon l'usage BEAC) sur la base d'un
**dossier de validation** contenant :

1. Cahier d'anomalies de l'étape A, tout corrigé ou accepté
2. Tableau de bord de benchmark complet, zéro écart inexpliqué
3. Table des écarts de méthode signée
4. Verdicts formels des utilisateurs (agents + superviseur)
5. Vérification d'audit (`/api/audit/verify`) et sauvegardes testées (une **restauration**
   réelle effectuée au moins une fois : `node scripts/restore.js`)

**GO** = SORTEX devient le système de référence de l'agence pilote ; le VBA est
conservé en lecture seule (archives) pendant 3 mois de sécurité.
**NO-GO** = liste précise des points à corriger, nouvelle fenêtre de validation.

---

## 5. Après le GO — enchaînement avec l'expansion

Le GO du pilote déclenche le plan du protocole de synchronisation
(cf. [PROTOCOLE_SYNC_AGENCE_DN.md](PROTOCOLE_SYNC_AGENCE_DN.md), §12) :

| | Chantier | Référence |
|---|---|---|
| 1 | Phase 0 du protocole : modèles `agence` + `mission`, `absenceUid`, étiquetage des données pilote (YDE) | Protocole §12, phase 0 |
| 2 | Phases 1–5 : outbox, instance DN, émetteur, supervision | Protocole §12 |
| 3 | Déploiement 2ᵉ agence — **en reproduisant ce même plan de validation** (étapes A+B compressées : 1 semaine de recette + 2 semaines de parallèle, car les formules sont déjà validées) | ce document |
| 4 | Généralisation aux 6 agences, par vagues de 1–2 agences | Protocole §12, phase 6 |

> **Note d'articulation** : la phase 0 du protocole (migration de schéma) peut être
> réalisée **pendant** l'étape B sans aucun risque — elle est invisible pour les
> utilisateurs et évite de ré-étiqueter les données plus tard. Recommandé.

---

## 6. Calendrier indicatif

| Semaine | Activité |
|---|---|
| S0 | Préparation (checklist §2.3) + formation 2 h |
| S1–S2 | **Étape A** — recette en situation réelle |
| S2 fin | Correction des anomalies A, point d'étape |
| S3–S6 | **Étape B** — mois complet en parallèle VBA ‖ SORTEX (phase 0 du protocole en parallèle, en tâche de fond technique) |
| S7 | Clôture benchmark, dossier de validation, **réunion Go/No-Go** |
| S8+ | Amorce du pilote réel (SORTEX référence) + chantiers d'expansion |
