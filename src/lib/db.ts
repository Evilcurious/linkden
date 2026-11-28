import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Jober uses Node's built-in SQLite (node:sqlite, Node >= 22.5).
 * Zero native compilation => `npm ci && npm start` works on any VPS.
 */

const DATA_DIR = process.env.JOBER_DATA_DIR || path.join(process.cwd(), 'data');
const DB_PATH = process.env.JOBER_DB_PATH || path.join(DATA_DIR, 'jober.db');

declare global {
  // eslint-disable-next-line no-var
  var __joberDb: DatabaseSync | undefined;
}

export const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS providers (
  id             TEXT PRIMARY KEY,
  label          TEXT NOT NULL,
  kind           TEXT NOT NULL,
  base_url       TEXT,
  api_key_enc    TEXT,
  model          TEXT NOT NULL,
  enabled        INTEGER NOT NULL DEFAULT 1,
  is_default     INTEGER NOT NULL DEFAULT 0,
  temperature    REAL NOT NULL DEFAULT 0.4,
  last_test_at   TEXT,
  last_test_ok   INTEGER,
  last_test_note TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS profiles (
  id         TEXT PRIMARY KEY,
  label      TEXT NOT NULL,
  is_active  INTEGER NOT NULL DEFAULT 0,
  data       TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS platforms (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  url         TEXT NOT NULL,
  adapter     TEXT NOT NULL DEFAULT 'custom',
  enabled     INTEGER NOT NULL DEFAULT 1,
  api_key_enc TEXT,
  config      TEXT NOT NULL DEFAULT '{}',
  notes       TEXT,
  last_run_at TEXT,
  last_count  INTEGER,
  last_error  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS jobs (
  id             TEXT PRIMARY KEY,
  dedupe_key     TEXT UNIQUE,
  profile_id     TEXT,
  platform_id    TEXT,
  platform_name  TEXT,
  external_id    TEXT,
  title          TEXT NOT NULL,
  company        TEXT NOT NULL,
  company_logo   TEXT,
  location       TEXT,
  remote         INTEGER NOT NULL DEFAULT 0,
  employment_type TEXT,
  salary_min     REAL,
  salary_max     REAL,
  currency       TEXT,
  salary_text    TEXT,
  description    TEXT,
  url            TEXT NOT NULL,
  apply_url      TEXT,
  tags           TEXT NOT NULL DEFAULT '[]',
  posted_at      TEXT,
  discovered_at  TEXT NOT NULL DEFAULT (datetime('now')),
  match_score    INTEGER,
  match_reasons  TEXT NOT NULL DEFAULT '[]',
  match_gaps     TEXT NOT NULL DEFAULT '[]',
  status         TEXT NOT NULL DEFAULT 'new',
  notion_page_id TEXT,
  raw            TEXT NOT NULL DEFAULT '{}',
  demo           INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
CREATE INDEX IF NOT EXISTS idx_jobs_score  ON jobs(match_score DESC);

CREATE TABLE IF NOT EXISTS cvs (
  id         TEXT PRIMARY KEY,
  profile_id TEXT,
  job_id     TEXT,
  label      TEXT NOT NULL DEFAULT 'Tailored CV',
  markdown   TEXT NOT NULL,
  structured TEXT NOT NULL DEFAULT '{}',
  review     TEXT NOT NULL DEFAULT '{}',
  score      INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS applications (
  id               TEXT PRIMARY KEY,
  profile_id       TEXT,
  job_id           TEXT NOT NULL,
  cv_id            TEXT,
  status           TEXT NOT NULL DEFAULT 'draft',
  cover_letter     TEXT,
  answers          TEXT NOT NULL DEFAULT '[]',
  autofill_token   TEXT UNIQUE,
  autofill_opens   INTEGER NOT NULL DEFAULT 0,
  autofill_fills   INTEGER NOT NULL DEFAULT 0,
  applied_at       TEXT,
  submitted_via    TEXT,
  notion_page_id   TEXT,
  n8n_execution_id TEXT,
  browser_session_id  TEXT,
  browser_live_url    TEXT,
  browser_screenshot  TEXT,
  notes            TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_app_status ON applications(status);

CREATE TABLE IF NOT EXISTS application_events (
  id             TEXT PRIMARY KEY,
  application_id TEXT NOT NULL,
  type           TEXT NOT NULL,
  title          TEXT NOT NULL,
  detail         TEXT,
  source         TEXT NOT NULL DEFAULT 'user',
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_events_app ON application_events(application_id);

CREATE TABLE IF NOT EXISTS conversations (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL DEFAULT 'New chat',
  profile_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messages (
  id              TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  role            TEXT NOT NULL,
  content         TEXT NOT NULL DEFAULT '',
  tool_calls      TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_msg_conv ON messages(conversation_id);

CREATE TABLE IF NOT EXISTS mail_messages (
  id             TEXT PRIMARY KEY,
  account        TEXT,
  message_id     TEXT UNIQUE,
  thread_id      TEXT,
  from_addr      TEXT,
  from_name      TEXT,
  subject        TEXT,
  snippet        TEXT,
  body           TEXT,
  received_at    TEXT,
  classification TEXT,
  confidence     REAL,
  application_id TEXT,
  matched_job    TEXT,
  processed_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS automations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  recipe_id TEXT NOT NULL,
  description TEXT,
  config TEXT NOT NULL DEFAULT '{}',
  n8n_workflow_id TEXT,
  n8n_workflow_name TEXT,
  webhook_path TEXT,
  active INTEGER NOT NULL DEFAULT 0,
  last_deployed_at TEXT,
  last_run_at TEXT,
  last_result TEXT,
  last_error TEXT,
  run_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sync_runs (
  id          TEXT PRIMARY KEY,
  kind        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'running',
  detail      TEXT,
  items       INTEGER NOT NULL DEFAULT 0,
  started_at  TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT
);
`;

/** Additive migrations for databases created by an older Jober build. */
const MIGRATIONS: { table: string; column: string; ddl: string }[] = [
  { table: 'applications', column: 'browser_session_id', ddl: 'ALTER TABLE applications ADD COLUMN browser_session_id TEXT' },
  { table: 'applications', column: 'browser_live_url', ddl: 'ALTER TABLE applications ADD COLUMN browser_live_url TEXT' },
  { table: 'applications', column: 'browser_screenshot', ddl: 'ALTER TABLE applications ADD COLUMN browser_screenshot TEXT' },
];

function migrate(handle: DatabaseSync) {
  for (const m of MIGRATIONS) {
    const cols = handle.prepare(`PRAGMA table_info(${m.table})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === m.column)) {
      try { handle.exec(m.ddl); } catch { /* column already exists */ }
    }
  }
}

export function db(): DatabaseSync {
  if (!globalThis.__joberDb) {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    const handle = new DatabaseSync(DB_PATH);
    handle.exec(SCHEMA);
    migrate(handle);
    globalThis.__joberDb = handle;
  }
  return globalThis.__joberDb;
}

/** node:sqlite rejects undefined / boolean / object bindings — normalise them. */
function bind(values: unknown[]): (string | number | null | bigint)[] {
  return values.map((v) => {
    if (v === undefined || v === null) return null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'number' || typeof v === 'string' || typeof v === 'bigint') return v;
    return JSON.stringify(v);
  });
}

export function all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T[] {
  return db().prepare(sql).all(...bind(params)) as T[];
}

export function get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T | undefined {
  return db().prepare(sql).get(...bind(params)) as T | undefined;
}

export function run(sql: string, ...params: unknown[]) {
  return db().prepare(sql).run(...bind(params));
}

export function exec(sql: string) {
  db().exec(sql);
}

export function id(prefix = ''): string {
  const raw = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  return prefix ? `${prefix}_${raw}` : raw;
}

export function now(): string {
  return new Date().toISOString();
}

export const DB_FILE = DB_PATH;
