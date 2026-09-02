/**
 * Garde-fou de connexion : verrouillage temporaire d'un compte après trop
 * d'échecs consécutifs. Complète le rate-limit (par IP) par une protection
 * PAR COMPTE. En mémoire — suffisant en mono-instance ; passer sur Redis en
 * multi-instances.
 */
const MAX_FAILS = 5;
const LOCK_MS   = 15 * 60 * 1000; // 15 minutes
const attempts  = new Map(); // username -> { fails, lockedUntil }

/** @returns {number} minutes de verrouillage restantes (0 si non verrouillé). */
export function lockRemainingMinutes(username) {
  const a = attempts.get(username);
  if (a?.lockedUntil && a.lockedUntil > Date.now()) {
    return Math.ceil((a.lockedUntil - Date.now()) / 60000);
  }
  return 0;
}

export function recordFailure(username) {
  const a = attempts.get(username) || { fails: 0, lockedUntil: 0 };
  a.fails += 1;
  if (a.fails >= MAX_FAILS) {
    a.lockedUntil = Date.now() + LOCK_MS;
    a.fails = 0;
  }
  attempts.set(username, a);
}

export function recordSuccess(username) {
  attempts.delete(username);
}

// Exposé pour les tests.
export const _config = { MAX_FAILS, LOCK_MS };
