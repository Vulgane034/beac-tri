/**
 * routes/settings.js — Paramètres de calcul BEAC
 * GET  /api/settings        → liste tous les paramètres
 * PATCH /api/settings/:key  → modifie la valeur d'un paramètre (ADMIN)
 */
import express from 'express';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  const rows = await prisma.calculationsetting.findMany({ orderBy: { id: 'asc' } });
  res.json({ settings: rows });
});

router.patch('/:key', requireRole('ADMIN', 'SUPERVISOR'), async (req, res) => {
  const { key } = req.params;
  const { value } = req.body;
  if (value === undefined || value === null || value === '')
    return res.status(400).json({ message: 'Valeur requise' });
  try {
    const updated = await prisma.calculationsetting.update({
      where: { key },
      data: { value: String(value), updatedAt: new Date(), updatedBy: Number(req.user.sub) },
    });
    res.json(updated);
  } catch {
    res.status(404).json({ message: `Paramètre "${key}" introuvable.` });
  }
});

export default router;
