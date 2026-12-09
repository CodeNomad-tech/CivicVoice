// System administration (FR12) and audit log access (FR11).
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db, ROLES } from '../db.js';
import { requireRole, requireAuth } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { passwordSchema } from './auth.js';

// Reference data any signed-in user needs (category and unit names for forms and filters).
export const metaRouter = Router();
metaRouter.get('/categories', requireAuth, (_req, res) => {
  res.json(db.prepare('SELECT id, slug, name FROM categories WHERE active = 1 ORDER BY id').all());
});
metaRouter.get('/units', requireAuth, (_req, res) => {
  res.json(db.prepare('SELECT id, name FROM units WHERE active = 1 ORDER BY name').all());
});

const r = Router();
r.use(requireRole('admin'));

// ----- Users -----
r.get('/users', (req, res) => {
  const { search = '', role = '' } = req.query;
  const rows = db.prepare(`
    SELECT u.id, u.name, u.email, u.role, u.status, u.unit_id, un.name AS unit_name, u.created_at,
           (u.locked_until IS NOT NULL AND u.locked_until > datetime('now')) AS locked
    FROM users u LEFT JOIN units un ON un.id = u.unit_id
    WHERE (u.name LIKE ? OR u.email LIKE ?) AND (? = '' OR u.role = ?)
    ORDER BY u.created_at DESC LIMIT 200`).all(`%${search}%`, `%${search}%`, String(role), String(role));
  res.json(rows);
});

const staffSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(ROLES),
  unit_id: z.number().int().nullable().optional(),
  password: passwordSchema,
}).refine((d) => d.role !== 'officer' || d.unit_id, { message: 'Officers must belong to a unit.', path: ['unit_id'] });

r.post('/users', (req, res) => {
  const d = staffSchema.parse(req.body);
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(d.email)) return res.status(409).json({ error: 'That email is already registered.' });
  const info = db.prepare(`INSERT INTO users (name, email, password_hash, role, unit_id) VALUES (?, ?, ?, ?, ?)`)
    .run(d.name, d.email, bcrypt.hashSync(d.password, 12), d.role, d.role === 'officer' ? d.unit_id : null);
  audit(req, 'user.created', 'user', info.lastInsertRowid, { role: d.role, unit_id: d.unit_id ?? null });
  res.status(201).json({ id: info.lastInsertRowid });
});

r.patch('/users/:id', (req, res) => {
  const id = Number(req.params.id);
  const d = z.object({
    role: z.enum(ROLES).optional(),
    unit_id: z.number().int().nullable().optional(),
    status: z.enum(['active', 'disabled']).optional(),
    unlock: z.boolean().optional(),
  }).parse(req.body);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  if (id === req.user.id && (d.status === 'disabled' || (d.role && d.role !== 'admin'))) {
    return res.status(400).json({ error: "You can't disable or demote your own account." });
  }
  const role = d.role ?? u.role;
  const unit = d.unit_id !== undefined ? d.unit_id : u.unit_id;
  if (role === 'officer' && !unit) return res.status(400).json({ error: 'Officers must belong to a unit.' });
  db.prepare(`UPDATE users SET role = ?, unit_id = ?, status = ?, locked_until = CASE WHEN ? THEN NULL ELSE locked_until END, failed_attempts = CASE WHEN ? THEN 0 ELSE failed_attempts END WHERE id = ?`)
    .run(role, role === 'officer' ? unit : null, d.status ?? u.status, d.unlock ? 1 : 0, d.unlock ? 1 : 0, id);
  audit(req, 'user.updated', 'user', id, d);
  res.json({ ok: true });
});

// ----- Units -----
r.get('/units', (_req, res) => {
  res.json(db.prepare(`SELECT un.*, (SELECT COUNT(*) FROM users WHERE unit_id = un.id AND role = 'officer') AS officers FROM units un ORDER BY name`).all());
});
const unitSchema = z.object({ name: z.string().trim().min(2).max(100), description: z.string().trim().max(300).default(''), active: z.boolean().default(true) });
r.post('/units', (req, res) => {
  const d = unitSchema.parse(req.body);
  if (db.prepare('SELECT 1 FROM units WHERE name = ?').get(d.name)) return res.status(409).json({ error: 'A unit with that name exists.' });
  const info = db.prepare('INSERT INTO units (name, description, active) VALUES (?, ?, ?)').run(d.name, d.description, d.active ? 1 : 0);
  audit(req, 'unit.created', 'unit', info.lastInsertRowid, d);
  res.status(201).json({ id: info.lastInsertRowid });
});
r.put('/units/:id', (req, res) => {
  const d = unitSchema.parse(req.body);
  const info = db.prepare('UPDATE units SET name = ?, description = ?, active = ? WHERE id = ?').run(d.name, d.description, d.active ? 1 : 0, Number(req.params.id));
  if (!info.changes) return res.status(404).json({ error: 'Unit not found.' });
  audit(req, 'unit.updated', 'unit', req.params.id, d);
  res.json({ ok: true });
});

// ----- Categories -----
r.get('/categories', (_req, res) => {
  res.json(db.prepare('SELECT c.*, u.name AS unit_name FROM categories c LEFT JOIN units u ON u.id = c.default_unit_id ORDER BY c.id').all());
});
const catSchema = z.object({
  name: z.string().trim().min(2).max(80),
  keywords: z.string().trim().max(1000).default(''),
  default_unit_id: z.number().int().nullable(),
  active: z.boolean().default(true),
});
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
r.post('/categories', (req, res) => {
  const d = catSchema.parse(req.body);
  const slug = slugify(d.name);
  if (db.prepare('SELECT 1 FROM categories WHERE slug = ?').get(slug)) return res.status(409).json({ error: 'That category exists.' });
  const info = db.prepare('INSERT INTO categories (slug, name, keywords, default_unit_id, active) VALUES (?, ?, ?, ?, ?)')
    .run(slug, d.name, d.keywords, d.default_unit_id, d.active ? 1 : 0);
  audit(req, 'category.created', 'category', info.lastInsertRowid, d);
  res.status(201).json({ id: info.lastInsertRowid });
});
r.put('/categories/:id', (req, res) => {
  const d = catSchema.parse(req.body);
  const info = db.prepare('UPDATE categories SET name = ?, keywords = ?, default_unit_id = ?, active = ? WHERE id = ?')
    .run(d.name, d.keywords, d.default_unit_id, d.active ? 1 : 0, Number(req.params.id));
  if (!info.changes) return res.status(404).json({ error: 'Category not found.' });
  audit(req, 'category.updated', 'category', req.params.id, d);
  res.json({ ok: true });
});

// ----- Audit log (read-only; no endpoint can modify or delete entries) -----
r.get('/audit', (req, res) => {
  const { action = '', page = 1 } = req.query;
  const p = Math.max(1, Number(page) || 1);
  const rows = db.prepare(`
    SELECT a.id, a.action, a.entity, a.entity_id, a.details, a.ip, a.created_at, u.name AS actor, u.role AS actor_role
    FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
    WHERE (? = '' OR a.action LIKE ?)
    ORDER BY a.id DESC LIMIT 50 OFFSET ?`).all(String(action), `%${action}%`, (p - 1) * 50);
  res.json({ rows, page: p });
});

export default r;
