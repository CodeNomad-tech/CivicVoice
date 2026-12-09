import { useEffect, useState } from 'react';
import { api, qs } from '../api.js';
import { Alert, BarList, Stat } from '../components/ui.jsx';
import { HotspotMap } from '../components/maps.jsx';
import { AnalyticsFilters, EMPTY_FILTERS } from './Reports.jsx';

function TrendChart({ data }) {
  const max = Math.max(1, ...data.map((d) => d.n));
  return (
    <div className="trend" role="img" aria-label={`Weekly reports: ${data.map((d) => `${d.label} ${d.n}`).join(', ')}`}>
      {data.map((d) => (
        <div key={d.label} className="trend-col">
          <span className="trend-val">{d.n}</span>
          <span className="trend-bar" style={{ height: `${(d.n / max) * 100}%` }} />
          <span className="trend-label">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

const hoursToText = (h) => (h == null ? '—' : h < 48 ? `${h} h` : `${(h / 24).toFixed(1)} days`);

export default function Dashboard() {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [d, setD] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => api(`/analytics/dashboard${qs(filters)}`).then(setD).catch((e) => setError(e.message)), 250);
    return () => clearTimeout(t);
  }, [filters]);

  const tc = d?.trendComparison;
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Dashboard</h1><p className="muted">{d?.scope} · aggregated figures only</p></div>
      </div>
      <AnalyticsFilters value={filters} onChange={setFilters} />
      <Alert>{error}</Alert>
      {d && (
        <>
          <div className="stats">
            <Stat label="Total reports" value={d.total} />
            <Stat label="Open" value={d.open} note="Submitted → In progress" />
            <Stat label="Avg. handling time" value={hoursToText(d.avgHandlingHours)} note={`${d.resolvedCount} resolved`} />
            <Stat label="Last 8 weeks" value={tc.recent}
              note={tc.changePct == null ? 'No earlier period to compare' : `${tc.changePct > 0 ? '▲' : tc.changePct < 0 ? '▼' : ''} ${Math.abs(tc.changePct)}% vs previous 8 weeks`} />
            <Stat label="Possible duplicates" value={d.flagged} note="Awaiting officer review" />
          </div>

          <div className="grid-2">
            <section className="card"><h2 className="card-title">By category</h2><BarList items={d.byCategory} total={d.total} /></section>
            <section className="card"><h2 className="card-title">By status</h2><BarList items={d.byStatus.map((s) => ({ label: s.label, n: s.n }))} total={d.total} /></section>
          </div>

          <section className="card">
            <h2 className="card-title">Weekly trend</h2>
            <TrendChart data={d.trend} />
          </section>

          <section className="card">
            <h2 className="card-title">Hotspots</h2>
            <p className="small muted">Orange circles mark ~1 km areas with 2 or more reports. Points are rounded to ~100 m so no exact address is shown.</p>
            <HotspotMap points={d.points} hotspots={d.hotspots} />
            <div className="grid-2 tight">
              <div>
                <h3>Top hotspot cells</h3>
                {d.hotspots.length === 0 ? <p className="muted">No clusters yet.</p> : (
                  <ol className="plain-list">{d.hotspots.slice(0, 5).map((h) => <li key={`${h.lat},${h.lng}`}><strong>{h.count}</strong> reports near {h.lat.toFixed(2)}, {h.lng.toFixed(2)} — mostly {h.topCategory}</li>)}</ol>
                )}
              </div>
              <div>
                <h3>Recurring problems by area</h3>
                {d.recurring.length === 0 ? <p className="muted">None detected.</p> : (
                  <ol className="plain-list">{d.recurring.map((r) => <li key={r.category + r.area}><strong>{r.n}×</strong> {r.category} in {r.area}</li>)}</ol>
                )}
              </div>
            </div>
          </section>

          {d.byUnit.length > 1 && <section className="card"><h2 className="card-title">By unit</h2><BarList items={d.byUnit} total={d.total} /></section>}
        </>
      )}
    </div>
  );
}
