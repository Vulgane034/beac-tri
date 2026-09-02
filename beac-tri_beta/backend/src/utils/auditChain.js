import crypto from 'crypto';

/**
 * Chaînage cryptographique du journal d'audit (tamper-evidence).
 *
 * Chaque entrée porte le hash de la précédente : hash_n = SHA256(hash_{n-1} | contenu_n).
 * Toute modification ou suppression d'une entrée rompt la chaîne à partir de ce point,
 * ce qui rend le journal *inaltérable de manière détectable* — condition de la « preuve ».
 *
 * L'horodatage est haché via son epoch (getTime) pour être insensible au format de
 * sérialisation du SGBD (SQLite/MySQL), donc déterministe au recalcul.
 */

const FIELDS = ['userId', 'username', 'role', 'action', 'entity', 'detail', 'ip', 'method', 'path', 'status'];

export function canonicalize(entry) {
  const parts = FIELDS.map((f) => JSON.stringify(entry[f] ?? null));
  const t = entry.createdAt ? new Date(entry.createdAt).getTime() : 0;
  parts.push(String(t));
  return parts.join('|');
}

export function computeHash(prevHash, entry) {
  return crypto
    .createHash('sha256')
    .update(`${prevHash || ''}|${canonicalize(entry)}`)
    .digest('hex');
}

/**
 * Vérifie l'intégrité d'une séquence d'entrées ordonnées par id croissant.
 * @param {Array}  logs        entrées consécutives
 * @param {string} initialPrev hash précédant la première entrée ('' pour le début du journal)
 * @returns {{valid:boolean, count:number, brokenAtId?:number, reason?:string}}
 */
export function verifyChain(logs, initialPrev = '') {
  let prev = initialPrev;
  for (const l of logs) {
    if (l.prevHash !== prev) {
      return { valid: false, count: logs.length, brokenAtId: l.id, reason: 'prevHash rompu' };
    }
    if (l.hash !== computeHash(prev, l)) {
      return { valid: false, count: logs.length, brokenAtId: l.id, reason: 'contenu altéré' };
    }
    prev = l.hash;
  }
  return { valid: true, count: logs.length };
}
