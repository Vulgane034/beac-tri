import express from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  // Borné pour éviter une croissance illimitée : soit un mois précis (?month=YYYY-MM),
  // soit, par défaut, les 90 derniers jours. S'appuie sur l'index workDate.
  const { month } = req.query;
  let where;
  if (typeof month === 'string' && /^\d{4}-\d{2}$/.test(month)) {
    const start = new Date(`${month}-01T00:00:00.000Z`);
    const end   = new Date(start); end.setUTCMonth(end.getUTCMonth() + 1);
    where = { workDate: { gte: start, lt: end } };
  } else {
    const since = new Date(); since.setDate(since.getDate() - 90);
    where = { workDate: { gte: since } };
  }
  const days = await prisma.workday.findMany({
    where,
    include: { workmonth: true, dailyentry: true },
    orderBy: { workDate: 'desc' },
  });
  res.json({
    days: days.map((day) => {
      // Vraies métriques par journée (remplace les valeurs simulées côté front).
      const totalBriques = day.dailyentry.reduce((s, e) => s + (
        (e.recognized || 0) + (e.sortedState || 0) + (e.qualityManual || 0) +
        (e.qualityMachine || 0) + (e.controlManual || 0) + (e.controlMachine || 0)
      ), 0);
      return {
        id: day.id,
        date: day.workDate.toISOString().slice(0, 10),
        status: day.status,
        monthLabel: day.workmonth.label,
        workMonthId: day.workMonthId,
        totalBriques,
        agentsPresents: day.dailyentry.length,
      };
    })
  });
});

router.patch('/:id/status', requireRole('ADMIN', 'SUPERVISOR'), async (req, res) => {
  const id = Number(req.params.id);
  const schema = z.object({ status: z.enum(['OPEN', 'IN_PROGRESS', 'VALIDATED', 'CLOSED']) });
  const { status } = schema.parse(req.body);

  // Contrainte métier : on ne valide pas une journée incomplète.
  if (status === 'VALIDATED') {
    const [activeAgents, saisis] = await Promise.all([
      prisma.agent.count({ where: { isActive: true } }),
      prisma.dailyentry.count({ where: { workDayId: id } }),
    ]);
    if (saisis < activeAgents) {
      return res.status(400).json({
        message: `Validation impossible : ${saisis}/${activeAgents} agents saisis. Complétez toutes les saisies avant de valider la journée.`,
      });
    }
  }

  const day = await prisma.workday.update({
    where: { id },
    data: {
      status,
      validatedAt: status === 'VALIDATED' ? new Date() : null,
      validatedBy: status === 'VALIDATED' ? Number(req.user.sub) : null,
    }
  });
  res.json({ id: day.id, status: day.status });
});

export default router;
