import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTotalBriques,
  computeBriqueScore,
  computeAlertLevel,
  computeAbsenceHours,
  computeUnplannedAbsenceHours,
  computePresenceHours,
  computeAbsenteeismRate,
  computeMachineRealisation,
  computeMachineGap,
  computeDifferenceValue,
  computeDifferenceBalance,
  computePositionRecap,
} from '../src/services/calculations.js';

// ─────────────────────────────────────────────────────────────────────────────
// BRIQUES — cœur de tous les rapports de rendement
// ─────────────────────────────────────────────────────────────────────────────
test('computeTotalBriques additionne les 6 types d\'activité', () => {
  const e = { recognized: 10, sortedState: 5, qualityManual: 3, qualityMachine: 2, controlManual: 1, controlMachine: 4 };
  assert.equal(computeTotalBriques(e), 25);
});

test('computeTotalBriques gère l\'entrée nulle/vide', () => {
  assert.equal(computeTotalBriques(null), 0);
  assert.equal(computeTotalBriques({}), 0);
});

test('computeBriqueScore = total / objectif × 100 (arrondi 1 déc.)', () => {
  const e = { recognized: 25 };
  assert.equal(computeBriqueScore(e, { objectif_briques_journalier: '35' }), 71.4);
});

test('computeAlertLevel applique les seuils 50/80', () => {
  const s = {};
  assert.equal(computeAlertLevel(40, s), 'HIGH');
  assert.equal(computeAlertLevel(70, s), 'MEDIUM');
  assert.equal(computeAlertLevel(90, s), 'LOW');
});

// ─────────────────────────────────────────────────────────────────────────────
// ABSENTÉISME — définition harmonisée (non planifié seulement)
// ─────────────────────────────────────────────────────────────────────────────
test('computeAbsenceHours = toutes absences (planifiées incluses)', () => {
  const e = { annualLeaveHours: 8, legalLeaveHours: 0, sickLeaveHours: 4, permissionsDelayHours: 2 };
  assert.equal(computeAbsenceHours(e), 14);
});

test('computeUnplannedAbsenceHours = maladie + permissions uniquement', () => {
  const e = { annualLeaveHours: 8, sickLeaveHours: 4, permissionsDelayHours: 2 };
  assert.equal(computeUnplannedAbsenceHours(e), 6);
});

test('computeAbsenteeismRate exclut les congés planifiés', () => {
  // 8h de congé annuel uniquement → 0 % (planifié)
  assert.equal(computeAbsenteeismRate({ annualLeaveHours: 8, legalHours: 8 }), 0);
  // 4h maladie sur 8h légales → 50 %
  assert.equal(computeAbsenteeismRate({ sickLeaveHours: 4, legalHours: 8 }), 50);
});

test('computeAbsenteeismRate retourne null si aucune heure légale', () => {
  assert.equal(computeAbsenteeismRate({ legalHours: 0 }), null);
});

test('computePresenceHours = légales − absences, borné à 0', () => {
  assert.equal(computePresenceHours({ legalHours: 8, sickLeaveHours: 2 }), 6);
  assert.equal(computePresenceHours({ legalHours: 8, annualLeaveHours: 20 }), 0);
});

// ─────────────────────────────────────────────────────────────────────────────
// MACHINES & DIFFÉRENCES
// ─────────────────────────────────────────────────────────────────────────────
test('computeMachineRealisation somme les coupures', () => {
  const row = { bills10000: 2, bills5000: 3, bills2000: 0, bills1000: 5, bills500: 1 };
  assert.equal(computeMachineRealisation(row), 11);
});

test('computeMachineGap = réalisation − objectif', () => {
  assert.equal(computeMachineGap({ bills10000: 10 }, 8), 2);
});

test('computeDifferenceValue pondère par la valeur faciale', () => {
  const row = { minus10000: 1, minus5000: 2, minus2000: 0, minus1000: 0, minus500: 0 };
  assert.equal(computeDifferenceValue(row, 'minus'), 20000);
});

test('computeDifferenceBalance = plus − minus (FCFA)', () => {
  const row = { plus10000: 1, minus5000: 1 }; // +10000 − 5000
  assert.equal(computeDifferenceBalance(row), 5000);
});

// ─────────────────────────────────────────────────────────────────────────────
// RÉCAP POSITION — remplace les valeurs autrefois codées en dur
// ─────────────────────────────────────────────────────────────────────────────
test('computePositionRecap agrège les vraies valeurs', () => {
  const rows = [
    { effectiveHours: 6, legalHours: 8, sickLeaveHours: 2, annualLeaveHours: 0, legalLeaveHours: 0, permissionsDelayHours: 0, otherActivitiesHours: 0, machineActivitiesHours: 0 },
    { effectiveHours: 6, legalHours: 8, sickLeaveHours: 2, annualLeaveHours: 0, legalLeaveHours: 0, permissionsDelayHours: 0, otherActivitiesHours: 0, machineActivitiesHours: 0 },
  ];
  const r = computePositionRecap(rows);
  assert.equal(r.heuresEffectives, 12);
  assert.equal(r.maladie, 4);
  assert.equal(r.heuresAbsences, 4);
  assert.equal(r.totalLegales, 16);
  assert.equal(r.tauxAbsenteisme, 25); // 4 / 16 × 100
});

test('computePositionRecap sépare congés planifiés et absentéisme', () => {
  const rows = [
    { effectiveHours: 0, legalHours: 8, annualLeaveHours: 8, legalLeaveHours: 0, sickLeaveHours: 0, permissionsDelayHours: 0, otherActivitiesHours: 0, machineActivitiesHours: 0 },
  ];
  const r = computePositionRecap(rows);
  assert.equal(r.congesAnnuels, 8);
  assert.equal(r.heuresAbsences, 8);
  assert.equal(r.tauxAbsenteisme, 0); // congé planifié → pas d'absentéisme
});

test('computePositionRecap gère une liste vide sans planter', () => {
  const r = computePositionRecap([]);
  assert.equal(r.heuresEffectives, 0);
  assert.equal(r.tauxAbsenteisme, 0);
});
