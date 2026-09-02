/**
 * routes/ml.js — Endpoints IA/ML · BEAC Salle de tri
 * GET /api/ml/analysis   → analyse complète salle
 * GET /api/ml/agent/:id  → analyse individuelle agent
 * GET /api/ml/predict    → prédiction salle demain
 */
import express from 'express';
import { prisma } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { runMLAnalysis, predictIndividual, detectAnomaly } from '../services/ml.js';
import { getCalculationSettingsMap, computeTotalBriques } from '../services/calculations.js';
import { loadAgentSeries, groupSeriesByAgent } from '../repositories/statsRepo.js';

const router = express.Router();
router.use(requireAuth);

async function loadAgentHistory(agentId, days = 30) {
  const since = new Date();
  since.setDate(since.getDate() - days);
  const entries = await prisma.dailyentry.findMany({
    where: { agentId, workday: { workDate: { gte: since } } },
    orderBy: { workday: { workDate: 'asc' } },
  });
  return entries.map((e) => computeTotalBriques(e));
}

async function loadAllAgentData() {
  const settings = await getCalculationSettingsMap();
  const agents   = await prisma.agent.findMany({ where: { isActive: true } });
  const lastDay  = await prisma.workday.findFirst({ orderBy: { workDate: 'desc' } });

  const since = new Date();
  since.setDate(since.getDate() - 30);
  const todayISO = lastDay ? lastDay.workDate.toISOString().slice(0, 10) : null;

  // UNE requête ensembliste (agrégation + fenêtrage) au lieu de 3×N requêtes/agent.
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
  return { agentDataList, settings };
}

router.get('/analysis', async (req, res) => {
  const { agentDataList, settings } = await loadAllAgentData();
  const objectif = Number(settings.objectif_briques_journalier) || 35;
  res.json(runMLAnalysis(agentDataList, objectif));
});

router.get('/agent/:id', async (req, res) => {
  const agentId = Number(req.params.id);
  const agent   = await prisma.agent.findUnique({ where: { id: agentId } });
  if (!agent) return res.status(404).json({ message: 'Agent introuvable.' });
  const settings    = await getCalculationSettingsMap();
  const objectif    = Number(settings.objectif_briques_journalier) || 35;
  const history     = await loadAgentHistory(agentId, 30);
  const lastDay     = await prisma.workday.findFirst({ orderBy: { workDate: 'desc' } });
  let todayValue    = 0;
  if (lastDay) {
    const e = await prisma.dailyentry.findUnique({ where: { workDayId_agentId: { workDayId: lastDay.id, agentId } } });
    if (e) todayValue = computeTotalBriques(e);
  }
  res.json({
    agent: { id: agent.id, fullName: agent.fullName, matricule: agent.matricule },
    todayValue, objectif, history,
    prediction: predictIndividual(history, objectif),
    anomaly:    detectAnomaly(todayValue, history),
    historyStats: {
      mean: history.length ? Math.round(history.reduce((s,v)=>s+v,0)/history.length*10)/10 : 0,
      max:  history.length ? Math.max(...history) : 0,
      min:  history.length ? Math.min(...history) : 0,
      points: history.length,
    },
  });
});

router.get('/predict', async (req, res) => {
  const { agentDataList, settings } = await loadAllAgentData();
  const objectif      = Number(settings.objectif_briques_journalier) || 35;
  const predictions   = agentDataList.map((ag) => ({ agentId: ag.agentId, agentName: ag.agentName, ...predictIndividual(ag.history, objectif) }));
  const predictedTotal = predictions.reduce((s,p) => s+p.predicted, 0);
  const objectifSalle  = agentDataList.length * objectif;
  res.json({
    predictions,
    salle: { predictedTotal, objectifSalle, predictedRate: objectifSalle > 0 ? Math.round((predictedTotal/objectifSalle)*1000)/10 : 0 },
    generatedAt: new Date().toISOString(),
  });
});

export default router;
