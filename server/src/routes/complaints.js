// Complaint submission, tracking and case management (FR2–FR8).
import { Router } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';
import { db, STATUSES } from '../db.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { suggestCategory, flagPossibleDuplicates } from '../lib/intelligence.js';
import { upload, verifyFiles, removeFiles, UPLOAD_DIR, MAX_FILES } from '../lib/uploads.js';

const r = Router();
const STAFF = ['officer', 'admin'];

export const STATUS_LABELS = {
  submitted: 'Submitted', under_review: 'Under review', assigned: 'Assigned', in_progress: 'In progress',
  resolved: 'Resolved', closed: 'Closed', rejected: 'Rejected', duplicate: 'Duplicate',
};

// Allowed workflow moves. Admins may additionally reopen closed/rejected/duplicate cases.
const TRANSITIONS = {
  submitted: ['under_review', 'assigned', 'rejected', 'duplicate'],
  under_review: ['assigned', 'in_progress', 'rejected', 'duplicate'],
  assigned: ['in_progress', 'under_review', 'rejected', 'duplicate'],
  in_progress: ['resolved', 'assigned'],
  resolved: ['closed', 'in_progress'],
  closed: [],
  rejected: [],
  duplicate: [],
};
const ADMIN_REOPEN = { closed: ['in_progress'], rejected: ['under_review'], duplicate: ['under_review'] };

export function allowedNext(status, role) {
  const base = TRANSITIONS[status] || [];
  return role === 'admin' ? [...base, ...(ADMIN_REOPEN[status] || [])] : base;
}

/** Least-privilege scoping: citizens see their own, officers their unit's, admins all. */
function scope(user) {
  if (user.role === 'citizen') return { sql: 'c.reporter_id = ?', params: [user.id] };
  if (user.role === 'officer') return { sql: 'c.unit_id = ?', params: [user.unit_id ?? -1] };
  if (user.role === 'admin') return { sql: '1 = 1', params: [] };
  return { sql: '0 = 1', params: [] }; // analysts work with aggregates only
}

function loadAccessible(user, reference) {
  const s = scope(user);
  return db.prepare(`SELECT c.* FROM complaints c WHERE c.reference = ? AND ${s.sql}`).get(reference, ...s.params);
}

function newReference() {
  const d = new Date();
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no look-alike characters (0/O, 1/I)
  for (;;) {
    let code = '';
    for (const b of crypto.randomBytes(6)) code += alphabet[b % alphabet.length];
    const ref = `CV-${ymd}-${code}`;
    if (!db.prepare('SELECT 1 FROM complaints WHERE reference = ?').get(ref)) return ref;
  }
}

const notify = db.prepare(`INSERT INTO notifications (user_id, complaint_id, type, message) VALUES (?, ?, ?, ?)`);

// ---------- Categorisation helper for the submission form ----------
r.post('/suggest-category', requireAuth, (req, res) => {
  const { title = '', description = '' } = z.object({ title: z.string().max(150).optional(), description: z.string().max(4000).optional() }).parse(req.body);
  res.json({ suggestion: suggestCategory(title, description) });
});

// ---------- Submit a complaint ----------
const optionalNumber = (min, max) => z.preprocess((v) => (v === '' || v == null ? undefined : Number(v)), z.number().min(min).max(max).optional());
const createSchema = z.object({
  title: z.string().trim().min(5, 'Give your report a short title (at least 5 characters).').max(150),
  description: z.string().trim().min(20, 'Describe the problem in at least 20 characters.').max(4000),
  category_id: z.coerce.number().int().positive('Choose a service category.'),
  lat: optionalNumber(-90, 90),
  lng: optionalNumber(-180, 180),
  area_text: z.string().trim().max(200).optional().or(z.literal('')),
  location_source: z.enum(['gps', 'map', 'manual']).optional(),
  incident_at: z.string().trim().max(30).optional().or(z.literal('')),
  contact_pref: z.enum(['in_app', 'email', 'phone']).default('in_app'),
}).refine((d) => (d.lat != null && d.lng != null) || (d.area_text && d.area_text.length >= 3), {
  message: 'Add a location: use your GPS, drop a pin on the map, or type the area.', path: ['area_text'],
});

r.post('/', requireRole('citizen'), (req, res, next) => {
  upload.array('evidence', MAX_FILES)(req, res, (err) => {
    if (err) {
      removeFiles(req.files);
      if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'A file is too large. Images must be under 5 MB and videos under 25 MB.' });
      if (err.code === 'LIMIT_FILE_COUNT') return res.status(400).json({ error: `You can attach up to ${MAX_FILES} files.` });
      return next(err);
    }
    try {
      const fileError = verifyFiles(req.files);
      if (fileError) { removeFiles(req.files); return res.status(400).json({ error: fileError }); }

      const data = createSchema.parse(req.body);
      const category = db.prepare('SELECT * FROM categories WHERE id = ? AND active = 1').get(data.category_id);
      if (!category) { removeFiles(req.files); return res.status(400).json({ error: 'Choose a valid service category.' }); }
      if (data.incident_at && Number.isNaN(Date.parse(data.incident_at))) { removeFiles(req.files); return res.status(400).json({ error: 'Enter a valid date and time.' }); }

      const suggestion = suggestCategory(data.title, data.description);
      const reference = newReference();
      const hasCoords = data.lat != null && data.lng != null;

      const create = db.transaction(() => {
        const info = db.prepare(`
          INSERT INTO complaints (reference, reporter_id, title, description, category_id, suggested_category_id,
            lat, lng, area_text, location_source, incident_at, contact_pref, status, unit_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?)`).run(
          reference, req.user.id, data.title, data.description, category.id, suggestion?.id ?? null,
          hasCoords ? data.lat : null, hasCoords ? data.lng : null, data.area_text || null,
          hasCoords ? (data.location_source || 'map') : 'manual', data.incident_at || null, data.contact_pref,
          category.default_unit_id);
        const id = info.lastInsertRowid;
        const addFile = db.prepare(`INSERT INTO attachments (complaint_id, stored_name, original_name, mime, size) VALUES (?, ?, ?, ?, ?)`);
        for (const f of req.files || []) {
          addFile.run(id, f.filename, path.basename(f.originalname).slice(0, 120), f.mimetype, f.size);
        }
        db.prepare(`INSERT INTO status_history (complaint_id, old_status, new_status, actor_id, note) VALUES (?, NULL, 'submitted', ?, 'Report received.')`).run(id, req.user.id);
        notify.run(req.user.id, id, 'submitted', `Your report ${reference} was received. We'll notify you when its status changes.`);
        return db.prepare('SELECT * FROM complaints WHERE id = ?').get(id);
      });
      const complaint = create();
      flagPossibleDuplicates(complaint);
      res.status(201).json({ reference: complaint.reference });
    } catch (e) {
      removeFiles(req.files);
      next(e);
    }
  });
});

// ---------- List complaints visible to the current user ----------
r.get('/', requireRole('citizen', 'officer', 'admin'), (req, res) => {
  const q = z.object({
    status: z.enum(STATUSES).optional(),
    category_id: z.coerce.number().int().optional(),
    unit_id: z.coerce.number().int().optional(),
    search: z.string().trim().max(100).optional(),
    flagged: z.enum(['1']).optional(),
    page: z.coerce.number().int().min(1).default(1),
  }).parse(req.query);

  const s = scope(req.user);
  const where = [s.sql];
  const params = [...s.params];
  if (q.status) { where.push('c.status = ?'); params.push(q.status); }
  if (q.category_id) { where.push('c.category_id = ?'); params.push(q.category_id); }
  if (q.unit_id && req.user.role === 'admin') { where.push('c.unit_id = ?'); params.push(q.unit_id); }
  if (q.search) { where.push('(c.reference LIKE ? OR c.title LIKE ? OR c.area_text LIKE ?)'); const like = `%${q.search}%`; params.push(like, like, like); }
  if (q.flagged && req.user.role !== 'citizen') where.push('EXISTS (SELECT 1 FROM duplicate_flags f WHERE f.complaint_id = c.id AND f.reviewed = 0)');

  const pageSize = 20;
  const total = db.prepare(`SELECT COUNT(*) n FROM complaints c WHERE ${where.join(' AND ')}`).get(...params).n;
  const rows = db.prepare(`
    SELECT c.reference, c.title, c.status, c.area_text, c.lat, c.lng, c.created_at, c.updated_at,
           cat.name AS category, u.name AS unit,
           (SELECT COUNT(*) FROM duplicate_flags f WHERE f.complaint_id = c.id AND f.reviewed = 0) AS open_duplicate_flags,
           (SELECT COUNT(*) FROM attachments a WHERE a.complaint_id = c.id) AS attachments
    FROM complaints c
    JOIN categories cat ON cat.id = c.category_id
    LEFT JOIN units u ON u.id = c.unit_id
    WHERE ${where.join(' AND ')}
    ORDER BY c.created_at DESC, c.id DESC
    LIMIT ? OFFSET ?`).all(...params, pageSize, (q.page - 1) * pageSize);
  res.json({ rows, total, page: q.page, pageSize });
});

// ---------- Complaint detail ----------
r.get('/:ref', requireRole('citizen', 'officer', 'admin'), (req, res) => {
  const c = loadAccessible(req.user, req.params.ref);
  if (!c) return res.status(404).json({ error: 'Report not found.' });
  const isStaff = STAFF.includes(req.user.role);

  const category = db.prepare('SELECT id, name FROM categories WHERE id = ?').get(c.category_id);
  const suggested = c.suggested_category_id ? db.prepare('SELECT id, name FROM categories WHERE id = ?').get(c.suggested_category_id) : null;
  const unit = c.unit_id ? db.prepare('SELECT id, name FROM units WHERE id = ?').get(c.unit_id) : null;
  const attachments = db.prepare('SELECT id, original_name, mime, size, created_at FROM attachments WHERE complaint_id = ?').all(c.id);
  const history = db.prepare(`
    SELECT h.id, h.old_status, h.new_status, h.note, h.internal, h.created_at,
           CASE WHEN u.role = 'citizen' THEN 'You' ELSE u.name END AS actor, u.role AS actor_role
    FROM status_history h LEFT JOIN users u ON u.id = h.actor_id
    WHERE h.complaint_id = ? ${isStaff ? '' : 'AND h.internal = 0'}
    ORDER BY h.created_at, h.id`).all(c.id)
    .map((h) => (isStaff ? h : { ...h, actor: h.actor_role === 'citizen' ? 'You' : 'Service team' }));

  const out = {
    reference: c.reference, title: c.title, description: c.description, status: c.status,
    status_label: STATUS_LABELS[c.status], status_reason: c.status_reason,
    category, unit, lat: c.lat, lng: c.lng, area_text: c.area_text, location_source: c.location_source,
    incident_at: c.incident_at, contact_pref: c.contact_pref, created_at: c.created_at, updated_at: c.updated_at,
    resolved_at: c.resolved_at, attachments, history,
    duplicate_of: c.duplicate_of_id ? db.prepare('SELECT reference FROM complaints WHERE id = ?').get(c.duplicate_of_id)?.reference : null,
  };

  if (isStaff) {
    // Contact details only for staff handling the case, and only the channel the citizen chose.
    const reporter = db.prepare('SELECT name, email, phone FROM users WHERE id = ?').get(c.reporter_id);
    out.reporter = { name: reporter.name, contact: c.contact_pref === 'email' ? reporter.email : c.contact_pref === 'phone' ? reporter.phone : null };
    out.suggested_category = suggested;
    out.category_confirmed = !!c.category_confirmed;
    out.assigned_officer = c.assigned_officer_id ? db.prepare('SELECT id, name FROM users WHERE id = ?').get(c.assigned_officer_id) : null;
    out.allowed_next = allowedNext(c.status, req.user.role);
    out.duplicate_flags = db.prepare(`
      SELECT f.id, f.distance_m, f.reviewed, o.reference, o.title, o.status, o.created_at
      FROM duplicate_flags f JOIN complaints o ON o.id = f.candidate_id
      WHERE f.complaint_id = ? ORDER BY f.reviewed, o.created_at`).all(c.id);
    out.officers = db.prepare(`SELECT id, name FROM users WHERE role = 'officer' AND status = 'active' AND unit_id = ? ORDER BY name`).all(c.unit_id ?? -1);
    audit(req, 'complaint.viewed', 'complaint', c.reference);
  }
  res.json(out);
});

// ---------- Status updates and progress notes (officers/admins) ----------
const updateSchema = z.object({
  status: z.enum(STATUSES).optional(),
  note: z.string().trim().max(2000).optional().or(z.literal('')),
  internal: z.boolean().default(false),
  reason: z.string().trim().max(500).optional().or(z.literal('')),
  duplicate_of: z.string().trim().max(40).optional().or(z.literal('')),
});

r.post('/:ref/updates', requireRole(...STAFF), (req, res) => {
  const c = loadAccessible(req.user, req.params.ref);
  if (!c) return res.status(404).json({ error: 'Report not found.' });
  const d = updateSchema.parse(req.body);
  const changing = d.status && d.status !== c.status;

  if (!changing && !d.note) return res.status(400).json({ error: 'Add a note or choose a new status.' });
  if (changing && !allowedNext(c.status, req.user.role).includes(d.status)) {
    return res.status(400).json({ error: `A case that is "${STATUS_LABELS[c.status]}" cannot move to "${STATUS_LABELS[d.status]}".` });
  }
  if (changing && ['rejected', 'duplicate'].includes(d.status) && !d.reason) {
    return res.status(400).json({ error: 'Give a reason the citizen will see when rejecting or marking as duplicate.' });
  }
  let duplicateOfId = null;
  if (changing && d.status === 'duplicate') {
    const orig = d.duplicate_of && db.prepare('SELECT id FROM complaints WHERE reference = ? AND id != ?').get(d.duplicate_of, c.id);
    if (!orig) return res.status(400).json({ error: 'Enter the reference number of the original report.' });
    duplicateOfId = orig.id;
  }

  db.transaction(() => {
    if (changing) {
      db.prepare(`
        UPDATE complaints SET status = ?, status_reason = ?, duplicate_of_id = COALESCE(?, duplicate_of_id),
          resolved_at = CASE WHEN ? = 'resolved' THEN datetime('now') WHEN ? IN ('in_progress','under_review') THEN NULL ELSE resolved_at END,
          updated_at = datetime('now')
        WHERE id = ?`).run(d.status, ['rejected', 'duplicate'].includes(d.status) ? d.reason : null, duplicateOfId, d.status, d.status, c.id);
    } else {
      db.prepare(`UPDATE complaints SET updated_at = datetime('now') WHERE id = ?`).run(c.id);
    }
    db.prepare(`INSERT INTO status_history (complaint_id, old_status, new_status, actor_id, note, internal) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(c.id, c.status, changing ? d.status : c.status, req.user.id, d.note || null, d.internal ? 1 : 0);
    if (changing) {
      notify.run(c.reporter_id, c.id, 'status_change',
        `Your report ${c.reference} is now "${STATUS_LABELS[d.status]}".${d.reason ? ` Reason: ${d.reason}` : ''}`);
    } else if (!d.internal) {
      notify.run(c.reporter_id, c.id, 'update', `There is a new update on your report ${c.reference}.`);
    }
  })();
  audit(req, changing ? 'complaint.status_changed' : 'complaint.note_added', 'complaint', c.reference,
    changing ? { from: c.status, to: d.status, reason: d.reason || undefined } : { internal: d.internal });
  res.json({ ok: true });
});

// ---------- Category correction (confirms or overrides the suggestion) ----------
r.patch('/:ref/category', requireRole(...STAFF), (req, res) => {
  const c = loadAccessible(req.user, req.params.ref);
  if (!c) return res.status(404).json({ error: 'Report not found.' });
  const { category_id, reroute } = z.object({ category_id: z.number().int(), reroute: z.boolean().default(false) }).parse(req.body);
  const cat = db.prepare('SELECT * FROM categories WHERE id = ? AND active = 1').get(category_id);
  if (!cat) return res.status(400).json({ error: 'Unknown category.' });
  db.prepare(`UPDATE complaints SET category_id = ?, category_confirmed = 1, unit_id = CASE WHEN ? THEN COALESCE(?, unit_id) ELSE unit_id END, updated_at = datetime('now') WHERE id = ?`)
    .run(cat.id, reroute ? 1 : 0, cat.default_unit_id, c.id);
  audit(req, 'complaint.category_set', 'complaint', c.reference, { from: c.category_id, to: cat.id, reroute });
  res.json({ ok: true });
});

// ---------- Assignment / reassignment ----------
r.patch('/:ref/assignment', requireRole(...STAFF), (req, res) => {
  const c = loadAccessible(req.user, req.params.ref);
  if (!c) return res.status(404).json({ error: 'Report not found.' });
  const d = z.object({ unit_id: z.number().int().optional(), officer_id: z.number().int().nullable().optional() }).parse(req.body);
  const unitId = d.unit_id ?? c.unit_id;
  if (!db.prepare('SELECT 1 FROM units WHERE id = ? AND active = 1').get(unitId)) return res.status(400).json({ error: 'Unknown unit.' });
  let officerId = d.officer_id === undefined ? c.assigned_officer_id : d.officer_id;
  if (unitId !== c.unit_id && d.officer_id === undefined) officerId = null; // moving units clears the officer
  if (officerId != null && !db.prepare(`SELECT 1 FROM users WHERE id = ? AND role = 'officer' AND status = 'active' AND unit_id = ?`).get(officerId, unitId)) {
    return res.status(400).json({ error: 'That officer is not in the selected unit.' });
  }
  const moveToAssigned = officerId != null && ['submitted', 'under_review'].includes(c.status);
  db.transaction(() => {
    db.prepare(`UPDATE complaints SET unit_id = ?, assigned_officer_id = ?, status = CASE WHEN ? THEN 'assigned' ELSE status END, updated_at = datetime('now') WHERE id = ?`)
      .run(unitId, officerId, moveToAssigned ? 1 : 0, c.id);
    if (moveToAssigned) {
      db.prepare(`INSERT INTO status_history (complaint_id, old_status, new_status, actor_id, note) VALUES (?, ?, 'assigned', ?, 'Assigned to an officer.')`).run(c.id, c.status, req.user.id);
      notify.run(c.reporter_id, c.id, 'status_change', `Your report ${c.reference} is now "Assigned".`);
    }
  })();
  audit(req, 'complaint.assigned', 'complaint', c.reference, { unit_from: c.unit_id, unit_to: unitId, officer: officerId });
  res.json({ ok: true });
});

// ---------- Review possible-duplicate flags ----------
r.post('/:ref/duplicate-flags/:flagId', requireRole(...STAFF), (req, res) => {
  const c = loadAccessible(req.user, req.params.ref);
  if (!c) return res.status(404).json({ error: 'Report not found.' });
  const { action } = z.object({ action: z.enum(['dismiss']) }).parse(req.body);
  const info = db.prepare('UPDATE duplicate_flags SET reviewed = 1 WHERE id = ? AND complaint_id = ?').run(Number(req.params.flagId), c.id);
  if (!info.changes) return res.status(404).json({ error: 'Flag not found.' });
  audit(req, `complaint.duplicate_flag_${action}`, 'complaint', c.reference, { flag: Number(req.params.flagId) });
  res.json({ ok: true });
});

// ---------- Evidence files, served only to people allowed to see the complaint ----------
export const attachmentsRouter = Router();
attachmentsRouter.get('/:id', requireRole('citizen', 'officer', 'admin'), (req, res) => {
  const a = db.prepare(`SELECT a.*, c.reference FROM attachments a JOIN complaints c ON c.id = a.complaint_id WHERE a.id = ?`).get(Number(req.params.id));
  if (!a || !loadAccessible(req.user, a.reference)) return res.status(404).json({ error: 'File not found.' });
  res.setHeader('Content-Type', a.mime);
  res.setHeader('Content-Disposition', `inline; filename="evidence-${a.id}${path.extname(a.stored_name)}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(path.join(UPLOAD_DIR, a.stored_name));
});

export default r;
