/**
 * seal-audit.js — Scellement initial du journal d'audit.
 *
 * Recalcule le chaînage cryptographique sur toutes les entrées existantes,
 * dans l'ordre des id. À exécuter UNE FOIS au déploiement de la fonctionnalité
 * d'intégrité : l'état courant devient la baseline. Toute altération ultérieure
 * sera détectée par /api/audit/verify.
 */
import { prisma } from '../src/db.js';
import { computeHash } from '../src/utils/auditChain.js';

const logs = await prisma.auditlog.findMany({ orderBy: { id: 'asc' } });
let prev = '';
let sealed = 0;
for (const l of logs) {
  const hash = computeHash(prev, l);
  if (l.prevHash !== prev || l.hash !== hash) {
    await prisma.auditlog.update({ where: { id: l.id }, data: { prevHash: prev, hash } });
    sealed += 1;
  }
  prev = hash;
}
console.log(`✓ Journal scellé : ${sealed} entrée(s) (re)chaînée(s) sur ${logs.length}.`);
await prisma.$disconnect();
