import { describe, expect, it } from 'vitest';
import { aggregate, cleanRecords, normalizeService } from '../server/utils/usage.js';
import { handleApiRequest } from '../server/api-handler.js';

function callApi(endpoint, { method = 'GET', url = `/api/${endpoint}` } = {}) {
  const response = { headers: {}, setHeader(key, value) { this.headers[key] = value; }, end(body) { this.body = JSON.parse(body); } };
  handleApiRequest(endpoint, { method, url }, response);
  return response;
}

describe('service usage cleaning and aggregation', () => {
  it('normalizes service names consistently', () => {
    expect(normalizeService(' Payments-API ')).toBe('payments-api');
    expect(cleanRecords([{ date: '2026-10-01', service: 'Payments-API' }]).records[0].service).toBe('payments-api');
  });

  it('removes duplicate date and normalized service keys, retaining the first record', () => {
    const input = [
      { date: '2026-10-01', service: 'payments-api', requests: 10 },
      { date: '2026-10-01', service: 'Payments-API', requests: 99 },
    ];
    const result = cleanRecords(input);
    expect(result.records).toHaveLength(1);
    expect(result.records[0].requests).toBe(10);
    expect(result.warnings.find((w) => w.type === 'duplicate').count).toBe(1);
  });

  it('keeps missing latency null and excludes negative infrastructure costs', () => {
    const result = cleanRecords([{ date: '2026-10-01', service: 'search', p95_ms: null, cost_usd: -10 }]);
    expect(result.records[0].p95_ms).toBeNull();
    expect(result.warnings.find((w) => w.type === 'invalid_cost').count).toBe(1);
    expect(aggregate(result.records).totalCost).toBe(0);
    expect(aggregate(result.records).averageP95).toBeNull();
  });

  it('aggregates request/error totals and calculates error rate from totals', () => {
    const totals = aggregate([
      { date: '2026-10-01', service: 'auth-api', requests: 100, errors: 2, p95_ms: 100, cost_usd: 1 },
      { date: '2026-10-02', service: 'auth-api', requests: 300, errors: 9, p95_ms: null, cost_usd: 2 },
    ]);
    expect(totals.totalRequests).toBe(400);
    expect(totals.totalErrors).toBe(11);
    expect(totals.errorRate).toBeCloseTo(2.75);
    expect(totals.averageP95).toBe(100);
    expect(totals.averageDailyRequests).toBe(200);
  });

  it('serves every dashboard endpoint from the shared Vercel handler', () => {
    expect(callApi('health').body.status).toBe('ok');
    expect(callApi('services').body.services).toHaveLength(8);
    expect(callApi('usage', { url: '/api/usage?service=search&startDate=2026-10-01&endDate=2026-10-02' }).body.records).toHaveLength(2);
    expect(callApi('summary').body.totalRequests).toBeGreaterThan(0);
    expect(callApi('insights').body.insights.length).toBeGreaterThan(0);
    expect(callApi('series').body.daily).toHaveLength(30);
  });

  it('validates Vercel API methods and date filters', () => {
    expect(callApi('summary', { method: 'POST' }).statusCode).toBe(405);
    expect(callApi('summary', { url: '/api/summary?startDate=not-a-date' }).statusCode).toBe(400);
  });
});
