import express from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { computeAbsenceHours, computeAbsenteeismRate, computeEffectiveWorkMinutes, computeEquivalentMinutes, computePresenceHours, computeYieldRate, getCalculationSettingsMap } from '../services/calculations.js';
import { assertDayEditable } from '../utils/workday.js';

const router = express.Router();
router.use(requireAuth);

const payloadSchema = z.object({
  recognized: z.number().nonnegative().default(0),
  sortedState: z.number().nonnegative().default(0),
  qualityManual: z.number().nonnegative().default(0),
  qualityMachine: z.number().nonnegative().default(0),
  controlManual: z.number().nonnegative().default(0),
  controlMachine: z.number().nonnegative().default(0),
  otherActivitiesHours: z.number().nonnegative().default(0),
  machineActivitiesHours: z.number().nonnegative().default(0),
  annualLeaveHours: z.number().nonnegative().default(0),
  legalLeaveHours: z.number().nonnegative().default(0),
  sickLeaveHours: z.number().nonnegative().default(0),
  permissionsDelayHours: z.number().nonnegative().default(0),
  legalHours: z.number().positive().default(8),
  notes: z.string().default(''),
});

router.get('/day/:workDayId', async (req, res) => {
  const workDayId = Number(req.params.workDayId);
  const agents = await prisma.agent.findMany({ orderBy: { fullName: 'asc' } });
  const entries = await prisma.dailyentry.findMany({ where: { workDayId } });
  const byAgent = new Map(entries.map((e) => [e.agentId, e]));
  const settings = await getCalculationSettingsMap();

  const rows = agents.map((agent) => {
    const entry = byAgent.get(agent.id) || {
      id: null,
      workDayId,
      agentId: agent.id,
      recognized: 0,
      sortedState: 0,
      qualityManual: 0,
      qualityMachine: 0,
      controlManual: 0,
      controlMachine: 0,
      otherActivitiesHours: 0,
      machineActivitiesHours: 0,
      annualLeaveHours: 0,
      legalLeaveHours: 0,
      sickLeaveHours: 0,
      permissionsDelayHours: 0,
      legalHours: 8,
      notes: '',
    };
    return {
      ...entry,
      agent,
      metrics: {
        absenceHours: computeAbsenceHours(entry),
        presenceHours: computePresenceHours(entry),
        effectiveWorkMinutes: computeEffectiveWorkMinutes(entry),
        equivalentMinutes: computeEquivalentMinutes(entry, settings),
        absenteeismRate: computeAbsenteeismRate(entry),
        yieldRate: computeYieldRate(entry, settings),
      }
    };
  });

  res.json({ entries: rows });
});

router.put('/day/:workDayId/agent/:agentId', requireRole('ADMIN', 'SUPERVISOR', 'DATA_ENTRY'), async (req, res) => {
  const workDayId = Number(req.params.workDayId);
  const agentId = Number(req.params.agentId);
  await assertDayEditable(workDayId);
  const data = payloadSchema.parse(req.body);
  const entry = await prisma.dailyentry.upsert({
    where: { workDayId_agentId: { workDayId, agentId } },
    update: data,
    create: { workDayId, agentId, ...data },
  });
  res.json(entry);
});

export default router;
