/**
 * routes/reports.js — Rapports BEAC · Salle de tri
 *
 * Corrections vs version précédente :
 *   ✅ Mois dynamique — plus de 'Mars 2026' hardcodé
 *   ✅ Rapport briques ajouté (unité métier principale)
 *   ✅ Rapport ML / prédictions exportable
 *   ✅ Rapport mensuel agrégé sur plusieurs jours
 *   ✅ position.pdf complété avec tous les champs d'absence
 *   ✅ Promise.all systématique pour performance
 */

import express from 'express';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  createRendementPdf,
  createAbsenteismePdf,
  createMachinesPdf,
  createPositionPdf,
  createDifferencesPdf,
  createBriquesPdf,
  createMensuelPdf,
} from '../services/pdf.js';
import {
  computeAbsenceHours,
  computeAbsenteeismRate,
  computeDifferenceBalance,
  computeDifferenceValue,
  computeEffectiveWorkMinutes,
  computeEquivalentMinutes,
  computeMachineGap,
  computeMachineRealisation,
  computeMachineUsageRate,
  computePresenceHours,
  computeYieldRate,
  computeTotalBriques,
  computeBriqueScore,
  getCalculationSettingsMap,
} from '../services/calculations.js';
import { runMLAnalysis } from '../services/ml.js';
import { loadAgentSeries, groupSeriesByAgent } from '../repositories/statsRepo.js';

const router = express.Router();
router.use(requireAuth);

// ─────────────────────────────────────────────────────────────────────────────
// HELPER — label de mois dynamique depuis la BDD
// ─────────────────────────────────────────────────────────────────────────────

async function getMonthLabel(workDayId) {
  const day = await prisma.workday.findUnique({
    where: { id: workDayId },
    include: { workmonth: true },
  });
  return day?.workmonth?.label || new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/reports/day/:workDayId — JSON agrégé complet
// ─────────────────────────────────────────────────────────────────────────────

router.get('/day/:workDayId', async (req, res) => {
  const workDayId = Number(req.params.workDayId);
  const settings  = await getCalculationSettingsMap();
  const objectif  = Number(settings.objectif_briques_journalier) || 35;

  const [entries, machineRows, estRows, agRows] = await Promise.all([
    prisma.dailyentry.findMany({ where: { workDayId }, include: { agent: true }, orderBy: { agent: { fullName: 'asc' } } }),
    prisma.machineusage.findMany({ where: { workDayId }, include: { machine: true }, orderBy: { machine: { code: 'asc' } } }),
    prisma.differenceestablishment.findMany({ where: { workDayId }, include: { establishment: true }, orderBy: { establishment: { name: 'asc' } } }),
    prisma.differenceagent.findMany({ where: { workDayId }, include: { agent: true }, orderBy: { agent: { fullName: 'asc' } } }),
  ]);

  // ── Briques (nouvelle section) ────────────────────────────────────────────
  const briques = entries.map((e) => ({
    agentId:      e.agentId,
    agentName:    e.agent.fullName,
    function:     e.agent.function,
    recognized:   e.recognized    || 0,
    sortedState:  e.sortedState   || 0,
    qualityManual:e.qualityManual || 0,
    qualityMachine:e.qualityMachine||0,
    controlManual:e.controlManual || 0,
    controlMachine:e.controlMachine||0,
    total:        computeTotalBriques(e),
    objectif,
    score:        computeBriqueScore(e, settings),
  }));

  const totalBriquesJour = briques.reduce((s, b) => s + b.total, 0);
  const objectifSalle    = entries.length * objectif;

  // ── Productivité ──────────────────────────────────────────────────────────
  const productivity = entries.map((e) => ({
    agentId:          e.agentId,
    agentName:        e.agent.fullName,
    function:         e.agent.function,
    equivalentMinutes:computeEquivalentMinutes(e, settings),
    effectiveHours:   Number((computeEffectiveWorkMinutes(e) / 60).toFixed(2)),
    productivityRate: computeYieldRate(e, settings) || 0,
    notes:            e.notes,
  }));

  // ── Absentéisme ───────────────────────────────────────────────────────────
  const absenteeism = entries.map((e) => ({
    agentId:         e.agentId,
    agentName:       e.agent.fullName,
    absenceHours:    computeAbsenceHours(e),
    presenceHours:   computePresenceHours(e),
    absenteeismRate: computeAbsenteeismRate(e) || 0,
    annualLeaveHours:      e.annualLeaveHours      || 0,
    legalLeaveHours:       e.legalLeaveHours       || 0,
    sickLeaveHours:        e.sickLeaveHours        || 0,
    permissionsDelayHours: e.permissionsDelayHours || 0,
    notes: e.notes,
  }));

  // ── Position ──────────────────────────────────────────────────────────────
  const position = entries.map((e) => ({
    agentId:      e.agentId,
    agentName:    e.agent.fullName,
    effectiveHours:            computePresenceHours(e),
    annualLeaveHours:          e.annualLeaveHours          || 0,
    legalLeaveHours:           e.legalLeaveHours           || 0,
    sickLeaveHours:            e.sickLeaveHours            || 0,
    permissionsDelayHours:     e.permissionsDelayHours     || 0,
    otherActivitiesHours:      e.otherActivitiesHours      || 0,
    machineActivitiesHours:    e.machineActivitiesHours    || 0,
    totalNonProductiveHours:   computeAbsenceHours(e) + (e.otherActivitiesHours || 0) + (e.machineActivitiesHours || 0),
  }));

  // ── Machines ──────────────────────────────────────────────────────────────
  const machines = machineRows.map((r) => ({
    machineId:   r.machineId,
    code:        r.machine.code,
    type:        r.machine.type,
    bills10000:  r.bills10000, bills5000: r.bills5000,
    bills2000:   r.bills2000,  bills1000: r.bills1000, bills500: r.bills500,
    realisation: computeMachineRealisation(r),
    objective:   r.machine.objective,
    gap:         computeMachineGap(r, r.machine.objective),
    usageHours:  r.usageHours,
    downHours:   r.downHours,
    usageRate:   computeMachineUsageRate(r) || 0,
    notes:       r.notes,
  }));

  // ── Différences ───────────────────────────────────────────────────────────
  const differences = {
    establishments: estRows.map((r) => ({
      id:         r.id,
      name:       r.establishment.name,
      valueMinus: computeDifferenceValue(r, 'minus'),
      valuePlus:  computeDifferenceValue(r, 'plus'),
      balance:    computeDifferenceBalance(r),
    })),
    agents: agRows.map((r) => ({
      id:         r.id,
      name:       r.agent.fullName,
      valueMinus: computeDifferenceValue(r, 'minus'),
      valuePlus:  computeDifferenceValue(r, 'plus'),
      balance:    computeDifferenceBalance(r),
    })),
  };

  res.json({
    briques,
    salleSummary: {
      totalBriquesJour,
      objectifSalle,
      rendementSalle: objectifSalle > 0
        ? Math.round((totalBriquesJour / objectifSalle) * 1000) / 10
        : 0,
      agentsCount: entries.length,
    },
    productivity,
    absenteeism,
    position,
    machines,
    differences,
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PDF — rendement
// ─────────────────────────────────────────────────────────────────────────────

router.get('/day/:workDayId/rendement.pdf', async (req, res) => {
  const workDayId  = Number(req.params.workDayId);
  const [settings, monthLabel, entries, diffAg] = await Promise.all([
    getCalculationSettingsMap(),
    getMonthLabel(workDayId),
    prisma.dailyentry.findMany({ where: { workDayId }, include: { agent: true }, orderBy: { agent: { fullName: 'asc' } } }),
    prisma.differenceagent.findMany({ where: { workDayId } }),
  ]);

  // Écarts par agent (nb de billets mal comptés) → indice de fiabilité.
  const DENOMS = [10000, 5000, 2000, 1000, 500];
  const ecartsByAgent = new Map(diffAg.map((r) => [r.agentId, DENOMS.reduce((s, d) => s + (r[`minus${d}`] || 0) + (r[`plus${d}`] || 0), 0)]));

  const data = {
    productivity: entries.map((e) => {
      const total  = computeTotalBriques(e);
      const effH   = computeEffectiveWorkMinutes(e) / 60;
      const ecarts = ecartsByAgent.get(e.agentId) || 0;
      return {
        agentName:             e.agent.fullName,
        function:              e.agent.function,
        recognized:            e.recognized    || 0,
        sortedState:           e.sortedState   || 0,
        qualityManual:         e.qualityManual || 0,
        qualityMachine:        e.qualityMachine|| 0,
        controlManual:         e.controlManual || 0,
        controlMachine:        e.controlMachine|| 0,
        otherActivitiesHours:  e.otherActivitiesHours  || 0,
        machineActivitiesHours:e.machineActivitiesHours|| 0,
        annualLeaveHours:      e.annualLeaveHours      || 0,
        legalLeaveHours:       e.legalLeaveHours       || 0,
        sickLeaveHours:        e.sickLeaveHours        || 0,
        permissionsDelayHours: e.permissionsDelayHours || 0,
        legalHours:            e.legalHours            || 8,
        absenceHours:          computeAbsenceHours(e),
        presenceHours:         computePresenceHours(e),
        equivalentMinutes:     computeEquivalentMinutes(e, settings),
        effectiveHours:        Number(effH.toFixed(2)),
        productivityRate:      computeYieldRate(e, settings) || 0,
        volume:                total,
        cadence:               effH > 0 ? Number((total / effH).toFixed(1)) : 0,   // briques / heure
        ecarts,
        fiabilite:             total > 0 ? Number((Math.max(0, 1 - ecarts / total) * 100).toFixed(1)) : 100,
        notes:                 e.notes,
      };
    }),
  };

  const pdf = await createRendementPdf(data, monthLabel);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="rapport-rendement.pdf"');
  res.send(pdf);
});

// ─────────────────────────────────────────────────────────────────────────────
// PDF — briques (NOUVEAU — unité métier principale)
// ─────────────────────────────────────────────────────────────────────────────

router.get('/day/:workDayId/briques.pdf', async (req, res) => {
  const workDayId = Number(req.params.workDayId);
  const [settings, monthLabel, entries] = await Promise.all([
    getCalculationSettingsMap(),
    getMonthLabel(workDayId),
    prisma.dailyentry.findMany({ where: { workDayId }, include: { agent: true }, orderBy: { agent: { fullName: 'asc' } } }),
  ]);

  const objectif = Number(settings.objectif_briques_journalier) || 35;
  const data = {
    objectif,
    entries: entries.map((e) => ({
      agentName:     e.agent.fullName,
      function:      e.agent.function,
      recognized:    e.recognized    || 0,
      sortedState:   e.sortedState   || 0,
      qualityManual: e.qualityManual || 0,
      qualityMachine:e.qualityMachine|| 0,
      controlManual: e.controlManual || 0,
      controlMachine:e.controlMachine|| 0,
      total:         computeTotalBriques(e),
      score:         computeBriqueScore(e, settings),
    })),
  };

  const pdf = await createBriquesPdf(data, monthLabel);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="rapport-briques.pdf"');
  res.send(pdf);
});

// ─────────────────────────────────────────────────────────────────────────────
// PDF — absentéisme
// ─────────────────────────────────────────────────────────────────────────────

router.get('/day/:workDayId/absenteisme.pdf', async (req, res) => {
  const workDayId = Number(req.params.workDayId);
  const [settings, monthLabel, entries] = await Promise.all([
    getCalculationSettingsMap(),
    getMonthLabel(workDayId),
    prisma.dailyentry.findMany({ where: { workDayId }, include: { agent: true }, orderBy: { agent: { fullName: 'asc' } } }),
  ]);
  const objectif = Number(settings.objectif_briques_journalier) || 35;

  const data = {
    objectif,
    absenteeism: entries.map((e) => {
      // Justifiées : congés annuels + légaux + maladie. Non justifiées : permissions/retards.
      const justifiees   = (e.annualLeaveHours || 0) + (e.legalLeaveHours || 0) + (e.sickLeaveHours || 0);
      const nonJustifiees = e.permissionsDelayHours || 0;
      const legal = e.legalHours || 8;
      return {
        agentName:        e.agent.fullName,
        legalHours:       legal,
        absenceHours:     computeAbsenceHours(e),
        presenceHours:    computePresenceHours(e),
        absenteeismRate:  computeAbsenteeismRate(e) || 0,
        justifiees,
        nonJustifiees,
        // Capacité de tri perdue (en briques) = fraction d'heures absente × objectif.
        capacitePerdue:   Number(((computeAbsenceHours(e) / legal) * objectif).toFixed(1)),
        notes:            e.notes,
      };
    }),
  };

  const pdf = await createAbsenteismePdf(data, monthLabel);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="taux-absenteisme.pdf"');
  res.send(pdf);
});

// ─────────────────────────────────────────────────────────────────────────────
// PDF — machines
// ─────────────────────────────────────────────────────────────────────────────

router.get('/day/:workDayId/machines.pdf', async (req, res) => {
  const workDayId = Number(req.params.workDayId);
  const [monthLabel, machineRows] = await Promise.all([
    getMonthLabel(workDayId),
    prisma.machineusage.findMany({ where: { workDayId }, include: { machine: true }, orderBy: { machine: { code: 'asc' } } }),
  ]);

  const data = {
    machines: machineRows.map((r) => {
      const real = computeMachineRealisation(r);
      const rejects = r.rejects || 0;
      return {
        code:        r.machine.code,
        type:        r.machine.type,
        realisation: real,
        objective:   r.machine.objective,
        gap:         computeMachineGap(r, r.machine.objective),
        usageRate:   computeMachineUsageRate(r) || 0,   // taux de disponibilité
        rejects,
        pannes:      r.pannes || 0,
        // Taux de rejet machine = rejetés / (traités + rejetés).
        tauxRejet:   (real + rejects) > 0 ? Number((rejects / (real + rejects) * 100).toFixed(1)) : 0,
      };
    }),
  };

  const pdf = await createMachinesPdf(data, monthLabel);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="fiche-machines.pdf"');
  res.send(pdf);
});

// ─────────────────────────────────────────────────────────────────────────────
// PDF — position agents (corrigé — tous les champs d'absence)
// ─────────────────────────────────────────────────────────────────────────────

router.get('/day/:workDayId/position.pdf', async (req, res) => {
  const workDayId = Number(req.params.workDayId);
  const [monthLabel, entries] = await Promise.all([
    getMonthLabel(workDayId),
    prisma.dailyentry.findMany({ where: { workDayId }, include: { agent: true }, orderBy: { agent: { fullName: 'asc' } } }),
  ]);

  const data = {
    position: entries.map((e) => ({
      agentName:                 e.agent.fullName,
      function:                  e.agent.function,
      effectiveHours:            computePresenceHours(e),
      legalHours:                e.legalHours                || 8,
      annualLeaveHours:          e.annualLeaveHours          || 0,
      legalLeaveHours:           e.legalLeaveHours           || 0,
      sickLeaveHours:            e.sickLeaveHours            || 0,
      permissionsDelayHours:     e.permissionsDelayHours     || 0,
      otherActivitiesHours:      e.otherActivitiesHours      || 0,
      machineActivitiesHours:    e.machineActivitiesHours    || 0,
      totalNonProductiveHours:   computeAbsenceHours(e) + (e.otherActivitiesHours || 0) + (e.machineActivitiesHours || 0),
    })),
  };

  const pdf = await createPositionPdf(data, monthLabel);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="position-agents.pdf"');
  res.send(pdf);
});

// ─────────────────────────────────────────────────────────────────────────────
// PDF — différences
// ─────────────────────────────────────────────────────────────────────────────

router.get('/day/:workDayId/differences.pdf', async (req, res) => {
  const workDayId = Number(req.params.workDayId);
  const [monthLabel, estRows, agRows] = await Promise.all([
    getMonthLabel(workDayId),
    prisma.differenceestablishment.findMany({ where: { workDayId }, include: { establishment: true }, orderBy: { establishment: { name: 'asc' } } }),
    prisma.differenceagent.findMany({ where: { workDayId }, include: { agent: true }, orderBy: { agent: { fullName: 'asc' } } }),
  ]);

  // Recalibrage fiduciaire : distinguer manquants/excédents et intégrer faux et
  // non-échangeables (données présentes en base, jusqu'ici ignorées par le rapport).
  const DENOMS = [10000, 5000, 2000, 1000, 500];
  const cnt = (r, prefix) => DENOMS.reduce((s, d) => s + (r[`${prefix}${d}`] || 0), 0);
  const fiche = (name, r) => ({
    name,
    manquantNb:  cnt(r, 'minus'),  manquantVal: computeDifferenceValue(r, 'minus'),
    excedentNb:  cnt(r, 'plus'),   excedentVal: computeDifferenceValue(r, 'plus'),
    fauxNb:      cnt(r, 'faux'),   fauxVal:     computeDifferenceValue(r, 'faux'),
    nonEchNb:    cnt(r, 'nonEch'), nonEchVal:   computeDifferenceValue(r, 'nonEch'),
    solde:       computeDifferenceBalance(r), // excédents − déficits (FCFA)
  });
  const data = {
    differences: {
      establishments: estRows.map((r) => fiche(r.establishment.name, r)),
      agents:         agRows.map((r) => fiche(r.agent.fullName, r)),
    },
  };

  const pdf = await createDifferencesPdf(data, monthLabel);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="releve-differences.pdf"');
  res.send(pdf);
});

// ─────────────────────────────────────────────────────────────────────────────
// PDF — rapport mensuel agrégé (NOUVEAU)
// Consolide tous les jours d'un mois en un seul rapport
// ─────────────────────────────────────────────────────────────────────────────

router.get('/month/:workMonthId/mensuel.pdf', requireRole('ADMIN', 'SUPERVISOR'), async (req, res) => {
  const workMonthId = Number(req.params.workMonthId);
  const settings    = await getCalculationSettingsMap();
  const objectif    = Number(settings.objectif_briques_journalier) || 35;

  const workMonth = await prisma.workmonth.findUnique({ where: { id: workMonthId } });
  if (!workMonth) return res.status(404).json({ message: 'Mois introuvable.' });

  const days = await prisma.workday.findMany({
    where: { workMonthId },
    orderBy: { workDate: 'asc' },
    include: {
      dailyentry: { include: { agent: true } },
    },
  });

  // Agréger par agent sur le mois
  const agentMap = new Map();
  for (const day of days) {
    for (const e of day.dailyentry) {
      const name = e.agent.fullName;
      if (!agentMap.has(e.agentId)) {
        agentMap.set(e.agentId, {
          agentId: e.agentId, agentName: name,
          totalBriques: 0, joursPresents: 0,
          totalAbsenceHours: 0, totalSickHours: 0,
          scores: [],
        });
      }
      const ag = agentMap.get(e.agentId);
      ag.totalBriques    += computeTotalBriques(e);
      ag.totalAbsenceHours += computeAbsenceHours(e);
      ag.totalSickHours  += (e.sickLeaveHours || 0);
      ag.joursPresents   += computePresenceHours(e) > 0 ? 1 : 0;
      ag.scores.push(computeBriqueScore(e, settings));
    }
  }

  const agentStats = Array.from(agentMap.values()).map((ag) => ({
    ...ag,
    objectifMois:    ag.joursPresents * objectif,
    scoreMoyen:      ag.scores.length
      ? Math.round(ag.scores.reduce((s, v) => s + v, 0) / ag.scores.length * 10) / 10
      : 0,
  })).sort((a, b) => b.totalBriques - a.totalBriques);

  const data = { agentStats, joursTotal: days.length, objectif };
  const pdf  = await createMensuelPdf(data, workMonth.label);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="rapport-mensuel-${workMonth.label}.pdf"`);
  res.send(pdf);
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/reports/day/:workDayId/ml — Rapport ML JSON exportable
// ─────────────────────────────────────────────────────────────────────────────

router.get('/day/:workDayId/ml', async (req, res) => {
  const workDayId = Number(req.params.workDayId);
  const settings  = await getCalculationSettingsMap();
  const objectif  = Number(settings.objectif_briques_journalier) || 35;

  const agents  = await prisma.agent.findMany({ where: { isActive: true } });
  const workDay = await prisma.workday.findUnique({ where: { id: workDayId } });
  const todayISO = workDay ? workDay.workDate.toISOString().slice(0, 10) : null;

  const since = new Date();
  since.setDate(since.getDate() - 30);

  // UNE requête ensembliste (agrégation + fenêtrage) au lieu de N requêtes/agent.
  const series = groupSeriesByAgent(await loadAgentSeries(since), todayISO);
  const agentDataList = agents.map((ag) => {
    const s = series.get(ag.id) || { history: [], todayValue: 0, absenteeismRate: 0 };
    return { agentId: ag.id, agentName: ag.fullName, history: s.history, todayValue: s.todayValue, absenteeismRate: s.absenteeismRate };
  });

  const mlResult = runMLAnalysis(agentDataList, objectif);
  res.json({ workDayId, ...mlResult });
});

export default router;
