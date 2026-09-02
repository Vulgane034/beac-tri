# Sauvegarde & Restauration — SORTEX

## Sauvegarde
```bash
cd backend
npm run backup
```
Le script détecte le SGBD via `DATABASE_URL` :
- **SQLite (dev)** → copie du fichier dans `backend/backups/sqlite-<horodatage>.db`
- **MySQL (prod)** → `mysqldump --single-transaction` dans `backend/backups/mysql-<db>-<horodatage>.sql`

> Les dumps sont exclus du dépôt (`.gitignore`). Les stocker hors serveur (règle 3-2-1).

## Restauration
```bash
# Arrêter l'API d'abord.
node scripts/restore.js backups/<fichier>
```
En production MySQL, le script affiche la commande Docker à exécuter :
```bash
docker compose exec -T db mysql -u root -p"$DB_ROOT_PASSWORD" beac_tri < backups/<fichier>.sql
```

## Planification (production)
Sauvegarde quotidienne à 01h00 via cron :
```cron
0 1 * * *  cd /opt/sortex/backend && npm run backup >> /var/log/sortex-backup.log 2>&1
```
Purger les sauvegardes de plus de 30 jours :
```cron
30 1 * * *  find /opt/sortex/backend/backups -name '*.sql' -mtime +30 -delete
```

## Vérification de restauration (recommandé)
Restaurer périodiquement une sauvegarde sur un environnement de test et lancer
`GET /api/audit/verify` pour confirmer l'intégrité du journal après restauration.
