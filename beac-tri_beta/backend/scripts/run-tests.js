/**
 * run-tests.js — Exécute la suite de tests sur une COPIE JETABLE de la base.
 *
 * Pourquoi : les tests d'intégration écrivent en base (import VBA, réouverture
 * de journée, saisies). Exécutés directement sur dev.db, ils polluent les
 * données de travail — inacceptable sur le VPS/pilote. Ce lanceur :
 *   1. copie prisma/dev.db → prisma/test.db
 *   2. lance `node --test` avec DATABASE_URL=file:./test.db
 *      (dotenv ne réécrit pas une variable déjà présente dans l'environnement)
 *   3. supprime test.db à la fin — la base de travail n'est JAMAIS touchée.
 */
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

const src = path.resolve('prisma', 'dev.db');
const tmp = path.resolve('prisma', 'test.db');

if (!fs.existsSync(src)) {
  console.error('✗ prisma/dev.db introuvable — lancez d\'abord `npm run dev:setup`.');
  process.exit(1);
}

fs.copyFileSync(src, tmp);

const r = spawnSync(process.execPath, ['--test'], {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: 'file:./test.db' },
});

for (const f of [tmp, tmp + '-journal', tmp + '-wal', tmp + '-shm']) {
  try { fs.rmSync(f, { force: true }); } catch { /* best effort */ }
}

process.exit(r.status ?? 1);
