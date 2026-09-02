/**
 * ml.js — Module IA/ML simple · BEAC Salle de tri V1
 *
 * Philosophie : ML léger, interprétable, sans dépendance lourde.
 * Zéro TensorFlow. Zéro PyTorch. Juste des maths propres.
 *
 * Modules :
 *   1. Détection d'anomalies   — Z-Score glissant
 *   2. Prédiction individuelle — Moyenne mobile pondérée
 *   3. Prédiction salle        — Agrégation + tendance
 *   4. Recommandations         — Scoring hybride règles + stats
 */

// ─────────────────────────────────────────────────────────────────────────────
// UTILITAIRES STATISTIQUES
// ─────────────────────────────────────────────────────────────────────────────

function mean(arr) {
  if (!arr.length) return 0;
  return arr.reduce((s, v) => s + v, 0) / arr.length;
}

function stddev(arr) {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  const variance = arr.reduce((s, v) => s + (v - m) ** 2, 0) / (arr.length - 1);
  return Math.sqrt(variance);
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. DÉTECTION D'ANOMALIES — Z-Score glissant
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Détecte si la valeur du jour est anormale par rapport
 * à l'historique récent de l'agent.
 *
 * Méthode : Z-Score
 *   z = (valeur_aujourd_hui - moyenne_historique) / écart_type
 *
 *   |z| > 2.0 → anomalie modérée  (WARNING)
 *   |z| > 3.0 → anomalie sévère   (CRITICAL)
 *
 * @param {number}   todayValue  - Briques du jour
 * @param {number[]} history     - Tableau des valeurs passées (max 30 jours)
 * @returns {object} { isAnomaly, severity, zScore, message }
 */
export function detectAnomaly(todayValue, history) {
  // Pas assez de données → pas d'anomalie détectable
  if (!history || history.length < 5) {
    return {
      isAnomaly: false,
      severity: 'INSUFFICIENT_DATA',
      zScore: null,
      message: `Historique insuffisant (${history?.length || 0}/5 jours minimum).`,
    };
  }

  const m  = mean(history);
  const sd = stddev(history);

  // Écart-type nul = série parfaitement stable.
  if (sd === 0) {
    // Même valeur qu'à l'accoutumée → normal.
    if (todayValue === m) {
      return {
        isAnomaly: false,
        severity: 'OK',
        zScore: 0,
        mean: round1(m),
        message: 'Performance très stable — aucune anomalie.',
      };
    }
    // Rupture d'une référence parfaitement stable → anomalie critique.
    return {
      isAnomaly: true,
      severity: 'CRITICAL',
      zScore: null,
      mean: round1(m),
      stddev: 0,
      message: todayValue < m
        ? `Rupture détectée : ${round1(todayValue)} br. vs référence stable ${round1(m)} br.`
        : `Hausse soudaine : ${round1(todayValue)} br. vs référence stable ${round1(m)} br.`,
    };
  }

  const z = (todayValue - m) / sd;
  const absZ = Math.abs(z);

  let isAnomaly = false;
  let severity  = 'OK';
  let message   = '';

  if (absZ > 3.0) {
    isAnomaly = true;
    severity  = 'CRITICAL';
    message   = z < 0
      ? `Chute critique détectée : ${round1(todayValue)} br. vs moyenne ${round1(m)} br. (−${round1(absZ)}σ).`
      : `Pic inhabituel détecté : ${round1(todayValue)} br. vs moyenne ${round1(m)} br. (+${round1(absZ)}σ).`;
  } else if (absZ > 2.0) {
    isAnomaly = true;
    severity  = 'WARNING';
    message   = z < 0
      ? `Performance en baisse significative : ${round1(todayValue)} br. vs moyenne ${round1(m)} br.`
      : `Performance inhabituellement haute : ${round1(todayValue)} br. vs moyenne ${round1(m)} br.`;
  } else {
    severity = 'OK';
    message  = `Performance normale (z=${round1(z)}, moyenne=${round1(m)} br.).`;
  }

  return {
    isAnomaly,
    severity,
    zScore: round1(z),
    mean: round1(m),
    stddev: round1(sd),
    message,
  };
}

/**
 * Analyse toute la salle et retourne les agents anormaux.
 *
 * @param {Array} agentDataList - [{agentId, agentName, todayValue, history[]}]
 * @returns {Array} Liste des anomalies détectées
 */
export function detectSalleAnomalies(agentDataList) {
  const results = [];
  for (const ag of agentDataList) {
    const result = detectAnomaly(ag.todayValue, ag.history);
    if (result.isAnomaly) {
      results.push({
        agentId:   ag.agentId,
        agentName: ag.agentName,
        todayValue: ag.todayValue,
        ...result,
      });
    }
  }
  // Trier par sévérité : CRITICAL d'abord
  return results.sort((a, b) => {
    const order = { CRITICAL: 0, WARNING: 1, OK: 2 };
    return (order[a.severity] ?? 3) - (order[b.severity] ?? 3);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. PRÉDICTION INDIVIDUELLE — Moyenne mobile pondérée (WMA)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Prédit le nombre de briques qu'un agent va réaliser demain.
 *
 * Méthode : Weighted Moving Average (WMA)
 * Les jours récents ont plus de poids que les anciens.
 *
 * Poids : [1, 2, 3, 4, 5] pour les 5 derniers jours
 * (le dernier jour = poids le plus élevé)
 *
 * Ajustements :
 *   - Tendance court terme (3 derniers jours vs 3 précédents)
 *   - Borne : [0, objectif × 1.5]
 *
 * @param {number[]} history   - Valeurs passées (du plus ancien au plus récent)
 * @param {number}   objectif  - Objectif journalier (défaut 35)
 * @returns {object} { predicted, confidence, trend, message }
 */
export function predictIndividual(history, objectif = 35) {
  objectif = Number(objectif) || 35; // robustesse : jamais de chaîne (évite la concaténation en aval)
  if (!history || history.length < 3) {
    return {
      predicted:  objectif,
      confidence: 'LOW',
      trend:      'UNKNOWN',
      message:    'Données insuffisantes — prédiction sur objectif par défaut.',
    };
  }

  // WMA sur les 7 derniers jours max
  const recent = history.slice(-7);
  const n      = recent.length;
  const weights = Array.from({ length: n }, (_, i) => i + 1); // [1,2,...,n]
  const totalW  = weights.reduce((s, w) => s + w, 0);
  const wma     = recent.reduce((s, v, i) => s + v * weights[i], 0) / totalW;

  // Tendance : compare moyenne des 3 derniers vs 3 précédents
  let trend = 'STABLE';
  if (history.length >= 6) {
    const last3 = mean(history.slice(-3));
    const prev3 = mean(history.slice(-6, -3));
    const delta = last3 - prev3;
    if (delta > 2)       trend = 'UP';
    else if (delta < -2) trend = 'DOWN';
  }

  // Ajustement tendance
  const trendBonus = trend === 'UP' ? 1.5 : trend === 'DOWN' ? -1.5 : 0;
  const predicted  = clamp(Math.round(wma + trendBonus), 0, Math.round(objectif * 1.5));

  // Confiance selon la volatilité
  const sd = stddev(history.slice(-7));
  const cv = sd / (mean(history.slice(-7)) || 1); // Coefficient de variation
  const confidence = cv < 0.1 ? 'HIGH' : cv < 0.25 ? 'MEDIUM' : 'LOW';

  const trendLabel = { UP: '↑ En hausse', DOWN: '↓ En baisse', STABLE: '→ Stable' };

  return {
    predicted,
    confidence,
    trend,
    trendLabel: trendLabel[trend],
    wma: round1(wma),
    message: `Prédiction : ${predicted} briques (${trendLabel[trend]}, confiance ${confidence}).`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. PRÉDICTION SALLE — Agrégation des prédictions individuelles
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Prédit la performance globale de la salle pour la prochaine session.
 *
 * @param {Array}  agentHistories - [{agentId, agentName, history[]}]
 * @param {number} objectif       - Objectif par agent (défaut 35)
 * @returns {object} Prédiction salle complète
 */
export function predictSalle(agentHistories, objectif = 35) {
  objectif = Number(objectif) || 35;
  if (!agentHistories || !agentHistories.length) {
    return {
      predictedTotal:   0,
      predictedRate:    0,
      objectifSalle:    0,
      confidence:       'LOW',
      trend:            'UNKNOWN',
      agentPredictions: [],
      message:          'Aucun agent — prédiction impossible.',
    };
  }

  const objectifSalle   = agentHistories.length * objectif;
  const agentPredictions = agentHistories.map((ag) => ({
    agentId:   ag.agentId,
    agentName: ag.agentName,
    ...predictIndividual(ag.history, objectif),
  }));

  const predictedTotal = agentPredictions.reduce((s, p) => s + p.predicted, 0);
  const predictedRate  = objectifSalle > 0
    ? round1((predictedTotal / objectifSalle) * 100)
    : 0;

  // Confiance globale = niveau de confiance majoritaire parmi les agents.
  const confCounts = { HIGH: 0, MEDIUM: 0, LOW: 0 };
  agentPredictions.forEach((p) => { confCounts[p.confidence]++; });
  let confidence = 'LOW';
  if (confCounts.HIGH >= confCounts.MEDIUM && confCounts.HIGH >= confCounts.LOW)      confidence = 'HIGH';
  else if (confCounts.MEDIUM >= confCounts.LOW)                                        confidence = 'MEDIUM';

  // Tendance globale
  const upCount   = agentPredictions.filter((p) => p.trend === 'UP').length;
  const downCount = agentPredictions.filter((p) => p.trend === 'DOWN').length;
  const trend     = upCount > downCount ? 'UP' : downCount > upCount ? 'DOWN' : 'STABLE';

  const agentsAtRisk = agentPredictions
    .filter((p) => p.predicted < objectif * 0.7)
    .map((p) => p.agentName);

  return {
    predictedTotal,
    objectifSalle,
    predictedRate,
    confidence,
    trend,
    trendLabel: { UP: '↑ En hausse', DOWN: '↓ En baisse', STABLE: '→ Stable' }[trend],
    agentPredictions,
    agentsAtRisk,
    message: `Salle prévue à ${predictedRate}% de l'objectif (${predictedTotal}/${objectifSalle} briques).`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. RECOMMANDATIONS INTELLIGENTES — Scoring hybride
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Génère des recommandations actionnables pour le superviseur.
 *
 * Logique : scoring multi-critères pondéré
 *   - Score de rendement actuel          (poids 40%)
 *   - Tendance récente                   (poids 30%)
 *   - Anomalie détectée                  (poids 20%)
 *   - Taux d'absentéisme                 (poids 10%)
 *
 * @param {Array} agentDataList - [{agentId, agentName, todayValue, history[], absenteeismRate, presenceHours}]
 * @param {number} objectif
 * @returns {Array} Liste de recommandations triées par priorité
 */
export function generateRecommendations(agentDataList, objectif = 35) {
  const recommendations = [];

  for (const ag of agentDataList) {
    const score    = (ag.todayValue / objectif) * 100;
    const pred     = predictIndividual(ag.history, objectif);
    const anomaly  = detectAnomaly(ag.todayValue, ag.history);
    const absRate  = ag.absenteeismRate || 0;

    // Score composite (0–100)
    const scoreRendement  = clamp(score, 0, 100) * 0.40;
    const scoreTendance   = (pred.trend === 'UP' ? 100 : pred.trend === 'STABLE' ? 60 : 20) * 0.30;
    const scoreAnomalie   = (anomaly.isAnomaly ? (anomaly.severity === 'CRITICAL' ? 0 : 30) : 100) * 0.20;
    const scoreAbsence    = clamp(100 - absRate * 2, 0, 100) * 0.10;
    const composite       = scoreRendement + scoreTendance + scoreAnomalie + scoreAbsence;

    // Génération des recommandations selon les seuils
    const actions = [];

    if (score < 50 && pred.trend === 'DOWN') {
      actions.push({
        priority: 'HIGH',
        type:     'PERFORMANCE',
        action:   `Entretien immédiat requis — rendement critique (${Math.round(score)}%) et tendance baissière.`,
      });
    }

    if (anomaly.isAnomaly && anomaly.severity === 'CRITICAL') {
      actions.push({
        priority: 'HIGH',
        type:     'ANOMALY',
        action:   `Vérifier le poste de ${ag.agentName} — comportement inhabituel détecté (z=${anomaly.zScore}).`,
      });
    }

    if (score < 70 && pred.trend !== 'UP') {
      actions.push({
        priority: 'MEDIUM',
        type:     'COACHING',
        action:   `Accompagnement recommandé — objectif non atteint (${ag.todayValue}/${objectif} br.).`,
      });
    }

    if (absRate > 20) {
      actions.push({
        priority: 'MEDIUM',
        type:     'ABSENCE',
        action:   `Taux d'absentéisme élevé (${round1(absRate)}%) — suivi RH conseillé.`,
      });
    }

    if (score >= 100 && pred.trend === 'UP') {
      actions.push({
        priority: 'LOW',
        type:     'RECOGNITION',
        action:   `Performance exemplaire — candidat pour rôle de référent de salle.`,
      });
    }

    if (actions.length) {
      recommendations.push({
        agentId:        ag.agentId,
        agentName:      ag.agentName,
        compositeScore: round1(composite),
        todayBriques:   ag.todayValue,
        scoreRendement: round1(score),
        predictedTomorrow: pred.predicted,
        trend:          pred.trendLabel,
        actions,
      });
    }
  }

  // Trier : HIGH d'abord, puis par score composite croissant
  const priorityOrder = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  return recommendations.sort((a, b) => {
    const pa = Math.min(...a.actions.map((x) => priorityOrder[x.priority]));
    const pb = Math.min(...b.actions.map((x) => priorityOrder[x.priority]));
    return pa !== pb ? pa - pb : a.compositeScore - b.compositeScore;
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. ANALYSE COMPLÈTE — Point d'entrée unique pour le dashboard
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Lance toutes les analyses ML en une seule fois.
 * Appelé par la route GET /api/dashboard/ml
 *
 * @param {Array}  agentDataList - Données enrichies de tous les agents
 * @param {number} objectif
 * @returns {object} Rapport ML complet
 */
export function runMLAnalysis(agentDataList, objectif = 35) {
  const anomalies       = detectSalleAnomalies(agentDataList);
  const sallePrediction = predictSalle(agentDataList, objectif);
  const recommendations = generateRecommendations(agentDataList, objectif);

  const summary = {
    anomaliesCount:       anomalies.length,
    criticalAgents:       anomalies.filter((a) => a.severity === 'CRITICAL').length,
    predictedSalleRate:   sallePrediction.predictedRate,
    salleTrend:           sallePrediction.trendLabel,
    highPriorityActions:  recommendations.filter((r) =>
      r.actions.some((a) => a.priority === 'HIGH')
    ).length,
  };

  return {
    summary,
    anomalies,
    sallePrediction,
    recommendations,
    generatedAt: new Date().toISOString(),
    modelVersion: 'BEAC-ML-V1-WMA-ZSCORE',
  };
}
