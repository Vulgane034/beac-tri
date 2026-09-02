import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passwordIssues } from '../src/utils/passwordPolicy.js';
import { lockRemainingMinutes, recordFailure, recordSuccess, _config } from '../src/utils/loginGuard.js';

// ── Politique de mot de passe ────────────────────────────────────────────────
test('passwordIssues : mot de passe fort accepté', () => {
  assert.deepEqual(passwordIssues('Admin@2026'), []);        // 10 car., Maj/min/chiffre/spécial
  assert.deepEqual(passwordIssues('Sup3r!Secret9'), []);
});

test('passwordIssues : trop court → signalé', () => {
  assert.ok(passwordIssues('Ab1!').some((i) => i.includes('caractères')));
});

test('passwordIssues : composantes manquantes signalées', () => {
  assert.ok(passwordIssues('alllowercase1!').includes('une majuscule'));
  assert.ok(passwordIssues('ALLUPPER123!').includes('une minuscule'));
  assert.ok(passwordIssues('NoDigits!!!!').includes('un chiffre'));
  assert.ok(passwordIssues('NoSpecial123').includes('un caractère spécial'));
});

// ── Verrouillage de compte ───────────────────────────────────────────────────
test('loginGuard : verrouillage après le seuil d\'échecs', () => {
  const u = `test_${Math.round(performance.now())}`; // identifiant unique par run
  assert.equal(lockRemainingMinutes(u), 0);
  for (let i = 0; i < _config.MAX_FAILS; i++) recordFailure(u);
  assert.ok(lockRemainingMinutes(u) > 0, 'le compte doit être verrouillé');
});

test('loginGuard : une connexion réussie réinitialise le compteur', () => {
  const u = `test_ok_${Math.round(performance.now())}`;
  recordFailure(u); recordFailure(u);
  recordSuccess(u);
  assert.equal(lockRemainingMinutes(u), 0);
});
