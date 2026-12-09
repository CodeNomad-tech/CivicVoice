import { STATUS_LABELS } from '../api.js';

export function StatusBadge({ status }) {
  return <span className={`badge badge-${status}`}>{STATUS_LABELS[status] || status}</span>;
}

export function Alert({ kind = 'error', children }) {
  if (!children) return null;
  return <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}

export function Field({ label, hint, error, htmlFor, children, optional }) {
  return (
    <div className={`field ${error ? 'has-error' : ''}`}>
      <label htmlFor={htmlFor}>{label}{optional && <span className="optional"> (optional)</span>}</label>
      {children}
      {hint && !error && <p className="hint">{hint}</p>}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}

export function BarList({ items, total }) {
  const max = Math.max(1, ...items.map((i) => i.n));
  if (!items.length) return <p className="muted">No data for these filters.</p>;
  return (
    <ul className="barlist">
      {items.map((i) => (
        <li key={i.label}>
          <span className="barlist-label">{i.label}</span>
          <span className="barlist-track"><span className="barlist-fill" style={{ width: `${(i.n / max) * 100}%` }} /></span>
          <span className="barlist-value">{i.n}{total ? <small> · {Math.round((i.n / total) * 100)}%</small> : null}</span>
        </li>
      ))}
    </ul>
  );
}

export function Empty({ title, children }) {
  return <div className="empty"><h3>{title}</h3>{children}</div>;
}

export function Stat({ label, value, note }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {note && <div className="stat-note">{note}</div>}
    </div>
  );
}
