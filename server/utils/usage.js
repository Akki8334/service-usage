import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const EXPECTED_SERVICES = ['auth-api', 'payments-api', 'search', 'notifications', 'reports', 'media-resize', 'web-gateway', 'ledger'];
export const normalizeService = (service) => String(service ?? '').trim().toLowerCase();

export function cleanRecords(raw) {
  const records = [];
  const warnings = [];
  const seen = new Set();
  let duplicateCount = 0;
  const invalidCosts = [];
  const normalizedNames = new Set();
  for (const [index, source] of raw.entries()) {
    const record = { ...source, service: normalizeService(source.service) };
    if (record.service !== source.service) normalizedNames.add(`${source.service} → ${record.service}`);
    const key = `${record.date}|${record.service}`;
    if (seen.has(key)) { duplicateCount += 1; continue; }
    seen.add(key);
    records.push(record);
    if (Number(record.cost_usd) < 0) invalidCosts.push({ date: record.date, service: record.service, cost_usd: record.cost_usd });
  }
  if (duplicateCount) warnings.push({ type: 'duplicate', severity: 'warning', count: duplicateCount, message: `Removed ${duplicateCount} duplicate record(s); the first occurrence in source order is retained.` });
  if (normalizedNames.size) warnings.push({ type: 'normalization', severity: 'info', count: normalizedNames.size, message: `Normalized inconsistent service names: ${[...normalizedNames].join(', ')}.` });
  if (invalidCosts.length) warnings.push({ type: 'invalid_cost', severity: 'critical', count: invalidCosts.length, records: invalidCosts, message: `${invalidCosts.length} negative infrastructure cost excluded from totals.` });
  const dates = [...new Set(records.map((r) => r.date))].sort();
  const missing = [];
  for (const date of dates) for (const service of EXPECTED_SERVICES) if (!seen.has(`${date}|${service}`)) missing.push({ date, service });
  if (missing.length) warnings.push({ type: 'missing_record', severity: 'warning', count: missing.length, records: missing, message: `${missing.length} expected service/date record(s) are missing; no records were fabricated.` });
  return { records, warnings };
}

const sourcePath = path.resolve(here, '../data/service-usage.json');
export function loadDataset() { return JSON.parse(fs.readFileSync(sourcePath, 'utf8')); }
export function getCleanDataset() { return cleanRecords(loadDataset()); }

export function filterRecords(records, { service, startDate, endDate, search } = {}) {
  const selected = service ? normalizeService(service) : '';
  const term = String(search ?? '').trim().toLowerCase();
  return records.filter((r) => (!selected || r.service === selected) && (!startDate || r.date >= startDate) && (!endDate || r.date <= endDate) && (!term || r.service.includes(term) || r.region.toLowerCase().includes(term)));
}

export function aggregate(records) {
  const requests = records.reduce((sum, r) => sum + Number(r.requests || 0), 0);
  const errors = records.reduce((sum, r) => sum + Number(r.errors || 0), 0);
  const costs = records.reduce((sum, r) => sum + (Number(r.cost_usd) >= 0 ? Number(r.cost_usd) : 0), 0);
  const latency = records.filter((r) => Number.isFinite(r.p95_ms) && r.p95_ms !== null);
  const days = new Set(records.map((r) => r.date)).size;
  return { totalRequests: requests, totalErrors: errors, errorRate: requests ? errors / requests * 100 : 0, totalCost: costs, averageDailyRequests: days ? requests / days : 0, averageP95: latency.length ? latency.reduce((sum, r) => sum + r.p95_ms, 0) / latency.length : null, activeServices: new Set(records.map((r) => r.service)).size };
}

export function byService(records) {
  const groups = new Map();
  for (const record of records) {
    if (!groups.has(record.service)) groups.set(record.service, []);
    groups.get(record.service).push(record);
  }
  return [...groups.entries()].map(([service, rows]) => {
    const totals = aggregate(rows);
    const region = rows[0]?.region ?? '—';
    let status = 'Healthy';
    if (totals.errorRate >= 2 || (totals.averageP95 ?? 0) >= 1000) status = 'Critical';
    else if (totals.errorRate >= 1 || (totals.averageP95 ?? 0) >= 500) status = 'Warning';
    return { service, region, ...totals, status };
  });
}

export function dailySeries(records) {
  const days = new Map();
  for (const r of records) {
    if (!days.has(r.date)) days.set(r.date, { date: r.date, requests: 0, errors: 0 });
    const day = days.get(r.date); day.requests += r.requests; day.errors += r.errors;
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).map((d) => ({ ...d, errorRate: d.requests ? d.errors / d.requests * 100 : 0 }));
}

export function buildInsights(records, warnings = []) {
  const services = byService(records);
  const insights = [];
  const highestError = [...services].sort((a, b) => b.errorRate - a.errorRate)[0];
  const highestLatency = [...services].filter((s) => s.averageP95 !== null).sort((a, b) => b.averageP95 - a.averageP95)[0];
  if (highestError) insights.push({ service: highestError.service, title: 'Highest error rate', description: `${highestError.errorRate.toFixed(2)}% of requests failed in the selected period.`, metric: `${highestError.errorRate.toFixed(2)}%`, severity: highestError.errorRate >= 2 ? 'critical' : 'warning', action: 'Review recent deployments and upstream dependency health.' });
  if (highestLatency) insights.push({ service: highestLatency.service, title: 'Highest average latency', description: `Average p95 latency is ${Math.round(highestLatency.averageP95)} ms.`, metric: `${Math.round(highestLatency.averageP95)} ms`, severity: highestLatency.averageP95 >= 1000 ? 'critical' : 'warning', action: 'Inspect slow traces, saturation, and database query time.' });
  const filteredWarnings = warnings.filter((w) => w.type === 'invalid_cost' || w.type === 'missing_record');
  for (const warning of filteredWarnings) insights.push({ service: warning.type === 'invalid_cost' ? 'search' : 'Dataset', title: warning.type === 'invalid_cost' ? 'Unusual infrastructure cost' : 'Missing usage data', description: warning.message, metric: `${warning.count} record${warning.count === 1 ? '' : 's'}`, severity: warning.severity, action: warning.type === 'invalid_cost' ? 'Verify the source billing export for the affected date.' : 'Check ingestion coverage before comparing service totals.' });
  // Compare equal, non-overlapping windows and require at least three samples in each.
  const dates = [...new Set(records.map((r) => r.date))].sort();
  if (dates.length >= 6) {
    const half = Math.floor(dates.length / 2), firstDates = new Set(dates.slice(0, half)), lastDates = new Set(dates.slice(-half));
    for (const service of services) {
      const rows = records.filter((r) => r.service === service.service);
      const first = rows.filter((r) => firstDates.has(r.date)); const last = rows.filter((r) => lastDates.has(r.date));
      if (first.length < 3 || last.length < 3) continue;
      const a = aggregate(first), b = aggregate(last);
      const latencyDeteriorated = a.averageP95 !== null && b.averageP95 !== null && b.averageP95 > a.averageP95 * 1.3;
      const errorsDeteriorated = b.errorRate > a.errorRate * 1.5 && b.errorRate - a.errorRate > 0.3;
      if (latencyDeteriorated || errorsDeteriorated) insights.push({ service: service.service, title: 'Performance deteriorating', description: `${latencyDeteriorated ? `Average p95 rose ${Math.round((b.averageP95 / a.averageP95 - 1) * 100)}%` : `Error rate rose from ${a.errorRate.toFixed(2)}% to ${b.errorRate.toFixed(2)}%`} between the first and last ${half} days.`, metric: latencyDeteriorated ? `${Math.round(a.averageP95)} → ${Math.round(b.averageP95)} ms` : `${a.errorRate.toFixed(2)} → ${b.errorRate.toFixed(2)}%`, severity: 'critical', action: 'Compare recent changes with traces and dependency metrics.' });
    }
  }
  return insights;
}
