// Registration, sign-in, sign-out and account management (FR1).
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db.js';
import { issueSession, clearSession, requireAuth } from '../lib/auth.js';
import { audit } from '../lib/audit.js';

const r = Router();
const BCRYPT_ROUNDS = 12;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

// Throttle credential endpoints per IP to slow down guessing.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' },
});

export const passwordSchema = z.string()
  .min(10, 'Password must be at least 10 characters.')
  .max(128, 'Password is too long.')
  .regex(/[A-Za-z]/, 'Password must contain a letter.')
  .regex(/[0-9]/, 'Password must contain a number.');

const phoneSchema = z.string().trim()
  .regex(/^\+?[0-9 ]{9,15}$/, 'Enter a valid phone number, e.g. +260 97 1234567.')
  .optional().or(z.literal(''));

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(120),
  phone: phoneSchema,
  password: passwordSchema,
  consent: z.literal(true, { errorMap: () => ({ message: 'Please accept the privacy notice to continue.' }) }),
});

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, unit_id: u.unit_id, unit_name: u.unit_name ?? null });

r.post('/register', authLimiter, (req, res) => {
  const data = registerSchema.parse(req.body);
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(data.email)) {
    return res.status(409).json({ error: 'An account with that email already exists. Try signing in.' });
  }
  const hash = bcrypt.hashSync(data.password, BCRYPT_ROUNDS);
  // Self-registration always creates a citizen account; staff roles are granted by an administrator.
  const info = db.prepare(`INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, 'citizen')`)
    .run(data.name, data.email, data.phone || null, hash);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  req.user = user;
  audit(req, 'user.register', 'user', user.id);
  issueSession(res, user);
  res.status(201).json({ user: publicUser(user) });
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.').max(128),
});
// A real hash so that unknown emails take the same time as wrong passwords.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password-0', BCRYPT_ROUNDS);

r.post('/login', authLimiter, (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const user = db.prepare(`SELECT u.*, un.name AS unit_name FROM users u LEFT JOIN units un ON un.id = u.unit_id WHERE email = ?`).get(email);
  const generic = { error: 'Email or password is incorrect.' };

  if (!user) { bcrypt.compareSync(password, DUMMY_HASH); return res.status(401).json(generic); }
  if (user.locked_until && db.prepare(`SELECT ? > datetime('now') AS locked`).get(user.locked_until).locked) {
    return res.status(423).json({ error: `Too many failed attempts. This account is locked for up to ${LOCK_MINUTES} minutes.` });
  }
  if (!bcrypt.compareSync(password, user.password_hash)) {
    const failed = user.failed_attempts + 1;
    if (failed >= MAX_FAILED) {
      db.prepare(`UPDATE users SET failed_attempts = 0, locked_until = datetime('now', ?) WHERE id = ?`).run(`+${LOCK_MINUTES} minutes`, user.id);
      req.user = user; audit(req, 'user.locked', 'user', user.id); req.user = undefined;
    } else {
      db.prepare('UPDATE users SET failed_attempts = ? WHERE id = ?').run(failed, user.id);
    }
    return res.status(401).json(generic);
  }
  if (user.status !== 'active') return res.status(403).json({ error: 'This account has been disabled. Contact the administrator.' });

  db.prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?').run(user.id);
  req.user = user;
  if (user.role !== 'citizen') audit(req, 'user.login', 'user', user.id);
  issueSession(res, user);
  res.json({ user: publicUser(user) });
});

r.post('/logout', (req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

r.get('/me', (req, res) => {
  res.json({ user: req.user ? publicUser(req.user) : null });
});

const profileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: phoneSchema,
});
r.patch('/me', requireAuth, (req, res) => {
  const data = profileSchema.parse(req.body);
  db.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(data.name, data.phone || null, req.user.id);
  const u = db.prepare(`SELECT u.*, un.name AS unit_name FROM users u LEFT JOIN units un ON un.id = u.unit_id WHERE u.id = ?`).get(req.user.id);
  res.json({ user: publicUser(u) });
});

const pwSchema = z.object({ current: z.string().min(1).max(128), next: passwordSchema });
r.post('/change-password', requireAuth, authLimiter, (req, res) => {
  const { current, next } = pwSchema.parse(req.body);
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!bcrypt.compareSync(current, row.password_hash)) return res.status(400).json({ error: 'Your current password is incorrect.' });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(next, BCRYPT_ROUNDS), req.user.id);
  audit(req, 'user.password_changed', 'user', req.user.id);
  issueSession(res, req.user);
  res.json({ ok: true });
});

export default r;
