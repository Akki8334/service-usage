# Service Operations Dashboard

A full stack React and Express dashboard for the supplied 30-day service usage export. The JSON file in `server/data/service-usage.json` is the sole application data source; the source values are copied without edits.

## Run locally

Requires Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Open the local URL printed by the command (normally `http://127.0.0.1:3001`). The Express process serves both the Vite development middleware and REST API on one local origin. If port 3001 is occupied, it automatically tries the next available local port.

Use `npm run preview` to build and serve the production client and REST API together on the printed local URL.

```bash
npm test
npm run build
```

## Architecture

- `server/index.js` exposes the REST API and validates date and service query parameters.
- `server/api-handler.js` shares the REST responses between Express and Vercel Functions.
- `api/` contains Vercel function entry points for every `/api/*` endpoint; `vercel.json` bundles the source dataset with those functions.
- `server/utils/usage.js` owns normalization, deterministic cleaning, filtering, aggregation, status thresholds, chart series, and insight calculations.
- `server/data/service-usage.json` is the original dataset copied into the backend data directory.
- `client/src/App.jsx` provides the responsive dashboard and fetches all displayed figures from the API.
- `tests/usage.test.js` tests cleaning and aggregation rules with Vitest.

## Vercel deployment

The repository includes explicit serverless function entry points under `api/`, so the dashboard API deploys alongside the Vite frontend. The functions load the unchanged JSON dataset from `server/data/service-usage.json`, which is included through `vercel.json`.

## API

- `GET /api/health` — service health and current timestamp.
- `GET /api/services` — normalized service names.
- `GET /api/usage` — cleaned records plus data-quality warnings.
- `GET /api/summary` — aggregate KPIs and selected range.
- `GET /api/insights` — detected operational insights and warnings.
- `GET /api/series` — daily chart points and per-service aggregates.

All data endpoints support `service`, `startDate`, `endDate`, and `search` (service or region). Dates must use `YYYY-MM-DD`; reversed ranges and unknown services return HTTP 400.

## Cleaning and calculation decisions

- Service names are trimmed and lowercased before processing, so `Payments-API` maps to `payments-api`.
- A record is keyed by date plus normalized service. When duplicate keys occur, the first source occurrence is retained and later occurrences are discarded. This preserves source order and makes the result deterministic. Duplicate warning counts are discarded rows, including a normalized-name collision.
- Null `p95_ms` values remain null and are omitted from latency averages.
- Negative infrastructure cost values are retained in cleaned usage records for traceability, excluded from every cost total, and surfaced as critical data-quality warnings.
- The expected service set and date span are used to detect missing date/service pairs. Missing records are reported and never synthesized.
- Each service is classified using its selected-period aggregate: Critical at error rate ≥2% or average p95 ≥1,000 ms; Warning at error rate ≥1% or average p95 ≥500 ms; otherwise Healthy. These are dashboard triage thresholds, not an SLO.
- Deterioration compares equal first/last halves of the selected date range and requires at least three observations in each window. It flags a latency increase over 30%, or an error-rate increase over 50% and at least 0.3 percentage points.
- Average daily requests divide requests by distinct dates that have records in the filtered result.

The supplied file has 241 rows. Cleaning leaves 239 unique date/service records: it removes the repeated payments-api row on 2026-10-12 and the Payments-API row on 2026-10-19 after normalization collides with that day's payments-api row. The latter collision leaves the expected web-gateway record missing on 2026-10-19. The assignment notes web-gateway as missing on 2026-10-25, but the supplied JSON contains that row on October 25 and instead has the October 19 gap; the dashboard reports what the JSON actually contains. It also contains one negative search cost on 2026-10-09 and null latency observations; the original file remains unchanged.

## Limitations

The dataset is a static export, so “Updated just now” means the dashboard fetched the local file during this page load; it is not a live telemetry connection. Insight thresholds are transparent heuristics intended for triage and should be aligned with production SLOs before operational use. Search filters service and region names rather than individual records.
