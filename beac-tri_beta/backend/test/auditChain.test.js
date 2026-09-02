import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeHash, canonicalize, verifyChain } from '../src/utils/auditChain.js';

const entry = (over = {}) => ({
  id: 1, userId: 1, username: 'admin', role: 'ADMIN', action: 'SAISIE',
  entity: 'ENTRIES', detail: 'x', ip: '10.0.0.1', method: 'PUT', path: '/api/x',
  status: 200, createdAt: new Date('2026-07-21T08:00:00.000Z'), ...over,
});

test('computeHash est déterministe pour un même contenu', () => {
  const e = entry();
  assert.equal(computeHash('', e), computeHash('', e));
});

test('computeHash change si le contenu change', () => {
  const a = computeHash('', entry());
  const b = computeHash('', entry({ detail: 'y' }));
  assert.notEqual(a, b);
});

test("computeHash dépend du hash précédent (chaînage)", () => {
  const e = entry();
  assert.notEqual(computeHash('AAA', e), computeHash('BBB', e));
});

test("l'horodatage entre dans le hash", () => {
  const a = computeHash('', entry());
  const b = computeHash('', entry({ createdAt: new Date('2026-07-21T09:00:00.000Z') }));
  assert.notEqual(a, b);
});

function buildChain(entries) {
  let prev = '';
  return entries.map((e, i) => {
    const withId = { ...e, id: i + 1 };
    const hash = computeHash(prev, withId);
    const row = { ...withId, prevHash: prev, hash };
    prev = hash;
    return row;
  });
}

test('verifyChain : chaîne intègre → valid', () => {
  const chain = buildChain([entry(), entry({ detail: 'b' }), entry({ detail: 'c' })]);
  const r = verifyChain(chain);
  assert.equal(r.valid, true);
  assert.equal(r.count, 3);
});

test('verifyChain : contenu altéré → invalid au bon id', () => {
  const chain = buildChain([entry(), entry({ detail: 'b' }), entry({ detail: 'c' })]);
  chain[1].detail = 'PIRATÉ'; // on modifie sans recalculer le hash
  const r = verifyChain(chain);
  assert.equal(r.valid, false);
  assert.equal(r.brokenAtId, 2);
});

test('verifyChain : suppression d\'une entrée → invalid', () => {
  const chain = buildChain([entry(), entry({ detail: 'b' }), entry({ detail: 'c' })]);
  chain.splice(1, 1); // on supprime l'entrée du milieu
  const r = verifyChain(chain);
  assert.equal(r.valid, false);
});

test('verifyChain incrémental : segment valide avec le bon amorçage', () => {
  const chain = buildChain([entry(), entry({ detail: 'b' }), entry({ detail: 'c' }), entry({ detail: 'd' })]);
  const segment = chain.slice(2); // entrées 3 et 4
  const r = verifyChain(segment, segment[0].prevHash);
  assert.equal(r.valid, true);
});

test('verifyChain incrémental : segment altéré détecté', () => {
  const chain = buildChain([entry(), entry({ detail: 'b' }), entry({ detail: 'c' }), entry({ detail: 'd' })]);
  const segment = chain.slice(2);
  segment[1].detail = 'PIRATÉ';
  const r = verifyChain(segment, segment[0].prevHash);
  assert.equal(r.valid, false);
});
