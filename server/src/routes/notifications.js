// In-app notifications (FR8).
import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth } from '../lib/auth.js';

const r = Router();
r.use(requireAuth);

r.get('/', (req, res) => {
  const rows = db.prepare(`
    SELECT n.id, n.message, n.type, n.read, n.created_at, c.reference
    FROM notifications n LEFT JOIN complaints c ON c.id = n.complaint_id
    WHERE n.user_id = ? ORDER BY n.created_at DESC, n.id DESC LIMIT 50`).all(req.user.id);
  const unread = db.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND read = 0').get(req.user.id).n;
  res.json({ rows, unread });
});

r.post('/read-all', (req, res) => {
  db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true });
});

r.post('/:id/read', (req, res) => {
  db.prepare('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
  res.json({ ok: true });
});

export default r;
