import { prisma } from '../db.js';
 
const FACE_VALUES = { 10000: 10000, 5000: 5000, 2000: 2000, 1000: 1000, 500: 500 };
 
export async function getCalculationSettingsMap() {
  const rows = await prisma.calculationsetting.findMany();
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}
 
export function computeEquivalentMinutes(entry, settings) {
  return (
    (entry.recognized    || 0) * (settings.recognized_weight    || 0) +
    (entry.sortedState   || 0) * (settings.sorted_state_weight  || 0) +
    (entry.qualityManual || 0) * (settings.quality_manual_weight || 0) +
    (entry.qualityMachine|| 0) * (settings.quality_machine_weight || 0) +
    (entry.controlManual || 0) * (settings.control_manual_weight || 0) +
    (entry.controlMachine|| 0) * (settings.control_machine_weight || 0)
  );
}
 
export function computeAbsenceHours(entry) {
  return (
    (entry.annualLeaveHours      || 0) +
    (entry.legalLeaveHours       || 0) +
    (entry.sickLeaveHours        || 0) +
    (entry.permissionsDelayHours || 0)
  );
}

/**
 * Heures d'absence NON PLANIFIÉE (définition RH de l'absentéisme).
 * Exclut les congés annuels et légaux (planifiés) ; ne retient que
 * maladie + permissions/retards. Cohérent avec /absences/monthly-summary.
 */
export function computeUnplannedAbsenceHours(entry) {
  return (
    (entry.sickLeaveHours        || 0) +
    (entry.permissionsDelayHours || 0)
  );
}
 
export function computePresenceHours(entry) {
  return Math.max(0, (entry.legalHours || 0) - computeAbsenceHours(entry));
}
 
export function computeEffectiveWorkMinutes(entry) {
  return Math.max(
    0,
    computePresenceHours(entry) * 60 -
    ((entry.otherActivitiesHours || 0) + (entry.machineActivitiesHours || 0)) * 60
  );
}
 
export function computeAbsenteeismRate(entry) {
  const legal = entry.legalHours || 0;
  if (!legal) return null;
  // Absentéisme = absences non planifiées (maladie + permissions/retards) / heures théoriques.
  return (computeUnplannedAbsenceHours(entry) / legal) * 100;
}
 
export function computeYieldRate(entry, settings) {
  const effectiveMinutes = computeEffectiveWorkMinutes(entry);
  if (!effectiveMinutes) return null;
  return (computeEquivalentMinutes(entry, settings) / effectiveMinutes) * 100;
}
 
// ─── BRIQUES ────────────────────────────────────────────────────────────────
 
/**
 * Total briques triées = somme des 6 types d'activités billet.
 */
export function computeTotalBriques(entry) {
  if (!entry) return 0;
  return (
    (entry.recognized    || 0) +
    (entry.sortedState   || 0) +
    (entry.qualityManual || 0) +
    (entry.qualityMachine|| 0) +
    (entry.controlManual || 0) +
    (entry.controlMachine|| 0)
  );
}
 
/**
 * Score de brique = pourcentage d'atteinte de l'objectif journalier.
 * Retourne un nombre entre 0 et 100+ (peut dépasser 100 si objectif dépassé).
 */
export function computeBriqueScore(entry, settings) {
  if (!entry) return 0;
  const total   = computeTotalBriques(entry);
  const objectif = parseFloat(settings?.objectif_briques_journalier) || 35;
  return objectif > 0 ? Math.round((total / objectif) * 100 * 10) / 10 : 0;
}
 
/**
 * Niveau d'alerte basé sur le score d'atteinte de l'objectif briques.
 *   score < 50 %  → HIGH   (critique)
 *   score < 80 %  → MEDIUM (à surveiller)
 *   score >= 80 % → LOW    (normal)
 */
export function computeAlertLevel(score, settings) {
  if (score === null || score === undefined) return 'UNKNOWN';
  const low  = parseFloat(settings?.alert_low_threshold)  || 50;
  const high = parseFloat(settings?.alert_high_threshold) || 80;
  if (score < low)  return 'HIGH';
  if (score < high) return 'MEDIUM';
  return 'LOW';
}
 
/**
 * KPIs globaux de la salle pour une journée donnée.
 * Retourne les indicateurs synthétiques utilisés par le dashboard superviseur.
 */
export function computeSalleKPIs(entries, settings) {
  if (!entries || entries.length === 0) {
    return {
      totalBriques:   0,
      objectifSalle:  0,
      rendementSalle: 0,
      agentsActifs:   0,
      agentsEnAlerte: 0,
      topAgent:       null,
    };
  }
 
  const objectif     = parseFloat(settings?.objectif_briques_journalier) || 35;
  const objectifSalle = entries.length * objectif;
 
  const totalBriques = entries.reduce((s, e) => s + computeTotalBriques(e), 0);
  const rendementSalle = objectifSalle > 0
    ? Math.round((totalBriques / objectifSalle) * 1000) / 10
    : 0;
 
  const agentsEnAlerte = entries.filter((e) => {
    const score = computeBriqueScore(e, settings);
    return computeAlertLevel(score, settings) === 'HIGH';
  }).length;
 
  // Top agent (le plus de briques)
  const topEntry = entries.reduce((best, e) => {
    const t = computeTotalBriques(e);
    return (!best || t > computeTotalBriques(best)) ? e : best;
  }, null);
 
  const topAgent = topEntry
    ? {
        agentId:   topEntry.agentId,
        agentName: topEntry.agent?.fullName || `Agent #${topEntry.agentId}`,
        briques:   computeTotalBriques(topEntry),
      }
    : null;
 
  return {
    totalBriques,
    objectifSalle,
    rendementSalle,
    agentsActifs:   entries.length,
    agentsEnAlerte,
    topAgent,
  };
}
 
// ─── MACHINES ───────────────────────────────────────────────────────────────
 
export function computeMachineRealisation(row) {
  return (
    (row.bills10000 || 0) +
    (row.bills5000  || 0) +
    (row.bills2000  || 0) +
    (row.bills1000  || 0) +
    (row.bills500   || 0)
  );
}
 
export function computeMachineGap(row, objective) {
  return computeMachineRealisation(row) - (objective || 0);
}
 
export function computeMachineUsageRate(row) {
  const total = (row.usageHours || 0) + (row.downHours || 0);
  if (!total) return null;
  return ((row.usageHours || 0) / total) * 100;
}
 
export function computeMachineValue(row, settings) {
  return (
    (row.bills10000 || 0) * 10000 +
    (row.bills5000  || 0) * 5000  +
    (row.bills2000  || 0) * 2000  +
    (row.bills1000  || 0) * 1000  +
    (row.bills500   || 0) * 500
  );
}
 
// ─── DIFFÉRENCES ────────────────────────────────────────────────────────────
 
export function computeDifferenceValue(row, prefix) {
  return Object.entries(FACE_VALUES).reduce(
    (sum, [denom, value]) => sum + ((row[`${prefix}${denom}`] || 0) * value),
    0
  );
}
 
export function computeDifferenceBalance(row) {
  return computeDifferenceValue(row, 'plus') - computeDifferenceValue(row, 'minus');
}

// ─── RÉCAP POSITION (rapport officiel) ───────────────────────────────────────

/**
 * Récapitulatif agrégé du rapport « Position des agents ».
 * Fonction PURE (aucune I/O) — calcule les totaux réels à partir des lignes
 * agent, en remplacement des valeurs autrefois codées en dur dans le PDF.
 *
 * @param {Array} rows - lignes position : { effectiveHours, annualLeaveHours,
 *   legalLeaveHours, sickLeaveHours, permissionsDelayHours,
 *   otherActivitiesHours, machineActivitiesHours, legalHours }
 * @returns {object} totaux + taux d'absentéisme (non planifié / heures légales)
 */
export function computePositionRecap(rows) {
  const acc = (rows || []).reduce((s, r) => {
    s.heuresEffectives += r.effectiveHours        || 0;
    s.autresTravaux    += (r.otherActivitiesHours || 0) + (r.machineActivitiesHours || 0);
    s.congesAnnuels    += r.annualLeaveHours       || 0;
    s.congesAssimiles  += r.legalLeaveHours        || 0;
    s.maladie          += r.sickLeaveHours         || 0;
    s.permissions      += r.permissionsDelayHours  || 0;
    s.totalLegales     += r.legalHours             || 0;
    return s;
  }, {
    heuresEffectives: 0, autresTravaux: 0, congesAnnuels: 0,
    congesAssimiles: 0, maladie: 0, permissions: 0, totalLegales: 0,
  });

  acc.heuresAbsences = acc.congesAnnuels + acc.congesAssimiles + acc.maladie + acc.permissions;
  // Absentéisme = absences non planifiées (maladie + permissions) / heures légales.
  acc.tauxAbsenteisme = acc.totalLegales > 0
    ? ((acc.maladie + acc.permissions) / acc.totalLegales) * 100
    : 0;

  return acc;
}
 
