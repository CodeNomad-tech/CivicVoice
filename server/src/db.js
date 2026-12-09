// Database layer (SQLite for zero-setup prototyping).
// All queries elsewhere use prepared statements with bound parameters (no string-built SQL).
// Uses Node's built-in node:sqlite rather than better-sqlite3: it needs no native
// add-on, so it installs without a C++ toolchain and isn't blocked by Windows
// Smart App Control. The two helpers below keep better-sqlite3's API.
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

const dbFile = process.env.DB_FILE || path.join(dataDir, 'civicvoice.db');
export const db = new DatabaseSync(dbFile);

db.pragma = (sql) => db.exec(`PRAGMA ${sql}`);

// db.transaction(fn) returns a function that runs fn inside BEGIN/COMMIT,
// rolling back if it throws (same contract as better-sqlite3).
db.transaction = (fn) => (...args) => {
  if (db.isTransaction) return fn(...args);
  db.exec('BEGIN');
  try {
    const result = fn(...args);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw err;
  }
};

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export const ROLES = ['citizen', 'officer', 'admin', 'analyst'];
export const STATUSES = [
  'submitted', 'under_review', 'assigned', 'in_progress',
  'resolved', 'closed', 'rejected', 'duplicate',
];

db.exec(`
CREATE TABLE IF NOT EXISTS units (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'citizen' CHECK (role IN ('citizen','officer','admin','analyst')),
  unit_id INTEGER REFERENCES units(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  keywords TEXT NOT NULL DEFAULT '',
  default_unit_id INTEGER REFERENCES units(id),
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS complaints (
  id INTEGER PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  reporter_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  suggested_category_id INTEGER REFERENCES categories(id),
  category_confirmed INTEGER NOT NULL DEFAULT 0,
  lat REAL,
  lng REAL,
  area_text TEXT,
  location_source TEXT CHECK (location_source IN ('gps','map','manual')),
  incident_at TEXT,
  contact_pref TEXT NOT NULL DEFAULT 'in_app' CHECK (contact_pref IN ('in_app','email','phone')),
  status TEXT NOT NULL DEFAULT 'submitted',
  status_reason TEXT,
  unit_id INTEGER REFERENCES units(id),
  assigned_officer_id INTEGER REFERENCES users(id),
  duplicate_of_id INTEGER REFERENCES complaints(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_complaints_reporter ON complaints(reporter_id);
CREATE INDEX IF NOT EXISTS idx_complaints_unit ON complaints(unit_id);
CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);

CREATE TABLE IF NOT EXISTS attachments (
  id INTEGER PRIMARY KEY,
  complaint_id INTEGER NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  stored_name TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS status_history (
  id INTEGER PRIMARY KEY,
  complaint_id INTEGER NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  old_status TEXT,
  new_status TEXT NOT NULL,
  actor_id INTEGER REFERENCES users(id),
  note TEXT,
  internal INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS duplicate_flags (
  id INTEGER PRIMARY KEY,
  complaint_id INTEGER NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  candidate_id INTEGER NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  distance_m INTEGER,
  reviewed INTEGER NOT NULL DEFAULT 0,
  UNIQUE (complaint_id, candidate_id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  complaint_id INTEGER REFERENCES complaints(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'status_change',
  message TEXT NOT NULL,
  delivery TEXT NOT NULL DEFAULT 'in_app',
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  actor_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  details TEXT,
  ip TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);
