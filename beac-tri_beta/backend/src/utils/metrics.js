/**
 * Métriques minimalistes au format Prometheus (sans dépendance externe).
 * Alimentées par le middleware de requête ; exposées sur GET /api/metrics.
 */
const counters = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
let requestsTotal = 0;
let durationSumMs = 0;

export function recordRequest(status, durationMs) {
  requestsTotal += 1;
  durationSumMs += durationMs;
  const cls = `${Math.floor(status / 100)}xx`;
  if (counters[cls] !== undefined) counters[cls] += 1;
}

export function renderMetrics() {
  const mem = process.memoryUsage();
  const L = [];
  L.push('# HELP sortex_http_requests_total Requêtes HTTP par classe de statut');
  L.push('# TYPE sortex_http_requests_total counter');
  for (const cls of ['2xx', '3xx', '4xx', '5xx']) {
    L.push(`sortex_http_requests_total{status="${cls}"} ${counters[cls]}`);
  }
  L.push('# HELP sortex_http_request_duration_ms_sum Somme cumulée des durées (ms)');
  L.push('# TYPE sortex_http_request_duration_ms_sum counter');
  L.push(`sortex_http_request_duration_ms_sum ${Math.round(durationSumMs)}`);
  L.push('# HELP sortex_http_requests_count Nombre total de requêtes mesurées');
  L.push('# TYPE sortex_http_requests_count counter');
  L.push(`sortex_http_requests_count ${requestsTotal}`);
  L.push('# HELP process_uptime_seconds Temps de fonctionnement du process');
  L.push('# TYPE process_uptime_seconds gauge');
  L.push(`process_uptime_seconds ${Math.round(process.uptime())}`);
  L.push('# HELP process_resident_memory_bytes Mémoire résidente (RSS)');
  L.push('# TYPE process_resident_memory_bytes gauge');
  L.push(`process_resident_memory_bytes ${mem.rss}`);
  L.push('# HELP nodejs_heap_used_bytes Tas Node utilisé');
  L.push('# TYPE nodejs_heap_used_bytes gauge');
  L.push(`nodejs_heap_used_bytes ${mem.heapUsed}`);
  return L.join('\n') + '\n';
}
