import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, fmtDate, qs, STATUS_LABELS } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Alert, StatusBadge } from '../components/ui.jsx';

export default function Cases() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [categories, setCategories] = useState([]);
  const [units, setUnits] = useState([]);
  const filters = {
    status: params.get('status') || '', category_id: params.get('category_id') || '', unit_id: params.get('unit_id') || '',
    search: params.get('search') || '', flagged: params.get('flagged') || '', page: params.get('page') || '1',
  };
  const setFilter = (k, v) => { const next = { ...filters, [k]: v, page: k === 'page' ? v : '1' }; setParams(Object.fromEntries(Object.entries(next).filter(([, x]) => x))); };

  useEffect(() => { api('/meta/categories').then(setCategories); if (user.role === 'admin') api('/meta/units').then(setUnits); }, [user.role]);
  useEffect(() => {
    const t = setTimeout(() => api(`/complaints${qs(filters)}`).then(setData).catch((e) => setError(e.message)), 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Cases</h1>
          <p className="muted">{user.role === 'officer' ? user.unit_name : 'All units'}{data ? ` · ${data.total} matching` : ''}</p>
        </div>
      </div>
      <Alert>{error}</Alert>
      <div className="filters">
        <input type="search" placeholder="Reference, title or area" value={filters.search} onChange={(e) => setFilter('search', e.target.value)} aria-label="Search cases" />
        <select value={filters.status} onChange={(e) => setFilter('status', e.target.value)} aria-label="Status">
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select value={filters.category_id} onChange={(e) => setFilter('category_id', e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {user.role === 'admin' && (
          <select value={filters.unit_id} onChange={(e) => setFilter('unit_id', e.target.value)} aria-label="Unit">
            <option value="">All units</option>
            {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
        <label className="inline-check"><input type="checkbox" checked={filters.flagged === '1'} onChange={(e) => setFilter('flagged', e.target.checked ? '1' : '')} /> Possible duplicates only</label>
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Reference</th><th>Title</th><th>Category</th>{user.role === 'admin' && <th>Unit</th>}<th>Area</th><th>Status</th><th>Submitted</th></tr></thead>
          <tbody>
            {data?.rows.map((r) => (
              <tr key={r.reference}>
                <td><Link to={`/reports/${r.reference}`} className="ref">{r.reference}</Link></td>
                <td>
                  <Link to={`/reports/${r.reference}`}>{r.title}</Link>
                  {r.open_duplicate_flags > 0 && <span className="tag tag-warn" title="Possible duplicate">Possible duplicate</span>}
                  {r.attachments > 0 && <span className="tag" title="Has evidence">📎 {r.attachments}</span>}
                </td>
                <td>{r.category}</td>
                {user.role === 'admin' && <td className="small">{r.unit?.replace(' (pilot)', '')}</td>}
                <td>{r.area_text || '—'}</td>
                <td><StatusBadge status={r.status} /></td>
                <td className="small nowrap">{fmtDate(r.created_at)}</td>
              </tr>
            ))}
            {data?.rows.length === 0 && <tr><td colSpan={7} className="muted center">No cases match these filters.</td></tr>}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="pager">
          <button className="btn btn-ghost" disabled={filters.page === '1'} onClick={() => setFilter('page', String(Number(filters.page) - 1))}>← Previous</button>
          <span>Page {filters.page} of {pages}</span>
          <button className="btn btn-ghost" disabled={Number(filters.page) >= pages} onClick={() => setFilter('page', String(Number(filters.page) + 1))}>Next →</button>
        </div>
      )}
    </div>
  );
}
