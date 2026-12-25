-- StudyFlow 3.0: per-person ownership, course sharing, self sign-up with approval.
-- Run ONCE after an export; ALTER TABLE ... ADD COLUMN is not repeatable.
ALTER TABLE courses ADD COLUMN sharing TEXT NOT NULL DEFAULT 'private' CHECK(sharing IN ('private','selected','everyone'));
--> statement-breakpoint
-- Published courses were visible only to enrolled people, which is exactly "selected".
UPDATE courses SET sharing = 'selected' WHERE status = 'published';
--> statement-breakpoint
-- Every course needs a living owner; until now only administrators created courses.
UPDATE courses SET created_by = (SELECT id FROM users WHERE role = 'admin' AND is_active = 1 ORDER BY created_at, id LIMIT 1)
WHERE EXISTS (SELECT 1 FROM users WHERE role = 'admin' AND is_active = 1)
  AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = courses.created_by AND u.role = 'admin' AND u.is_active = 1);
--> statement-breakpoint
ALTER TABLE users ADD COLUMN approval TEXT NOT NULL DEFAULT 'approved' CHECK(approval IN ('approved','pending','rejected'));
--> statement-breakpoint
ALTER TABLE users ADD COLUMN google_sub TEXT;
--> statement-breakpoint
ALTER TABLE users ADD COLUMN request_note TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub);
--> statement-breakpoint
ALTER TABLE course_questions ADD COLUMN corrected_at TEXT;
--> statement-breakpoint
ALTER TABLE course_quiz_drafts ADD COLUMN attempt_id TEXT;
--> statement-breakpoint
-- Expiry dates are gone. Remove access that had already ended so nobody regains it.
DELETE FROM enrollments WHERE expires_at IS NOT NULL AND expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now');
--> statement-breakpoint
UPDATE enrollments SET expires_at = NULL WHERE expires_at IS NOT NULL;
