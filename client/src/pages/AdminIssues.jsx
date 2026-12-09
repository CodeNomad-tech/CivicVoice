// "Issues" tab of the Administration page: a work queue where the admin can pick a
// case and act on it (status, notes, assignment, category, duplicates) without
// leaving the page. Uses the same API and action panels as the case page.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate, qs, STATUS_LABELS } from '../api.js';
import { Alert, StatusBadge } from '../components/ui.jsx';
import { googleMapsUrl } from '../components/maps.jsx';
import { AssignForm, CategoryForm, DuplicateFlags, StatusForm } from './ReportDetail.jsx';

// Quick filters, in the order a case normally moves through the workflow.
const QUEUES = [
  ['submitted', 'New', { status: 'submitted' }],
  ['under_review', 'Under review', { status: 'under_review' }],
  ['assigned', 'Assigned', { status: 'assigned' }],
  ['in_progress', 'In progress', { status: 'in_progress' }],
  ['resolved', 'Resolved, to close', { status: 'resolved' }],
  ['flagged', 'Possible duplicates', { flagged: '1' }],
  ['all', 'All cases', {}],
];
const queueFilter = (key) => QUEUES.find(([k]) => k === key)[2];

function CasePanel({ reference, units, categories, onChanged }) {
  const [c, setC] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(
    () => api(`/complaints/${reference}`).then((d) => { setC(d); setError(''); }).catch((e) => setError(e.message)),
    [reference],
  );
  useEffect(() => { setC(null); load(); }, [load]);
  const done = () => { load(); onChanged(); };

  if (error) return <Alert>{error}</Alert>;
  if (!c) return <div className="card"><p className="muted">Loading case…</p></div>;

  const recent = [...c.history].reverse().slice(0, 3);
  return (
    <div className="stack">
      <div className="card">
        <div className="detail-head">
          <div>
            <p className="ref big">{c.reference}</p>
            <h2 className="issue-title">{c.title}</h2>
          </div>
          <StatusBadge status={c.status} />
        </div>
        {c.status_reason && <Alert kind="info"><strong>{STATUS_LABELS[c.status]}:</strong> {c.status_reason}</Alert>}
        <p className="description clamp">{c.description}</p>
        <dl className="meta-grid">
          <div><dt>Category</dt><dd>{c.category.name}</dd></div>
          <div><dt>Unit</dt><dd>{c.unit?.name || 'Not yet routed'}</dd></div>
          <div><dt>Officer</dt><dd>{c.assigned_officer?.name || 'Unassigned'}</dd></div>
          <div>
            <dt>Location</dt>
            <dd>
              {c.area_text || (c.lat != null ? 'Pinned location' : '—')}
              {c.lat != null && <> · <a href={googleMapsUrl(c.lat, c.lng)} target="_blank" rel="noopener noreferrer">Google Maps ↗</a></>}
            </dd>
          </div>
          <div><dt>Reporter</dt><dd>{c.reporter.name}{c.reporter.contact ? ` · ${c.reporter.contact}` : ' · in-app only'}</dd></div>
          <div><dt>Submitted</dt><dd>{fmtDate(c.created_at)}</dd></div>
        </dl>
        {c.attachments.length > 0 && (
          <>
            <h3 className="small muted issue-subhead">Evidence ({c.attachments.length})</h3>
            <ul className="thumbs issue-evidence">
              {c.attachments.map((a) => (
                <li key={a.id}>
                  {a.mime.startsWith('image/')
                    ? <a href={`/api/attachments/${a.id}`} target="_blank" rel="noreferrer" title="Open full size"><img src={`/api/attachments/${a.id}`} alt={`Evidence ${a.original_name}`} loading="lazy" /></a>
                    : <video src={`/api/attachments/${a.id}`} controls preload="metadata" aria-label={`Evidence video ${a.original_name}`} />}
                </li>
              ))}
            </ul>
          </>
        )}
        <h3 className="small muted issue-subhead">Latest activity</h3>
        <ul className="issue-history">
          {recent.map((h) => (
            <li key={h.id}>
              <span className="small muted">{fmtDate(h.created_at)} · {h.actor || 'System'}{h.internal ? ' · internal' : ''}</span>
              <div className="small">{h.old_status !== h.new_status ? `→ ${STATUS_LABELS[h.new_status]}` : 'Note'}{h.note ? `: ${h.note}` : ''}</div>
            </li>
          ))}
        </ul>
        <Link to={`/reports/${c.reference}`} className="small">Open full case page (map, evidence, full history) →</Link>
      </div>
      <DuplicateFlags c={c} onDone={done} />
      <StatusForm key={`st-${c.reference}`} c={c} onDone={done} />
      {units.length > 0 && <AssignForm key={`as-${c.reference}-${c.unit?.id}-${c.assigned_officer?.id}`} c={c} units={units} onDone={done} />}
      {categories.length > 0 && <CategoryForm key={`cat-${c.reference}-${c.category.id}-${c.category_confirmed}`} c={c} categories={categories} onDone={done} />}
    </div>
  );
}

export default function AdminIssues({ units }) {
  const [queue, setQueue] = useState('submitted');
  const [search, setSearch] = useState('');
  const [unitId, setUnitId] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [counts, setCounts] = useState({});
  const [selected, setSelected] = useState(null);
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0); // bumped after any change, to refresh list and counts

  useEffect(() => { api('/meta/categories').then(setCategories); }, []);

  // Case count for each quick filter.
  useEffect(() => {
    const extra = { search: search || undefined, unit_id: unitId || undefined };
    Promise.all(QUEUES.map(([k, , f]) => api(`/complaints${qs({ ...f, ...extra })}`).then((d) => [k, d.total])))
      .then((pairs) => setCounts(Object.fromEntries(pairs)))
      .catch(() => {});
  }, [search, unitId, tick]);

  useEffect(() => {
    const t = setTimeout(() => {
      api(`/complaints${qs({ ...queueFilter(queue), search: search || undefined, unit_id: unitId || undefined, page })}`)
        .then((d) => { setData(d); setError(''); })
        .catch((e) => setError(e.message));
    }, 200);
    return () => clearTimeout(t);
  }, [queue, search, unitId, page, tick]);

  const pickQueue = (k) => { setQueue(k); setPage(1); };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="stack">
      <p className="muted small">Pick a case to review it, update its status, message the citizen, assign an officer or fix its category, all without leaving this page.</p>
      <div className="queue-chips" role="group" aria-label="Case queue">
        {QUEUES.map(([k, label]) => (
          <button key={k} type="button" className={`chip ${queue === k ? 'active' : ''}`} aria-pressed={queue === k} onClick={() => pickQueue(k)}>
            {label}{counts[k] != null && <span className="chip-count">{counts[k]}</span>}
          </button>
        ))}
      </div>
      <div className="filters">
        <input type="search" placeholder="Reference, title or area" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} aria-label="Search cases" />
        <select value={unitId} onChange={(e) => { setUnitId(e.target.value); setPage(1); }} aria-label="Unit">
          <option value="">All units</option>
          {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </div>
      <Alert>{error}</Alert>

      <div className="issues-grid">
        <div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Case</th><th>Unit</th><th>Status</th><th>Submitted</th></tr></thead>
              <tbody>
                {data?.rows.map((r) => (
                  <tr key={r.reference} className={`clickable ${selected === r.reference ? 'selected' : ''}`} onClick={() => setSelected(r.reference)}>
                    <td>
                      <button type="button" className="row-button" onClick={(e) => { e.stopPropagation(); setSelected(r.reference); }} aria-current={selected === r.reference || undefined}>
                        <span className="ref">{r.reference}</span>
                        <span className="row-title">{r.title}</span>
                      </button>
                      <span className="small muted">{r.category}{r.area_text ? ` · ${r.area_text}` : ''}</span>
                      {r.open_duplicate_flags > 0 && <span className="tag tag-warn">Possible duplicate</span>}
                      {r.attachments > 0 && <span className="tag">📎 {r.attachments}</span>}
                    </td>
                    <td className="small">{r.unit?.replace(' (pilot)', '') || '—'}</td>
                    <td><StatusBadge status={r.status} /></td>
                    <td className="small nowrap">{fmtDate(r.created_at)}</td>
                  </tr>
                ))}
                {data?.rows.length === 0 && <tr><td colSpan={4} className="muted center">No cases in this queue.</td></tr>}
                {!data && <tr><td colSpan={4} className="muted center">Loading…</td></tr>}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="pager">
              <button className="btn btn-ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>← Previous</button>
              <span>Page {page} of {pages}</span>
              <button className="btn btn-ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next →</button>
            </div>
          )}
        </div>
        <aside className="issues-panel">
          {selected
            ? <CasePanel reference={selected} units={units} categories={categories} onChanged={() => setTick((t) => t + 1)} />
            : <div className="card"><p className="muted">Select a case on the left to work on it here.</p></div>}
        </aside>
      </div>
    </div>
  );
}
