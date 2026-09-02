/**
 * routes/dashboard.js — Dashboard superviseur BEAC · Salle de tri
 *
 * Endpoints :
 *   GET /api/dashboard/today          → données complètes du jour courant
 *   GET /api/dashboard/summary        → KPIs globaux (compatible ancien frontend)
 *   GET /api/dashboard/week           → synthèse 7 derniers jours
 *   GET /api/dashboard/alerts         → alertes temps réel
 *   GET /api/dashboard/ml             → analyse ML branchée
 *   GET /api/dashboard/agent/:id      → fiche temps réel d'un agent
 */

import express from 'express';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  computeTotalBriques,
  computeBriqueScore,
  computeAlertLevel,
  computeAbsenceHours,
  computePresenceHours,
  computeAbsenteeismRate,
  computeYieldRate,
  computeEquivalentMinutes,
  computeDifferenceBalance,
  computeMachineRealisation,
  computeMachineUsageRate,
  computeSalleKPIs,
  getCalculationSettingsMap,
} from '../services/calculations.js';
import { runMLAnalysis } from '../services/ml.js';
import { loadAgentSeries, groupSeriesByAgent } from '../repositories/statsRepo.js';

const router = express.Router();
router.use(requireAuth);

// ─────────────────────────────────────────────────────────────────────────────
// HELPER — charge la journée de travail active (aujourd'hui ou dernière ouverte)
// ─────────────────────────────────────────────────────────────────────────────

async function getActiveWorkDay(workDayId = null) {
  if (workDayId) {
    return prisma.workday.findUnique({
      where: { id: Number(workDayId) },
      include: { workmonth: true },
    });
  }
  // Dernière journée non fermée, ou la plus récente
  return prisma.workday.findFirst({
    where: { status: { not: 'CLOSED' } },
    orderBy: { workDate: 'desc' },
    include: { workmonth: true },
  }) ?? prisma.workday.findFirst({
    orderBy: { workDate: 'desc' },
    include: { workmonth: true },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/dashboard/today
// Vue principale superviseur — tout ce dont il a besoin en un appel
// ─────────────────────────────────────────────────────────────────────────────

router.get('/today', async (req, res) => {
  const { workDayId } = req.query;
  const settings = await getCalculationSettingsMap();
  const objectif = Number(settings.objectif_briques_journalier) || 35;

  const workDay = await getActiveWorkDay(workDayId);
  if (!workDay) {
    return res.json({
      workDay: null,
      message: 'Aucune journée de travail active. Créez une journée pour démarrer.',
      agents: [],
      salle: null,
      machines: [],
      differences: null,
    });
  }

  // ── Entrées agents ────────────────────────────────────────────────────────
  const [agents, entries, machineRows, diffEstRows] = await Promise.all([
    prisma.agent.findMany({ where: { isActive: true }, orderBy: { fullName: 'asc' } }),
    prisma.dailyentry.findMany({
      where: { workDayId: workDay.id },
      include: { agent: true },
    }),
    prisma.machineusage.findMany({
      where: { workDayId: workDay.id },
      include: { machine: true },
      orderBy: { machine: { code: 'asc' } },
    }),
    prisma.differenceestablishment.findMany({
      where: { workDayId: workDay.id },
    }),
  ]);

  const byAgent = new Map(entries.map((e) => [e.agentId, e]));

  // ── Données par agent ─────────────────────────────────────────────────────
  const agentRows = agents.map((agent) => {
    const entry = byAgent.get(agent.id) || {
      agentId: agent.id,
      recognized: 0, sortedState: 0,
      qualityManual: 0, qualityMachine: 0,
      controlManual: 0, controlMachine: 0,
      otherActivitiesHours: 0, machineActivitiesHours: 0,
      annualLeaveHours: 0, legalLeaveHours: 0,
      sickLeaveHours: 0, permissionsDelayHours: 0,
      legalHours: 8, notes: '',
    };

    const totalBriques  = computeTotalBriques(entry);
    const score         = computeBriqueScore(entry, settings);
    const alertLevel    = computeAlertLevel(score, settings);
    const presenceHours = computePresenceHours(entry);
    const absenceHours  = computeAbsenceHours(entry);
    const absenteeismRate = computeAbsenteeismRate(entry);
    const yieldRate     = computeYieldRate(entry, settings);
    const equivMinutes  = computeEquivalentMinutes(entry, settings);

    return {
      agentId:     agent.id,
      matricule:   agent.matricule,
      fullName:    agent.fullName,
      function:    agent.function,
      cell:        agent.cell,
      // Briques par type
      briques: {
        recognized:    entry.recognized    || 0,
        sortedState:   entry.sortedState   || 0,
        qualityManual: entry.qualityManual || 0,
        qualityMachine:entry.qualityMachine|| 0,
        controlManual: entry.controlManual || 0,
        controlMachine:entry.controlMachine|| 0,
        total:         totalBriques,
        objectif,
      },
      // Métriques calculées
      metrics: {
        score,
        alertLevel,
        presenceHours,
        absenceHours,
        absenteeismRate,
        yieldRate,
        equivMinutes,
      },
      // Détail absences
      absences: {
        annualLeaveHours:      entry.annualLeaveHours      || 0,
        legalLeaveHours:       entry.legalLeaveHours       || 0,
        sickLeaveHours:        entry.sickLeaveHours        || 0,
        permissionsDelayHours: entry.permissionsDelayHours || 0,
      },
      notes:     entry.notes || '',
      hasSaisie: byAgent.has(agent.id),
    };
  });

  // ── KPIs salle ────────────────────────────────────────────────────────────
  const salleKPIs = computeSalleKPIs(
    agentRows.map((r) => ({
      agentId:   r.agentId,
      agent:     { fullName: r.fullName },
      ...r.briques,
      ...r.absences,
      legalHours: 8,
      otherActivitiesHours:   0,
      machineActivitiesHours: 0,
    })),
    settings
  );

  // ── Machines ──────────────────────────────────────────────────────────────
  const machines = machineRows.map((r) => ({
    machineId:   r.machineId,
    code:        r.machine.code,
    type:        r.machine.type,
    realisation: computeMachineRealisation(r),
    objective:   r.machine.objective,
    usageRate:   computeMachineUsageRate(r),
    usageHours:  r.usageHours,
    downHours:   r.downHours,
    notes:       r.notes,
  }));

  // ── Différences (solde net du jour) ───────────────────────────────────────
  const netDifference = diffEstRows.reduce(
    (sum, row) => sum + computeDifferenceBalance(row), 0
  );

  // ── Alertes rapides ───────────────────────────────────────────────────────
  const alerts = agentRows
    // Alerte = agent réellement sous les seuils (HIGH/MEDIUM). LOW = normal, pas une alerte.
    .filter((r) => r.metrics.alertLevel === 'HIGH' || r.metrics.alertLevel === 'MEDIUM')
    .map((r) => ({
      agentId:   r.agentId,
      fullName:  r.fullName,
      severity:  r.metrics.alertLevel,
      score:     r.metrics.score,
      briques:   r.briques.total,
      objectif,
      message:   r.metrics.alertLevel === 'CRITICAL'
        ? `${r.fullName} — rendement critique : ${r.briques.total}/${objectif} briques (${r.metrics.score}%)`
        : `${r.fullName} — à surveiller : ${r.briques.total}/${objectif} briques (${r.metrics.score}%)`,
    }))
    .sort((a, b) => a.score - b.score);

  res.json({
    workDay: {
      id:         workDay.id,
      date:       workDay.workDate.toISOString().slice(0, 10),
      status:     workDay.status,
      monthLabel: workDay.workmonth?.label || '',
    },
    salle: {
      ...salleKPIs,
      netDifference,
      agentsTotal:    agents.length,
      agentsSaisis:   entries.length,
      agentsSansData: agents.length - entries.length,
    },
    agents: agentRows,
    machines,
    alerts,
    meta: {
      objectif,
      generatedAt: new Date().toISOString(),
    },
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/dashboard/summary
// Rétro-compatibilité avec l'ancien frontend (4 KPIs globaux)
// ─────────────────────────────────────────────────────────────────────────────

router.get('/summary', async (req, res) => {
  const totalAgents    = await prisma.agent.count({ where: { isActive: true } });
  const validatedDays  = await prisma.workday.count({ where: { status: 'VALIDATED' } });
  const machineRows    = await prisma.machineusage.findMany();
  const machineHours   = machineRows.reduce((s, r) => s + (r.usageHours || 0), 0);
  const diffRows       = await prisma.differenceestablishment.findMany();
  const netDifference  = diffRows.reduce((s, r) => s + computeDifferenceBalance(r), 0);

  // Enrichissement : briques du jour
  const settings = await getCalculationSettingsMap();
  const objectif = Number(settings.objectif_briques_journalier) || 35;
  const lastDay  = await prisma.workday.findFirst({ orderBy: { workDate: 'desc' } });
  let totalBriquesJour = 0, rendementSalle = 0;

  if (lastDay) {
    const entries = await prisma.dailyentry.findMany({ where: { workDayId: lastDay.id } });
    totalBriquesJour = entries.reduce((s, e) => s + computeTotalBriques(e), 0);
    const objSalle   = totalAgents * objectif;
    rendementSalle   = objSalle > 0 ? Math.round((totalBriquesJour / objSalle) * 1000) / 10 : 0;
  }

  res.json({
    // Anciens champs (rétro-compat)
    totalAgents,
    validatedDays,
    machineHours: Math.round(machineHours * 10) / 10,
    netDifference,
    // Nouveaux champs enrichis
    totalBriquesJour,
    rendementSalle,
    objectif,
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/dashboard/week
// Synthèse des 7 derniers jours — tendances pour le superviseur
// ─────────────────────────────────────────────────────────────────────────────

router.get('/week', async (req, res) => {
  const settings  = await getCalculationSettingsMap();
  const objectif  = Number(settings.objectif_briques_journalier) || 35;
  const totalAgents = await prisma.agent.count({ where: { isActive: true } });

  const since = new Date();
  since.setDate(since.getDate() - 7);

  const days = await prisma.workday.findMany({
    where: { workDate: { gte: since } },
    orderBy: { workDate: 'asc' },
    include: { dailyentry: true, workmonth: true },
  });

  const weekData = days.map((day) => {
    const totalBriques = day.dailyentry.reduce(
      (s, e) => s + computeTotalBriques(e), 0
    );
    const objSalle    = totalAgents * objectif;
    const rendement   = objSalle > 0
      ? Math.round((totalBriques / objSalle) * 1000) / 10
      : 0;
    const agentsSaisis = day.dailyentry.length;

    return {
      workDayId:    day.id,
      date:         day.workDate.toISOString().slice(0, 10),
      status:       day.status,
      monthLabel:   day.workmonth?.label || '',
      totalBriques,
      objectifSalle: objSalle,
      rendement,
      agentsSaisis,
      agentsTotal: totalAgents,
    };
  });

  // Tendance semaine
  const rendements = weekData.map((d) => d.rendement).filter((r) => r > 0);
  const avgRendement = rendements.length
    ? Math.round(rendements.reduce((s, r) => s + r, 0) / rendements.length * 10) / 10
    : 0;

  const trend = rendements.length >= 2
    ? rendements[rendements.length - 1] > rendements[0] ? 'UP'
    : rendements[rendements.length - 1] < rendements[0] ? 'DOWN'
    : 'STABLE'
    : 'UNKNOWN';

  res.json({
    days: weekData,
    summary: {
      avgRendement,
      trend,
      totalJours: days.length,
      joursValides: days.filter((d) => d.status === 'VALIDATED').length,
    },
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/dashboard/alerts
// Alertes temps réel — tous les agents sous seuil
// ─────────────────────────────────────────────────────────────────────────────

router.get('/alerts', async (req, res) => {
  const settings = await getCalculationSettingsMap();
  const objectif = Number(settings.objectif_briques_journalier) || 35;

  const workDay = await getActiveWorkDay();
  if (!workDay) return res.json({ alerts: [], workDay: null });

  const [agents, entries] = await Promise.all([
    prisma.agent.findMany({ where: { isActive: true } }),
    prisma.dailyentry.findMany({ where: { workDayId: workDay.id } }),
  ]);

  const byAgent = new Map(entries.map((e) => [e.agentId, e]));

  const alerts = agents
    .map((agent) => {
      const entry = byAgent.get(agent.id);
      if (!entry) {
        return {
          agentId:  agent.id,
          fullName: agent.fullName,
          severity: 'NO_DATA',
          score:    0,
          briques:  0,
          objectif,
          message:  `${agent.fullName} — aucune saisie pour aujourd'hui`,
        };
      }
      const total = computeTotalBriques(entry);
      const score = computeBriqueScore(entry, settings);
      const level = computeAlertLevel(score, settings);
      return { agentId: agent.id, fullName: agent.fullName, severity: level, score, briques: total, objectif };
    })
    // Alerte = HIGH/MEDIUM ou agent sans saisie (NO_DATA). LOW = normal, exclu.
    .filter((a) => a.severity === 'HIGH' || a.severity === 'MEDIUM' || a.severity === 'NO_DATA')
    .sort((a, b) => {
      const o = { CRITICAL: 0, WARNING: 1, NO_DATA: 2 };
      return (o[a.severity] ?? 3) - (o[b.severity] ?? 3);
    });

  res.json({
    alerts,
    counts: {
      critical: alerts.filter((a) => a.severity === 'HIGH').length,
      warning:  alerts.filter((a) => a.severity === 'MEDIUM').length,
      noData:   alerts.filter((a) => a.severity === 'NO_DATA').length,
      total:    alerts.length,
    },
    workDay: { id: workDay.id, date: workDay.workDate.toISOString().slice(0, 10) },
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/dashboard/ml
// Analyse ML complète branchée sur données réelles
// ─────────────────────────────────────────────────────────────────────────────

router.get('/ml', async (req, res) => {
  const settings  = await getCalculationSettingsMap();
  const objectif  = Number(settings.objectif_briques_journalier) || 35;
  const agents    = await prisma.agent.findMany({ where: { isActive: true } });
  const workDay   = await getActiveWorkDay();

  const since = new Date();
  since.setDate(since.getDate() - 30);
  const todayISO = workDay ? workDay.workDate.toISOString().slice(0, 10) : null;

  // UNE requête ensembliste (agrégation + fenêtrage côté SGBD) au lieu de N requêtes/agent.
  const series = groupSeriesByAgent(await loadAgentSeries(since), todayISO);
  const agentDataList = agents.map((ag) => {
    const s = series.get(ag.id) || { history: [], todayValue: 0, absenteeismRate: 0 };
    return {
      agentId:         ag.id,
      agentName:       ag.fullName,
      history:         s.history,
      todayValue:      s.todayValue,
      absenteeismRate: s.absenteeismRate,
    };
  });

  const mlResult = runMLAnalysis(agentDataList, objectif);
  res.json(mlResult);
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/dashboard/agent/:id
// Fiche temps réel d'un agent — vue agent ou superviseur détail
// ─────────────────────────────────────────────────────────────────────────────

router.get('/agent/:id', async (req, res) => {
  const agentId = Number(req.params.id);
  const settings = await getCalculationSettingsMap();
  const objectif = Number(settings.objectif_briques_journalier) || 35;

  const agent   = await prisma.agent.findUnique({ where: { id: agentId } });
  if (!agent) return res.status(404).json({ message: 'Agent introuvable.' });

  const workDay = await getActiveWorkDay();

  // Entrée du jour
  let todayEntry = null;
  if (workDay) {
    todayEntry = await prisma.dailyentry.findUnique({
      where: { workDayId_agentId: { workDayId: workDay.id, agentId } },
    });
  }

  const entry = todayEntry || {
    recognized: 0, sortedState: 0, qualityManual: 0, qualityMachine: 0,
    controlManual: 0, controlMachine: 0, otherActivitiesHours: 0,
    machineActivitiesHours: 0, annualLeaveHours: 0, legalLeaveHours: 0,
    sickLeaveHours: 0, permissionsDelayHours: 0, legalHours: 8, notes: '',
  };

  // Historique 30 jours
  const since = new Date();
  since.setDate(since.getDate() - 30);
  const histEntries = await prisma.dailyentry.findMany({
    where: { agentId, workday: { workDate: { gte: since } } },
    orderBy: { workday: { workDate: 'asc' } },
    include: { workday: true },
  });

  const history = histEntries.map((e) => ({
    date:    e.workday.workDate.toISOString().slice(0, 10),
    briques: computeTotalBriques(e),
    score:   computeBriqueScore(e, settings),
  }));

  // Absences du mois
  const startMonth = new Date();
  startMonth.setDate(1);
  const absences = await prisma.absence.findMany({
    where: { agentId, debutAt: { gte: startMonth } },
    orderBy: { debutAt: 'desc' },
  });

  const totalBriques = computeTotalBriques(entry);
  const score        = computeBriqueScore(entry, settings);

  res.json({
    agent: {
      id: agent.id, matricule: agent.matricule,
      fullName: agent.fullName, function: agent.function,
      grade: agent.grade, cell: agent.cell,
    },
    today: {
      briques:        totalBriques,
      objectif,
      score,
      alertLevel:     computeAlertLevel(score, settings),
      presenceHours:  computePresenceHours(entry),
      absenceHours:   computeAbsenceHours(entry),
      absenteeismRate: computeAbsenteeismRate(entry),
      yieldRate:      computeYieldRate(entry, settings),
      detail: {
        recognized:    entry.recognized    || 0,
        sortedState:   entry.sortedState   || 0,
        qualityManual: entry.qualityManual || 0,
        qualityMachine:entry.qualityMachine|| 0,
        controlManual: entry.controlManual || 0,
        controlMachine:entry.controlMachine|| 0,
      },
      notes: entry.notes || '',
    },
    history,
    absencesMois: absences,
    workDay: workDay
      ? { id: workDay.id, date: workDay.workDate.toISOString().slice(0, 10), status: workDay.status }
      : null,
  });
});

export default router;
