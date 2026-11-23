# Admin workflow improvements — November 23, 2026

Status: **deployed after explicit owner approval on November 23, 2026**, version `42a29bc0-3e72-47b1-894b-238950eaac19`. Migration `0017` is applied to this production installation. The owner also approved the accompanying README update and Git synchronization for this release. This release covers the ten Admin/shared workflows from the earlier 32-flow inventory. The application still has two authorization roles, Admin and Learner; it does not introduce a Teacher role or expand flashcard functionality.

| Flow | Finished change | Local acceptance |
| --- | --- | --- |
| F01 Login | One login form; the server derives the role after authentication. Show/hide password, recovery guidance, generic credential failures, bounded persistent login throttling and retry countdown. Login never creates a default Admin account. | Sign in without selecting a role; invalid credentials stay generic. Excess attempts return 429 with Retry-After, no session and no further password derivation. |
| F03 Logout / expired session | Explicit logout confirmation with retry on failure. An expired authenticated request opens same-account recovery above the existing interface; forms/editor remain mounted. Recovery does not automatically replay a failed mutation. Late refresh responses cannot restore a logged-out account or show a stale success message after the next login. | Expire a session while typing; sign in again, inspect the retained draft, then retry explicitly. Logout failure must leave the current screen available. |
| F04 Navigation / theme / search | Hash URLs for primary views, courses and quiz modes; Back/Forward and reload restore permitted destinations. A native search dialog offers keyboard-accessible results, filters, Ctrl/Cmd+K, Escape and focus restoration. Explicit Tab/Shift+Tab wrapping also handles Chrome allowing native dialogs to tab into browser chrome. | Navigate between courses/learners and an editor, go Back/Forward and reload. Search and native dialogs must work on narrow screens and in both themes. |
| F05 Course create/edit | Draft is the default and is honored by the API. Validate fields/status/color, target the course actually being edited, show errors inside the form and guard discarding unsaved form input. | Create a draft; it must not appear for learners. Duplicate codes show an inline error without clearing input. |
| F06 Course removal | Archive rather than cascade-delete. Preview course-local counts and consequences; retain R2 documents, questions, enrollments, attempts, reports and progress. Restore to draft through the archived-course list. | Cancel, simulate failure/retry, archive, inspect preserved history, restore and explicitly publish only after review. Archived courses are rejected by learner APIs even if a stale writer changes their status. |
| F07 Learner accounts | Search/filter readable account cards. Separate profile editing, lock/unlock and credential reset. New/reset accounts receive a unique random temporary password, shown only in the private handoff dialog. Permanent learner deletion is refused. | Create and hand off credentials, edit profile, lock/unlock and reset independently. Lock/reset revoke sessions atomically; history and permissions remain. |
| F08 Course access | Load an atomic rights/revision snapshot, show current status and dates, preview grants/revocations/expiry changes, then confirm. Optimistic concurrency rejects stale updates and concurrent archive changes rather than partially replacing rights. | Two sessions change rights: the stale one receives 409 and must explicitly reload/review. Dates end at 23:59:59.999 Vietnam time; invalid calendar dates and oversized payloads are rejected. |
| F29 Notifications | Native dialog, all/unread filters, independent mark-read and open actions, persistent read state, inline failure/retry, readable controls. Review-warning IDs change with the quiz warning snapshot. Toasts have independent expiry, pause on focus/hover, deduplication and a limit of two on desktop/one visible on mobile. | Simulate a read-state failure, retry, reopen and sign in again; read items stay read. A changed warning snapshot can become unread again. |
| F30 Reports / settings | Report errors have a nearby retry. Settings preserve the password form when switching tabs; the Admin-only audit log has entity filters, cursor pagination, loading/empty/error states and manual reload. | Retry a failed report load, inspect filtered audit pages and switch tabs without clearing the security form. |
| F32 Operations | `npm run check:release` audits/builds/tests with the production configuration, type-checks and dry-runs packaging without publishing, migrating remote D1 or pushing Git. All new tables/FKs have indexed probes; rate-limit cleanup is bounded. | Run the local gate, inspect migration/backup/rollback plans and obtain approval for this particular release before remote actions. |

## Data and security behavior

- **Course archiving is reversible.** It records a marker and sets the course to draft in one transaction with an audit event. It never deletes R2 objects or study records. Restore removes the marker and leaves the course as draft. Existing enrollment expiry dates still apply when it is reopened.
- **Account locking replaces deletion.** Unlocking restores login eligibility, not expired course access. Resetting a locked account does not unlock it. Profile edits never reset a password implicitly.
- Temporary passwords use cryptographic randomness, are hashed before storage, and appear only in a no-store create/reset response and in-memory handoff UI. They are not written to audit records, localStorage, logs or README. Existing account credentials are not reset by this release. If handoff information is lost, use the explicit reset action.
- Rights updates are all-or-nothing. A per-user revision and operation token guard every write inside one D1 batch. Unchanged grants preserve their original enrollment timestamp. Existing archived grants can be retained or revoked, but new grants to archived courses are rejected.
- Audit events are stored in the same transaction as the covered mutation: course/account/access operations and quiz publish/unpublish/delete. They contain actor, action, entity identifier and timestamp; no passwords or question text. Old operations are not reconstructed. This is an operational history, not a tamper-proof external audit service.
- Login limits cover the trusted Cloudflare client-IP bucket (40 attempts/10 minutes) and IP+username bucket (10 attempts/10 minutes), counting successful and failed submissions. Only hashes are stored. A blocked IP cannot create unlimited username buckets; expiration cleanup handles at most 20 rows per allowed request using its expiry index. Multiple users behind one IP share its limit. Unknown local IPs use one shared fallback. These limits complement infrastructure protection; they do not remove D1 free-tier limits or guarantee protection from a distributed attack.
- Session recovery preserves the **current in-memory screen**, not a new durable Admin draft system. Reload/closing the browser can still lose unsaved editor input; form dialogs warn before discarding. Learner study checkpoints and exam drafts keep their existing separate persistence.
- Notifications remain derived from available course/history/report data and refresh on normal/manual data loads. This change does not introduce background polling, push messages, or a complete event inbox.

## Local review

```bash
npm run dev
```

Open the printed localhost URL with your existing local Admin account. The preparation step applies additive schema creation to **local D1 only**. Production data is not copied or migrated by this command.

1. Create a draft course and try a duplicate code; confirm inline errors retain the fields. Cancel a changed form and choose to continue editing.
2. Archive a local test course, switch the list to **Đã lưu trữ**, and restore it. Verify it returns to draft and its material/results remain.
3. Create a test learner. Save the one-time handoff information, then grant course access. Edit profile, lock/unlock and reset through their separate actions.
4. In **Quyền học**, change a date, review the diff and confirm. Open the same rights in two browser contexts to check conflict/reload behavior. Expiry uses Vietnam time, regardless of the device timezone.
5. Use Ctrl/Cmd+K, Tab, Enter and Escape. Open a course/quiz, reload, then use browser Back/Forward. Confirm the correct account still needs permission to load a URL.
6. Open notifications, filter unread, mark read without opening, and sign in again. In settings, inspect **Nhật ký quản trị** and switch back to the preserved password form.
7. Test a failed request or expired session with synthetic data. Recovery should keep the form visible and require an explicit retry; no hidden automatic mutation replay.

## Verification completed locally

| Check | Result |
| --- | --- |
| `npm run check:release` | Passed: production-config DB audit/build, **156 regression tests**, TypeScript and packaging dry-run. No remote migration or deployment. |
| New Admin regression cases | **14 passed**: draft/archive/history preservation, transaction rollback, cross-role boundaries, random credentials, session revocation, rights revisions/calendar dates/Vietnam expiry, stale/concurrent updates, audit paging/indexes, persistent login limits/write-budget protection, migration idempotence, URL and stale-request handling. |
| Direct Playwright/Chrome journeys | **11 complete journeys passed**, plus **1 targeted late-refresh/logout scenario** on the final production-targeted build; **12 total**, no page errors. |
| Keyboard and visual checks | Ctrl+K, Tab wrapping, Escape/cancel, focus restoration, desktop 1440px and mobile 320/390px, light/dark, readable buttons, inline errors, retry, date clarification, no horizontal overflow in new screens/dialogs. Toast stacking/expiry was corrected after screenshot review. |
| Changed-code ESLint | Passed with **0 errors and 0 warnings** for Admin/auth/API/shared changes. |
| Whole-repository lint | Still has **3 existing errors and 3 warnings**, primarily in the paused flashcard modules and one unused test fixture binding. The full repository is not claimed lint-clean. |
| Synthetic data isolation | Separate temporary Admin/Learner accounts and local D1/R2; the owner's local/production study data was not used. No real AI requests, payment changes or production writes. |

Browser journeys cover: automatic role and credential failures; URL/back-forward/reload and keyboard search; draft creation/edit errors/discard; archive failure/retry/history/restore; account creation/handoff/edit/lock/unlock/reset; access preview and conflict/reload/Vietnam expiry; expired-session form recovery; notification retry/unread persistence; report retry/audit/settings preservation; mobile themes/toast expiry; logout failure/retry and delayed response isolation. The extra targeted scenario verifies that the canceled refresh also leaves no stale success toast after the next login.

Non-sensitive evidence is ignored by Git under `.wrangler/qa/admin-workflows-2026-11-23/`. Temporary QA databases, credentials and sessions are removed after testing. This verification does not certify every branch of all 32 project workflows, real mobile keyboards, Safari/iOS, or production integrations; the teacher/editor/flashcard feature areas were not comprehensively redesigned in this Admin task.

## Migration and release

`drizzle/0017_admin_workflows.sql` adds four tables and four secondary indexes:

- `course_archives`: course markers and actor index.
- `learner_access_versions`: per-learner revision/operation token; the primary key covers its user FK.
- `admin_audit_events`: append records with actor and entity-pagination indexes.
- `login_rate_limits`: hashed keys, attempt windows/operation token and expiry-cleanup index.

The SQL is idempotent and does not alter existing tables or rewrite existing records. Bootstrap/local/remote schema declarations and Drizzle exports match. **Apply this migration before deploying the updated app**; login and bootstrap depend on the new tables. Inspect the incomplete historical migration ledger and apply only the missing migration after an approved verified-backup/recovery procedure. Never replay the full migration directory against production.

Rollback retains the additive tables and records. An older application does not understand course archive markers and may expose its previous destructive delete controls; its course status checks still honor drafts, but an operator could republish them. Coordinate rollback with the owner and preserve learner history rather than dropping the new tables or restoring an old database snapshot over newer study results.

The initial development task authorized local work only. The owner subsequently explicitly approved this release and its Git push. Future deployments, remote migrations and pushes still require their own approval under `AGENTS.md`; README must accompany each push. No payment change or real AI request was performed.

Production verification: **64 public HTTP/asset checks passed** across the primary and legacy hosts. Both serve the new build; seven assets per host match the build byte-for-byte, unauthenticated APIs reject access, and incomplete login returns 400. Singapore placement and the Worker identity, D1/R2 bindings, secret names and Gemini variables match their pre-release values. This does not certify authenticated production mutations; those journeys passed locally on synthetic data.

Before migration, a fresh backup was saved under ignored `.wrangler/backups/studyflow-before-admin-release-2026-11-23.sql` with mode 600. Restore verification passed with zero foreign-key violations; the portable copy preserves 793 NUL-containing literals. Only `0017` was applied: four tables/four indexes with exact definitions and zero initial rows, without rewriting existing records. A D1 Time Travel bookmark and sanitized release evidence are stored under ignored `.wrangler/qa/admin-release-2026-11-23/`. Previous code version: `fca4e009-5737-4ee1-ae2f-f79add9b54d1`; retain the additive schema if code rollback becomes necessary.
