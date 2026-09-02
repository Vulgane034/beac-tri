import express from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = express.Router();
router.use(requireAuth);

const schema = z.object({
  agentId:  z.number().int().positive(),
  motif:    z.enum(['Congés Annuels','Congés Maladie','Congés Légal (Bapt./Décès/Mariage)','Mission','Permission','Retards','Autres Absences','Autres Travaux']),
  debutAt:  z.string().datetime({ offset: true }).or(z.string().min(10)),
  finAt:    z.string().datetime({ offset: true }).or(z.string().min(10)),
  minutes:  z.number().nonnegative().default(0),
  jours:    z.number().nonnegative().default(0),
  comment:  z.string().default(''),
});

// GET /api/absences?month=3&year=2026
router.get('/', async (req, res) => {
  const { month, year, agentId } = req.query;
  const where = {};
  if (agentId) where.agentId = Number(agentId);
  if (month && year) {
    const start = new Date(`${year}-${String(month).padStart(2,'0')}-01T00:00:00.000Z`);
    const end   = new Date(start);
    end.setMonth(end.getMonth() + 1);
    where.debutAt = { gte: start, lt: end };
  }
  const rows = await prisma.absence.findMany({
    where,
    include: { agent: true },
    orderBy: { debutAt: 'desc' },
  });
  res.json({ absences: rows });
});

// POST /api/absences
router.post('/', requireRole('ADMIN','SUPERVISOR','DATA_ENTRY'), async (req, res) => {
  const data = schema.parse(req.body);
  const row = await prisma.absence.create({
    data: {
      ...data,
      debutAt: new Date(data.debutAt),
      finAt:   new Date(data.finAt),
      createdBy: Number(req.user.sub),
    },
    include: { agent: true },
  });
  res.status(201).json(row);
});

// PUT /api/absences/:id
router.put('/:id', requireRole('ADMIN','SUPERVISOR','DATA_ENTRY'), async (req, res) => {
  const id = Number(req.params.id);
  const data = schema.parse(req.body);
  const row = await prisma.absence.update({
    where: { id },
    data: { ...data, debutAt: new Date(data.debutAt), finAt: new Date(data.finAt) },
    include: { agent: true },
  });
  res.json(row);
});

// DELETE /api/absences/:id
router.delete('/:id', requireRole('ADMIN','SUPERVISOR'), async (req, res) => {
  const id = Number(req.params.id);
  await prisma.absence.delete({ where: { id } });
  res.json({ deleted: true });
});

// GET /api/absences/monthly-summary?month=3&year=2026
router.get('/monthly-summary', async (req, res) => {
  const now = new Date();
  const { month = now.getMonth() + 1, year = now.getFullYear() } = req.query;
  const start = new Date(`${year}-${String(month).padStart(2,'0')}-01T00:00:00.000Z`);
  const end   = new Date(start); end.setMonth(end.getMonth() + 1);

  const agents   = await prisma.agent.findMany({ where: { isActive: true }, orderBy: { fullName: 'asc' } });
  const absences = await prisma.absence.findMany({ where: { debutAt: { gte: start, lt: end } } });

  const byAgent = {};
  for (const ab of absences) {
    if (!byAgent[ab.agentId]) byAgent[ab.agentId] = { ca:0, legalLeave:0, sick:0, perm:0 };
    const h = ab.jours * 8 + ab.minutes / 60;
    if (ab.motif === 'Congés Annuels')                        byAgent[ab.agentId].ca       += h;
    else if (['Congés Légal (Bapt./Décès/Mariage)','Mission'].includes(ab.motif)) byAgent[ab.agentId].legalLeave += h;
    else if (ab.motif === 'Congés Maladie')                   byAgent[ab.agentId].sick     += h;
    else                                                       byAgent[ab.agentId].perm     += h;
  }

  const LEGAL = 168;
  const rows = agents.map(ag => {
    const a = byAgent[ag.id] || { ca:0, legalLeave:0, sick:0, perm:0 };
    const total = a.ca + a.legalLeave + a.sick + a.perm;
    const pres  = Math.max(0, LEGAL - total);
    const taux  = LEGAL ? (a.sick + a.perm) / LEGAL * 100 : 0;
    return { agentId: ag.id, agentName: ag.fullName, legalHours: LEGAL, ...a, total, pres, taux };
  });
  res.json({ rows, month, year });
});

export default router;
