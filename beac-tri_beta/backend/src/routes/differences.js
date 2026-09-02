import express from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { computeDifferenceBalance, computeDifferenceValue } from '../services/calculations.js';
import { assertDayEditable } from '../utils/workday.js';

const denomShape = (prefix) => ({
  [`${prefix}10000`]: z.number().nonnegative().default(0),
  [`${prefix}5000`]:  z.number().nonnegative().default(0),
  [`${prefix}2000`]:  z.number().nonnegative().default(0),
  [`${prefix}1000`]:  z.number().nonnegative().default(0),
  [`${prefix}500`]:   z.number().nonnegative().default(0),
});

// Agents : simples écarts de comptage (manquants / excédents).
const diffShape = { ...denomShape('minus'), ...denomShape('plus'), notes: z.string().default('') };

// Établissements : + faux billets et billets non-échangeables (contrôle fiduciaire).
const estShape = { ...diffShape, ...denomShape('faux'), ...denomShape('nonEch') };

const router = express.Router();
router.use(requireAuth);

router.get('/establishments', async (req, res) => {
  const establishments = await prisma.establishment.findMany({ orderBy: { name: 'asc' } });
  res.json({ establishments });
});

router.get('/day/:workDayId', async (req, res) => {
  const workDayId = Number(req.params.workDayId);
  const establishments = await prisma.establishment.findMany({ orderBy: { name: 'asc' } });
  const agents = await prisma.agent.findMany({ orderBy: { fullName: 'asc' } });
  const estRows = await prisma.differenceestablishment.findMany({ where: { workDayId } });
  const agRows = await prisma.differenceagent.findMany({ where: { workDayId } });
  const estMap = new Map(estRows.map((r) => [r.establishmentId, r]));
  const agMap = new Map(agRows.map((r) => [r.agentId, r]));

  const withMetrics = (row) => ({
    ...row,
    metrics: {
      valueMinus: computeDifferenceValue(row, 'minus'),
      valuePlus: computeDifferenceValue(row, 'plus'),
      balance: computeDifferenceBalance(row),
    }
  });

  res.json({
    establishments: establishments.map((item) => withMetrics(estMap.get(item.id) || {
      id: null, workDayId, establishmentId: item.id, establishment: item,
      minus10000: 0, minus5000: 0, minus2000: 0, minus1000: 0, minus500: 0,
      plus10000: 0, plus5000: 0, plus2000: 0, plus1000: 0, plus500: 0, notes: '', name: item.name
    , establishment: item})).map((r) => ({ ...r, establishment: r.establishment || establishments.find(e => e.id===r.establishmentId) })),
    agents: agents.map((item) => withMetrics(agMap.get(item.id) || {
      id: null, workDayId, agentId: item.id, agent: item,
      minus10000: 0, minus5000: 0, minus2000: 0, minus1000: 0, minus500: 0,
      plus10000: 0, plus5000: 0, plus2000: 0, plus1000: 0, plus500: 0, notes: '',
    })).map((r) => ({ ...r, agent: r.agent || agents.find(a => a.id===r.agentId) })),
  });
});

router.put('/day/:workDayId/establishment/:establishmentId', requireRole('ADMIN', 'SUPERVISOR', 'DATA_ENTRY'), async (req, res) => {
  const workDayId = Number(req.params.workDayId);
  const establishmentId = Number(req.params.establishmentId);
  await assertDayEditable(workDayId);
  const data = z.object(estShape).parse(req.body);
  const row = await prisma.differenceestablishment.upsert({
    where: { workDayId_establishmentId: { workDayId, establishmentId } },
    update: data,
    create: { workDayId, establishmentId, ...data },
  });
  res.json(row);
});

router.put('/day/:workDayId/agent/:agentId', requireRole('ADMIN', 'SUPERVISOR', 'DATA_ENTRY'), async (req, res) => {
  const workDayId = Number(req.params.workDayId);
  const agentId = Number(req.params.agentId);
  await assertDayEditable(workDayId);
  const data = z.object(diffShape).parse(req.body);
  const row = await prisma.differenceagent.upsert({
    where: { workDayId_agentId: { workDayId, agentId } },
    update: data,
    create: { workDayId, agentId, ...data },
  });
  res.json(row);
});

export default router;
