import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCleanDataset, filterRecords, aggregate, byService, dailySeries, buildInsights, EXPECTED_SERVICES } from './utils/usage.js';

const app = express();
app.use(cors({ origin: ['http://localhost:5173', 'http://127.0.0.1:5173'] })); app.use(express.json());
const validDate = (value) => !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)));
function queryOptions(req, res, next) {
  const { service, startDate, endDate } = req.query;
  if (!validDate(startDate) || !validDate(endDate)) return res.status(400).json({ error: 'Dates must use YYYY-MM-DD format.' });
  if (startDate && endDate && startDate > endDate) return res.status(400).json({ error: 'startDate must be before or equal to endDate.' });
  if (service && !EXPECTED_SERVICES.includes(String(service).toLowerCase())) return res.status(400).json({ error: 'Unknown service filter.' });
  req.filters = { service, startDate, endDate, search: req.query.search }; next();
}
const dataset = () => getCleanDataset();
app.get('/api/health', (_req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));
app.get('/api/services', (_req, res) => res.json({ services: EXPECTED_SERVICES }));
app.get('/api/usage', queryOptions, (req, res) => { const data = dataset(); res.json({ records: filterRecords(data.records, req.filters), warnings: data.warnings }); });
app.get('/api/summary', queryOptions, (req, res) => { const data = dataset(); const records = filterRecords(data.records, req.filters); const dates = records.map((r) => r.date).sort(); res.json({ ...aggregate(records), dateRange: { start: dates[0] ?? null, end: dates.at(-1) ?? null }, warnings: data.warnings }); });
app.get('/api/insights', queryOptions, (req, res) => { const data = dataset(); const records = filterRecords(data.records, req.filters); res.json({ insights: buildInsights(records, data.warnings), warnings: data.warnings }); });
app.get('/api/series', queryOptions, (req, res) => { const data = dataset(); const records = filterRecords(data.records, req.filters); res.json({ daily: dailySeries(records), services: byService(records) }); });
app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'An unexpected server error occurred.' }); });
const port = Number(process.env.PORT || 3001);
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain && process.env.NODE_ENV !== 'test') app.listen(port, '127.0.0.1', () => console.log(`Service Usage API listening on http://127.0.0.1:${port}`));
export default app;
