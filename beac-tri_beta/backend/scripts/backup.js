/**
 * backup.js — Sauvegarde de la base, pilotée par DATABASE_URL.
 *   - SQLite (dev)  : copie du fichier vers backups/sqlite-<ts>.db
 *   - MySQL (prod)  : mysqldump vers backups/mysql-<db>-<ts>.sql
 * Usage : npm run backup
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

const url    = process.env.DATABASE_URL || '';
const outDir = path.resolve('backups');
fs.mkdirSync(outDir, { recursive: true });
const ts = new Date().toISOString().replace(/[:.]/g, '-');

if (url.startsWith('file:')) {
  const dbPath = path.resolve('prisma', url.replace('file:', ''));
  const dest   = path.join(outDir, `sqlite-${ts}.db`);
  fs.copyFileSync(dbPath, dest);
  console.log(`✓ Sauvegarde SQLite : ${path.relative(process.cwd(), dest)} (${fs.statSync(dest).size} o)`);
} else if (url.startsWith('mysql://')) {
  const u    = new URL(url);
  const db   = u.pathname.replace('/', '');
  const dest = path.join(outDir, `mysql-${db}-${ts}.sql`);
  const args = ['-h', u.hostname, '-P', u.port || '3306', '-u', decodeURIComponent(u.username),
    '--single-transaction', '--routines', db];
  const r = spawnSync('mysqldump', args, { env: { ...process.env, MYSQL_PWD: decodeURIComponent(u.password) }, maxBuffer: 1024 * 1024 * 512 });
  if (r.status !== 0) {
    console.error('✗ mysqldump indisponible/échec. En production Docker, utilisez :');
    console.error(`  docker compose exec -T db mysqldump --single-transaction -u root -p"$DB_ROOT_PASSWORD" ${db} > ${dest}`);
    process.exit(1);
  }
  fs.writeFileSync(dest, r.stdout);
  console.log(`✓ Sauvegarde MySQL : ${path.relative(process.cwd(), dest)}`);
} else {
  console.error('DATABASE_URL non reconnue (attendu file: ou mysql://).');
  process.exit(1);
}
