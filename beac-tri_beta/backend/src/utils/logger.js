/**
 * Logger structuré (JSON, une ligne par événement) — observabilité production.
 * Niveau réglable via LOG_LEVEL (error | warn | info | debug ; défaut info).
 * Sortie : stdout (info/debug/warn) et stderr (error), agrégeable par un
 * collecteur (ELK, Loki, CloudWatch…).
 */
const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const threshold = LEVELS[(process.env.LOG_LEVEL || 'info').toLowerCase()] ?? LEVELS.info;

function emit(level, msg, meta = {}) {
  if (LEVELS[level] > threshold) return;
  const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, ...meta });
  (level === 'error' ? process.stderr : process.stdout).write(line + '\n');
}

export const logger = {
  error: (msg, meta) => emit('error', msg, meta),
  warn:  (msg, meta) => emit('warn', msg, meta),
  info:  (msg, meta) => emit('info', msg, meta),
  debug: (msg, meta) => emit('debug', msg, meta),
};
