import { prisma } from '../db.js';

/** Statuts pour lesquels toute écriture (saisie, machine, différence) est interdite. */
const LOCKED_STATUSES = ['VALIDATED', 'CLOSED'];

/**
 * Garantit qu'une journée de travail est ouverte à la saisie.
 * Lève une erreur métier interceptée par errorHandler (via express-async-errors) :
 *   - 404 si la journée n'existe pas
 *   - 403 si la journée est VALIDATED ou CLOSED (registre verrouillé)
 *
 * @param {number|string} workDayId
 */
export async function assertDayEditable(workDayId) {
  const day = await prisma.workday.findUnique({ where: { id: Number(workDayId) } });
  if (!day) {
    const err = new Error('Journée de travail introuvable.');
    err.statusCode = 404;
    throw err;
  }
  if (LOCKED_STATUSES.includes(day.status)) {
    const err = new Error(
      `Journée ${day.status} : saisie verrouillée. Rouvrez la journée (OPEN/IN_PROGRESS) pour la modifier.`
    );
    err.statusCode = 403;
    throw err;
  }
}
