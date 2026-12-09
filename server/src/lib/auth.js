// Session handling and role-based access control (FR1).
import jwt from 'jsonwebtoken';
import { db } from '../db.js';

const SECRET = process.env.JWT_SECRET;
if (!SECRET || SECRET.length < 32) {
  console.error('JWT_SECRET must be set to a random string of at least 32 characters (see .env.example).');
  process.exit(1);
}
export const COOKIE = 'cv_session';
const MAX_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours

export function issueSession(res, user) {
  const token = jwt.sign({ sub: user.id }, SECRET, { expiresIn: '2h' });
  res.cookie(COOKIE, token, {
    httpOnly: true,                 // not readable by JavaScript (mitigates XSS token theft)
    sameSite: 'strict',             // not sent on cross-site requests (mitigates CSRF)
    secure: process.env.NODE_ENV === 'production',
    maxAge: MAX_AGE_MS,
    path: '/',
  });
}

export function clearSession(res) {
  res.clearCookie(COOKIE, { path: '/' });
}

const loadUser = db.prepare(
  `SELECT u.id, u.name, u.email, u.phone, u.role, u.unit_id, u.status, un.name AS unit_name
   FROM users u LEFT JOIN units un ON un.id = u.unit_id WHERE u.id = ?`
);

// Attaches req.user when a valid session exists. The user is re-read from the
// database on every request, so disabling an account or changing a role takes effect immediately.
export function attachUser(req, _res, next) {
  const token = req.cookies?.[COOKIE];
  if (token) {
    try {
      const { sub } = jwt.verify(token, SECRET);
      const user = loadUser.get(sub);
      if (user && user.status === 'active') req.user = user;
    } catch { /* invalid or expired token: treat as anonymous */ }
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please sign in to continue.' });
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Please sign in to continue.' });
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'You do not have permission to do that.' });
    next();
  };
}
