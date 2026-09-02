import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { requireAuth, requireRole, revokedTokens } from '../middleware/auth.js';
import { strongPassword } from '../utils/passwordPolicy.js';
import { lockRemainingMinutes, recordFailure, recordSuccess } from '../utils/loginGuard.js';

const router = express.Router();

let _jtiCounter = Date.now();
function signUser(user) {
  return jwt.sign(
    { sub: user.id, username: user.username, fullName: user.fullName, role: user.role, jti: `${user.id}-${++_jtiCounter}` },
    config.jwtSecret,
    { expiresIn: '12h' }
  );
}

router.post('/login', async (req, res) => {
  const schema = z.object({ username: z.string().min(1), password: z.string().min(1) });
  const { username, password } = schema.parse(req.body);

  // Verrouillage de compte après trop d'échecs (protection par compte).
  const locked = lockRemainingMinutes(username);
  if (locked) {
    return res.status(429).json({ message: `Compte temporairement verrouillé (trop de tentatives). Réessayez dans ${locked} min.` });
  }

  const user = await prisma.user.findUnique({ where: { username } });

  if (!user || !user.isActive) {
    recordFailure(username);
    return res.status(401).json({ message: 'Identifiants invalides.' });
  }

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    recordFailure(username);
    return res.status(401).json({ message: 'Identifiants invalides.' });
  }

  recordSuccess(username);
  const token = signUser(user);
  res.json({ token, user: { id: user.id, username: user.username, fullName: user.fullName, role: user.role } });
});

router.get('/me', requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: Number(req.user.sub) } });
  if (!user || !user.isActive) return res.status(401).json({ message: 'Utilisateur introuvable.' });
  res.json({ user: { id: user.id, username: user.username, fullName: user.fullName, role: user.role } });
});

router.get('/users', requireAuth, requireRole('ADMIN'), async (req, res) => {
  const users = await prisma.user.findMany({ orderBy: { username: 'asc' } });
  res.json({ users: users.map((u) => ({ id: u.id, username: u.username, fullName: u.fullName, role: u.role, isActive: u.isActive })) });
});

router.post('/logout', requireAuth, (req, res) => {
  if (req.token) revokedTokens.add(req.token);
  res.json({ message: 'Déconnexion effectuée.' });
});

router.post('/users', requireAuth, requireRole('ADMIN'), async (req, res) => {
  const schema = z.object({
    username: z.string().min(3),
    fullName: z.string().min(3),
    password: strongPassword,
    role: z.enum(['ADMIN', 'SUPERVISOR', 'DATA_ENTRY', 'VIEWER'])
  });
  const data = schema.parse(req.body);
  const passwordHash = await bcrypt.hash(data.password, 10);
  const user = await prisma.user.create({ data: { username: data.username, fullName: data.fullName, passwordHash, role: data.role } });
  res.status(201).json({ id: user.id, username: user.username, fullName: user.fullName, role: user.role, isActive: user.isActive });
});

// Modifier un utilisateur (rôle, nom, activation)
router.patch('/users/:id', requireAuth, requireRole('ADMIN'), async (req, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    fullName: z.string().min(2).optional(),
    role:     z.enum(['ADMIN','SUPERVISOR','DATA_ENTRY','VIEWER']).optional(),
    isActive: z.boolean().optional(),
    password: strongPassword.optional(),
  });
  const data = schema.parse(req.body);
  const update = { ...data };
  if (data.password) {
    update.passwordHash = await bcrypt.hash(data.password, 10);
    delete update.password;
  }
  const user = await prisma.user.update({ where: { id }, data: update });
  res.json({ id: user.id, username: user.username, fullName: user.fullName, role: user.role, isActive: user.isActive });
});

// Supprimer un utilisateur (interdit pour l'admin principal)
router.delete('/users/:id', requireAuth, requireRole('ADMIN'), async (req, res) => {
  const id = Number(req.params.id);
  if (id === Number(req.user.sub)) return res.status(400).json({ message: 'Vous ne pouvez pas supprimer votre propre compte.' });
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) return res.status(404).json({ message: 'Utilisateur introuvable.' });
  if (target.username === 'admin') return res.status(400).json({ message: 'Le compte admin principal ne peut pas être supprimé.' });
  await prisma.user.delete({ where: { id } });
  res.json({ message: 'Utilisateur supprimé.' });
});

export default router;
