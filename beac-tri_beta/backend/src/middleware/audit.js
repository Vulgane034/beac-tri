/**
 * audit.js — Middleware de traçabilité automatique BEAC · Salle de tri
 *
 * Intercepte toutes les réponses API et écrit un log d'audit en base.
 * Seules les routes mutantes (POST/PUT/PATCH/DELETE) et les connexions sont tracées.
 * Les GET sont loggés uniquement pour /auth/login et /reports (exports).
 */

import { prisma } from '../db.js';
import { computeHash } from '../utils/auditChain.js';

/**
 * File d'écriture sérialisée : les entrées d'audit sont insérées strictement
 * les unes après les autres pour garantir un chaînage de hash cohérent
 * (deux insertions concurrentes liraient le même hash précédent → fork).
 *
 * Deux niveaux de protection :
 *  1. File en mémoire (_auditChain) — sérialise les écritures du processus courant.
 *  2. Transaction Serializable + retry — protège contre un DEUXIÈME processus
 *     écrivant sur la même base (tests, scripts, double instance) : la lecture du
 *     dernier hash et l'insertion sont atomiques au niveau du SGBD.
 */
let _auditChain = Promise.resolve();
const TX_RETRIES = 3;

async function writeChained(data) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await prisma.$transaction(async (tx) => {
        const last = await tx.auditlog.findFirst({ orderBy: { id: 'desc' }, select: { hash: true } });
        const prevHash = last?.hash || '';
        const hash = computeHash(prevHash, data);
        await tx.auditlog.create({ data: { ...data, prevHash, hash } });
      }, { isolationLevel: 'Serializable' });
      return;
    } catch (e) {
      if (attempt >= TX_RETRIES) throw e; // conflit de sérialisation persistant
      await new Promise((r) => setTimeout(r, 25 * attempt));
    }
  }
}

function enqueueAudit(data) {
  _auditChain = _auditChain
    .then(() => writeChained(data))
    .catch(() => { /* l'audit ne doit jamais casser l'application */ });
}

const SKIP_PATHS = ['/api/health', '/api/dashboard/today', '/api/dashboard/summary',
  '/api/dashboard/alerts', '/api/dashboard/week', '/api/dashboard/ml',
  '/api/dashboard/agent'];

function shouldSkip(method, path) {
  if (method === 'GET' && !path.includes('/reports/') && !path.includes('/auth/login')) return true;
  return SKIP_PATHS.some(p => path.startsWith(p));
}

function resolveAction(method, path) {
  if (path.includes('/auth/login'))   return 'CONNEXION';
  if (path.includes('/auth/logout'))  return 'DÉCONNEXION';
  if (path.includes('/reports/'))     return 'EXPORT_RAPPORT';
  if (path.includes('/entries'))      return 'SAISIE';
  if (path.includes('/agents'))       return method === 'POST' ? 'CRÉATION_AGENT' : 'MODIFICATION_AGENT';
  if (path.includes('/days'))         return method === 'POST' ? 'OUVERTURE_JOURNÉE' : 'MODIFICATION_JOURNÉE';
  if (path.includes('/absences'))     return 'GESTION_ABSENCE';
  if (path.includes('/machines'))     return 'SAISIE_MACHINE';
  if (path.includes('/differences'))  return 'SAISIE_DIFFÉRENCES';
  if (path.includes('/auth/users'))   return 'GESTION_UTILISATEUR';
  if (method === 'POST')   return 'CRÉATION';
  if (method === 'PUT')    return 'MODIFICATION';
  if (method === 'PATCH')  return 'MISE_À_JOUR';
  if (method === 'DELETE') return 'SUPPRESSION';
  return method;
}

function resolveEntity(path) {
  const segments = path.replace('/api/', '').split('/');
  return segments[0]?.toUpperCase() || 'SYSTÈME';
}

function getIp(req) {
  return (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
}

export function auditMiddleware(req, res, next) {
  if (shouldSkip(req.method, req.originalUrl)) return next();

  const originalJson = res.json.bind(res);
  res.json = function (body) {
    const status = res.statusCode || 200;
    const user = req.user || {};
    // Capturé de façon synchrone (avant l'écriture async) pour un hash fidèle.
    const data = {
      userId:    user.sub ? Number(user.sub) : null,
      username:  user.username || req.body?.username || 'anonyme',
      role:      user.role || '',
      action:    resolveAction(req.method, req.originalUrl),
      entity:    resolveEntity(req.originalUrl),
      detail:    buildDetail(req, body, status),
      ip:        getIp(req),
      method:    req.method,
      path:      req.originalUrl,
      status,
      createdAt: new Date(),
    };
    enqueueAudit(data); // sérialisé + chaîné, ne bloque pas la réponse
    return originalJson(body);
  };

  next();
}

function buildDetail(req, body, status) {
  const parts = [];
  if (req.params && Object.keys(req.params).length) {
    parts.push(`params:${JSON.stringify(req.params)}`);
  }
  if (req.method !== 'GET' && req.body && Object.keys(req.body).length) {
    const safe = { ...req.body };
    delete safe.password; delete safe.passwordHash;
    parts.push(`body:${JSON.stringify(safe).slice(0, 300)}`);
  }
  if (status >= 400 && body?.message) {
    parts.push(`err:${body.message}`);
  }
  return parts.join(' | ') || '–';
}
