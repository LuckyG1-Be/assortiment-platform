-- Assortiment Platform schema (D1 / SQLite)

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  request_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'NIEUWE_AANVRAAG',
  article_number TEXT NOT NULL,
  article_name TEXT NOT NULL,
  category TEXT,
  priority TEXT NOT NULL DEFAULT 'NORMAL',
  payload TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_by TEXT,
  updated_at TEXT,
  closed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_type ON tickets(request_type);
CREATE INDEX IF NOT EXISTS idx_tickets_article ON tickets(article_number);

CREATE TABLE IF NOT EXISTS substeps (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'TODO',
  detail_state TEXT NOT NULL,
  updated_by TEXT,
  updated_at TEXT,
  FOREIGN KEY(ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_substeps_ticket ON substeps(ticket_id);

CREATE TABLE IF NOT EXISTS ticket_owners (
  ticket_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY(ticket_id, user_id),
  FOREIGN KEY(ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  from_value TEXT,
  to_value TEXT,
  meta TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY(ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_audit_ticket ON audit_log(ticket_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);
