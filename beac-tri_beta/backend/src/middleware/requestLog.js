import crypto from 'crypto';
import { logger } from '../utils/logger.js';
import { recordRequest } from '../utils/metrics.js';

// Endpoints de sonde à fort trafic : comptés dans les métriques mais non journalisés (bruit).
const QUIET = new Set(['/api/health', '/api/ready', '/api/metrics']);

/**
 * Attribue un identifiant de corrélation à chaque requête (repris de l'en-tête
 * X-Request-Id s'il existe, sinon généré). Renvoyé dans la réponse pour que le
 * client et les logs partagent le même identifiant.
 */
export function requestId(req, res, next) {
  const id = req.headers['x-request-id'] || crypto.randomUUID();
  req.id = id;
  res.setHeader('X-Request-Id', id);
  next();
}

/** Journalise une ligne JSON structurée par requête HTTP (à la fin de la réponse). */
export function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Math.round(Number(process.hrtime.bigint() - start) / 1e5) / 10;
    recordRequest(res.statusCode, durationMs);
    if (QUIET.has(req.path)) return; // pas de log pour les sondes (mais métriques comptées)
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    logger[level]('http_request', {
      reqId:  req.id,
      method: req.method,
      path:   req.originalUrl,
      status: res.statusCode,
      durationMs,
      user:   req.user?.username || null,
      role:   req.user?.role || null,
      ip:     (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim(),
    });
  });
  next();
}
