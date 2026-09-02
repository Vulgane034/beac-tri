import jwt from 'jsonwebtoken';
import { config } from '../config.js';

/**
 * Token blacklist — révocation immédiate à la déconnexion.
 * In-memory pour mono-instance. Remplacer par Redis SET + TTL pour multi-instance.
 */
export const revokedTokens = new Set();

export function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Token manquant ou malformé.' });
  }

  const token = header.slice(7);

  if (revokedTokens.has(token)) {
    return res.status(401).json({ message: 'Session révoquée. Veuillez vous reconnecter.' });
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret);
    req.user  = payload;
    req.token = token;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Session expirée. Veuillez vous reconnecter.' });
    }
    return res.status(401).json({ message: 'Token invalide.' });
  }
}

/**
 * requireRole(...roles) — vérifie que l'utilisateur possède l'un des rôles autorisés.
 *
 * Hiérarchie BEAC :
 *   ADMIN      → accès total
 *   SUPERVISOR → lecture + saisie + validation
 *   DATA_ENTRY → saisie uniquement
 *   VIEWER     → lecture seule
 */
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: 'Non authentifié.' });
    if (req.user.role === 'ADMIN') return next();
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        message: `Accès refusé. Rôle requis : ${roles.join(' ou ')}. Votre rôle : ${req.user.role}.`,
      });
    }
    next();
  };
}
