# Question bank source management

Status: **released after owner approval on November 17, 2026**. Production version: `fca4e009-5737-4ee1-ae2f-f79add9b54d1`; additive migration `0016` is applied. This deployment did not include a Git commit or push. See [the production record](PRODUCTION.md) for verification and recovery details.

## Why deletion was unavailable

The existing bank dialog selected source questions to copy into a quiz. It had no source-delete action or API. The editor's delete action only removed a quiz question. Removing an item from a quiz therefore did not remove its reusable bank source.

## Behavior

- Open a course and choose **Quản lý ngân hàng câu hỏi**, or open a quiz's bank picker and choose **Quản lý / xóa câu nguồn**.
- Use **Xóa khỏi ngân hàng** on a row, or select multiple rows and choose **Xóa N câu đã chọn**. A confirmation previews the affected sources and identifies selections outside the displayed filter/page.
- Search and pagination retain selections. **Chọn N câu đã tải** affects only displayed rows. Switching between active and deleted sources clears the selection explicitly. Each operation accepts at most 1,500 sources.
- Deleted sources move to **Đã xóa · có thể khôi phục**. Restore a row or selected batch through the same confirmation flow. Failures display inside the dialog and preserve the selection for retry.
- Source removal preserves source text, answer options, quiz snapshots, attempts, scores, drafts, study progress, and report links/statuses. It does not remove questions from existing quizzes or resolve learner reports.
- Removed sources cannot be added to new quizzes or generated learner practice sets. Existing quizzes and study sessions remain available. Saving or approving a linked quiz question does not remove its archive marker.
- Management includes sources already used by a quiz; the add picker continues to exclude questions already in its destination quiz.
- Course and chapter counts exclude archived sources. Course totals include questions with no assigned chapter. Learner counts follow the same readiness, publication, and open-report conditions as practice generation.

Deletion uses a separate archive record rather than a destructive source delete. This avoids breaking the shared identity used by quiz snapshots and learner reports. Source authoring, version history, duplicate detection, and propagation of source edits remain separate future work.

## Local review

```bash
npm run dev
```

Open the URL printed in the terminal, normally `http://localhost:3000`. The predev task creates the archive table/index in **local D1 only**. Use local test content for destructive-looking operations.

1. Open a course, then **Quản lý ngân hàng câu hỏi**. Expand a row's answers and explanation.
2. Delete one source; cancel once before confirming. Verify it disappears from the active list and the course count decreases.
3. Select multiple sources, change the filter, and select more. Confirm the total and the warning about hidden selections before deleting.
4. Switch to **Đã xóa · có thể khôi phục**, restore the sources, and verify the count returns.
5. Remove a source used by a quiz. The old quiz, results, study progress, and pending reports must remain. The source must disappear from new quiz selections and new generated practice sets.
6. Open management from a quiz picker, close it, and add another active source through the normal picker. Check desktop/mobile, light/dark, Tab and Escape. Chrome's search input can consume the first Escape to clear its search; the dialog close button remains available.

## Verification

| Check | Result |
| --- | --- |
| Production-targeted `npm test` | Database audit, build, and all 10 test-file suites passed |
| Bank regression cases | 17 passed, including 506-source bulk removal/restoration, strict input and authorization, cross-course/stale rejection without partial writes, transaction failure, concurrent archive versus add, preserved history/reports, learner practice exclusion, null-chapter counts, and idempotent migration |
| TypeScript | `npx tsc --noEmit` passed |
| Changed-file ESLint | 0 errors; one existing `openQuiz` dependency warning |
| Playwright on isolated local Worker/D1/R2 | 7 scenarios passed: entry points/counts, hidden selections/cancel/failure/retry, individual/bulk restore, used-source history/report preservation, practice exclusion/restoration, quiz picker management/addition, and mobile themes |
| Browser errors | No `pageerror` in the final run |
| Visual review | Desktop 1440px and mobile 320/390px; selection, scrolling, confirmation, and footer actions checked in light/dark themes |

Browser evidence is ignored by Git under `.wrangler/qa/bank-source-delete-2026-11-17/`. QA used temporary accounts and synthetic data in isolated local persistence, not the owner's local or production database. No real AI request or authenticated production mutation was made. This verification does not cover Safari/iOS or real-device virtual keyboards.

## Migration and deployment requirements

For another installation, apply **only after explicit owner approval for that release**:

`drizzle/0016_question_bank_archives.sql` adds `question_bank_archives` and its actor index, with idempotent `CREATE IF NOT EXISTS`. The source ID is the table's indexed integer primary key; no redundant source index is needed. Existing source, quiz, report, and learning rows are not rewritten. Local schema/bootstrap declarations include the same definitions.

Before release, inspect production schema and obtain a verified backup under the owner's approved backup procedure. The database has an incomplete historical migration ledger: **do not replay the entire migration directory**. Apply the missing 0016 table/index before deploying code that queries it, then check the schema and active/deleted lists, counts, quiz addition, and learner access.

Rollback: retain the additive table and archive records. An older application ignores those records and may show archived sources again; coordinate rollback with the owner rather than dropping archive data. A new Git push requires separate approval and an accompanying README update, as stated in `AGENTS.md`.
