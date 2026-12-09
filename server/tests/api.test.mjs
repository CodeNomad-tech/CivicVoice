// API acceptance tests. Run against a FRESH database: `npm run seed -- --reset`, start the server (npm start), then `npm test`.
const B = 'http://localhost:4000/api';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
function client() {
  let cookie = '';
  return async (path, { method = 'GET', body, form, headers = {} } = {}) => {
    const h = { ...headers }; if (cookie) h.cookie = cookie;
    let b; if (form) b = form; else if (body) { b = JSON.stringify(body); h['content-type'] = 'application/json'; }
    const r = await fetch(B + path, { method, headers: h, body: b });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = r.headers.get('content-type') || '';
    return { status: r.status, data: t.includes('json') ? await r.json() : await r.text(), headers: r.headers, sc };
  };
}
const png = Buffer.from('89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D4944415478DA63F8FFFF3F0005FE02FEA7D5A1B40000000049454E44AE426082', 'hex');

const anon = client(), cit = client(), cit2 = client(), off = client(), roads = client(), adm = client(), ana = client();
console.log('Auth');
ok((await anon('/complaints')).status === 401, 'anonymous cannot list complaints');
let r = await cit2('/auth/register', { method: 'POST', body: { name: 'New Person', email: 'new@x.test', password: 'short', consent: true } });
ok(r.status === 400, 'weak password rejected: ' + r.data.error);
r = await cit2('/auth/register', { method: 'POST', body: { name: 'New Person', email: 'new@x.test', password: 'GoodPass123', consent: true, role: 'admin' } });
ok(r.status === 201 && r.data.user.role === 'citizen', 'register forces citizen role');
ok(/HttpOnly/i.test(r.sc) && /SameSite=Strict/i.test(r.sc), 'session cookie HttpOnly + SameSite=Strict');
r = await anon('/auth/register', { method: 'POST', body: { name: 'Dup', email: 'NEW@x.test', password: 'GoodPass123', consent: true } });
ok(r.status === 409, 'duplicate email (case-insensitive) rejected');
r = await anon('/auth/login', { method: 'POST', body: { email: 'citizen@civicvoice.test', password: 'wrong' } });
ok(r.status === 401 && r.data.error === 'Email or password is incorrect.', 'generic login error');
for (const [c, e] of [[cit, 'citizen'], [off, 'water.officer'], [roads, 'roads.officer'], [adm, 'admin'], [ana, 'analyst']])
  ok((await c('/auth/login', { method: 'POST', body: { email: `${e}@civicvoice.test`, password: 'Demo12345!' } })).status === 200, `login ${e}`);
r = await anon('/auth/login', { method: 'POST', body: { email: 'x@y.test', password: 'a' }, headers: { origin: 'https://evil.example' } });
ok(r.status === 403, 'foreign Origin blocked (CSRF)');

console.log('Submission & categorisation');
r = await cit('/complaints/suggest-category', { method: 'POST', body: { title: 'Burst pipe', description: 'water leaking everywhere' } });
ok(r.data.suggestion?.slug === 'water', 'suggests water category');
const cats = (await cit('/meta/categories')).data;
const water = cats.find((c) => c.slug === 'water').id;
let fd = new FormData();
Object.entries({ title: 'No water', description: 'short' }).forEach(([k, v]) => fd.append(k, v));
r = await cit('/complaints', { method: 'POST', form: fd });
ok(r.status === 400, 'invalid complaint rejected: ' + r.data.error);
fd = new FormData();
Object.entries({ title: 'Taps dry in Matero', description: 'No water from the taps for two days in our section.', category_id: water }).forEach(([k, v]) => fd.append(k, v));
r = await cit('/complaints', { method: 'POST', form: fd });
ok(r.status === 400 && /location/i.test(r.data.error), 'location required: ' + r.data.error);
fd = new FormData();
Object.entries({ title: 'Taps dry in Matero', description: 'No water from the taps for two days in our section.', category_id: water, lat: -15.38, lng: 28.25, location_source: 'gps' }).forEach(([k, v]) => fd.append(k, v));
fd.append('evidence', new Blob([Buffer.from('<?php echo 1; ?>')], { type: 'image/png' }), 'evil.png');
r = await cit('/complaints', { method: 'POST', form: fd });
ok(r.status === 400 && /valid image/.test(r.data.error), 'spoofed image rejected: ' + r.data.error);
fd = new FormData();
Object.entries({ title: 'Taps dry', description: 'No water from the taps for two days in our section.', category_id: water, lat: -15.38, lng: 28.25 }).forEach(([k, v]) => fd.append(k, v));
fd.append('evidence', new Blob(['x']), 'script.exe');
r = await cit('/complaints', { method: 'POST', form: fd });
ok(r.status === 400, 'disallowed type rejected: ' + r.data.error);
fd = new FormData();
Object.entries({ title: 'Taps dry', description: 'No water from the taps for two days in our section.', category_id: water, lat: -15.38, lng: 28.25 }).forEach(([k, v]) => fd.append(k, v));
fd.append('evidence', new Blob([Buffer.concat([png, Buffer.alloc(6 * 1024 * 1024)])], { type: 'image/png' }), 'big.png');
r = await cit('/complaints', { method: 'POST', form: fd });
ok(r.status === 400 && /too large/.test(r.data.error), 'oversized image rejected: ' + r.data.error);
fd = new FormData();
Object.entries({ title: 'Taps dry in Matero', description: 'No water from the taps for two days in our section.', category_id: water, lat: -15.3801, lng: 28.2502, location_source: 'gps', contact_pref: 'phone' }).forEach(([k, v]) => fd.append(k, v));
fd.append('evidence', new Blob([png], { type: 'image/png' }), 'photo.png');
r = await cit('/complaints', { method: 'POST', form: fd });
ok(r.status === 201 && /^CV-\d{8}-[A-Z2-9]{6}$/.test(r.data.reference), 'complaint created with reference ' + r.data.reference);
const ref = r.data.reference;

console.log('Access control');
ok((await cit(`/complaints/${ref}`)).status === 200, 'owner can view');
ok((await cit2(`/complaints/${ref}`)).status === 404, 'other citizen cannot view');
ok((await roads(`/complaints/${ref}`)).status === 404, 'officer of other unit cannot view');
ok((await ana(`/complaints/${ref}`)).status === 403, 'analyst cannot view individual complaint');
const det = (await off(`/complaints/${ref}`)).data;
ok(det.reporter?.contact === '+260 97 0000001', 'water officer sees reporter phone (contact pref)');
ok(!('reporter' in (await cit(`/complaints/${ref}`)).data), 'citizen response has no reporter block');
const att = det.attachments[0].id;
ok((await cit(`/attachments/${att}`)).status === 200, 'owner can fetch evidence');
ok((await cit2(`/attachments/${att}`)).status === 404, 'other citizen cannot fetch evidence');
ok((await cit('/admin/users')).status === 403, 'citizen blocked from admin');
ok((await off('/admin/users')).status === 403, 'officer blocked from admin');
ok((await cit(`/complaints/${ref}/updates`, { method: 'POST', body: { status: 'resolved' } })).status === 403, 'citizen cannot change status');
ok((await cit('/analytics/dashboard')).status === 403, 'citizen cannot see dashboard');
ok((await adm('/complaints?flagged=1')).data.total >= 1, 'seeded possible-duplicate visible in flagged filter');

console.log('Workflow & notifications');
r = await off(`/complaints/${ref}/updates`, { method: 'POST', body: { status: 'resolved' } });
ok(r.status === 400, 'illegal transition blocked: ' + r.data.error);
r = await off(`/complaints/${ref}/updates`, { method: 'POST', body: { status: 'rejected' } });
ok(r.status === 400, 'reject needs reason');
ok((await off(`/complaints/${ref}/updates`, { method: 'POST', body: { status: 'under_review', note: 'Checking with field team' } })).status === 200, 'move to under_review');
ok((await off(`/complaints/${ref}/updates`, { method: 'POST', body: { note: 'Valve suspected', internal: true } })).status === 200, 'internal note');
const officerId = det.officers[0].id;
ok((await off(`/complaints/${ref}/assignment`, { method: 'PATCH', body: { officer_id: officerId } })).status === 200, 'assign officer');
ok((await off(`/complaints/${ref}/updates`, { method: 'POST', body: { status: 'in_progress' } })).status === 200, 'in progress');
ok((await off(`/complaints/${ref}/updates`, { method: 'POST', body: { status: 'resolved', note: 'Valve replaced' } })).status === 200, 'resolved');
const cview = (await cit(`/complaints/${ref}`)).data;
ok(cview.status === 'resolved' && cview.history.every((h) => !h.internal) && !cview.history.some((h) => h.note === 'Valve suspected'), 'citizen sees status, not internal note');
ok(cview.history.filter((h) => h.actor === 'Service team').length > 0 && !cview.history.some((h) => h.actor === 'Mwila Banda'), 'officer names hidden from citizen');
const n = (await cit('/notifications')).data;
ok(n.unread >= 4, `citizen has ${n.unread} unread notifications`);
ok((await off(`/complaints/${ref}/category`, { method: 'PATCH', body: { category_id: water } })).status === 200, 'category confirmed');

console.log('Dashboards, reports, audit');
const dA = (await adm('/analytics/dashboard')).data, dO = (await off('/analytics/dashboard')).data;
ok(dA.total === 51 && dO.total < dA.total, `admin total ${dA.total}, officer scoped ${dO.total}`);
ok(dA.byCategory.reduce((s, x) => s + x.n, 0) === dA.total, 'category totals add up');
ok(dA.hotspots.length > 0, `${dA.hotspots.length} hotspots`);
const rep = (await ana(`/analytics/report?category_id=${water}`)).data.rows;
ok(rep.length === dA.byCategory.find((c) => c.label === 'Water supply').n, 'filtered report matches dashboard count');
ok(!JSON.stringify(rep).includes('civicvoice.test') && !JSON.stringify(rep).includes('+260'), 'report has no personal data');
const csv = await ana('/analytics/report?format=csv');
ok(csv.headers.get('content-type').includes('text/csv') && csv.data.includes('Reference'), 'CSV export works');
const aud = (await adm('/admin/audit')).data.rows;
ok(aud.some((a) => a.action === 'complaint.status_changed') && aud.some((a) => a.action === 'report.exported'), 'audit records status changes and exports');

console.log('Admin & lockout');
const users = (await adm('/admin/users?search=new@x.test')).data;
ok((await adm(`/admin/users/${users[0].id}`, { method: 'PATCH', body: { status: 'disabled' } })).status === 200, 'admin disables user');
ok((await cit2('/complaints')).status === 401, 'disabled user session stops working immediately');
for (let i = 0; i < 5; i++) await anon('/auth/login', { method: 'POST', body: { email: 'resident.a@civicvoice.test', password: 'wrongpass' } });
r = await anon('/auth/login', { method: 'POST', body: { email: 'resident.a@civicvoice.test', password: 'Demo12345!' } });
ok(r.status === 423, 'account locked after 5 failures');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
