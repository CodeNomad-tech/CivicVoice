// Dashboards and reports (FR9, FR10). Output is aggregated or de-identified:
// no reporter names, emails, phone numbers or evidence ever leave these endpoints.
import { Router } from 'express';
import { z } from 'zod';
import { db, STATUSES } from '../db.js';
import { requireRole } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { hotspots } from '../lib/intelligence.js';
import { STATUS_LABELS } from './complaints.js';

const r = Router();
r.use(requireRole('officer', 'admin', 'analyst'));

const filterSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  category_id: z.coerce.number().int().optional().or(z.literal('')),
  unit_id: z.coerce.number().int().optional().or(z.literal('')),
  status: z.enum(STATUSES).optional().or(z.literal('')),
  area: z.string().trim().max(100).optional(),
});

function buildWhere(user, f) {
  const where = ['1 = 1'], params = [];
  if (user.role === 'officer') { where.push('c.unit_id = ?'); params.push(user.unit_id ?? -1); }
  else if (f.unit_id) { where.push('c.unit_id = ?'); params.push(f.unit_id); }
  if (f.from) { where.push('date(c.created_at) >= ?'); params.push(f.from); }
  if (f.to) { where.push('date(c.created_at) <= ?'); params.push(f.to); }
  if (f.category_id) { where.push('c.category_id = ?'); params.push(f.category_id); }
  if (f.status) { where.push('c.status = ?'); params.push(f.status); }
  if (f.area) { where.push('c.area_text LIKE ?'); params.push(`%${f.area}%`); }
  return { sql: where.join(' AND '), params };
}

r.get('/dashboard', (req, res) => {
  const f = filterSchema.parse(req.query);
  const w = buildWhere(req.user, f);
  const base = `FROM complaints c JOIN categories cat ON cat.id = c.category_id LEFT JOIN units u ON u.id = c.unit_id WHERE ${w.sql}`;

  const total = db.prepare(`SELECT COUNT(*) n ${base}`).get(...w.params).n;
  const byStatus = db.prepare(`SELECT c.status AS key, COUNT(*) n ${base} GROUP BY c.status`).all(...w.params)
    .map((x) => ({ ...x, label: STATUS_LABELS[x.key] }));
  const byCategory = db.prepare(`SELECT cat.name AS label, COUNT(*) n ${base} GROUP BY cat.id ORDER BY n DESC`).all(...w.params);
  const byUnit = db.prepare(`SELECT COALESCE(u.name, 'Unrouted') AS label, COUNT(*) n ${base} GROUP BY c.unit_id ORDER BY n DESC`).all(...w.params);
  const handling = db.prepare(`
    SELECT AVG((julianday(c.resolved_at) - julianday(c.created_at)) * 24) AS avg_hours, COUNT(*) n
    ${base} AND c.resolved_at IS NOT NULL`).get(...w.params);
  const open = db.prepare(`SELECT COUNT(*) n ${base} AND c.status IN ('submitted','under_review','assigned','in_progress')`).get(...w.params).n;
  const flagged = db.prepare(`SELECT COUNT(DISTINCT f.complaint_id) n ${base.replace('WHERE', 'JOIN duplicate_flags f ON f.complaint_id = c.id AND f.reviewed = 0 WHERE')}`).get(...w.params).n;

  // Weekly trend for the last 8 weeks, compared with the 8 weeks before that.
  const weekly = db.prepare(`
    SELECT CAST((julianday('now') - julianday(c.created_at)) / 7 AS INTEGER) AS weeks_ago, COUNT(*) n
    ${base} AND julianday('now') - julianday(c.created_at) < 112 GROUP BY weeks_ago`).all(...w.params);
  const trend = Array.from({ length: 8 }, (_, i) => {
    const wa = 7 - i;
    return { label: wa === 0 ? 'This week' : `${wa}w ago`, n: weekly.find((x) => x.weeks_ago === wa)?.n || 0 };
  });
  const recent = weekly.filter((x) => x.weeks_ago < 8).reduce((s, x) => s + x.n, 0);
  const previous = weekly.filter((x) => x.weeks_ago >= 8).reduce((s, x) => s + x.n, 0);

  const located = db.prepare(`SELECT c.lat, c.lng, cat.name AS category ${base} AND c.lat IS NOT NULL`).all(...w.params);
  const recurring = db.prepare(`
    SELECT cat.name AS category, c.area_text AS area, COUNT(*) n ${base} AND c.area_text IS NOT NULL AND c.area_text != ''
    GROUP BY cat.id, lower(trim(c.area_text)) HAVING n >= 2 ORDER BY n DESC LIMIT 8`).all(...w.params);

  res.json({
    total, open, flagged, byStatus, byCategory, byUnit,
    avgHandlingHours: handling.avg_hours == null ? null : Math.round(handling.avg_hours * 10) / 10,
    resolvedCount: handling.n,
    trend, trendComparison: { recent, previous, changePct: previous ? Math.round(((recent - previous) / previous) * 100) : null },
    hotspots: hotspots(located).slice(0, 15),
    points: located.map((p) => ({ lat: +p.lat.toFixed(3), lng: +p.lng.toFixed(3), category: p.category })), // ~100 m precision only
    recurring,
    scope: req.user.role === 'officer' ? req.user.unit_name : 'All units',
  });
});

r.get('/report', (req, res) => {
  const f = filterSchema.extend({ format: z.enum(['json', 'csv']).default('json') }).parse(req.query);
  const w = buildWhere(req.user, f);
  const rows = db.prepare(`
    SELECT c.reference, date(c.created_at) AS submitted, cat.name AS category, COALESCE(u.name, '') AS unit,
           c.status, COALESCE(c.area_text, '') AS area,
           CASE WHEN c.resolved_at IS NOT NULL THEN ROUND((julianday(c.resolved_at) - julianday(c.created_at)) * 24, 1) END AS handling_hours
    FROM complaints c JOIN categories cat ON cat.id = c.category_id LEFT JOIN units u ON u.id = c.unit_id
    WHERE ${w.sql} ORDER BY c.created_at DESC LIMIT 5000`).all(...w.params)
    .map((x) => ({ ...x, status: STATUS_LABELS[x.status] }));

  if (f.format === 'csv') {
    audit(req, 'report.exported', 'report', null, { filters: f, rows: rows.length });
    // Prefix cells that start with formula characters so spreadsheets don't execute them (CSV injection).
    const cell = (v) => {
      let s = v == null ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const header = ['Reference', 'Submitted', 'Category', 'Unit', 'Status', 'Area', 'Handling hours'];
    const csv = [header.map(cell).join(','), ...rows.map((x) => [x.reference, x.submitted, x.category, x.unit, x.status, x.area, x.handling_hours].map(cell).join(','))].join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="complaints-report-${new Date().toISOString().slice(0, 10)}.csv"`);
    return res.send('﻿' + csv);
  }
  res.json({ rows });
});

export default r;
