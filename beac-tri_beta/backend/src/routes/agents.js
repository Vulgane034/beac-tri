import express from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  const agents = await prisma.agent.findMany({ orderBy: { fullName: 'asc' } });
  res.json({ agents });
});

router.post('/', requireRole('ADMIN', 'SUPERVISOR'), async (req, res) => {
  const schema = z.object({ matricule: z.string().min(1), fullName: z.string().min(3), grade: z.string().min(1), function: z.string().min(1), cell: z.string().min(1), centre: z.string().default('') });
  const agent = await prisma.agent.create({ data: schema.parse(req.body) });
  res.status(201).json(agent);
});

router.put('/:id', requireRole('ADMIN', 'SUPERVISOR'), async (req, res) => {
  const id = Number(req.params.id);
  const schema = z.object({ fullName: z.string().min(3), grade: z.string().min(1), function: z.string().min(1), cell: z.string().min(1), isActive: z.boolean(), centre: z.string().default('') });
  const agent = await prisma.agent.update({ where: { id }, data: schema.parse(req.body) });
  res.json(agent);
});

export default router;
