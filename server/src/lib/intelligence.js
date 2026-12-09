// Decision-support functions (Section 8 of the scope): rule-based categorisation,
// possible-duplicate flagging, hotspot grouping. None of these act on their own;
// officers confirm categories and duplicates.
import { db } from '../db.js';

const activeCategories = db.prepare(`SELECT id, slug, name, keywords FROM categories WHERE active = 1`);

/** Scores each category by keyword hits in the title (weighted x2) and description. */
export function suggestCategory(title = '', description = '') {
  const t = ` ${title.toLowerCase()} `;
  const d = ` ${description.toLowerCase()} `;
  let best = null;
  for (const c of activeCategories.all()) {
    const keywords = c.keywords.split(',').map((k) => k.trim().toLowerCase()).filter(Boolean);
    let score = 0;
    const matched = [];
    for (const k of keywords) {
      const hitT = t.includes(k), hitD = d.includes(k);
      if (hitT || hitD) { score += (hitT ? 2 : 0) + (hitD ? 1 : 0); matched.push(k); }
    }
    if (score > 0 && (!best || score > best.score)) best = { id: c.id, slug: c.slug, name: c.name, score, matched };
  }
  if (!best) return null;
  best.confidence = best.score >= 4 ? 'high' : best.score >= 2 ? 'medium' : 'low';
  return best;
}

/** Great-circle distance in metres. */
export function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371000, toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export const DUPLICATE_RADIUS_M = 500;
export const DUPLICATE_WINDOW_DAYS = 7;

const recentSameCategory = db.prepare(`
  SELECT id, lat, lng, area_text FROM complaints
  WHERE id != ? AND category_id = ?
    AND status NOT IN ('rejected','duplicate','closed')
    AND abs(julianday(created_at) - julianday(?)) <= ?
`);
const insertFlag = db.prepare(
  `INSERT OR IGNORE INTO duplicate_flags (complaint_id, candidate_id, distance_m) VALUES (?, ?, ?)`
);

/** Flags (never merges or deletes) earlier reports that look like the same problem. */
export function flagPossibleDuplicates(complaint) {
  const rows = recentSameCategory.all(complaint.id, complaint.category_id, complaint.created_at, DUPLICATE_WINDOW_DAYS);
  let count = 0;
  for (const r of rows) {
    let distance = null, similar = false;
    if (complaint.lat != null && r.lat != null) {
      distance = Math.round(haversine(complaint.lat, complaint.lng, r.lat, r.lng));
      similar = distance <= DUPLICATE_RADIUS_M;
    } else if (complaint.area_text && r.area_text) {
      similar = complaint.area_text.trim().toLowerCase() === r.area_text.trim().toLowerCase();
    }
    if (similar) { insertFlag.run(complaint.id, r.id, distance); count++; }
  }
  return count;
}

/** Groups located complaints into ~1.1 km grid cells (2 decimal places). */
export function hotspots(rows, minCount = 2) {
  const cells = new Map();
  for (const r of rows) {
    if (r.lat == null || r.lng == null) continue;
    const key = `${r.lat.toFixed(2)},${r.lng.toFixed(2)}`;
    const cell = cells.get(key) || { lat: +r.lat.toFixed(2), lng: +r.lng.toFixed(2), count: 0, categories: {} };
    cell.count++;
    cell.categories[r.category] = (cell.categories[r.category] || 0) + 1;
    cells.set(key, cell);
  }
  return [...cells.values()]
    .filter((c) => c.count >= minCount)
    .map((c) => ({ ...c, topCategory: Object.entries(c.categories).sort((a, b) => b[1] - a[1])[0][0] }))
    .sort((a, b) => b.count - a.count);
}
