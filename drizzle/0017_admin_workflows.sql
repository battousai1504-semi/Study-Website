-- Additive Admin workflow upgrade; apply remotely only with approval for this release.
CREATE TABLE IF NOT EXISTS course_archives (
  course_id INTEGER PRIMARY KEY NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  archived_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  archived_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_course_archives_actor ON course_archives(archived_by);
CREATE TABLE IF NOT EXISTS learner_access_versions (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 0,
  operation_id TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_actor ON admin_audit_events(actor_id, id);
CREATE INDEX IF NOT EXISTS idx_admin_audit_entity ON admin_audit_events(entity_type, id);
CREATE TABLE IF NOT EXISTS login_rate_limits (
  key TEXT PRIMARY KEY NOT NULL,
  attempts INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  operation_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_rate_expiry ON login_rate_limits(expires_at);
