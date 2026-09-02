# Support de tests — Validation métier en 3 jours
## SORTEX v2 · VPS DN · Agents de saisie + Superviseur

**À imprimer : 1 exemplaire par testeur + 1 cahier d'anomalies commun.**
Règle des 3 jours : le **VBA reste le système officiel** — SORTEX est saisi en
double. Aucun risque pour la production réglementaire.

---

## Avant le jour 1 — checklist du responsable (toi)

- [ ] VPS installé et testé ([KIT_INSTALLATION_VPS.md](KIT_INSTALLATION_VPS.md) §8 complet)
- [ ] Comptes **nominatifs** créés, mots de passe par défaut changés
- [ ] Référentiels réels chargés (agents, machines, établissements, formules)
- [ ] Postes des testeurs : accès `http://<IP-VPS>:4000` vérifié
- [ ] Ce support imprimé + cahier d'anomalies préparé
- [ ] Prise en main : 45 min agents · 45 min superviseur (montrer, faire faire, laisser faire)

---

# JOUR 1 — La journée réelle de bout en bout

*Objectif : prouver que la saisie quotidienne complète est possible et juste.*

### Agents de saisie — sur les données réelles du jour

- [ ] A1. Connexion avec son compte nominatif
- [ ] A2. Fiche BPS · Versements : saisir les versements réels du jour (machine, banque, coupure, quantités par agent)
- [ ] A3. Fiche Contrôle Qualité : saisir le contrôle du jour
- [ ] A4. Saisie Journalière : rendement de **chaque** agent de tri (reconnaissance, tri état, qualité, contrôle) + heures (légales, congés, maladie, permissions)
- [ ] A5. Enregistrer une absence réelle si survenue
- [ ] A6. **Contrôle croisé** : les totaux affichés = le comptage manuel habituel ? (noter tout écart au cahier)
- [ ] A7. ⏱️ Chronométrer la saisie complète : ______ min (à comparer au temps VBA : ______ min)

### Superviseur — en fin de journée

- [ ] S1. Revue des saisies du jour (exhaustivité, vraisemblance)
- [ ] S2. **Valider la journée** — vérifier le verrouillage (bandeau/statut)
- [ ] S3. Générer le **rapport de tri du jour** — comparer visuellement au rapport habituel
- [ ] S4. Parcourir le dashboard : les KPIs correspondent-ils à la réalité de la salle ?

**Fin J1 :** point 15 min tous ensemble → remplir le cahier d'anomalies.

---

# JOUR 2 — Les cas limites et la robustesse

*Objectif : provoquer volontairement les situations difficiles.*

*(La saisie réelle du jour continue comme en J1 — les cas ci-dessous s'y ajoutent.)*

- [ ] C1. **Correction avant validation** : se tromper volontairement, corriger → la correction est prise
- [ ] C2. **Modification après validation** (agent de saisie) → doit être **refusée** avec message clair
- [ ] C3. **Réouverture** : admin rouvre la journée d'hier → correction → revalidation par le superviseur
- [ ] C4. **Tentative interdite** : l'agent de saisie essaie de valider la journée → refus « rôle requis »
- [ ] C5. **Deux agents saisissent en même temps** (agents différents de la salle) → pas d'écrasement mutuel
- [ ] C6. **Coupure brutale** : fermer le navigateur en pleine saisie → rouvrir → constater ce qui est conservé
- [ ] C7. Agent absent toute la journée (0 production + absence) → vérifier le taux d'absentéisme
- [ ] C8. Machine en panne (heures de panne saisies) → vérifier le rapport machines
- [ ] C9. **Import VBA** : importer le classeur réel de la veille → aperçu → mapping → application → comparer les chiffres importés à l'écran
- [ ] C10. Journal d'**audit** (admin) : retrouver la trace de C2 et C4 (tentatives refusées tracées)

**Fin J2 :** point 15 min → cahier d'anomalies → **corriger ce soir ce qui peut l'être**.

---

# JOUR 3 — Le benchmark VBA et les verdicts

*Objectif : prouver que les chiffres sont identiques au système actuel.*

### Benchmark chiffre à chiffre (superviseur + toi)

Comparer J1 et J2 entre VBA et SORTEX, ligne à ligne :

| Grandeur | Tolérance | J1 | J2 |
|---|---|---|---|
| Briques par agent (chaque agent) | **0 — identité stricte** | ☐ | ☐ |
| Totaux journaliers salle | **0** | ☐ | ☐ |
| Coupures machines (par machine) | **0** | ☐ | ☐ |
| Différences par établissement (valeurs FCFA) | **0** | ☐ | ☐ |
| Rendements / scores (%) | ≤ 0,1 point **ou écart expliqué par écrit** | ☐ | ☐ |
| Heures & absentéisme | ≤ 0,1 point ou expliqué | ☐ | ☐ |

**Tout écart est classé** (aucun ignoré) : ① erreur de saisie (corriger, re-comparer)
② différence d'arrondi/méthode (documenter + faire signer le superviseur)
③ bug SORTEX (corriger, re-comparer) ④ bug VBA (documenter — argument pour la bascule).

- [ ] B1. Rapport journalier PDF J1 + J2 comparés aux états VBA imprimés
- [ ] B2. `Audit → Vérifier l'intégrité` : chaîne **valide** après 3 jours d'usage réel
- [ ] B3. Une **restauration de sauvegarde** réalisée devant témoin (sur copie)

### Verdicts formels (à faire signer)

**Chaque agent de saisie :**
> « Je peux effectuer mon travail quotidien avec SORTEX : OUI / NON.
> Si non, ce qui me bloque : ________________________________ »
> Nom : ____________ Signature : ____________

**Superviseur :**
> « Les chiffres et rapports produits par SORTEX sont conformes au métier de la
> salle de tri : OUI / NON. Réserves éventuelles : ____________________________ »
> Nom : ____________ Signature : ____________

---

# Cahier d'anomalies (commun, tenu au fil de l'eau)

Gravité : **B** = bloquant (empêche le travail / fausse un chiffre) · **M** = majeur
(contournable mais gênant) · **m** = mineur (confort, libellé).

| # | Jour | Rapporteur | Écran | Description | Gravité | Statut | Résolution / retest par |
|---|---|---|---|---|---|---|---|
| 1 | | | | | | | |
| 2 | | | | | | | |
| 3 | | | | | | | |
| … | | | | | | | |

**Règle de clôture** : une anomalie B ou M n'est fermée qu'après retest **par la
personne qui l'a signalée**.

---

# Critères de réussite des 3 jours (pour le dossier Go/No-Go)

| Critère | Seuil | Atteint |
|---|---|---|
| Anomalies **bloquantes** non résolues | **0** | ☐ |
| Anomalies majeures non corrigées | ≤ 2, plan de correction daté | ☐ |
| Benchmark : comptages/totaux identiques VBA | 100 % (après correction des erreurs de saisie) | ☐ |
| Écarts de ratios non expliqués | **0** | ☐ |
| Temps de saisie SORTEX vs VBA | ≤ VBA | ☐ |
| Verdict des agents | Tous « OUI » | ☐ |
| Verdict du superviseur | « OUI » (réserves acceptées documentées) | ☐ |
| Chaîne d'audit intègre + restauration prouvée | Les deux | ☐ |
