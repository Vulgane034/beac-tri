/**
 * routes/audit.js — Journal d'audit BEAC · Salle de tri
 * GET /api/audit/logs   → liste paginée (ADMIN uniquement)
 * GET /api/audit/stats  → compteurs par action/rôle
 */

import express from 'express';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { verifyChain } from '../utils/auditChain.js';

const router = express.Router();
router.use(requireAuth, requireRole('ADMIN'));

// Vérifie l'intégrité (chaînage cryptographique) du journal.
//   défaut         → vérification complète
//   ?fromId=<id>   → vérification incrémentale du segment [id, fin] (récent, léger)
router.get('/verify', async (req, res) => {
  const fromId = Number(req.query.fromId);
  if (Number.isInteger(fromId) && fromId > 0) {
    const logs = await prisma.auditlog.findMany({ where: { id: { gte: fromId } }, orderBy: { id: 'asc' } });
    if (!logs.length) return res.json({ valid: true, count: 0, from: fromId, mode: 'incremental' });
    // On amorce avec le prevHash de la première entrée du segment.
    return res.json({ ...verifyChain(logs, logs[0].prevHash), from: fromId, mode: 'incremental' });
  }
  const logs = await prisma.auditlog.findMany({ orderBy: { id: 'asc' } });
  res.json({ ...verifyChain(logs), mode: 'full' });
});

router.get('/logs', async (req, res) => {
  const page    = Math.max(1, Number(req.query.page  || 1));
  const limit   = Math.min(200, Number(req.query.limit || 50));
  const action  = req.query.action  || undefined;
  const user    = req.query.user    || undefined;
  const since   = req.query.since   ? new Date(req.query.since) : undefined;

  const where = {
    ...(action && { action }),
    ...(user   && { username: { contains: user } }),
    ...(since  && { createdAt: { gte: since } }),
  };

  const [logs, total] = await Promise.all([
    prisma.auditlog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.auditlog.count({ where }),
  ]);

  res.json({ logs, total, page, pages: Math.ceil(total / limit) });
});

router.get('/stats', async (req, res) => {
  const since = new Date();
  since.setHours(0, 0, 0, 0);

  const [byAction, byRole, today] = await Promise.all([
    prisma.auditlog.groupBy({ by: ['action'], _count: { id: true }, orderBy: { _count: { id: 'desc' } }, take: 10 }),
    prisma.auditlog.groupBy({ by: ['role'],   _count: { id: true } }),
    prisma.auditlog.count({ where: { createdAt: { gte: since } } }),
  ]);

  res.json({
    today,
    byAction: byAction.map(r => ({ action: r.action, count: r._count.id })),
    byRole:   byRole.map(r   => ({ role:   r.role,   count: r._count.id })),
  });
});

export default router;
