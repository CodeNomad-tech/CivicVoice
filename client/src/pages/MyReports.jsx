import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, fmtDay, qs } from '../api.js';
import { Alert, Empty, StatusBadge } from '../components/ui.jsx';

export default function MyReports() {
  const location = useLocation();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const justCreated = location.state?.created;

  useEffect(() => {
    const t = setTimeout(() => {
      api(`/complaints${qs({ search })}`).then(setData).catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  return (
    <div className="page">
      <div className="page-head">
        <h1>My reports</h1>
        <Link to="/report/new" className="btn btn-primary">+ Report a problem</Link>
      </div>
      {justCreated && (
        <Alert kind="success">
          Report submitted. Your reference number is <strong className="ref">{justCreated}</strong>. Keep it to follow up.
        </Alert>
      )}
      <Alert>{error}</Alert>
      <input className="search" type="search" placeholder="Search by reference, title or area" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search your reports" />
      {data && data.rows.length === 0 && !search && (
        <Empty title="No reports yet">
          <p>When you report a problem it will appear here with its current status.</p>
          <Link to="/report/new" className="btn btn-primary">Report a problem</Link>
        </Empty>
      )}
      {data && data.rows.length === 0 && search && <p className="muted">No reports match “{search}”.</p>}
      <ul className="report-list">
        {data?.rows.map((r) => (
          <li key={r.reference}>
            <Link to={`/reports/${r.reference}`} className="report-row">
              <div>
                <div className="report-title">{r.title}</div>
                <div className="report-meta"><span className="ref">{r.reference}</span> · {r.category} · {r.area_text || 'Pinned location'} · {fmtDay(r.created_at)}</div>
              </div>
              <StatusBadge status={r.status} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
