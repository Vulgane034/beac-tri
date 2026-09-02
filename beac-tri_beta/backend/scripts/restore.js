/**
 * restore.js — Restauration de la base depuis une sauvegarde.
 * Usage : node scripts/restore.js <fichier-de-sauvegarde>
 * ⚠️ Écrase les données actuelles. Arrêter l'API avant restauration.
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';

const url = process.env.DATABASE_URL || '';
const src = process.argv[2];
if (!src || !fs.existsSync(src)) {
  console.error('Usage : node scripts/restore.js <fichier-de-sauvegarde>');
  process.exit(1);
}

if (url.startsWith('file:')) {
  const dbPath = path.resolve('prisma', url.replace('file:', ''));
  fs.copyFileSync(src, dbPath);
  console.log(`✓ Base SQLite restaurée depuis ${src}`);
} else if (url.startsWith('mysql://')) {
  const u  = new URL(url);
  const db = u.pathname.replace('/', '');
  console.error('Restauration MySQL — exécuter (Docker) :');
  console.error(`  docker compose exec -T db mysql -u root -p"$DB_ROOT_PASSWORD" ${db} < ${src}`);
  process.exit(1);
} else {
  console.error('DATABASE_URL non reconnue.');
  process.exit(1);
}
