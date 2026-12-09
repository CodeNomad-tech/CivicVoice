// Small fetch wrapper. The session lives in an httpOnly cookie, so no token is ever handled in JavaScript.
export class ApiError extends Error {
  constructor(message, status, field) { super(message); this.status = status; this.field = field; }
}

export async function api(path, { method = 'GET', body, form } = {}) {
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (form) opts.body = form;                       // multipart (browser sets the boundary)
  else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }

  let res;
  try { res = await fetch(`/api${path}`, opts); }
  catch { throw new ApiError('Cannot reach the server. Check your connection and try again.', 0); }

  const type = res.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    if (res.status === 401 && path !== '/auth/login') window.dispatchEvent(new Event('cv:unauthorized'));
    throw new ApiError(data?.error || `Request failed (${res.status}).`, res.status, data?.field);
  }
  return data;
}

export const qs = (params) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== '' && v != null) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const STATUS_LABELS = {
  submitted: 'Submitted', under_review: 'Under review', assigned: 'Assigned', in_progress: 'In progress',
  resolved: 'Resolved', closed: 'Closed', rejected: 'Rejected', duplicate: 'Duplicate',
};

export const fmtDate = (s) => (s ? new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z').toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const fmtDay = (s) => (s ? new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z').toLocaleDateString(undefined, { dateStyle: 'medium' }) : '—');
