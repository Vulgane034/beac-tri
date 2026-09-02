import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectAnomaly,
  detectSalleAnomalies,
  predictIndividual,
  predictSalle,
  generateRecommendations,
  runMLAnalysis,
} from '../src/services/ml.js';
import {
  computeMachineUsageRate,
  computeMachineValue,
} from '../src/services/calculations.js';

// ─────────────────────────────────────────────────────────────────────────────
// DÉTECTION D'ANOMALIES — Z-Score
// ─────────────────────────────────────────────────────────────────────────────
test('detectAnomaly : historique insuffisant (<5) → pas d\'anomalie', () => {
  const r = detectAnomaly(30, [30, 31]);
  assert.equal(r.isAnomaly, false);
  assert.equal(r.severity, 'INSUFFICIENT_DATA');
});

test('detectAnomaly : série parfaitement stable (σ=0) → OK', () => {
  const r = detectAnomaly(30, [30, 30, 30, 30, 30]);
  assert.equal(r.isAnomaly, false);
  assert.equal(r.severity, 'OK');
});

test('detectAnomaly : chute sévère → CRITICAL (z < -3)', () => {
  const hist = [30, 31, 29, 30, 31, 30, 29, 31];
  const r = detectAnomaly(5, hist);
  assert.equal(r.isAnomaly, true);
  assert.equal(r.severity, 'CRITICAL');
  assert.ok(r.zScore < -3);
});

test('detectAnomaly : valeur normale → pas d\'anomalie', () => {
  const r = detectAnomaly(30, [28, 30, 32, 29, 31, 30]);
  assert.equal(r.isAnomaly, false);
  assert.equal(r.severity, 'OK');
});

test('detectSalleAnomalies : trie CRITICAL avant WARNING', () => {
  const stable = [30, 30, 30, 30, 30, 30];
  const res = detectSalleAnomalies([
    { agentId: 1, agentName: 'A', todayValue: 30, history: stable },   // OK
    { agentId: 2, agentName: 'B', todayValue: 0,  history: stable },   // CRITICAL
  ]);
  assert.equal(res.length, 1);
  assert.equal(res[0].agentId, 2);
  assert.equal(res[0].severity, 'CRITICAL');
});

// ─────────────────────────────────────────────────────────────────────────────
// PRÉDICTION INDIVIDUELLE — WMA
// ─────────────────────────────────────────────────────────────────────────────
test('predictIndividual : données insuffisantes → objectif par défaut', () => {
  const r = predictIndividual([30, 31], 35);
  assert.equal(r.predicted, 35);
  assert.equal(r.confidence, 'LOW');
});

test('predictIndividual : série stable → confiance HIGH et prédiction proche', () => {
  const r = predictIndividual([30, 30, 30, 30, 30, 30, 30], 35);
  assert.equal(r.confidence, 'HIGH');
  assert.ok(r.predicted >= 28 && r.predicted <= 32);
});

test('predictIndividual : borne haute = objectif × 1.5', () => {
  const r = predictIndividual([100, 100, 100, 100, 100, 100, 100], 35);
  assert.ok(r.predicted <= Math.round(35 * 1.5));
});

// ─────────────────────────────────────────────────────────────────────────────
// PRÉDICTION SALLE — la confiance HIGH doit être atteignable (bug corrigé)
// ─────────────────────────────────────────────────────────────────────────────
test('predictSalle : confiance HIGH atteignable avec agents stables', () => {
  const stable = [30, 31, 30, 31, 30, 31, 30];
  const r = predictSalle([
    { agentId: 1, agentName: 'A', history: stable },
    { agentId: 2, agentName: 'B', history: stable },
    { agentId: 3, agentName: 'C', history: stable },
  ], 35);
  assert.equal(r.confidence, 'HIGH');
  assert.ok(r.predictedTotal > 0);
  assert.equal(r.objectifSalle, 3 * 35);
});

test('predictSalle : liste vide → prédiction nulle sans planter', () => {
  const r = predictSalle([], 35);
  assert.equal(r.predictedTotal, 0);
  assert.equal(r.confidence, 'LOW');
});

test('predictSalle : objectif en chaîne (settings) ne concatène pas', () => {
  // Historique court → predictIndividual renvoie l'objectif : il doit rester NUMÉRIQUE.
  const r = predictSalle([
    { agentId: 1, agentName: 'A', history: [10] },
    { agentId: 2, agentName: 'B', history: [12] },
  ], '35'); // objectif fourni en chaîne, comme depuis calculationsetting
  assert.equal(typeof r.predictedTotal, 'number');
  assert.ok(Number.isFinite(r.predictedRate));
  assert.ok(r.predictedRate < 1000, `predictedRate absurde : ${r.predictedRate}`);
  assert.equal(r.objectifSalle, 70);
});

// ─────────────────────────────────────────────────────────────────────────────
// RECOMMANDATIONS & ANALYSE COMPLÈTE
// ─────────────────────────────────────────────────────────────────────────────
test('generateRecommendations : agent critique → action HIGH', () => {
  const recs = generateRecommendations([
    { agentId: 1, agentName: 'Faible', todayValue: 5, history: [30, 31, 29, 30, 31, 30], absenteeismRate: 0 },
  ], 35);
  assert.ok(recs.length >= 1);
  assert.ok(recs[0].actions.some((a) => a.priority === 'HIGH'));
});

test('runMLAnalysis : renvoie un rapport structuré versionné', () => {
  const stable = [30, 30, 30, 30, 30, 30];
  const out = runMLAnalysis([
    { agentId: 1, agentName: 'A', todayValue: 30, history: stable, absenteeismRate: 0 },
  ], 35);
  assert.ok(out.summary);
  assert.ok(Array.isArray(out.anomalies));
  assert.ok(out.sallePrediction);
  assert.equal(out.modelVersion, 'BEAC-ML-V1-WMA-ZSCORE');
});

// ─────────────────────────────────────────────────────────────────────────────
// MACHINES
// ─────────────────────────────────────────────────────────────────────────────
test('computeMachineUsageRate : usage / (usage + panne)', () => {
  assert.equal(computeMachineUsageRate({ usageHours: 6, downHours: 2 }), 75);
  assert.equal(computeMachineUsageRate({ usageHours: 0, downHours: 0 }), null);
});

test('computeMachineValue : valorise les coupures en FCFA', () => {
  const row = { bills10000: 1, bills5000: 1, bills2000: 1, bills1000: 1, bills500: 1 };
  assert.equal(computeMachineValue(row), 18500);
});
