import { useCallback, useEffect, useState } from 'react';
import { api, fmtDate, qs } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Alert, Field } from '../components/ui.jsx';
import AdminIssues from './AdminIssues.jsx';

const ROLES = { citizen: 'Citizen', officer: 'Officer', admin: 'Administrator', analyst: 'Analyst' };

function Users({ units }) {
  const { user: me } = useAuth();
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [msg, setMsg] = useState({});
  const [form, setForm] = useState({ name: '', email: '', role: 'officer', unit_id: '', password: '' });
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(() => api(`/admin/users${qs({ search, role })}`).then(setRows).catch((e) => setMsg({ error: e.message })), [search, role]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);

  const update = async (u, patch) => {
    setMsg({});
    try { await api(`/admin/users/${u.id}`, { method: 'PATCH', body: patch }); setMsg({ ok: `Updated ${u.name}.` }); load(); }
    catch (e) { setMsg({ error: e.message }); }
  };
  const create = async (e) => {
    e.preventDefault(); setMsg({});
    try {
      await api('/admin/users', { method: 'POST', body: { ...form, unit_id: form.unit_id ? Number(form.unit_id) : null } });
      setMsg({ ok: `Created ${form.email}. Share the temporary password securely and ask them to change it.` });
      setForm({ name: '', email: '', role: 'officer', unit_id: '', password: '' }); setShowForm(false); load();
    } catch (err) { setMsg({ error: err.message }); }
  };

  return (
    <div className="stack">
      <Alert>{msg.error}</Alert><Alert kind="success">{msg.ok}</Alert>
      <div className="filters">
        <input type="search" placeholder="Name or email" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search users" />
        <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role"><option value="">All roles</option>{Object.entries(ROLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <button className="btn btn-primary" onClick={() => setShowForm(!showForm)}>{showForm ? 'Cancel' : '+ Staff account'}</button>
      </div>
      {showForm && (
        <form className="card form-grid" onSubmit={create}>
          <Field label="Name" htmlFor="n"><input id="n" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
          <Field label="Email" htmlFor="e"><input id="e" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></Field>
          <Field label="Role" htmlFor="r">
            <select id="r" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>{['officer', 'analyst', 'admin'].map((k) => <option key={k} value={k}>{ROLES[k]}</option>)}</select>
          </Field>
          {form.role === 'officer' && (
            <Field label="Unit" htmlFor="u">
              <select id="u" value={form.unit_id} onChange={(e) => setForm({ ...form, unit_id: e.target.value })} required><option value="">Choose…</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
            </Field>
          )}
          <Field label="Temporary password" htmlFor="p" hint="10+ characters with a letter and a number."><input id="p" type="text" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required autoComplete="off" /></Field>
          <div><button className="btn btn-primary">Create account</button></div>
        </form>
      )}
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Unit</th><th>Status</th><th>Joined</th><th /></tr></thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id} className={u.status === 'disabled' ? 'dim' : ''}>
                <td>{u.name}{u.id === me.id && <span className="tag">You</span>}</td>
                <td className="small">{u.email}</td>
                <td>
                  <select value={u.role} disabled={u.id === me.id} onChange={(e) => update(u, { role: e.target.value, ...(e.target.value === 'officer' && !u.unit_id ? { unit_id: units[0]?.id } : {}) })} aria-label={`Role for ${u.name}`}>
                    {Object.entries(ROLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </td>
                <td>
                  {u.role === 'officer' ? (
                    <select value={u.unit_id || ''} onChange={(e) => update(u, { unit_id: Number(e.target.value) })} aria-label={`Unit for ${u.name}`}>
                      {units.map((x) => <option key={x.id} value={x.id}>{x.name.replace(' (pilot)', '')}</option>)}
                    </select>
                  ) : <span className="muted">—</span>}
                </td>
                <td>{u.status === 'active' ? <span className="tag tag-ok">Active</span> : <span className="tag tag-bad">Disabled</span>}{u.locked ? <span className="tag tag-warn">Locked</span> : null}</td>
                <td className="small nowrap">{fmtDate(u.created_at)}</td>
                <td className="nowrap">
                  {u.locked ? <button className="btn btn-link" onClick={() => update(u, { unlock: true })}>Unlock</button> : null}
                  {u.id !== me.id && <button className="btn btn-link" onClick={() => update(u, { status: u.status === 'active' ? 'disabled' : 'active' })}>{u.status === 'active' ? 'Disable' : 'Enable'}</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Units({ onChange }) {
  const [rows, setRows] = useState([]);
  const [msg, setMsg] = useState({});
  const [draft, setDraft] = useState({ name: '', description: '' });
  const load = () => api('/admin/units').then(setRows);
  useEffect(() => { load(); }, []);
  const save = async (u) => {
    setMsg({});
    try { await api(`/admin/units/${u.id}`, { method: 'PUT', body: { name: u.name, description: u.description, active: !!u.active } }); setMsg({ ok: 'Saved.' }); load(); onChange(); }
    catch (e) { setMsg({ error: e.message }); }
  };
  const add = async (e) => {
    e.preventDefault(); setMsg({});
    try { await api('/admin/units', { method: 'POST', body: draft }); setDraft({ name: '', description: '' }); load(); onChange(); }
    catch (err) { setMsg({ error: err.message }); }
  };
  const edit = (id, k, v) => setRows(rows.map((r) => (r.id === id ? { ...r, [k]: v } : r)));
  return (
    <div className="stack">
      <Alert>{msg.error}</Alert><Alert kind="success">{msg.ok}</Alert>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Name</th><th>Description</th><th>Officers</th><th>Active</th><th /></tr></thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id}>
                <td><input value={u.name} onChange={(e) => edit(u.id, 'name', e.target.value)} aria-label="Unit name" /></td>
                <td><input value={u.description} onChange={(e) => edit(u.id, 'description', e.target.value)} aria-label="Description" /></td>
                <td className="num">{u.officers}</td>
                <td><input type="checkbox" checked={!!u.active} onChange={(e) => edit(u.id, 'active', e.target.checked)} aria-label="Active" /></td>
                <td><button className="btn btn-link" onClick={() => save(u)}>Save</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form className="card row" onSubmit={add}>
        <input placeholder="New unit name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required aria-label="New unit name" />
        <input placeholder="Description" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} aria-label="New unit description" />
        <button className="btn btn-primary">Add unit</button>
      </form>
    </div>
  );
}

function Categories({ units }) {
  const [rows, setRows] = useState([]);
  const [msg, setMsg] = useState({});
  const [draft, setDraft] = useState({ name: '', keywords: '', default_unit_id: '' });
  const load = () => api('/admin/categories').then(setRows);
  useEffect(() => { load(); }, []);
  const body = (c) => ({ name: c.name, keywords: c.keywords, default_unit_id: c.default_unit_id ? Number(c.default_unit_id) : null, active: !!c.active });
  const save = async (c) => {
    setMsg({});
    try { await api(`/admin/categories/${c.id}`, { method: 'PUT', body: body(c) }); setMsg({ ok: `Saved “${c.name}”.` }); load(); }
    catch (e) { setMsg({ error: e.message }); }
  };
  const add = async (e) => {
    e.preventDefault(); setMsg({});
    try { await api('/admin/categories', { method: 'POST', body: body({ ...draft, active: true }) }); setDraft({ name: '', keywords: '', default_unit_id: '' }); load(); }
    catch (err) { setMsg({ error: err.message }); }
  };
  const edit = (id, k, v) => setRows(rows.map((r) => (r.id === id ? { ...r, [k]: v } : r)));
  return (
    <div className="stack">
      <p className="muted small">Keywords drive the automatic category suggestion. Separate them with commas; multi-word phrases are allowed.</p>
      <Alert>{msg.error}</Alert><Alert kind="success">{msg.ok}</Alert>
      {rows.map((c) => (
        <div key={c.id} className="card form-grid">
          <Field label="Name" htmlFor={`cn${c.id}`}><input id={`cn${c.id}`} value={c.name} onChange={(e) => edit(c.id, 'name', e.target.value)} /></Field>
          <Field label="Default unit" htmlFor={`cu${c.id}`}>
            <select id={`cu${c.id}`} value={c.default_unit_id || ''} onChange={(e) => edit(c.id, 'default_unit_id', e.target.value)}>
              <option value="">None</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
          <Field label="Keywords" htmlFor={`ck${c.id}`}><textarea id={`ck${c.id}`} rows={2} value={c.keywords} onChange={(e) => edit(c.id, 'keywords', e.target.value)} /></Field>
          <div className="row">
            <label className="inline-check"><input type="checkbox" checked={!!c.active} onChange={(e) => edit(c.id, 'active', e.target.checked)} /> Active</label>
            <button className="btn btn-secondary" onClick={() => save(c)}>Save</button>
          </div>
        </div>
      ))}
      <form className="card form-grid" onSubmit={add}>
        <Field label="New category" htmlFor="nc"><input id="nc" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required /></Field>
        <Field label="Default unit" htmlFor="nu">
          <select id="nu" value={draft.default_unit_id} onChange={(e) => setDraft({ ...draft, default_unit_id: e.target.value })}>
            <option value="">None</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Field>
        <Field label="Keywords" htmlFor="nk"><textarea id="nk" rows={2} value={draft.keywords} onChange={(e) => setDraft({ ...draft, keywords: e.target.value })} /></Field>
        <div><button className="btn btn-primary">Add category</button></div>
      </form>
    </div>
  );
}

function AuditLog() {
  const [rows, setRows] = useState([]);
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => api(`/admin/audit${qs({ action, page })}`).then((d) => setRows(d.rows)), 200); return () => clearTimeout(t); }, [action, page]);
  return (
    <div className="stack">
      <div className="filters">
        <input type="search" placeholder="Filter by action, e.g. complaint.status" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} aria-label="Filter actions" />
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Record</th><th>Details</th><th>IP</th></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td className="small nowrap">{fmtDate(a.created_at)}</td>
                <td>{a.actor || 'System'}{a.actor_role && <span className="muted small"> ({a.actor_role})</span>}</td>
                <td><code>{a.action}</code></td>
                <td className="small">{a.entity}{a.entity_id ? ` ${a.entity_id}` : ''}</td>
                <td className="small details-cell">{a.details && a.details !== '{}' ? a.details : ''}</td>
                <td className="small muted">{a.ip}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="pager">
        <button className="btn btn-ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>← Newer</button>
        <span>Page {page}</span>
        <button className="btn btn-ghost" disabled={rows.length < 50} onClick={() => setPage(page + 1)}>Older →</button>
      </div>
    </div>
  );
}

const TABS = [['users', 'Users'], ['units', 'Units'], ['categories', 'Categories'], ['audit', 'Audit log'], ['issues', 'Issues']];

export default function Admin() {
  const [tab, setTab] = useState('users');
  const [units, setUnits] = useState([]);
  const loadUnits = () => api('/meta/units').then(setUnits);
  useEffect(() => { loadUnits(); }, []);
  return (
    <div className="page">
      <h1>Administration</h1>
      <div className="tabs" role="tablist">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'users' && <Users units={units} />}
      {tab === 'units' && <Units onChange={loadUnits} />}
      {tab === 'categories' && <Categories units={units} />}
      {tab === 'audit' && <AuditLog />}
      {tab === 'issues' && <AdminIssues units={units} />}
    </div>
  );
}
