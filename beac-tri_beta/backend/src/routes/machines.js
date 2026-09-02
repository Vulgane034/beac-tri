import express from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { computeMachineGap, computeMachineRealisation, computeMachineUsageRate } from '../services/calculations.js';
import { assertDayEditable } from '../utils/workday.js';

const router = express.Router();
router.use(requireAuth);

const payloadSchema = z.object({
  bills10000: z.number().nonnegative().default(0),
  bills5000: z.number().nonnegative().default(0),
  bills2000: z.number().nonnegative().default(0),
  bills1000: z.number().nonnegative().default(0),
  bills500: z.number().nonnegative().default(0),
  usageHours: z.number().nonnegative().default(0),
  downHours: z.number().nonnegative().default(0),
  rejects: z.number().nonnegative().default(0),
  pannes: z.number().nonnegative().default(0),
  notes: z.string().default(''),
});

router.get('/', async (req, res) => {
  const machines = await prisma.machine.findMany({ orderBy: { code: 'asc' } });
  res.json({ machines });
});

router.get('/day/:workDayId', async (req, res) => {
  const workDayId = Number(req.params.workDayId);
  const machines = await prisma.machine.findMany({ orderBy: { code: 'asc' } });
  const rows = await prisma.machineusage.findMany({ where: { workDayId } });
  const byMachine = new Map(rows.map((r) => [r.machineId, r]));
  res.json({
    rows: machines.map((machine) => {
      const row = byMachine.get(machine.id) || {
        id: null,
        workDayId,
        machineId: machine.id,
        bills10000: 0,
        bills5000: 0,
        bills2000: 0,
        bills1000: 0,
        bills500: 0,
        usageHours: 0,
        downHours: 0,
        notes: '',
      };
      return {
        ...row,
        machine,
        metrics: {
          realisation: computeMachineRealisation(row),
          gap: computeMachineGap(row, machine.objective),
          usageRate: computeMachineUsageRate(row),
        }
      };
    })
  });
});

router.put('/day/:workDayId/machine/:machineId', requireRole('ADMIN', 'SUPERVISOR', 'DATA_ENTRY'), async (req, res) => {
  const workDayId = Number(req.params.workDayId);
  const machineId = Number(req.params.machineId);
  await assertDayEditable(workDayId);
  const data = payloadSchema.parse(req.body);
  const row = await prisma.machineusage.upsert({
    where: { workDayId_machineId: { workDayId, machineId } },
    update: data,
    create: { workDayId, machineId, ...data },
  });
  res.json(row);
});

export default router;
