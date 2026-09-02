# Présentation au Directeur National — Trame Go/No-Go
## SORTEX v2 · Modernisation de la gestion de la salle de tri

**Audience** : Directeur National, Adjoint, Chef de service
**Durée cible : 20 min d'exposé + 10 min de démonstration + questions**
**Objectif : obtenir le GO pour la mission pilote** (serveur test → production → national)

> Les zones `[À REMPLIR]` se complètent avec les résultats des 3 jours de validation.

---

## Diapo 1 — Titre

**SORTEX — Système de gestion de la salle de tri de l'émission monétaire**
Direction Nationale Yaoundé · Demande de lancement de la mission pilote
Présenté par : [Nom] · [Date]

---

## Diapo 2 — L'existant et ses limites (2 min)

*Message : constat factuel, sans dénigrer le travail accompli avec le VBA.*

- Aujourd'hui : gestion sur classeur **Excel/VBA** — a rendu service, mais :
  - **Aucune traçabilité** : un chiffre modifié ne laisse aucune trace
  - **Aucun contrôle d'accès** : toute personne ayant le fichier peut tout changer
  - **Fragilité** : un fichier corrompu ou perdu = la donnée est perdue
  - **Pas de consolidation** : chaque période est un fichier isolé, pas de vision d'ensemble
  - Mono-poste, mono-utilisateur, dépendant d'une personne

---

## Diapo 3 — La solution SORTEX (2 min)

- Application **développée en interne**, dédiée au métier BEAC de la salle de tri
- Saisie quotidienne (rendements, machines, différences, absences) · rapports officiels PDF · tableau de bord temps réel · import de l'historique VBA
- **4 niveaux d'accès** (consultation / saisie / superviseur / administration)
- Fonctionne sur le **réseau interne** uniquement — aucune donnée ne sort de la BEAC

---

## Diapo 4 — Sécurité et traçabilité (3 min) ⭐

*Le cœur de l'argumentaire pour une direction : la gouvernance.*

- **Journée validée = journée verrouillée** : après validation du superviseur, plus
  aucune modification possible ; toute correction exige une réouverture tracée
- **Journal d'audit infalsifiable** : chaque action (y compris les tentatives
  refusées) est enregistrée dans une chaîne cryptographique — toute altération
  a posteriori est **détectable mathématiquement**
- Mots de passe robustes obligatoires, verrouillage anti-intrusion, chiffrement
  des échanges
- Sauvegardes quotidiennes automatiques + procédure de restauration **testée**

---

## Diapo 5 — La validation qui vient d'être menée (3 min)

- **3 jours de tests en conditions réelles** par les agents de saisie et le
  superviseur, sur les données réelles de la salle — le VBA restant le système
  officiel pendant toute la période (double saisie, zéro risque)
- Couverture : saisie complète, cas limites (corrections, pannes, absences,
  coupures), rapports, import VBA, audit
- **Benchmark chiffre à chiffre contre le VBA** : [À REMPLIR : « 100 % des
  comptages identiques ; N écarts, tous expliqués et documentés »]

---

## Diapo 6 — Résultats des 3 jours [À REMPLIR] (3 min)

| Indicateur | Résultat |
|---|---|
| Anomalies bloquantes non résolues | [0] |
| Benchmark comptages vs VBA | [100 % identiques] |
| Écarts non expliqués | [0] |
| Temps de saisie vs VBA | [− X min / jour] |
| Verdict des agents de saisie | [« Je peux travailler avec » — unanime] |
| Verdict du superviseur | [« Chiffres conformes au métier »] |
| Intégrité du journal d'audit sur la période | [Vérifiée] |

*Annexer : cahier d'anomalies clôturé + verdicts signés + table des écarts.*

---

## Diapo 7 — Démonstration en direct (10 min)

*Script minuté — répété la veille, sur les données des 3 jours :*

1. **(2 min)** Connexion superviseur → tableau de bord : la salle d'aujourd'hui en un coup d'œil
2. **(3 min)** Saisie d'un rendement agent → le dashboard se met à jour instantanément
3. **(2 min)** Validation de la journée → tentative de modification → **refus à l'écran** → la tentative apparaît dans le journal d'audit *(moment clé de la démo)*
4. **(2 min)** Génération du rapport journalier PDF au format officiel BEAC
5. **(1 min)** Vérification d'intégrité du journal d'audit en un clic

*Plan B : captures d'écran imprimées si incident technique.*

---

## Diapo 8 — Feuille de route proposée (3 min)

```
  AUJOURD'HUI          ÉTAPE 1              ÉTAPE 2                ÉTAPE 3
  Validation VPS   →   Serveur TEST DN  →   Serveur PROD DN    →   Déploiement national
  ✅ faite             (validation           (la salle de           (réplication de la
                       technique infra)      Yaoundé bascule)       recette prouvée)
                       [X semaines]          [stabilisation          [par vagues,
                                             4–6 semaines]           6 agences]
```

- Chaque étape a ses **critères de sortie** mesurables — pas de passage sans validation
- Architecture nationale déjà conçue : chaque agence **autonome** (aucune dépendance
  au réseau pour travailler), consolidation vers la DN par synchronisation sécurisée
  résistante aux coupures — *conçue pour les réalités réseau de la sous-région*
- La bascule VBA → SORTEX est **réversible** : le VBA reste consultable 3 mois

---

## Diapo 9 — Risques et parades (2 min)

| Risque | Parade en place |
|---|---|
| Panne de la machine serveur | Sauvegardes quotidiennes + restauration testée + machine de secours possible |
| Résistance au changement | Les agents ont validé l'outil eux-mêmes ; formation courte (½ journée) |
| Coupures réseau (phase nationale) | Chaque agence travaille en local, la synchronisation rattrape |
| Écart de chiffres | Benchmark prouvé + double période VBA de sécurité |
| Dépendance à une personne | Documentation complète (installation, exploitation, tests) |

---

## Diapo 10 — Décision demandée (1 min)

**Nous demandons le GO pour :**
1. L'installation sur le **serveur de test DN** et la validation technique
2. Puis la **mise en production** à la salle de tri de Yaoundé (pilote officiel)
3. La désignation d'un **référent métier** (superviseur) et d'un **référent IT** DN

**Moyens nécessaires** : [serveur test — spécifications minimales : 8 Go RAM,
Node.js 18+, MySQL 8] · [X jours-homme IT] · [décision cible : date]

---

## Annexes au dossier remis

1. Résultats détaillés des 3 jours (cahier d'anomalies clôturé, verdicts signés)
2. Table des écarts de méthode VBA/SORTEX signée par le superviseur
3. [PLAN_VALIDATION_PILOTE.md](PLAN_VALIDATION_PILOTE.md) — plan complet du pilote
4. [PROTOCOLE_SYNC_AGENCE_DN.md](PROTOCOLE_SYNC_AGENCE_DN.md) — architecture du déploiement national
5. [KIT_INSTALLATION_VPS.md](KIT_INSTALLATION_VPS.md) — procédure d'installation reproductible

---

## Conseils de présentation

- **Ouvrir par la traçabilité, pas par la technique** : un DN est sensible au
  contrôle interne et au risque, pas aux frameworks
- Le moment le plus convaincant est le **refus de modification d'une journée
  validée, tracé dans l'audit** — c'est l'anti-VBA en une image
- Faire parler le **superviseur** 2 minutes : « j'ai testé, les chiffres sont
  justes » venant de lui vaut plus que toute diapo
- Ne jamais dire « c'est fini » : dire « la validation métier est faite, nous
  demandons l'étape suivante » — posture de rigueur institutionnelle
- Anticiper la question « et si ça tombe en panne ? » → réponse : sauvegardes
  testées + VBA de secours 3 mois + machine remplaçable en 1 h (kit d'installation)
