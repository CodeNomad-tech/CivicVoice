// Audit trail for administrative actions (FR11).
import { db } from '../db.js';

const insert = db.prepare(
  `INSERT INTO audit_log (actor_id, action, entity, entity_id, details, ip) VALUES (?, ?, ?, ?, ?, ?)`
);

export function audit(req, action, entity, entityId, details = {}) {
  insert.run(req.user?.id ?? null, action, entity, entityId == null ? null : String(entityId), JSON.stringify(details), req.ip);
}
