import { prisma } from '../db.js';

/**
 * statsRepo — Accès aux séries temporelles agent en UNE requête ensembliste.
 *
 * Objectif : supprimer le chargement tuple par tuple (N+1) des analyses ML et
 * des rapports. La sommation des 6 activités briques et la moyenne mobile 7 jours
 * sont calculées CÔTÉ SGBD (agrégation arithmétique + fonction de fenêtrage),
 * puis regroupées en mémoire. Portable SQLite 3.25+ / MySQL 8.
 *
 * La sémantique statistique en aval (z-score, WMA pondérée) est inchangée :
 * on se contente de fournir les mêmes séries plus efficacement.
 */

/**
 * Séries journalières par agent depuis `since`.
 * Une seule requête : total briques (agrégation arithmétique) + moyenne mobile
 * 7 jours (fenêtrage) + absences non planifiées + heures légales.
 *
 * @param {Date} since
 * @returns {Promise<Array<{agentId:number, workDate:Date, totalBriques:number, ma7:number, unplannedAbs:number, legalHours:number}>>}
 */
export async function loadAgentSeries(since) {
  // Identifiants NON quotés : portables SQLite et MySQL (les guillemets doubles
  // seraient interprétés comme des chaînes littérales par MySQL).
  const rows = await prisma.$queryRaw`
    SELECT
      de.agentId    AS agentId,
      wd.workDate   AS workDate,
      (de.recognized + de.sortedState + de.qualityManual + de.qualityMachine
        + de.controlManual + de.controlMachine)                             AS totalBriques,
      AVG(de.recognized + de.sortedState + de.qualityManual + de.qualityMachine
        + de.controlManual + de.controlMachine)
        OVER (PARTITION BY de.agentId ORDER BY wd.workDate
              ROWS BETWEEN 6 PRECEDING AND CURRENT ROW)                     AS ma7,
      (de.sickLeaveHours + de.permissionsDelayHours)                        AS unplannedAbs,
      de.legalHours                                                         AS legalHours
    FROM dailyentry de
    JOIN workday wd ON de.workDayId = wd.id
    WHERE wd.workDate >= ${since}
    ORDER BY de.agentId, wd.workDate
  `;
  // Les moteurs peuvent renvoyer des entiers en BigInt : on normalise en Number.
  return rows.map((r) => ({
    agentId:      Number(r.agentId),
    workDate:     r.workDate,
    totalBriques: Number(r.totalBriques),
    ma7:          Number(r.ma7),
    unplannedAbs: Number(r.unplannedAbs),
    legalHours:   Number(r.legalHours),
  }));
}

/**
 * Regroupe les séries plates par agent et calcule les dérivés nécessaires au ML.
 *
 * @param {Array} rows            - sortie de loadAgentSeries (triée par agent, date)
 * @param {string|null} todayISO  - date (YYYY-MM-DD) de la journée active, pour todayValue
 * @returns {Map<number, {history:number[], ma7:number[], todayValue:number, absenteeismRate:number}>}
 */
export function groupSeriesByAgent(rows, todayISO = null) {
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.agentId)) {
      map.set(r.agentId, { history: [], ma7: [], _unplanned: 0, _legal: 0, _n: 0, todayValue: 0 });
    }
    const g = map.get(r.agentId);
    g.history.push(r.totalBriques);
    g.ma7.push(r.ma7);
    g._unplanned += r.unplannedAbs;
    g._legal     += r.legalHours || 0;
    g._n += 1;
    const dISO = (r.workDate instanceof Date) ? r.workDate.toISOString().slice(0, 10) : String(r.workDate).slice(0, 10);
    if (todayISO && dISO === todayISO) g.todayValue = r.totalBriques;
  }
  // Taux d'absentéisme moyen sur la période = Σ(non planifié) / Σ(heures légales) × 100.
  for (const g of map.values()) {
    g.absenteeismRate = g._legal > 0 ? Math.round((g._unplanned / g._legal) * 1000) / 10 : 0;
    delete g._unplanned; delete g._legal; delete g._n;
  }
  return map;
}
