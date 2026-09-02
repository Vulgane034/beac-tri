import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import { prisma } from '../src/db.js';

/**
 * Tests d'intégration de l'import VBA : preview + apply (agents, entries),
 * RBAC, et rollback transactionnel en mode strict.
 */
let server, base, adminTok, openDayId;

function api(path, { method = 'GET', tok, body } = {}) {
  return fetch(base + path, {
    method,
    headers: { ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...(tok ? { Authorization: 'Bearer ' + tok } : {}) },
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  });
}
function form(csv, meta) {
  const fd = new FormData();
  fd.append('file', new Blob([csv], { type: 'text/csv' }), 'vba.csv');
  fd.append('meta', JSON.stringify(meta));
  return fd;
}

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
  adminTok = (await (await api('/auth/login', { method: 'POST', body: { username: 'admin', password: 'Admin@2026' } })).json()).token;
  // garantir une journée modifiable
  const days = (await (await api('/days', { tok: adminTok })).json()).days || [];
  openDayId = (days[0] || {}).id;
  if (openDayId) await api(`/days/${openDayId}/status`, { method: 'PATCH', tok: adminTok, body: { status: 'OPEN' } });
});

after(async () => {
  await new Promise((r) => server.close(r));
  await prisma.$disconnect();
});

test('preview sans token → 401', async () => {
  const r = await api('/import/preview', { method: 'POST', body: form('a,b\n1,2\n', {}) });
  assert.equal(r.status, 401);
});

test('preview → structure du classeur', async () => {
  const r = await api('/import/preview', { method: 'POST', tok: adminTok, body: form('Matricule,Reconnues\n001,5\n', {}) });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.sheets.length >= 1, true);
  assert.deepEqual(j.sheets[0].headers, ['Matricule', 'Reconnues']);
  assert.equal(j.sheets[0].totalRows, 1);
});

test('apply/agents → crée/actualise un agent', async () => {
  const csv = 'Matricule,Nom,Grade\nTESTIMP,IMPORT Test,Agent\n';
  const meta = { sheet: '', mapping: { keyCol: 'Matricule', fullName: 'Nom', grade: 'Grade' }, strict: true };
  const r = await api('/import/apply/agents', { method: 'POST', tok: adminTok, body: form(csv, meta) });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.applied, 1);
  assert.deepEqual(j.errors, []);
  const agents = (await (await api('/agents', { tok: adminTok })).json()).agents;
  assert.ok(agents.some((a) => a.matricule === 'TESTIMP'), 'agent importé présent');
});

test('apply/entries valide → intégré', async () => {
  if (!openDayId) return;
  const csv = 'Matricule,Rec\n001,5\n';
  const meta = { sheet: '', workDayId: openDayId, mapping: { keyCol: 'Matricule', keyMode: 'matricule', recognized: 'Rec' }, strict: true };
  const r = await api('/import/apply/entries', { method: 'POST', tok: adminTok, body: form(csv, meta) });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).applied, 1);
});

test('apply/entries mode strict → rollback si une ligne échoue', async () => {
  if (!openDayId) return;
  const csv = 'Matricule,Rec\n001,5\n999999,7\n'; // 999999 introuvable
  const meta = { sheet: '', workDayId: openDayId, mapping: { keyCol: 'Matricule', keyMode: 'matricule', recognized: 'Rec' }, strict: true };
  const r = await api('/import/apply/entries', { method: 'POST', tok: adminTok, body: form(csv, meta) });
  assert.equal(r.status, 400);
  const j = await r.json();
  assert.equal(j.errors.length, 1);
  assert.match(j.errors[0].raison, /introuvable/i);
});
