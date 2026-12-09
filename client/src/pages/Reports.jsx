import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs, STATUS_LABELS } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Alert } from '../components/ui.jsx';

export function AnalyticsFilters({ value, onChange, showStatus = true, showArea = true }) {
  const { user } = useAuth();
  const [categories, setCategories] = useState([]);
  const [units, setUnits] = useState([]);
  useEffect(() => { api('/meta/categories').then(setCategories); if (user.role !== 'officer') api('/meta/units').then(setUnits); }, [user.role]);
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value });
  return (
    <div className="filters">
      <label className="filter-label">From <input type="date" value={value.from} onChange={set('from')} /></label>
      <label className="filter-label">To <input type="date" value={value.to} onChange={set('to')} /></label>
      <select value={value.category_id} onChange={set('category_id')} aria-label="Category">
        <option value="">All categories</option>
        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      {user.role !== 'officer' && (
        <select value={value.unit_id} onChange={set('unit_id')} aria-label="Unit">
          <option value="">All units</option>
          {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      )}
      {showStatus && (
        <select value={value.status} onChange={set('status')} aria-label="Status">
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      )}
      {showArea && <input type="search" placeholder="Area" value={value.area} onChange={set('area')} aria-label="Area" />}
      <button className="btn btn-link" onClick={() => onChange(EMPTY_FILTERS)}>Reset</button>
    </div>
  );
}
export const EMPTY_FILTERS = { from: '', to: '', category_id: '', unit_id: '', status: '', area: '' };

export default function Reports() {
  const { user } = useAuth();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => api(`/analytics/report${qs(filters)}`).then((d) => setRows(d.rows)).catch((e) => setError(e.message)), 250);
    return () => clearTimeout(t);
  }, [filters]);

  const canOpen = ['officer', 'admin'].includes(user.role);
  const resolved = rows?.filter((r) => r.handling_hours != null) || [];
  const avg = resolved.length ? (resolved.reduce((s, r) => s + r.handling_hours, 0) / resolved.length).toFixed(1) : null;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Reports</h1>
          <p className="muted">De-identified case list — no reporter names or contact details. {user.role === 'officer' && `Limited to ${user.unit_name}.`}</p>
        </div>
        <div className="row">
          <a className="btn btn-secondary" href={`/api/analytics/report${qs({ ...filters, format: 'csv' })}`}>Export CSV</a>
          <button className="btn btn-ghost" onClick={() => window.print()}>Print / save as PDF</button>
        </div>
      </div>
      <AnalyticsFilters value={filters} onChange={setFilters} />
      <Alert>{error}</Alert>
      {rows && (
        <p className="summary-line">
          <strong>{rows.length}</strong> cases{avg && <> · average handling time <strong>{avg} h</strong> across {resolved.length} resolved</>}
          {rows.length === 5000 && ' · showing the first 5,000 — narrow the filters for a complete export'}
        </p>
      )}
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Reference</th><th>Submitted</th><th>Category</th><th>Unit</th><th>Area</th><th>Status</th><th className="num">Handling (h)</th></tr></thead>
          <tbody>
            {rows?.map((r) => (
              <tr key={r.reference}>
                <td>{canOpen ? <Link to={`/reports/${r.reference}`} className="ref">{r.reference}</Link> : <span className="ref">{r.reference}</span>}</td>
                <td className="nowrap">{r.submitted}</td>
                <td>{r.category}</td>
                <td className="small">{r.unit.replace(' (pilot)', '')}</td>
                <td>{r.area || '—'}</td>
                <td>{r.status}</td>
                <td className="num">{r.handling_hours ?? '—'}</td>
              </tr>
            ))}
            {rows?.length === 0 && <tr><td colSpan={7} className="muted center">No cases match these filters.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
