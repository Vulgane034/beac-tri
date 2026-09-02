# Kit d'installation — VPS de validation DN
## SORTEX v2 · Machine de validation métier (puis modèle pour serveur test/prod)

**Version 1.0 — Juillet 2026**
Durée totale estimée : **1 h à 1 h 30** · Niveau : technicien IT

---

## 0. Principe

Le VPS de validation reproduit **à l'identique** la configuration validée au labo :
**pile native intégrale** — un seul processus Node.js sert l'API **et** l'application
(les postes de la salle accèdent à `http://<IP-VPS>:4000`), base **SQLite** embarquée
(zéro installation). La variante **MySQL natif** (serveur test & production) est en
annexe A — même kit, seule l'étape 4 change.

> ⚠️ Règle d'or : ne rien « améliorer » pendant l'installation. On déploie ce qui a
> été testé, strictement.

---

## 1. Prérequis

- [ ] Machine DN dédiée (portable OK), **Windows 10/11** ou Linux
- [ ] **Node.js ≥ 18 LTS** installé (`node -v` pour vérifier)
- [ ] **IP fixe** attribuée (ou réservation DHCP) — noter : `IP-VPS = ______________`
- [ ] Le dossier projet complet (copie du labo : clé USB ou archive), **y compris**
      `backend/node_modules` si pas d'accès internet sur place
      (sinon : `cd backend && npm install`)
- [ ] Veille/hibernation **désactivées** (Paramètres → Alimentation : « Jamais »)

## 2. Installation des fichiers

```
C:\sortex\                     ← emplacement recommandé (ou /opt/sortex sous Linux)
├── sortex_v2.html
├── index.html
├── assets\
└── backend\
```

```bash
cd C:\sortex\backend
npm install          # seulement si node_modules absent
```

## 3. Configuration `.env`

Créer/éditer `C:\sortex\backend\.env` :

```ini
# Base de données — VALIDATION (SQLite embarqué)
DATABASE_URL="file:./dev.db"

PORT=4000
NODE_ENV=production

# ⚠️ OBLIGATOIRE : générer un secret unique (jamais celui du labo)
# Commande : node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
JWT_SECRET=<coller-le-secret-généré>

# Affiché sur les rapports officiels
CENTRE=Direction Nationale Yaoundé

LOG_LEVEL=info
```

## 4. Initialisation de la base (variante SQLite — validation)

```bash
cd C:\sortex\backend
npm run dev:setup        # crée la base + comptes initiaux + référentiels de base
```

> Pour MySQL natif (serveur test/prod) : voir **Annexe A** — on utilise
> `npm run db:deploy` (migrations versionnées), jamais `db push`.

## 5. Pare-feu — ouvrir le port 4000 (invite de commandes **administrateur**)

```bash
netsh advfirewall firewall add rule name="SORTEX API+App" dir=in action=allow protocol=TCP localport=4000
```

Linux : `sudo ufw allow 4000/tcp`

## 6. Démarrage automatique au boot

**Windows — Tâche planifiée** (PowerShell administrateur) :

```powershell
$action  = New-ScheduledTaskAction -Execute "node" -Argument "src\server.js" -WorkingDirectory "C:\sortex\backend"
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName "SORTEX-Backend" -Action $action -Trigger $trigger -Settings $settings -RunLevel Highest -User "SYSTEM"
Start-ScheduledTask -TaskName "SORTEX-Backend"
```

> Le mode est bien `node src/server.js` (stable) — **jamais** `npm run dev`
> (mode développement avec redémarrage à chaud).

Linux — unité systemd : voir Annexe B.

## 7. Sauvegarde quotidienne automatique

**Windows** (PowerShell administrateur) :

```powershell
$action  = New-ScheduledTaskAction -Execute "npm" -Argument "run backup" -WorkingDirectory "C:\sortex\backend"
$trigger = New-ScheduledTaskTrigger -Daily -At 19:00
Register-ScheduledTask -TaskName "SORTEX-Backup" -Action $action -Trigger $trigger -User "SYSTEM"
```

Les sauvegardes s'accumulent dans `backend\backups\`. **Copier régulièrement ce
dossier sur un support externe** (clé USB dédiée, partage réseau DN).

- [ ] **Test de restauration obligatoire** avant le jour 1 :
      `node scripts/restore.js backups/<fichier>` sur une copie — à faire UNE fois
      pour prouver que la procédure fonctionne (exigé au dossier Go/No-Go).

## 8. Tests de fumée (10 min — tout doit passer)

| # | Test | Attendu |
|---|---|---|
| 1 | Sur le VPS : navigateur → `http://localhost:4000` | Page de connexion SORTEX |
| 2 | `http://localhost:4000/api/health` | `{"ok":true,…}` |
| 3 | `http://localhost:4000/api/ready` | `{"ok":true,"db":"up"}` |
| 4 | **Depuis un AUTRE poste** : `http://<IP-VPS>:4000` | Page de connexion (sinon → étape 5 pare-feu) |
| 5 | Connexion `admin` depuis l'autre poste | Dashboard s'affiche |
| 6 | Redémarrer la machine | L'app revient seule (tâche planifiée) |

## 9. Sécurisation des comptes (avant le premier testeur)

- [ ] Changer les 3 mots de passe par défaut (`admin`, `superviseur`, `saisie`)
- [ ] Créer les **comptes nominatifs** des testeurs (écran Administration) :
      un compte par personne — indispensable pour que le journal d'audit ait valeur de preuve
- [ ] Noter les mots de passe initiaux remis en main propre (changement au 1er login)

## 10. Chargement des référentiels réels

- [ ] Agents réels de la salle (matricules, grades, cellules) — saisie ou Import VBA
- [ ] Machines réelles (codes, vitesses, objectifs)
- [ ] Établissements remettants réels *(question à trancher avec le superviseur :
      banques commerciales vs agences BEAC)*
- [ ] Paramètres de calcul = formules officielles en vigueur (écran Administration)

## Dépannage express

| Symptôme | Cause probable | Remède |
|---|---|---|
| Autre poste : page inaccessible | Pare-feu / IP | Étape 5 ; `ping <IP-VPS>` ; vérifier IP fixe |
| `ready` → `db: down` | Base absente | Étape 4 (`npm run dev:setup`) |
| App absente après redémarrage | Tâche planifiée | `Get-ScheduledTask SORTEX-Backend` ; relancer étape 6 |
| Connexion refusée après 5 essais | Verrouillage sécurité (voulu) | Attendre 15 min ou déverrouiller via admin |
| Lenteur soudaine | Machine en veille partielle | Revérifier paramètres d'alimentation |

---

## Annexe A — Variante MySQL natif (serveur test & production)

1. Installer **MySQL 8** natif (service Windows/Linux, démarrage automatique)
2. Créer la base et l'utilisateur :
   ```sql
   CREATE DATABASE beac_tri CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'beac_tri'@'localhost' IDENTIFIED BY '<mot-de-passe-fort>';
   GRANT ALL PRIVILEGES ON beac_tri.* TO 'beac_tri'@'localhost';
   ```
3. `.env` : `DATABASE_URL="mysql://beac_tri:<mdp>@localhost:3306/beac_tri"`
4. **Initialisation versionnée** (remplace l'étape 4) :
   ```bash
   npx prisma generate
   npm run db:deploy      # applique prisma/migrations/ — historisé, reproductible
   npm run db:seed
   ```
5. Tuning minimal (`my.ini` / `my.cnf`) :
   `innodb_buffer_pool_size` = 25–40 % de la RAM · `bind-address=127.0.0.1`
   (app et base sur la même machine ; élargir seulement si l'app est conteneurisée
   → autoriser le sous-réseau Docker)
6. La sauvegarde `npm run backup` bascule automatiquement sur `mysqldump`
   (le client MySQL doit être dans le PATH)

## Annexe B — Unité systemd (Linux)

```ini
# /etc/systemd/system/sortex.service
[Unit]
Description=SORTEX Backend BEAC
After=network.target mysql.service

[Service]
WorkingDirectory=/opt/sortex/backend
ExecStart=/usr/bin/node src/server.js
Restart=always
RestartSec=5
User=sortex
EnvironmentFile=/opt/sortex/backend/.env

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now sortex
```
