import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, fmtDate, STATUS_LABELS } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Alert, Field, StatusBadge } from '../components/ui.jsx';
import { PointMap } from '../components/maps.jsx';

const PROGRESS = ['submitted', 'under_review', 'assigned', 'in_progress', 'resolved', 'closed'];

function Progress({ status }) {
  if (['rejected', 'duplicate'].includes(status)) return null;
  const idx = PROGRESS.indexOf(status);
  return (
    <ol className="progress" aria-label="Report progress">
      {PROGRESS.map((s, i) => (
        <li key={s} className={i < idx ? 'done' : i === idx ? 'current' : ''} aria-current={i === idx ? 'step' : undefined}>
          <span className="dot" />{STATUS_LABELS[s]}
        </li>
      ))}
    </ol>
  );
}

export function StatusForm({ c, onDone }) {
  const [status, setStatus] = useState('');
  const [note, setNote] = useState('');
  const [internal, setInternal] = useState(false);
  const [reason, setReason] = useState('');
  const [dupOf, setDupOf] = useState('');
  const [msg, setMsg] = useState({});
  const needsReason = ['rejected', 'duplicate'].includes(status);

  const submit = async (e) => {
    e.preventDefault();
    setMsg({});
    try {
      await api(`/complaints/${c.reference}/updates`, { method: 'POST', body: { status: status || undefined, note, internal, reason, duplicate_of: dupOf } });
      setStatus(''); setNote(''); setReason(''); setDupOf(''); setInternal(false);
      setMsg({ ok: status ? 'Status updated and the citizen has been notified.' : 'Note added.' });
      onDone();
    } catch (err) { setMsg({ error: err.message }); }
  };

  return (
    <form className="card" onSubmit={submit}>
      <h2 className="card-title">Update case</h2>
      <Alert>{msg.error}</Alert>
      <Alert kind="success">{msg.ok}</Alert>
      <Field label="New status" htmlFor="status" optional hint={c.allowed_next.length ? 'Leave as is to add a progress note only.' : 'This case is final. An administrator can reopen it.'}>
        <select id="status" value={status} onChange={(e) => setStatus(e.target.value)} disabled={!c.allowed_next.length}>
          <option value="">Keep “{STATUS_LABELS[c.status]}”</option>
          {c.allowed_next.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
        </select>
      </Field>
      {needsReason && (
        <Field label="Reason shown to the citizen" htmlFor="reason">
          <input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} required />
        </Field>
      )}
      {status === 'duplicate' && (
        <Field label="Reference of the original report" htmlFor="dup">
          <input id="dup" value={dupOf} onChange={(e) => setDupOf(e.target.value.toUpperCase())} placeholder="CV-20261201-ABC123" required />
        </Field>
      )}
      <Field label="Note" htmlFor="note" optional hint="Describe action taken. Notes are visible to the citizen unless marked internal.">
        <textarea id="note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />
      </Field>
      <label className="inline-check"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} disabled={!!status} /> Internal note (staff only)</label>
      <button className="btn btn-primary" disabled={!status && !note.trim()}>Save update</button>
    </form>
  );
}

export function CategoryForm({ c, categories, onDone }) {
  const [cat, setCat] = useState(String(c.category.id));
  const [reroute, setReroute] = useState(true);
  const [msg, setMsg] = useState({});
  const save = async () => {
    setMsg({});
    try { await api(`/complaints/${c.reference}/category`, { method: 'PATCH', body: { category_id: Number(cat), reroute } }); setMsg({ ok: 'Category saved.' }); onDone(); }
    catch (err) { setMsg({ error: err.message }); }
  };
  return (
    <div className="card">
      <h2 className="card-title">Category</h2>
      <Alert>{msg.error}</Alert><Alert kind="success">{msg.ok}</Alert>
      <p className="small">
        Chosen by citizen: <strong>{c.category.name}</strong>
        {c.suggested_category && <> · System suggestion: <strong>{c.suggested_category.name}</strong></>}
        {' '}· {c.category_confirmed ? <span className="tag tag-ok">Confirmed</span> : <span className="tag">Not yet confirmed</span>}
      </p>
      <div className="row">
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
          {categories.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <button className="btn btn-secondary" onClick={save}>{String(c.category.id) === cat ? 'Confirm' : 'Change'}</button>
      </div>
      <label className="inline-check"><input type="checkbox" checked={reroute} onChange={(e) => setReroute(e.target.checked)} /> Route to the category’s default unit</label>
    </div>
  );
}

export function AssignForm({ c, units, onDone }) {
  const [unit, setUnit] = useState(String(c.unit?.id || ''));
  const [officer, setOfficer] = useState(String(c.assigned_officer?.id || ''));
  const [msg, setMsg] = useState({});
  const unitChanged = unit !== String(c.unit?.id || '');
  const save = async () => {
    setMsg({});
    try {
      await api(`/complaints/${c.reference}/assignment`, { method: 'PATCH', body: unitChanged ? { unit_id: Number(unit) } : { officer_id: officer ? Number(officer) : null } });
      setMsg({ ok: unitChanged ? 'Case transferred.' : 'Assignment saved.' }); onDone();
    } catch (err) { setMsg({ error: err.message }); }
  };
  return (
    <div className="card">
      <h2 className="card-title">Assignment</h2>
      <Alert>{msg.error}</Alert><Alert kind="success">{msg.ok}</Alert>
      <Field label="Unit" htmlFor="unit">
        <select id="unit" value={unit} onChange={(e) => setUnit(e.target.value)}>
          {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </Field>
      {!unitChanged && (
        <Field label="Officer" htmlFor="officer">
          <select id="officer" value={officer} onChange={(e) => setOfficer(e.target.value)}>
            <option value="">Unassigned</option>
            {c.officers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </Field>
      )}
      {unitChanged && <p className="hint">Transferring moves the case to another unit’s queue. Your unit will no longer see it.</p>}
      <button className="btn btn-secondary" onClick={save}>{unitChanged ? 'Transfer case' : 'Save assignment'}</button>
    </div>
  );
}

export function DuplicateFlags({ c, onDone }) {
  if (!c.duplicate_flags.length) return null;
  const dismiss = async (id) => { await api(`/complaints/${c.reference}/duplicate-flags/${id}`, { method: 'POST', body: { action: 'dismiss' } }); onDone(); };
  return (
    <div className="card card-warn">
      <h2 className="card-title">Possible duplicates</h2>
      <p className="small muted">Flagged automatically: same category, within 500 m and 7 days. Nothing is merged unless you mark this case as a duplicate.</p>
      <ul className="dup-list">
        {c.duplicate_flags.map((d) => (
          <li key={d.id} className={d.reviewed ? 'reviewed' : ''}>
            <div>
              <Link to={`/reports/${d.reference}`} className="ref">{d.reference}</Link> — {d.title}
              <div className="small muted">{d.distance_m != null ? `${d.distance_m} m away` : 'Same area name'} · {fmtDate(d.created_at)} · <StatusBadge status={d.status} /></div>
            </div>
            {!d.reviewed ? <button className="btn btn-link" onClick={() => dismiss(d.id)}>Not a duplicate</button> : <span className="small muted">Dismissed</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ReportDetail() {
  const { ref } = useParams();
  const { user } = useAuth();
  const isStaff = ['officer', 'admin'].includes(user.role);
  const [c, setC] = useState(null);
  const [error, setError] = useState('');
  const [categories, setCategories] = useState([]);
  const [units, setUnits] = useState([]);

  const load = useCallback(() => api(`/complaints/${ref}`).then(setC).catch((e) => setError(e.message)), [ref]);
  useEffect(() => { setC(null); setError(''); load(); }, [load]);
  useEffect(() => {
    if (isStaff) { api('/meta/categories').then(setCategories); api('/meta/units').then(setUnits); }
  }, [isStaff]);

  if (error) return <div className="page narrow"><Alert>{error}</Alert><Link to={isStaff ? '/cases' : '/my-reports'}>← Back</Link></div>;
  if (!c) return <div className="page"><p className="muted">Loading…</p></div>;

  return (
    <div className={`page ${isStaff ? 'detail-grid' : 'narrow'}`}>
      <div className="stack">
        <Link to={isStaff ? '/cases' : '/my-reports'} className="back">← {isStaff ? 'All cases' : 'My reports'}</Link>
        <div className="card">
          <div className="detail-head">
            <div>
              <p className="ref big">{c.reference}</p>
              <h1>{c.title}</h1>
            </div>
            <StatusBadge status={c.status} />
          </div>
          <Progress status={c.status} />
          {c.status_reason && <Alert kind="info"><strong>{STATUS_LABELS[c.status]}:</strong> {c.status_reason}{c.duplicate_of && <> (original report: <Link to={`/reports/${c.duplicate_of}`}>{c.duplicate_of}</Link>)</>}</Alert>}
          <p className="description">{c.description}</p>
          <dl className="meta-grid">
            <div><dt>Category</dt><dd>{c.category.name}</dd></div>
            <div><dt>Handled by</dt><dd>{c.unit?.name || 'Not yet routed'}</dd></div>
            <div><dt>Submitted</dt><dd>{fmtDate(c.created_at)}</dd></div>
            <div><dt>Incident time</dt><dd>{c.incident_at ? fmtDate(c.incident_at) : 'Not given'}</dd></div>
            <div><dt>Location</dt><dd>{c.area_text || (c.lat != null ? 'Pinned location' : '—')}{c.lat != null && <span className="muted"> ({c.location_source === 'gps' ? 'GPS' : 'map pin'})</span>}</dd></div>
            {isStaff && <div><dt>Reporter</dt><dd>{c.reporter.name}{c.reporter.contact ? ` · ${c.reporter.contact}` : ' · in-app only'}</dd></div>}
            {isStaff && <div><dt>Officer</dt><dd>{c.assigned_officer?.name || 'Unassigned'}</dd></div>}
          </dl>
          {c.lat != null && <PointMap lat={c.lat} lng={c.lng} />}
        </div>

        {c.attachments.length > 0 && (
          <div className="card">
            <h2 className="card-title">Evidence</h2>
            <ul className="thumbs large">
              {c.attachments.map((a) => (
                <li key={a.id}>
                  {a.mime.startsWith('image/')
                    ? <a href={`/api/attachments/${a.id}`} target="_blank" rel="noreferrer"><img src={`/api/attachments/${a.id}`} alt={`Evidence ${a.original_name}`} loading="lazy" /></a>
                    : <video src={`/api/attachments/${a.id}`} controls preload="metadata" />}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="card">
          <h2 className="card-title">History</h2>
          <ol className="timeline">
            {[...c.history].reverse().map((h) => (
              <li key={h.id} className={h.internal ? 'internal' : ''}>
                <div className="timeline-head">
                  {h.old_status !== h.new_status ? <StatusBadge status={h.new_status} /> : <span className="tag">{h.internal ? 'Internal note' : 'Update'}</span>}
                  <span className="small muted">{fmtDate(h.created_at)} · {h.actor || 'System'}</span>
                </div>
                {h.note && <p>{h.note}</p>}
              </li>
            ))}
          </ol>
        </div>
      </div>

      {isStaff && (
        <aside className="stack">
          <DuplicateFlags c={c} onDone={load} />
          <StatusForm c={c} onDone={load} />
          {categories.length > 0 && <CategoryForm key={`cat-${c.category.id}-${c.category_confirmed}`} c={c} categories={categories} onDone={load} />}
          {units.length > 0 && <AssignForm key={`as-${c.unit?.id}-${c.assigned_officer?.id}`} c={c} units={units} onDone={load} />}
        </aside>
      )}
    </div>
  );
}
