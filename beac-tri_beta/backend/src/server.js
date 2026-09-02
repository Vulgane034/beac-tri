import app from './app.js';
import { config } from './config.js';
import { prisma } from './db.js';
import { logger } from './utils/logger.js';

const server = app.listen(config.port, () => {
  logger.info('server_started', { port: config.port, env: config.nodeEnv });
});

let shuttingDown = false;

/** Arrêt propre : on cesse d'accepter des connexions puis on ferme la base. */
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('shutdown_start', { signal });

  // Filet de sécurité : si la fermeture traîne, on force la sortie.
  const force = setTimeout(() => {
    logger.error('shutdown_forced', { reason: 'timeout' });
    process.exit(1);
  }, 10000);
  force.unref();

  server.close(async () => {
    try { await prisma.$disconnect(); } catch (_) { /* rien à faire de plus */ }
    clearTimeout(force);
    logger.info('shutdown_complete', {});
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));

// Filets ultimes : ne jamais laisser une erreur non gérée tuer le process en silence.
process.on('unhandledRejection', (reason) => {
  logger.error('unhandledRejection', { reason: String(reason?.message || reason) });
});
process.on('uncaughtException', (err) => {
  logger.error('uncaughtException', { message: err.message, stack: err.stack });
  // État potentiellement corrompu : on s'arrête proprement, l'orchestrateur relancera.
  shutdown('uncaughtException');
});
