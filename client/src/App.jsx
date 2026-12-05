import { useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, ArrowDownUp, ArrowUpRight, Bell, CalendarDays, Check, ChevronDown, CircleHelp, Clock3, DollarSign, Download, Filter, Gauge, Menu, RefreshCw, Search, Server, ShieldAlert, SlidersHorizontal, X } from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const API = '/api';
const fmt = (n) => new Intl.NumberFormat('en-US', { notation: n >= 100000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(n ?? 0);
const money = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n ?? 0);
const fullMoney = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n ?? 0);
const dateLabel = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

async function request(url) {
  const response = await fetch(url);
  if (!response.ok) { const body = await response.json().catch(() => ({})); const error = new Error(body.error || `HTTP ${response.status} ${response.statusText} at ${new URL(url, window.location.href).pathname}`); error.status = response.status; throw error; }
  return response.json();
}

function seriesFromUsage(records) {
  const days = new Map();
  const groups = new Map();
  for (const record of records) {
    if (!days.has(record.date)) days.set(record.date, { date: record.date, requests: 0, errors: 0 });
    const day = days.get(record.date); day.requests += record.requests; day.errors += record.errors;
    if (!groups.has(record.service)) groups.set(record.service, []);
    groups.get(record.service).push(record);
  }
  const daily = [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).map((day) => ({ ...day, errorRate: day.requests ? day.errors / day.requests * 100 : 0 }));
  const services = [...groups.entries()].map(([service, rows]) => {
    const totalRequests = rows.reduce((sum, row) => sum + row.requests, 0);
    const totalErrors = rows.reduce((sum, row) => sum + row.errors, 0);
    const totalCost = rows.reduce((sum, row) => sum + (row.cost_usd >= 0 ? row.cost_usd : 0), 0);
    const latencies = rows.filter((row) => Number.isFinite(row.p95_ms));
    const averageP95 = latencies.length ? latencies.reduce((sum, row) => sum + row.p95_ms, 0) / latencies.length : null;
    const errorRate = totalRequests ? totalErrors / totalRequests * 100 : 0;
    let status = 'Healthy';
    if (errorRate >= 2 || (averageP95 ?? 0) >= 1000) status = 'Critical';
    else if (errorRate >= 1 || (averageP95 ?? 0) >= 500) status = 'Warning';
    return { service, region: rows[0]?.region ?? '—', totalRequests, totalErrors, errorRate, totalCost, averageDailyRequests: totalRequests / new Set(rows.map((row) => row.date)).size, averageP95, activeServices: 1, status };
  });
  return { daily, services };
}

function Card({ title, children, action, className = '', id }) { return <section id={id} className={`card ${className}`}><div className="card-head"><h2>{title}</h2>{action}</div>{children}</section>; }
function Status({ value }) { return <span className={`status ${value.toLowerCase()}`}><i />{value}</span>; }
function Tip({ active, payload, label, kind }) {
  if (!active || !payload?.length) return null;
  return <div className="tooltip"><b>{label?.includes?.('-') ? dateLabel(label) : label}</b>{payload.map((p) => <div key={p.dataKey} className="tip-row"><span><i style={{ background: p.color }} />{p.name}</span><strong>{kind === 'cost' ? fullMoney(p.value) : kind === 'rate' ? `${Number(p.value).toFixed(2)}%` : fmt(p.value)}</strong></div>)}</div>;
}
function EmptyChart() { return <div className="empty-chart">No records match these filters.</div>; }

export default function App() {
  const [services, setServices] = useState([]);
  const [selectedService, setSelectedService] = useState('');
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('2026-10-01');
  const [endDate, setEndDate] = useState('2026-10-30');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sort, setSort] = useState({ key: 'totalRequests', direction: 'desc' });
  const [mobileFilters, setMobileFilters] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [activeTab, setActiveTab] = useState('overview');
  const [openMenu, setOpenMenu] = useState('');

  const query = useMemo(() => {
    const p = new URLSearchParams(); if (selectedService) p.set('service', selectedService); if (startDate) p.set('startDate', startDate); if (endDate) p.set('endDate', endDate); if (search) p.set('search', search);
    return p.toString();
  }, [selectedService, startDate, endDate, search]);

  useEffect(() => { request(`${API}/services`).then((x) => setServices(x.services)).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    let live = true; setLoading(true); setError('');
    Promise.all([request(`${API}/summary?${query}`), request(`${API}/usage?${query}`), request(`${API}/series?${query}`).catch((e) => { if (e.status === 404) return null; throw e; }), request(`${API}/insights?${query}`)])
      .then(([summary, usage, apiSeries, insightData]) => { if (live) setData({ summary, usage, series: apiSeries ?? seriesFromUsage(usage.records), insights: insightData.insights }); })
      .catch((e) => { if (live) setError(e.message); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [query, refreshKey]);

  const serviceRows = useMemo(() => {
    const rows = data?.series.services ?? [];
    return [...rows].sort((a, b) => {
      const av = a[sort.key] ?? -Infinity, bv = b[sort.key] ?? -Infinity;
      return (typeof av === 'string' ? av.localeCompare(bv) : av - bv) * (sort.direction === 'asc' ? 1 : -1);
    });
  }, [data, sort]);
  const sortBy = (key) => setSort((s) => ({ key, direction: s.key === key && s.direction === 'desc' ? 'asc' : 'desc' }));
  const reset = () => { setSelectedService(''); setSearch(''); setStartDate('2026-10-01'); setEndDate('2026-10-30'); };
  const rows = data?.usage.records ?? [];
  const warningCount = data?.summary.warnings?.reduce((n, w) => n + w.count, 0) ?? 0;
  const criticalWarnings = data?.summary.warnings?.filter((warning) => warning.severity === 'critical') ?? [];
  const range = data?.summary.dateRange;

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-icon"><Activity size={20} /></span><span>northstar<strong>ops</strong></span></div>
      <div className="workspace-wrap"><button className="workspace" aria-expanded={openMenu === 'workspace'} onClick={() => setOpenMenu(openMenu === 'workspace' ? '' : 'workspace')}><div className="workspace-avatar">N</div><div><b>Northstar Cloud</b><small>Operations workspace</small></div><ChevronDown size={15} /></button>{openMenu === 'workspace' && <div className="popover workspace-popover"><b>Northstar Cloud</b><span>Current workspace</span><div className="popover-divider" /><small>Service Operations dashboard</small></div>}</div>
      <div className="nav-label">WORKSPACE</div><nav aria-label="Dashboard sections"><a href="#overview" onClick={() => setActiveTab('overview')} className={`nav-item ${activeTab === 'overview' ? 'active' : ''}`}><Activity size={17} />Overview</a><a href="#service-performance" onClick={() => setActiveTab('services')} className={`nav-item ${activeTab === 'services' ? 'active' : ''}`}><Server size={17} />Services</a><a href="#error-chart" onClick={() => setActiveTab('performance')} className={`nav-item ${activeTab === 'performance' ? 'active' : ''}`}><Gauge size={17} />Performance</a><a href="#cost-chart" onClick={() => setActiveTab('costs')} className={`nav-item ${activeTab === 'costs' ? 'active' : ''}`}><DollarSign size={17} />Infrastructure costs</a></nav>
      <div className="sidebar-bottom"><div className="help-card"><span className="help-icon"><CircleHelp size={17} /></span><b>Need a hand?</b><p>Visit our operations guide for help with your dashboard.</p><a href="#insights" onClick={() => setActiveTab('performance')}>Open the guide <ArrowUpRight size={13} /></a></div><div className="profile-wrap"><button className="profile" aria-expanded={openMenu === 'profile'} onClick={() => setOpenMenu(openMenu === 'profile' ? '' : 'profile')}><div className="profile-avatar">AK</div><div><b>Akshay Kumar</b><small>Operations lead</small></div><ChevronDown size={15} /></button>{openMenu === 'profile' && <div className="popover profile-popover"><div className="popover-person"><div className="profile-avatar">AK</div><div><b>Akshay Kumar</b><span>Operations lead</span></div></div><div className="popover-divider" /><small>Signed in to Northstar Cloud</small></div>}</div></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><div className="crumb">Workspace <span>/</span> <b>{({ overview: 'Overview', services: 'Services', performance: 'Performance', costs: 'Infrastructure costs' })[activeTab]}</b></div><div className="top-actions"><span className="live-tag"><i />{criticalWarnings.length ? 'Data quality alert' : 'Systems monitored'}</span><div className="notification-wrap"><button className="icon-button" aria-label="Notifications" aria-expanded={openMenu === 'notifications'} onClick={() => setOpenMenu(openMenu === 'notifications' ? '' : 'notifications')}><Bell size={18} />{warningCount > 0 && <i className="notification-dot" />}</button>{openMenu === 'notifications' && <div className="popover notification-popover"><div className="notification-heading"><b>Notifications</b><span>{warningCount} data issues</span></div>{data?.summary.warnings?.length ? data.summary.warnings.map((warning) => <a className="notification-row" href="#data-quality" key={warning.type} onClick={() => { setActiveTab('overview'); setOpenMenu(''); }}><span className={`notification-mark ${warning.severity}`}><AlertTriangle size={14} /></span><span><b>{warning.type === 'invalid_cost' ? 'Invalid infrastructure cost' : warning.type === 'missing_record' ? 'Missing service data' : warning.type === 'duplicate' ? 'Duplicate records' : 'Service name normalized'}</b><small>{warning.count} record{warning.count === 1 ? '' : 's'} · {warning.severity}</small></span><ArrowUpRight size={13} /></a>) : <div className="notification-empty">No data quality issues were reported.</div>}<a className="notification-footer" href="#data-quality" onClick={() => { setActiveTab('overview'); setOpenMenu(''); }}>View data quality notes <ArrowUpRight size={13} /></a></div>}</div><button className="top-avatar profile-trigger" aria-label="Open profile menu" aria-expanded={openMenu === 'profile'} onClick={() => setOpenMenu(openMenu === 'profile' ? '' : 'profile')}>AK</button>{openMenu === 'profile' && <div className="popover top-profile-popover"><b>Akshay Kumar</b><span>Operations lead</span><small>Northstar Cloud workspace</small></div>}</div></header>
      <div className="content" id="overview">
        <div className="page-heading"><div><div className="eyebrow">OPERATIONS CENTER <span /> DAILY OVERVIEW</div><h1>Service operations</h1><p className="subtitle">A clear view of usage, performance, and infrastructure health.</p></div><div className="heading-meta"><span className="updated"><Clock3 size={14} /> Updated just now</span><button className="secondary-button" onClick={() => setRefreshKey((value) => value + 1)}><RefreshCw size={15} /> Refresh</button></div></div>
        <section className="filter-panel">
          <div className="filter-title"><span className="filter-icon"><SlidersHorizontal size={16} /></span><div><b>Filters</b><small>Refine your dashboard view</small></div><button className="mobile-filter-toggle" onClick={() => setMobileFilters(!mobileFilters)}>{mobileFilters ? <X size={17} /> : <Filter size={17} />}</button></div>
          <div className={`filter-controls ${mobileFilters ? 'open' : ''}`}>
            <label className="filter-field service-filter"><span>Service</span><div className="select-wrap"><Server size={14} /><select value={selectedService} onChange={(e) => setSelectedService(e.target.value)}><option value="">All services</option>{services.map((s) => <option key={s} value={s}>{s}</option>)}</select><ChevronDown size={14} /></div></label>
            <label className="filter-field"><span>Date range</span><div className="date-control"><CalendarDays size={15} /><input aria-label="Start date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /><span>–</span><input aria-label="End date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></div></label>
            <label className="filter-field search-filter"><span>Search</span><div className="search-control"><Search size={15} /><input placeholder="Service or region" value={search} onChange={(e) => setSearch(e.target.value)} /></div></label>
            <button className="reset-button" onClick={reset}><RefreshCw size={14} /> Reset</button>
          </div>
        </section>
        {error && <div className="error-banner"><ShieldAlert size={18} /><div><b>Unable to load dashboard</b><span>{error}</span></div><button onClick={() => setRefreshKey((value) => value + 1)}>Try again</button></div>}
        {loading && !data && <div className="loading-card"><span className="spinner" />Loading service data…</div>}
        {!loading && !error && data && rows.length === 0 && <div className="empty-state"><Search size={24} /><b>No usage records found</b><span>Try adjusting the service, date range, or search filters.</span><button className="secondary-button" onClick={reset}>Reset filters</button></div>}
        {data && rows.length > 0 && <>
          <div className="section-caption"><span>KEY METRICS</span><small>{range?.start ? `${dateLabel(range.start)} – ${dateLabel(range.end)}` : 'No dates selected'}</small></div>
          <div className="kpi-grid">
            <article className="kpi-card"><div className="kpi-top"><span>Total requests</span><span className="kpi-icon blue"><Activity size={17} /></span></div><div className="kpi-value">{fmt(data.summary.totalRequests)}</div><div className="kpi-footer"><span className="tiny-trend up"><ArrowUpRight size={13} /> Live volume</span><span>avg {fmt(data.summary.averageDailyRequests)}/day</span></div><div className="sparkline blue-spark"><svg viewBox="0 0 180 25" preserveAspectRatio="none"><path d="M0 19 C15 14 18 18 28 12 S47 18 58 9 73 14 86 7 101 13 112 10 130 13 142 5 157 11 180 3" /></svg></div></article>
            <article className="kpi-card"><div className="kpi-top"><span>Error rate</span><span className="kpi-icon red"><ShieldAlert size={17} /></span></div><div className="kpi-value">{data.summary.errorRate.toFixed(2)}<em>%</em></div><div className="kpi-footer"><span className="tiny-trend neutral"><span className="dot" /> Overall rate</span><span>{fmt(data.summary.totalErrors)} errors</span></div><div className="sparkline red-spark"><svg viewBox="0 0 180 25" preserveAspectRatio="none"><path d="M0 17 C14 14 19 18 31 12 S48 19 60 10 73 16 87 6 104 12 117 8 133 15 145 5 162 12 180 4" /></svg></div></article>
            <article className="kpi-card"><div className="kpi-top"><span>Infrastructure cost</span><span className="kpi-icon amber"><DollarSign size={17} /></span></div><div className="kpi-value">{money(data.summary.totalCost)}</div><div className="kpi-footer"><span className="tiny-trend neutral"><span className="dot" /> Valid costs only</span><span>USD · 30 days</span></div><div className="sparkline amber-spark"><svg viewBox="0 0 180 25" preserveAspectRatio="none"><path d="M0 18 C14 16 20 12 32 16 S49 9 61 14 76 7 88 10 103 5 116 12 130 8 145 11 161 3 180 6" /></svg></div></article>
            <article className="kpi-card"><div className="kpi-top"><span>Average p95 latency</span><span className="kpi-icon violet"><Gauge size={17} /></span></div><div className="kpi-value">{data.summary.averageP95 === null ? '—' : Math.round(data.summary.averageP95)}<em>{data.summary.averageP95 === null ? '' : 'ms'}</em></div><div className="kpi-footer"><span className="tiny-trend neutral"><span className="dot" /> Available values only</span><span>{data.summary.activeServices} active services</span></div><div className="sparkline violet-spark"><svg viewBox="0 0 180 25" preserveAspectRatio="none"><path d="M0 14 C13 7 21 18 33 9 S50 12 63 5 77 14 90 10 105 18 118 8 134 15 147 6 164 10 180 3" /></svg></div></article>
          </div>
          <div className="charts-grid">
            <Card title="Daily request volume" action={<span className="chart-legend"><i className="blue-dot" />Requests</span>} className="chart-card large-chart"><p className="card-subtitle">Request traffic across the selected period</p>{data.series.daily.length ? <ResponsiveContainer width="100%" height={250}><AreaChart data={data.series.daily} margin={{ top: 12, right: 8, bottom: 0, left: -10 }}><defs><linearGradient id="requestsFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#4778ef" stopOpacity={0.16} /><stop offset="95%" stopColor="#4778ef" stopOpacity={0} /></linearGradient></defs><CartesianGrid vertical={false} stroke="#edf0f5" /><XAxis dataKey="date" tickFormatter={dateLabel} axisLine={false} tickLine={false} tick={{ fill: '#8791a3', fontSize: 11 }} minTickGap={28} /><YAxis tickFormatter={fmt} axisLine={false} tickLine={false} tick={{ fill: '#8791a3', fontSize: 11 }} width={52} /><Tooltip content={<Tip />} /><Area type="monotone" dataKey="requests" name="Requests" stroke="#4778ef" strokeWidth={2.5} fill="url(#requestsFill)" activeDot={{ r: 4 }} /></AreaChart></ResponsiveContainer> : <EmptyChart />}</Card>
            <Card id="error-chart" title="Error rate trend" action={<span className="chart-legend"><i className="red-dot" />Error rate</span>} className="chart-card"><p className="card-subtitle">Daily errors as a percentage of requests</p>{data.series.daily.length ? <ResponsiveContainer width="100%" height={250}><LineChart data={data.series.daily} margin={{ top: 12, right: 8, bottom: 0, left: -12 }}><CartesianGrid vertical={false} stroke="#edf0f5" /><XAxis dataKey="date" tickFormatter={dateLabel} axisLine={false} tickLine={false} tick={{ fill: '#8791a3', fontSize: 11 }} minTickGap={35} /><YAxis tickFormatter={(v) => `${v.toFixed(1)}%`} axisLine={false} tickLine={false} tick={{ fill: '#8791a3', fontSize: 11 }} width={48} /><Tooltip content={<Tip kind="rate" />} /><Line type="monotone" dataKey="errorRate" name="Error rate" stroke="#e26363" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} /></LineChart></ResponsiveContainer> : <EmptyChart />}</Card>
            <Card title="Service usage comparison" action={<span className="chart-note">Requests</span>} className="chart-card"><p className="card-subtitle">Total volume by service</p>{serviceRows.length ? <ResponsiveContainer width="100%" height={236}><BarChart data={data.series.services} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}><CartesianGrid vertical={false} stroke="#edf0f5" /><XAxis dataKey="service" axisLine={false} tickLine={false} tick={{ fill: '#768196', fontSize: 10 }} interval={0} angle={-14} textAnchor="end" height={44} /><YAxis tickFormatter={fmt} axisLine={false} tickLine={false} tick={{ fill: '#8791a3', fontSize: 10 }} width={46} /><Tooltip content={<Tip />} /><Bar dataKey="totalRequests" name="Requests" fill="#6489ef" radius={[4, 4, 0, 0]} maxBarSize={34} /></BarChart></ResponsiveContainer> : <EmptyChart />}</Card>
            <Card id="cost-chart" title="Infrastructure cost" action={<span className="chart-note">USD</span>} className="chart-card"><p className="card-subtitle">Valid infrastructure cost by service</p>{serviceRows.length ? <ResponsiveContainer width="100%" height={236}><BarChart data={data.series.services} margin={{ top: 8, right: 8, bottom: 0, left: -10 }}><CartesianGrid vertical={false} stroke="#edf0f5" /><XAxis dataKey="service" axisLine={false} tickLine={false} tick={{ fill: '#768196', fontSize: 10 }} interval={0} angle={-14} textAnchor="end" height={44} /><YAxis tickFormatter={(v) => `$${v}`} axisLine={false} tickLine={false} tick={{ fill: '#8791a3', fontSize: 10 }} width={50} /><Tooltip content={<Tip kind="cost" />} /><Bar dataKey="totalCost" name="Cost" fill="#37ad8b" radius={[4, 4, 0, 0]} maxBarSize={34} /></BarChart></ResponsiveContainer> : <EmptyChart />}</Card>
          </div>
          <div className="lower-grid">
            <Card id="service-performance" title="Service performance" action={<span className="table-meta"><span className="green-dot" />{data.summary.activeServices} services</span>} className="table-card"><p className="card-subtitle">At-a-glance health and usage across your services</p><div className="table-scroll"><table><thead><tr><th><button onClick={() => sortBy('service')}>Service <ArrowDownUp size={12} /></button></th><th>Region</th><th><button onClick={() => sortBy('totalRequests')}>Requests <ArrowDownUp size={12} /></button></th><th><button onClick={() => sortBy('totalErrors')}>Errors <ArrowDownUp size={12} /></button></th><th><button onClick={() => sortBy('errorRate')}>Error rate <ArrowDownUp size={12} /></button></th><th><button onClick={() => sortBy('averageP95')}>Avg p95 <ArrowDownUp size={12} /></button></th><th><button onClick={() => sortBy('totalCost')}>Cost <ArrowDownUp size={12} /></button></th><th>Status</th></tr></thead><tbody>{serviceRows.map((r) => <tr key={r.service}><td><span className="service-monogram">{r.service.slice(0, 2)}</span><b>{r.service}</b></td><td className="muted-cell">{r.region}</td><td>{fmt(r.totalRequests)}</td><td>{fmt(r.totalErrors)}</td><td><span className={r.errorRate >= 2 ? 'bad-number' : ''}>{r.errorRate.toFixed(2)}%</span></td><td>{r.averageP95 === null ? '—' : `${Math.round(r.averageP95)} ms`}</td><td>{fullMoney(r.totalCost)}</td><td><Status value={r.status} /></td></tr>)}</tbody></table></div></Card>
            <Card title="Operational insights" action={<span className="insight-count">{data.insights.length} detected</span>} className="insights-card" ><p className="card-subtitle">Signals that may need your attention</p><div className="insight-list" id="insights">{data.insights.length ? data.insights.map((item, i) => <article className={`insight-item ${item.severity}`} key={`${item.title}-${item.service}-${i}`}><div className={`insight-mark ${item.severity}`}>{item.severity === 'critical' ? <AlertTriangle size={15} /> : <Activity size={15} />}</div><div className="insight-copy"><div className="insight-title-row"><b>{item.title}</b><span className={`severity-tag ${item.severity}`}>{item.severity}</span></div><span className="insight-service">{item.service} <strong>{item.metric}</strong></span><p>{item.description}</p><div className="suggestion"><Check size={13} />{item.action}</div></div></article>) : <div className="insights-empty"><Check size={18} />No operational issues detected in this selection.</div>}</div></Card>
          </div>
          {!!data.summary.warnings?.length && <section className="data-quality" id="data-quality"><div className="quality-heading"><span><AlertTriangle size={17} /></span><div><b>Data quality notes</b><small>{warningCount} record-level issue{warningCount === 1 ? '' : 's'} found in the source dataset</small></div></div><div className="quality-list">{data.summary.warnings.map((w) => <div className="quality-item" key={w.type}><span className={`quality-icon ${w.severity}`}><AlertTriangle size={14} /></span><span>{w.message}</span><b>{w.count}</b></div>)}</div></section>}
        </>}
        <footer className="footer"><span>© 2026 Northstar Ops</span><span><span className="footer-live" />Data refreshes on page load</span><span>Service Operations <b>v1.0</b></span></footer>
      </div>
    </main>
  </div>;
}
