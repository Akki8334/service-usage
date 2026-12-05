import { getCleanDataset, filterRecords, aggregate, byService, dailySeries, buildInsights, EXPECTED_SERVICES } from './utils/usage.js';

const endpoints = new Set(['health', 'services', 'usage', 'summary', 'insights', 'series']);
const validDate = (value) => !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)));
const sendJson = (res, status, payload) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
};

export function handleApiRequest(endpoint, req, res) {
  if (!endpoints.has(endpoint)) return sendJson(res, 404, { error: 'API endpoint not found.' });
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }
  if (endpoint === 'health') return sendJson(res, 200, { status: 'ok', timestamp: new Date().toISOString() });
  if (endpoint === 'services') return sendJson(res, 200, { services: EXPECTED_SERVICES });

  const url = new URL(req.url ?? '/', 'http://vercel.local');
  const filters = {
    service: url.searchParams.get('service') || '',
    startDate: url.searchParams.get('startDate') || '',
    endDate: url.searchParams.get('endDate') || '',
    search: url.searchParams.get('search') || '',
  };
  if (!validDate(filters.startDate) || !validDate(filters.endDate)) return sendJson(res, 400, { error: 'Dates must use YYYY-MM-DD format.' });
  if (filters.startDate && filters.endDate && filters.startDate > filters.endDate) return sendJson(res, 400, { error: 'startDate must be before or equal to endDate.' });
  if (filters.service && !EXPECTED_SERVICES.includes(filters.service.toLowerCase())) return sendJson(res, 400, { error: 'Unknown service filter.' });

  try {
    const dataset = getCleanDataset();
    const records = filterRecords(dataset.records, filters);
    if (endpoint === 'usage') return sendJson(res, 200, { records, warnings: dataset.warnings });
    if (endpoint === 'summary') {
      const dates = records.map((record) => record.date).sort();
      return sendJson(res, 200, { ...aggregate(records), dateRange: { start: dates[0] ?? null, end: dates.at(-1) ?? null }, warnings: dataset.warnings });
    }
    if (endpoint === 'insights') return sendJson(res, 200, { insights: buildInsights(records, dataset.warnings), warnings: dataset.warnings });
    return sendJson(res, 200, { daily: dailySeries(records), services: byService(records) });
  } catch (error) {
    console.error(`API ${endpoint} failed:`, error);
    return sendJson(res, 500, { error: 'An unexpected server error occurred.' });
  }
}
