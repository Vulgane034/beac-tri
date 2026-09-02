import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import { prisma } from '../src/db.js';

/**
 * Tests d'intégration — démarrent l'application réelle sur un port éphémère et
 * exercent la pile complète (helmet, CORS, rate-limit, auth JWT, RBAC, validation
 * Zod, gestion d'erreurs async, accès base). Utilisent la base dev SQLite seedée.
 */

let server, base;

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  await new Promise((r) => server.close(r));
  await prisma.$disconnect();
});

function login(username, password) {
  return fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
}
async function tokenOf(username, password) {
  const r = await login(username, password);
  return (await r.json()).token;
}
const auth = (t) => ({ Authorization: 'Bearer ' + t });

// ── Disponibilité ────────────────────────────────────────────────────────────
test('GET /health (liveness) → 200', async () => {
  const r = await fetch(`${base}/health`);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).ok, true);
});

test('GET /ready (readiness, ping DB) → 200 db up', async () => {
  const r = await fetch(`${base}/ready`);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).db, 'up');
});

// ── Authentification ─────────────────────────────────────────────────────────
test('POST /auth/login valide → 200 + token + rôle ADMIN', async () => {
  const r = await login('admin', 'Admin@2026');
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(j.token, 'token attendu');
  assert.equal(j.user.role, 'ADMIN');
});

test('POST /auth/login mauvais mot de passe → 401 (backdoor supprimé)', async () => {
  const r = await login('admin', 'MAUVAIS');
  assert.equal(r.status, 401);
});

test('Route protégée sans token → 401', async () => {
  const r = await fetch(`${base}/agents`);
  assert.equal(r.status, 401);
});

// ── RBAC ─────────────────────────────────────────────────────────────────────
test('RBAC : DATA_ENTRY interdit sur /auth/users → 403', async () => {
  const t = await tokenOf('saisie', 'Saisie@2026');
  const r = await fetch(`${base}/auth/users`, { headers: auth(t) });
  assert.equal(r.status, 403);
});

// ── Validation & robustesse (pas de crash) ───────────────────────────────────
test('Validation : valeur négative → 400 propre, serveur vivant', async () => {
  const t = await tokenOf('admin', 'Admin@2026');
  // Garantir une journée ouverte, de façon déterministe.
  await fetch(`${base}/days/1/status`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', ...auth(t) },
    body: JSON.stringify({ status: 'OPEN' }),
  });
  const r = await fetch(`${base}/entries/day/1/agent/1`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', ...auth(t) },
    body: JSON.stringify({ recognized: -5 }),
  });
  assert.equal(r.status, 400);
  // le serveur répond toujours après une entrée invalide
  assert.equal((await fetch(`${base}/health`)).status, 200);
});

// ── Contrainte métier : verrou journée validée ───────────────────────────────
test('Verrou : écriture sur journée VALIDÉE → 403, puis réouverture', async () => {
  const t = await tokenOf('admin', 'Admin@2026');
  // La journée la plus récente est intégralement saisie (seed) → validable.
  const days = await (await fetch(`${base}/days`, { headers: auth(t) })).json();
  const lastDay = days.days[0];
  const v = await fetch(`${base}/days/${lastDay.id}/status`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', ...auth(t) },
    body: JSON.stringify({ status: 'VALIDATED' }),
  });
  if (v.status === 200) {
    const w = await fetch(`${base}/entries/day/${lastDay.id}/agent/1`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', ...auth(t) },
      body: JSON.stringify({ recognized: 5 }),
    });
    assert.equal(w.status, 403);
    // remettre la journée en état ouvert
    await fetch(`${base}/days/${lastDay.id}/status`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', ...auth(t) },
      body: JSON.stringify({ status: 'IN_PROGRESS' }),
    });
  } else {
    // Journée incomplète : la validation doit être refusée (contrainte de complétude).
    assert.equal(v.status, 400);
  }
});
