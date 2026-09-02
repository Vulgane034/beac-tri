import { ZodError } from 'zod';
import { Prisma }   from '@prisma/client';
import { logger }   from '../utils/logger.js';

/**
 * errorHandler — middleware global de gestion des erreurs.
 * Doit être déclaré EN DERNIER dans app.js (après toutes les routes).
 */
export function errorHandler(err, req, res, next) {
  // ── Erreurs de validation Zod ─────────────────────────────────────────────
  if (err instanceof ZodError) {
    return res.status(400).json({
      message: 'Données invalides.',
      errors: err.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      })),
    });
  }

  // ── Erreurs Prisma ────────────────────────────────────────────────────────
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    // Violation de contrainte unique
    if (err.code === 'P2002') {
      const fields = err.meta?.target?.join(', ') || 'champ inconnu';
      return res.status(409).json({
        message: `Conflit : la valeur du champ "${fields}" existe déjà.`,
        code: err.code,
      });
    }
    // Enregistrement introuvable
    if (err.code === 'P2025') {
      return res.status(404).json({
        message: 'Enregistrement introuvable.',
        code: err.code,
      });
    }
    // Violation de contrainte de clé étrangère
    if (err.code === 'P2003') {
      return res.status(400).json({
        message: 'Référence invalide : un enregistrement lié est introuvable.',
        code: err.code,
      });
    }
    return res.status(400).json({
      message: `Erreur base de données (${err.code}).`,
      code: err.code,
    });
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    return res.status(400).json({
      message: 'Erreur de validation Prisma.',
      detail: err.message.split('\n').pop(),
    });
  }

  // ── Erreurs métier explicites ─────────────────────────────────────────────
  if (err.statusCode) {
    return res.status(err.statusCode).json({ message: err.message });
  }

  // ── Erreurs inattendues ───────────────────────────────────────────────────
  logger.error('unhandled_error', {
    reqId:   req.id,
    method:  req.method,
    url:     req.originalUrl,
    message: err.message,
    stack:   process.env.NODE_ENV !== 'production' ? err.stack : undefined,
  });

  res.status(500).json({
    message: 'Erreur interne du serveur.',
    ...(process.env.NODE_ENV !== 'production' && { detail: err.message }),
  });
}
