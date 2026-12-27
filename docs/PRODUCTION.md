# Production StudyFlow — Cloudflare độc lập

## Bảo mật: mật khẩu Admin khởi tạo đã lộ trong lịch sử Git

Trước ngày 25/11/2026, `db/setup.ts` và `scripts/reset-admin.mjs` chứa mật khẩu khởi tạo của tài khoản Admin dưới dạng văn bản thuần, và các commit cũ vẫn còn nó trên GitHub. Mã hiện tại đã bỏ mật khẩu này (mật khẩu chỉ được cung cấp lúc vận hành, tài khoản mới buộc đổi mật khẩu), nhưng **lịch sử Git không tự sạch**.

Việc người chủ dự án cần làm, không thuộc quy trình deploy:

1. Nếu mật khẩu Admin trên production từng trùng với giá trị cũ này, đăng nhập Admin và đổi mật khẩu ngay trong **Cài đặt**. Đổi cả ở mọi nơi khác dùng cùng mật khẩu.
2. Xem mọi bản triển khai khác (staging, local dùng chung) có dùng lại mật khẩu đó không.
3. Chỉ viết lại lịch sử Git (`git filter-repo`) khi thực sự cần; nó đổi mã băm commit và đòi force-push, nên cần quyết định riêng và sao lưu trước. Đổi mật khẩu mới là biện pháp bắt buộc.

## Latest release: flashcards removed, quiz counts private — December 27, 2026

The owner approved the commit, Git push and deployment on December 27, 2026. Production version: **`69270474-a87c-4856-bdba-726b1bb31450`** (commit `3f3bc6e`). Previous code version (rollback target): `3ff24b6a-0e60-4483-a34b-6f34e6beba1b`.

- Changes: flashcard screens, API routes and table definitions removed; opening a shared quiz no longer returns other people's attempt count to friends.
- **No migration.** The tables `course_flashcards` and `course_flashcard_reviews` stay in the production database, unused. The backup of December 25, 2026 held no rows in them. No D1 or R2 data was changed by the release, so no new backup was taken.
- Checks before release: all 197 regression tests, database audit, TypeScript, lint, production build and dry run. Before the attempt-count fix was added, eleven screens were opened in a browser on a separate copy with sample data, without errors.
- After release: both addresses return 200 and all 37 public files match the build; routes that need an account return 401 without one; the old flashcard routes return 404. The sign-in form was seen in a browser on the main address. No production account was signed in to.
- Rollback: `npx wrangler rollback 3ff24b6a-0e60-4483-a34b-6f34e6beba1b --config wrangler.studyflow.jsonc`. Code only; no data to revert.

## Previous release: AI suggestions that answer, chapters, answer tables and easier screens — December 27, 2026

The owner approved the commit, Git push and deployment on December 27, 2026. Production version: **`3ff24b6a-0e60-4483-a34b-6f34e6beba1b`** (commit `61a3521`). Previous code version (rollback target): `dfcea7ea-651b-4edc-b698-f84eaf35bb57`.

- Changes: see "Easier quiz writing" in the [README](../README.md) and the [review status table](REVIEW_2026-12-04.md).
- **No migration.** The release itself changed no D1 or R2 data, so no new backup was taken.
- Checks before release: all 200 regression tests, database audit, TypeScript, lint, production build and dry run. The changed screens were tried in a browser on a separate copy with sample data, at 320, 390 and 1280 px. AI was tried from the local machine only; it was **not** called on production.
- After release, on the main address: the page returns 200 and shows the sign-in form in a browser; two passes each matched all 37 public files of the build; routes that need an account return 401 without one. No production account was signed in to.
- Rollback: `npx wrangler rollback dfcea7ea-651b-4edc-b698-f84eaf35bb57 --config wrangler.studyflow.jsonc`. Code only; no data to revert.

## Previous release: lighter first load, streamed uploads, reports and grading — December 27, 2026

The owner approved the README update, commit, Git push and deployment on December 27, 2026. Production version: **`dfcea7ea-651b-4edc-b698-f84eaf35bb57`** (commit `33dc11d`). Previous code version (rollback target): `7ea6738a-cbe5-44c0-a949-d70078af904c`.

- Changes: review items R22 and R26 fixed, R42 and R69 partly fixed; see the [review status table](REVIEW_2026-12-04.md).
- **No migration.** No D1 or R2 data was changed by the release, so no new backup was taken.
- Checks before release: all 179 regression tests, database audit, TypeScript, lint, production build and dry run. Uploads of 1, 10 and 19 MB, the over-20 MB and non-PDF refusals, and the changed screens were tried locally with sample data.
- After release, on the main address: the page returns 200 and shows the sign-in form in a browser; two passes each matched 19 of 19 assets; seven API routes, including the new `course-counts`, return 401 without an account. No production account was signed in to. The older address also returns 200, 19 of 19 assets and 401. Its proxy was not redeployed; run locally, it passed 1 MB and 19 MB uploads through with the length and content unchanged.
- Rollback: `npx wrangler rollback 7ea6738a-cbe5-44c0-a949-d70078af904c --config wrangler.studyflow.jsonc`. Code only; no data to revert.

## Previous release: night-coffee look — December 25, 2026

The owner reviewed the change locally, then approved the commit, Git push and deployment on December 25, 2026. Production version: **`7ea6738a-cbe5-44c0-a949-d70078af904c`**. Previous code version (rollback target): `783d6556-cafd-457f-a511-271ae9ba94fe`.

- Changes: new logo, palette, type scale and self-hosted font; clearer quiz player, home, course, members and progress screens. See the [design guide](DESIGN.md). The only server change is the default colour of new courses.
- **No migration.** No D1 or R2 data was changed, so no new backup was taken.
- Checks before release: 173 regression tests, database audit, TypeScript, lint, production build and dry run; main screens viewed on desktop and mobile in both themes with sample data.
- After release: both hosts return 200 and the page renders in a browser. For about a minute after the deploy some requests still got the previous page or a 404 for the new stylesheet; three later passes each matched 18 of 18 assets. Routes that need an account return 401 without one. No production account was signed in to.
- Rollback: `npx wrangler rollback 783d6556-cafd-457f-a511-271ae9ba94fe --config wrangler.studyflow.jsonc`. Code only; no data to revert.

## Previous release: StudyFlow 3.0 — December 25, 2026

The owner approved the Git push, deployment and migration for this release on December 25, 2026. Production version: **`783d6556-cafd-457f-a511-271ae9ba94fe`**. Previous code version: `97312a76-9cb7-4320-89fc-03b2f28b1a55`.

- Changes: per-person courses and sharing, self sign-up with approval, rebuilt main screens, result and draft fixes, one-key AI. See the [3.0 specification](SPECIFICATION_V3_DRAFT.md) and the [review status table](REVIEW_2026-12-04.md).
- **Backup:** `.wrangler/backups/studyflow-before-v3-release-2026-12-25.sql` and its portable copy (Git ignored, mode 600). Restore check passed with zero foreign-key violations. D1 Time Travel bookmark taken just before the migration: `000001d6-00000000-0000514c-88cc78ef12075ebafbb01bbcec295fe0`.
- **Migration:** only `0018_ownership_sharing_signup.sql`, rehearsed first on the restored backup. Row counts were identical before and after: 9 accounts, 10 courses, 97 quizzes, 8,164 questions, 21 attempts, 1,975 responses, 22 enrolments, 31 drafts. All 10 courses became `selected`, so the same people keep access. No enrolment had an expiry date, so none was removed.
- **Checks before release:** 173 regression tests, database audit, TypeScript, lint, production build and dry run. The production build was also opened locally on a copy of the production data, as the owner and as a friend, with no errors; the copy was then deleted.
- **AI:** five real questions solved with `gemini-4-hydrogen` matched the stored answers, and one synthetic scanned page was read correctly, all from the local machine. Google returned 503 for two of the first five calls, so Gemini calls are now retried up to three times. AI was **not** called on production.
- **After release:** both hosts return 200 from Singapore with 8 of 8 page assets identical to the build; routes that need an account return 401 without one. No production account was signed in to.
- **Rollback:** `npx wrangler rollback 97312a76-9cb7-4320-89fc-03b2f28b1a55 --config wrangler.studyflow.jsonc`. The older code can read the migrated tables, but it **ignores account approval**: before rolling back, lock (`is_active = 0`) every account whose `approval` is not `approved`. Do not restore the backup over newer study results just to roll back code.

## Previous release: editor safety, PDF delete warning, practice modes — November 25, 2026

The owner explicitly approved building, testing and deploying this release in the request of November 25, 2026 (no migration, no Git push included). Production version: **`97312a76-9cb7-4320-89fc-03b2f28b1a55`**. Previous code version (rollback target): `42a29bc0-3e72-47b1-894b-238950eaac19`.

- Changes: unsaved-edit guard for the quiz editor (F17), document-delete impact dialog backed by `GET /api/upload?id=` (F09), clearer scored/unscored labels (F21/F24), scored-or-study choice with real eligible counts in the practice builder (F26). Details and test evidence: [workflow audit, section “Cập nhật ngày 25/11/2026”](WORKFLOW_AUDIT_2026-11-16.md).
- **No migration; D1 and R2 untouched.** The deploy output listed the same D1 (`studyflow-d1`), R2 (`site-creator-r2`), Images binding and Gemini variables as `wrangler.studyflow.jsonc`, and Singapore placement was confirmed afterwards.
- Release gate: `npm run check:release` passed (164 regressions, DB audit, production-config build, TypeScript, deploy dry-run); lint clean. 26 checks passed in headless Chrome against a temporary local Worker/D1 with synthetic data (desktop and 390px).
- Post-deploy: homepage 200 on both hosts with `cf-placement: remote-SIN`; six client assets byte-identical to the build; legacy host serves the same page and assets through the proxy; unauthenticated requests to the new and existing Admin/learner routes return 401; `/api/auth/login` rejects an empty body with 400. No authenticated production action was performed.
- Rollback: redeploy the previous version (`npx wrangler rollback 42a29bc0-3e72-47b1-894b-238950eaac19 --config dist/server/wrangler.json`, or from the Dashboard). The change is code-only, so no data needs reverting.

## Previous release: Admin workflows — November 23, 2026

The owner explicitly approved deployment, additive migration `0017_admin_workflows.sql`, and the accompanying README/Git synchronization. Production version: **`42a29bc0-3e72-47b1-894b-238950eaac19`**. Previous code version: `fca4e009-5737-4ee1-ae2f-f79add9b54d1`.

- Ten Admin/shared flows released: automatic-role login and bounded throttling; session recovery/logout isolation; keyboard search and URL navigation; validated draft courses; reversible course archives; separate learner profile/lock/reset with temporary credentials; course-access preview/concurrency; notification interactions; report retries/settings/audit history; local release tooling. See [the complete guide](ADMIN_WORKFLOWS_2026-11-23.md).
- Created a fresh private backup before migration: `.wrangler/backups/studyflow-before-admin-release-2026-11-23.sql` and its portable copy, permissions 600, Git ignored. Restore/integrity checks passed, zero FK violations, 793 NUL-containing literals preserved. Recorded a current D1 Time Travel bookmark.
- Applied only migration `0017`: four additive tables/four indexes, checked exact SQL definitions and zero initial rows. No existing data was rewritten; the historical migration directory was not replayed.
- Release gate passed: 156 regressions, database audit/build, TypeScript and packaging dry-run. The reviewed local build passed 12 Playwright scenarios without page errors; changed-code lint is clean. Whole-repository lint still has three pre-existing errors and three warnings.
- Post-deploy: **64 public HTTP/asset checks passed** across both hosts, including seven byte-matched assets per host and unauthenticated protection for Admin/account/course-access/audit/bank/quiz/progress/report/AI routes. Both hosts report Singapore placement. No real account login, content mutation or real AI request was used for production verification.
- Before/after metadata matched: Worker UUID, D1 ID, R2 bucket, binding/secret names, Gemini provider/models and placement. The legacy proxy was not redeployed.
- Evidence: `.wrangler/qa/admin-release-2026-11-23/`, Git ignored. Roll back code only if required; retain the additive tables/records and account for older code ignoring archive markers. Never restore an old backup over newer learner results merely to roll back code.

## Previous release: bank source deletion and restoration

Bank source management was **deployed after owner approval on November 17, 2026**, including additive migration `0016_question_bank_archives.sql`. Version: `fca4e009-5737-4ee1-ae2f-f79add9b54d1`. No Git commit/push was performed. See [bank management](QUESTION_BANK_MANAGEMENT.md) for acceptance steps, data preservation, and rollback limits, and the release entry at the end of this document for production verification.

Đích production hiện tại là Cloudflare Workers riêng, không phải GPT Sites. File `.openai/hosting.json` giữ metadata của đợt hosting cũ; không dùng project ID đó để phát hành bản production này.

**Quy tắc phát hành:** chỉ phát triển/kiểm thử local trước. Chủ dự án phải xác nhận cho đúng bản hiện tại trước khi deploy hoặc chạy migration remote; quyền phát hành từ các lần trước không được kế thừa. Bản lưu tiến độ ôn tập/report và migration `0015_study_progress_question_reports.sql` đã phát hành ngày **14/11/2026**, sau khi chủ dự án kiểm tra và cho phép; xem [hướng dẫn tính năng và kiểm tra](STUDY_PROGRESS_REPORTS.md).

| Tài nguyên | Giá trị |
| --- | --- |
| Website | https://studyflow.battousai1504.workers.dev |
| Worker | `studyflow` (đổi tên từ `site-creator-vinext-starter`, giữ ID) |
| Cloudflare Account ID | `a6ff50cc8aebd9c2154c11b21f447a7b` |
| D1 binding | `DB` → `studyflow-d1` |
| D1 database ID | `3b81f9ef-e9be-4ca0-ac52-1cdc1fb6f69b` |
| R2 binding | `DOCUMENTS` → `site-creator-r2` |
| Images binding | `IMAGES` |
| Cấu hình có thể tái sử dụng | `wrangler.studyflow.jsonc` |

Cấu hình này chỉ chứa tên/ID tài nguyên, không chứa secret. `keep_vars: true` giữ biến đã cấu hình trên Dashboard; Wrangler giữ nguyên secret hiện có. Không tạo database hoặc bucket mới khi cập nhật Worker này.

## Cấu hình AI production

Hiện production dùng `GEMINI_API_KEY` có sẵn, nên model là `gemini-4-hydrogen` (chủ web chọn gói miễn phí ngày 25/12/2026).

Worker chỉ cần một secret: `ANTHROPIC_API_KEY` (dùng `claude-opus-5-6`) hoặc `GEMINI_API_KEY` (dùng `gemini-4-hydrogen`). Có cả hai thì Claude được chọn. `AI_MODEL` là tùy chọn. `wrangler.studyflow.jsonc` không còn biến `GEMINI_*`; vì `keep_vars: true`, các biến cũ có thể còn trên Dashboard nhưng code không đọc nữa.

```bash
npx wrangler secret put ANTHROPIC_API_KEY --config wrangler.studyflow.jsonc
```

Lệnh trên thay đổi production nên cần được duyệt như một lần phát hành. Nhập khóa ở prompt; không đặt khóa trong file cấu hình, tham số lệnh, tài liệu hay Git. Khóa local và production không tự đồng bộ.

Worker được đặt gần Singapore bằng `placement.region = "aws:ap-southeast-1"`. Đã tái hiện trực tiếp trong preview Cloudflare: yêu cầu đi qua HKG nhận HTTP 400 `FAILED_PRECONDITION`, thông điệp `User location is not supported for the API use.`, với cả request đơn giản và request structured JSON. Do đó kiểm thử Google từ máy local chưa đủ để xác nhận production. Xem [vùng Gemini hỗ trợ](https://ai.google.dev/gemini-api/docs/available-regions) và [Cloudflare Placement](https://developers.cloudflare.com/workers/configuration/placement/).

Cloudflare thêm header phản hồi `cf-placement` để kiểm tra vị trí xử lý sau deploy mà không cần đăng nhập Admin. Giá trị đã quan sát trên production là `remote-SIN` (Singapore); `cf-ray` vẫn có thể kết thúc bằng HKG vì đó là điểm tiếp nhận. Remote preview của Wrangler không áp dụng placement; cần kiểm tra trên deployment thật.

Lỗi xác thực provider trả mã `AI_AUTH_CONFIGURATION` (HTTP 503), gồm cả trường hợp Google trả HTTP 400 với `API_KEY_INVALID`. Không lặp lại yêu cầu bằng cùng credential khi đã bị từ chối xác thực. Đáp án và bản nháp vẫn được giữ; kết quả AI chỉ được xác nhận khi Admin lưu/duyệt.

Lỗi vùng máy chủ trả `AI_PROVIDER_REGION` (HTTP 503), được nhận diện trước lỗi key/model. Không gom mọi HTTP 400 thành lỗi model.

## Bản phát hành ngày 10/11/2026

- Version production: `42f94c95-0c6b-42bd-99ed-f2a541db6272`.
- Đã áp dụng migration `0011_violet_vapor.sql` và `0012_outstanding_next_avengers.sql`; không chạy lại hai file này.
- Bản backup trước nâng cấp: `.wrangler/backups/studyflow-d1-before-notification-release-2026-11-10.sql` trên máy triển khai, được Git bỏ qua.
- Version trước phát hành để rollback code khi cần: `4de47190-0835-4eee-ae3f-48572dd1b850`.
- Kiểm tra: 52 test đạt, TypeScript đạt, trang chủ/biểu tượng HTTP 200; API thông báo từ chối request chưa đăng nhập; asset client mới khớp bản build.
- Đối chiếu D1 trước/sau: giữ nguyên 9 tài khoản, 2 khóa học, 2 tài liệu, 41 quiz, 2.663 câu hỏi, 58 lượt làm và 3.862 câu trả lời.

## Hotfix AI ngày 11/11/2026

- Version production sau cập nhật secret: `4c0a61f9-81f3-4524-b468-c3ccb989a1ad`.
- Version trước hotfix: `42f94c95-0c6b-42bd-99ed-f2a541db6272`.
- Xử lý chênh lệch cấu hình AI giữa local và production: Google trực tiếp được chọn rõ ràng, model giải/đọc ảnh được cố định; API key đã kiểm chứng ở local được cập nhật vào secret production sau khi người dùng cho phép cụ thể.
- Secret `GEMINI_BASE_URL` lịch sử vẫn được giữ nhưng không được dùng trong chế độ `google`. Không tự chuyển sang gateway khi provider từ chối key.
- Sửa phân loại lỗi `API_KEY_INVALID` HTTP 400 thành lỗi xác thực, không nhầm với model không hỗ trợ; log chỉ chứa mã lỗi/status, không chứa key hoặc dữ liệu câu hỏi.
- 54 test, TypeScript và lint phần AI đạt. Kiểm chứng hai route với provider Google thật trong database tạm: giải đúng câu DSP mẫu; trích xuất đủ hai câu và đúng dấu đáp án trên ảnh mô phỏng, giữ `needs_review`, dùng lại cache. Không gửi PDF thật trong đợt kiểm thử này.
- Production đã xác nhận provider/model, secret được cấu hình, D1/R2 giữ đúng binding; trang chủ HTTP 200 và cả hai API AI trả 401 cho request chưa đăng nhập. Không có migration mới.

### Bổ sung: lỗi vùng máy chủ

- Phản hồi gốc đã tái hiện trong Cloudflare preview: HTTP 400 `FAILED_PRECONDITION`, `User location is not supported for the API use.`, điểm tiếp nhận HKG, với cả request đơn giản và request structured JSON.
- Version sửa placement: `bbd91480-8282-4125-802b-59ec971029c9`.
- Cấu hình `placement.region = "aws:ap-southeast-1"`; đã xác nhận trên deployment thật: `cf-placement: remote-SIN` cho trang chủ và hai API AI. Không dùng `cf-ray` để suy ra nơi Worker thực thi.
- Thêm hồi quy `AI_PROVIDER_REGION`; tổng 55 test đạt, TypeScript/lint phần sửa đạt. Không thay đổi key, schema, tài liệu hoặc dữ liệu học tập trong lần bổ sung này.

## Phát hành

```bash
npx wrangler login
npx wrangler whoami
STUDYFLOW_WORKER_CONFIG=wrangler.studyflow.jsonc npm test
npx tsc --noEmit
npx wrangler deploy --dry-run --config dist/server/wrangler.json
```

Trước khi deploy, xuất backup D1 vào nơi riêng được Git bỏ qua, kiểm tra schema và chỉ áp dụng migration còn thiếu. Database này được bootstrap trực tiếp và chưa có ledger migration Drizzle/D1; không chạy toàn bộ migration lịch sử bằng `migrations apply`.

```bash
mkdir -p .wrangler/backups
npx wrangler d1 export DB --remote --config wrangler.studyflow.jsonc --output .wrangler/backups/studyflow-before-release.sql
chmod 600 .wrangler/backups/studyflow-before-release.sql
```

Đợt sửa thông báo bổ sung hai migration nếu database chưa có các bảng tương ứng: `0011_violet_vapor.sql` (cache AI import) và `0012_outstanding_next_avengers.sql` (trạng thái đã đọc). Chỉ thực thi từng file sau khi xác nhận bảng chưa tồn tại. Không áp dụng lại trên database đã nâng cấp.

Sau khi schema đã sẵn sàng:

```bash
npx wrangler deploy --config dist/server/wrangler.json
```

Kiểm tra URL production, đăng nhập và xác nhận trạng thái đã đọc vẫn giữ sau khi đăng nhập lại. Deploy không sao chép dữ liệu từ local sang production; D1/R2 hiện có tiếp tục được sử dụng.

## Rollback và local

Ghi lại version ID trước mỗi lần deploy bằng `wrangler deployments list --config wrangler.studyflow.jsonc`. Dùng `wrangler rollback <version-id> --config wrangler.studyflow.jsonc` để quay lại code đã biết hoạt động. Rollback code không đảo ngược schema hoặc dữ liệu; hai bảng mới của đợt này tương thích với code cũ. Cấu hình `wrangler.legacy.jsonc` chỉ dành cho cầu nối địa chỉ cũ, không deploy ứng dụng chính bằng file đó.

Sau khi build production, chạy lại `npm run build` không đặt `STUDYFLOW_WORKER_CONFIG` trước khi dùng `npm start` để kiểm tra local.

## Sự cố đăng nhập: hết hạn mức D1 ngày 11/11/2026

- D1 REST API xác nhận lỗi `7500`: `Your account has exceeded D1's free tier daily row read limit.` Trang đăng nhập trước đây che lỗi này bằng thông báo chung HTTP 500; không phải bằng chứng mật khẩu sai.
- Insights trong 24 giờ ghi nhận hai câu `DELETE FROM course_quizzes WHERE id = ?` đọc tổng cộng 23.576.680 dòng (trung bình 11.788.340/lần). Các kiểm tra foreign key khi xóa câu/đáp án quét lặp bảng responses vì thiếu chỉ mục. Hạn mức miễn phí tính trên dòng đã quét, không phải số dòng kết quả.
- Migration `0013_quiz_delete_indexes.sql` đã được áp dụng riêng thành công, chỉ thêm ba chỉ mục cho `course_quiz_responses(question_id)`, `course_quiz_responses(selected_option_id)`, `course_quiz_drafts(quiz_id)`. File dùng `IF NOT EXISTS` để an toàn khi thử lại. Không chạy toàn bộ lịch sử migration.
- Xác nhận production bằng `PRAGMA index_list` và `EXPLAIN QUERY PLAN`: các kiểm tra responses dùng covering index mới. Không thực thi xóa thử trên production. Không có backup mới trong đợt này do quota đọc đã cạn; thay đổi schema chỉ thêm chỉ mục, không sửa/xóa bản ghi hay chuyển database.
- Benchmark SQLite hoàn toàn mô phỏng: xóa quiz có 500 câu, bảng khác có 4.000 responses; số bước VM ước lượng giảm từ 38.086.000 xuống 94.000 (~405 lần), giữ nguyên responses của quiz khác. Đây không phải số đo D1 rows_read sau hotfix.
- Login/bootstrap nhận diện cả Error.cause, trả HTTP 503 `DATABASE_DAILY_LIMIT`, `Cache-Control: no-store`, `Retry-After` đến nửa đêm UTC; thông báo tiếng Việt nêu 07:00. Không trả SQL/bindings cho client, không reset mật khẩu hoặc bỏ qua xác thực.
- Version production: `4c3063b1-bb4c-4892-aeac-3b57799db385`. Version trước: `bbd91480-8282-4125-802b-59ec971029c9`. Giữ Singapore, cùng D1/R2/secrets và gói miễn phí.
- Build, 58 test, TypeScript, lint phần sửa và dry-run đạt. Sau deploy: trang chủ 200, login thiếu dữ liệu 400, tài khoản mô phỏng không tồn tại 401, API AI chưa xác thực 401; `cf-placement: remote-SIN`. Không sử dụng credential Admin thật để kiểm thử.
- Kiểm tra cuối bằng `SELECT COUNT(*) FROM users` vẫn bị lỗi quota; chưa xác nhận khôi phục đăng nhập thật. Nếu giữ gói miễn phí, hạn mức tiếp theo làm mới lúc **07:00 ngày 12/11/2026 (Asia/Ho_Chi_Minh)**. Bản vá không khôi phục quota đã dùng. Chưa đổi gói, thanh toán hoặc chuyển hosting.

Tham khảo: [D1 quota enforcement](https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/), [D1 indexing](https://developers.cloudflare.com/d1/best-practices/use-indexes/).

## Rà soát database toàn dự án ngày 11/11/2026

- Version production: `e0bf903b-19b8-49c0-aba2-9b64ec1e899a`; trước đó `4c3063b1-bb4c-4892-aeac-3b57799db385`.
- Đã áp dụng riêng migration `0014_database_read_audit.sql` sau khi xuất và kiểm chứng backup mới nhất. Chỉ thêm chỉ mục, không reset hoặc chuyển dữ liệu; giữ cùng Worker/D1/R2, Singapore và secret AI.
- Metadata production xác nhận 19 bảng đang dùng, 36 quan hệ FK đều có chỉ mục phù hợp, 53 chỉ mục kể cả unique/PK; không có sai lệch định nghĩa chỉ mục migration. `PRAGMA quick_check` đạt và `PRAGMA foreign_key_check` không có lỗi ngay trên production.
- Backup raw và bản portable giữ NUL trong dữ liệu đã được phục hồi thử trên SQLite tạm. Tại thời điểm backup: 7 tài khoản, 3 khóa học, 3 tài liệu, 42 quiz, 3.167 câu hỏi, 59 lượt làm và 3.902 responses. Không so sánh các số này với snapshot ngày 10/11 để kết luận mất dữ liệu: người dùng đã có hoạt động giữa hai thời điểm.
- Bổ sung transaction cho import/sửa câu/nộp bài/đổi thông tin học viên; tối ưu copy đề và thêm bank; giới hạn tham số; bảo vệ R2 khi DB lỗi; lưu nháp tuần tự và xử lý quota thống nhất trên mọi API. Chi tiết và tradeoff: [DATABASE_OPERATIONS.md](DATABASE_OPERATIONS.md).
- 72 test đạt, build/TypeScript đạt; lint phần sửa không có lỗi, còn 4 cảnh báo có sẵn. Sau deploy: trang chủ 200, bốn assets JS kiểm tra khớp byte bản build, login thiếu dữ liệu 400, API nháp/AI chưa đăng nhập 401; `cf-placement: remote-SIN`.
- Quota đọc cũ vẫn còn bị chặn ở lần kiểm tra cuối; không nâng gói hoặc phát sinh đăng ký trả phí. Cần chờ kỳ làm mới 07:00 ngày 12/11/2026 (giờ Việt Nam) để kiểm tra lại phiên đăng nhập thật. Không dùng mật khẩu thật hoặc tạo phiên Admin để kiểm thử đợt này.

## Ôn tập tức thì — ngày 12/11/2026

- Version production: `7f84ac64-4267-41ec-90b0-a410a6b7a27e`; version trước để rollback: `e0bf903b-19b8-49c0-aba2-9b64ec1e899a`.
- Learner có hai lựa chọn **Làm bài / Ôn tập**. Ôn tập chấm ngay câu một đáp án; câu nhiều đáp án cần xác nhận kiểm tra. Giữ phản hồi khi chuyển câu, tổng kết từng lượt và cho phép ôn lại riêng câu sai. Điểm lượt đầu không bị tăng khi ôn lại.
- Không có migration, thao tác dữ liệu production, cập nhật secret hoặc thay đổi gói dịch vụ. Giữ D1/R2 hiện có. Metadata version xác nhận placement `targeted` đến `aws:ap-southeast-1`; các phản hồi HTTP trong lần kiểm tra này không có header `cf-placement`, nên không suy ra vị trí thực thi từ `cf-ray`.
- 83 test đạt, production build/TypeScript/dry-run đạt; lint các file ôn tập và route sửa không có lỗi. Lint toàn dự án còn 5 lỗi có sẵn trong `SearchModal.tsx`, `flashcard-manager.tsx`, `flashcard-player.tsx`, cùng các cảnh báo cũ; những file này không thay đổi trong bản phát hành.
- Kiểm tra sau deploy: trang chủ 200, ba assets JS/CSS khớp byte với build; API quiz thường/ôn tập, nháp và AI giải câu trả 401 khi chưa đăng nhập. Không dùng credential thật để thử đăng nhập. Browser automation host không khả dụng nên chưa xác nhận thao tác bấm trên một phiên learner thật; logic tương tác và markup được kiểm tra bằng regression/render tests.
- Chi tiết sử dụng và giới hạn tiến độ trong bộ nhớ: [QUIZ_STUDY.md](QUIZ_STUDY.md). Đáp án chỉ được cấp cho chế độ ôn tập rõ ràng sau kiểm tra quyền; luồng làm bài thông thường không trả đáp án đúng.

## Nhập giải thích từ PDF — ngày 13/11/2026

- Version production: `6f210e96-7639-4156-a36d-856059fd7070`; version trước để rollback: `7f84ac64-4267-41ec-90b0-a410a6b7a27e`.
- Parser tách phần giải thích Việt/Anh khỏi nội dung và lựa chọn, nhận cả nhãn `Đáp án B` không có dấu hai chấm. Luồng AI có trường `explanation` bắt buộc, chỉ chép lời giải có trong nguồn và vẫn yêu cầu Admin duyệt. Bản xem trước hiển thị giải thích và số câu có giải thích; giao diện xem lại giữ xuống dòng.
- Cache trích xuất tăng lên phiên bản 3 để không trả lại kết quả cũ đã bỏ giải thích. Không xóa cache cũ. Trích xuất lại với phiên bản mới có thể gọi provider lần nữa; không có lời gọi AI thật trong đợt kiểm thử/phát hành này.
- Kiểm tra file người dùng hoàn toàn tại local: 74 trang, đủ 298 nhãn câu từ 1 đến 298, không có nội dung câu/giải thích đọc được qua lớp văn bản. Đã đối chiếu trang render: nội dung nằm trong ảnh; cần đọc ảnh khi người dùng thực hiện import. Không gửi PDF thật cho Gemini, không tải file lên production hoặc thay thế dữ liệu khóa học.
- Không có migration, thay đổi secret, model hoặc tài nguyên D1/R2. Cấu hình giữ `keep_vars` và placement Singapore.
- 90 test đạt; production build, TypeScript, lint phần sửa và dry-run đạt. Hồi quy xác nhận giải thích đi xuyên suốt import → duyệt → ngân hàng → thêm vào quiz → API ôn tập, và cache cũ không che mất giải thích mới.
- Sau deploy: trang chủ 200, ba assets JS/CSS khớp byte bản build; API trích xuất AI, lưu import và ôn tập trả 401 khi chưa đăng nhập. Browser host chưa khả dụng, chưa xác nhận thao tác import trong phiên Admin thật hoặc chất lượng Gemini trên toàn bộ file người dùng.
- Hướng dẫn: [PDF_IMPORT.md](PDF_IMPORT.md). Các quiz nhập trước đây không tự được bổ sung lời giải; cần nhập từ nguồn hoặc sửa theo quy tắc bảo vệ lịch sử bài làm.

## Lưu tiến độ ôn tập và báo cáo câu hỏi — ngày 14/11/2026

- Chủ dự án đã kiểm tra local và cho phép deploy/đồng bộ Git cho riêng bản này. Version production: `c8da62d9-8e0e-48a6-b485-d0605654f5af`; version trước để rollback code: `6f210e96-7639-4156-a36d-856059fd7070`.
- Ôn tập lưu vị trí, lựa chọn, phản hồi, lượt ôn sai và kết quả lần đầu theo learner/quiz. Checkpoint trên thiết bị kết hợp đồng bộ server có revision; xung đột không ghi đè âm thầm. Bản nháp và điểm quiz chính thức dùng luồng riêng.
- Learner gửi báo cáo câu hỏi trong ôn tập, làm bài hoặc xem kết quả. Admin có hàng đợi và ghi chú đối chiếu; câu liên quan vào **Cần duyệt**, không thể bỏ qua bằng duyệt nhanh/hàng loạt hoặc xuất bản. Không tự thay đáp án hay điểm bài cũ.
- Backup riêng: `.wrangler/backups/studyflow-before-progress-reports-2026-11-14.sql` và bản `.portable.sql`, quyền file 600, được Git bỏ qua. Phục hồi thử SQLite đạt `quick_check`, không có vi phạm FK; bản portable bảo toàn 793 literal chứa NUL, giữ nguyên backup raw.
- Đã đối chiếu hai bảng còn thiếu rồi áp dụng riêng `0015_study_progress_question_reports.sql`; không chạy lại migration lịch sử. Thêm hai bảng và sáu chỉ mục, không cập nhật/xóa bản ghi hiện có. Sau migration, schema khớp file và `PRAGMA quick_check` đạt. Rollback code không xóa hai bảng mới; code cũ không cung cấp chức năng tiến độ/report này.
- Bộ regression 109 test đã đạt trong quá trình phát triển và bộ test đầy đủ chạy lại đạt với cấu hình production. TypeScript và dry-run đạt. Lint phần sửa không có lỗi, còn cảnh báo dependency `openQuiz` có sẵn; không khẳng định lint toàn dự án sạch.
- Sau deploy: trang chủ 200; ba assets JS/CSS khớp byte với build; GET/PUT tiến độ, POST báo cáo, GET/PATCH báo cáo Admin, bootstrap, quiz ôn tập và nháp đều trả 401 khi chưa đăng nhập. Luồng đăng nhập/lưu/khôi phục/report/duyệt/nộp bài đã kiểm tra qua HTTP local bằng tài khoản giả lập trong DB tạm.
- Giữ Worker, D1, R2, cấu hình placement Singapore, provider/model và secrets hiện có; không đổi gói dịch vụ. Không dùng credential thật hoặc tạo phiên Admin production để thử. Browser automation host không khả dụng nên chưa kiểm thử tự động thao tác trên phiên production có đăng nhập; dùng checklist [STUDY_PROGRESS_REPORTS.md](STUDY_PROGRESS_REPORTS.md) để kiểm tra lại.

## Hotfix đồng bộ duyệt câu hỏi và báo cáo — ngày 15/11/2026

- Chủ dự án yêu cầu hotfix và deploy cho riêng bản này. Version: `c331675a-9f99-4d35-9d54-126cf94023bd`; version trước để rollback code: `c8da62d9-8e0e-48a6-b485-d0605654f5af`.
- Nguyên nhân: editor chỉ lưu trạng thái câu hỏi/ngân hàng, không chuyển các report liên quan sang đã duyệt; hàng đợi report và cờ cần duyệt vì vậy không thống nhất.
- Lưu và xác nhận, duyệt đơn và duyệt hàng loạt câu hợp lệ đồng thời đóng các report hiện có theo câu/ngân hàng trong cùng transaction. Câu bị từ chối và report mới/mở lại trong lúc lưu vẫn chờ duyệt. Hàng đợi trong editor tải lại khi số report đổi. Báo cáo riêng vẫn có thể xác nhận độc lập.
- Bỏ textarea và yêu cầu nhập lý do giáo viên. API vẫn kiểm tra Admin và revision; các ghi chú cũ vẫn đọc được. Giữ khóa sửa nội dung quiz có lịch sử nộp, không thay điểm cũ hoặc tự sửa các bản đề cá nhân đã tạo.
- Không migration hoặc tự động đóng report cũ dựa trên suy đoán. Report đã treo trước hotfix cần lưu/xác nhận lại câu hoặc xác nhận report một lần. Xác nhận riêng report không xóa cờ lỗi import khác của câu.
- Backup trước phát hành: `.wrangler/backups/studyflow-before-review-sync-2026-11-15.sql` và bản portable, quyền 600, không đưa vào Git. Phục hồi thử SQLite đạt kiểm tra toàn vẹn/FK; bảo toàn 793 literal chứa NUL.
- Toàn bộ regression, production build, TypeScript, lint các file sửa và dry-run đạt. Bổ sung năm regression về đóng report trực tiếp/ngân hàng, duyệt đơn/hàng loạt, rollback, report đồng thời và query plan. Các truy vấn mới dùng chỉ mục theo câu/ngân hàng/ID; không quét toàn bộ report mở.
- Giữ nguyên Worker/D1/R2, cấu hình Singapore, secrets và provider/model. Kiểm tra production chỉ dùng HTTP công khai, không dùng credential thật hoặc tạo phiên Admin.
- Sau deploy: trang chủ HTTP 200; ba assets JS/CSS khớp byte bản build; API tiến độ, gửi report, danh sách/xác nhận report Admin, sửa/duyệt quiz và bootstrap trả 401 khi chưa đăng nhập. Chưa kiểm thử thao tác trên một phiên production có đăng nhập thật.

## Xóa câu hỏi, UI mobile, favicon và địa chỉ ngắn — ngày 15/11/2026

- Chủ dự án cho phép kiểm thử bằng Playwright, deploy và đổi địa chỉ cho riêng bản này. URL chính: **https://studyflow.battousai1504.workers.dev**. Version chính: `fdedd75b-83d7-4ea9-ae96-a56bc91637f0`; version trước để rollback code: `c331675a-9f99-4d35-9d54-126cf94023bd`.
- Đổi tên trực tiếp Worker thành `studyflow`, giữ UUID `ea80ab23da5a415ea179a7c2b4e34597` và lịch sử version. Đối chiếu trước/sau: cùng D1 `studyflow-d1`, R2 `site-creator-r2`, tên secrets và placement Singapore. Không migration, reset dữ liệu, đổi model/key hoặc đăng ký gói trả phí.
- Xóa đơn và nhiều câu dùng dialog trong app, có xem trước, cảnh báo câu ngoài bộ lọc/thay đổi chưa lưu, hủy bằng Escape và lỗi tại chỗ. API xác nhận toàn bộ tập chọn, xóa và chuyển quiz về nháp trong transaction; chặn quiz có bài làm và thay đổi đồng thời. Giữ câu trong ngân hàng.
- Qua kiểm thử bấm đã sửa thêm mất prompt/options khi đổi câu, editor thừa hưởng vị trí cuộn cũ, navigator mobile quá dài và banner duyệt chật. Draft Admin hiện giữ trong phiên editor; vẫn phải lưu trước khi rời editor/reload. Nút duyệt đạt tương phản 5,56:1 trên hai theme.
- Favicon trước đây trỏ nhầm domain metadata mẫu. Nay dùng URL cùng host, SVG/ICO/PNG và Apple icon; biểu tượng sách tím được tối giản để hiển thị rõ ở kích thước tab.
- Backup mới được chủ dự án cho phép rõ ràng: `.wrangler/backups/studyflow-before-quiz-delete-domain-2026-11-15.sql` và `.sql.portable.sql`, quyền 600, Git bỏ qua. Phục hồi thử SQLite đạt kiểm tra toàn vẹn, không vi phạm FK; bảo toàn 793 literal chứa NUL.
- Toàn bộ regression với cấu hình production, production build, TypeScript, lint phần sửa và dry-run đạt. Thêm 8 test xóa/favicon và 2 test proxy. Lint toàn dự án vẫn còn 5 lỗi có sẵn ở SearchModal/flashcard; không khẳng định toàn dự án sạch lint.
- Playwright/Chrome headless trên DB và tài khoản local riêng: Admin desktop 1440px, mobile 360/390/768px, sáng/tối; xóa đơn/hàng loạt, hủy/Escape, lỗi API/thử lại, chọn qua bộ lọc, giữ draft, khóa quiz đã có bài làm và lưu câu có report. Learner mobile: phản hồi tức thì, gửi report, lưu/thoát/mở lại và khôi phục tiến độ. Các kịch bản đạt không có `pageerror`.
- Địa chỉ cũ giữ Worker proxy riêng qua `wrangler.legacy.jsonc`, không có DB/R2/secrets. Version proxy hiện tại: `4d38da58-3d88-413c-9ce4-78c091a6406a`. Cờ `global_fetch_strictly_public` bắt buộc cho fetch giữa hai Worker qua public front door; bản proxy đầu tiên thiếu cờ đã được sửa và kiểm tra lại. Không rollback proxy về bản đầu thiếu cờ.
- Proxy giữ request body, cookie, status và Set-Cookie; không ép redirect. Host mới cần đăng nhập lại; draft/cache chỉ có trên thiết bị ở host cũ không tự chuyển sang host mới. Cần chờ đồng bộ tiến độ trước khi chuyển địa chỉ. Deploy ứng dụng bằng `wrangler.studyflow.jsonc`; chỉ deploy cầu nối bằng `wrangler.legacy.jsonc`, tránh ghi đè nhầm Worker.
- Sau deploy, cả hai URL trả trang chủ 200; 7 assets JS/CSS/icon khớp byte bản build; API bootstrap, tiến độ, report và sửa/xóa quiz trả 401 khi chưa đăng nhập; login thiếu dữ liệu trả 400. Playwright trên trang đăng nhập công khai của cả hai host kiểm tra role tab, sáng/tối, favicon, không tràn ngang và không lỗi JavaScript. Không dùng credential thật hoặc tạo phiên Admin production để kiểm thử.
- Kết quả/ảnh không nhạy cảm: `.wrangler/qa/quiz-delete-domain-2026-11-15/` (Git bỏ qua); dữ liệu và session thử local đã dọn. Checklist và đề xuất tiếp theo: [QUIZ_DELETE_UI_REVIEW.md](QUIZ_DELETE_UI_REVIEW.md). Chưa commit/push Git cho đợt này.


## Ngân hàng câu hỏi và reset editor khi copy đề — ngày 17/11/2026

- Chủ dự án duyệt deploy bản đã rà soát/kiểm thử, ưu tiên ổn định trong thời gian thi. URL: **https://studyflow.battousai1504.workers.dev**. Version: `6a693cd0-933e-4e32-90b5-ab3357f5913a`; version rollback code: `fdedd75b-83d7-4ea9-ae96-a56bc91637f0`.
- Phát hành picker bank mới: native dialog/focus/Escape, checkbox đúng kích thước, preview đáp án/giải thích, nguồn/trạng thái, lọc server/phân trang thay giới hạn 300, tìm số câu gốc/hoa thường tiếng Việt, giữ tập chọn qua trang/bộ lọc, lỗi/retry tại chỗ và toolbar thêm câu luôn hiện trên mobile.
- Add-from-bank xác nhận đúng course/quiz, giữ explanation/đáp án và cờ report; kiểm lại phạm vi trong batch, không thêm một phần khi nguồn/quiz thay đổi hoặc xuất hiện attempt. Trả số thực tế và chọn đúng câu đầu vừa thêm. Giữ quy tắc quiz có lịch sử phải copy để sửa.
- Reset component editor theo quiz ID khi tạo bản sao để không giữ selectedId/draft/selection của bản cũ và lưu nhầm câu khi xử lý report. API resolve report và điểm lịch sử không bị thay đổi.
- Các đề xuất từ audit (trạng thái tạo khóa nháp, count bank khi chapter NULL, bảo vệ draft khi rời editor, archive/versioning, màn bank độc lập) **chưa triển khai**. Không gộp thay đổi chưa duyệt vào đợt phát hành này.
- Chạy lại `STUDYFLOW_WORKER_CONFIG=wrangler.studyflow.jsonc npm test`: audit/build và 10 file regression đạt. TypeScript đạt; lint file sửa 0 lỗi, còn 1 cảnh báo `openQuiz` có sẵn. Dry-run đạt. Bằng chứng trước release gồm 21 kịch bản Playwright nghiệm thu + 1 ca tái hiện F05, 6 kiểm tra API Worker/D1 local; không có `pageerror` trong kết quả cuối. Xem [WORKFLOW_AUDIT_2026-11-16.md](WORKFLOW_AUDIT_2026-11-16.md).
- Không có migration, ghi dữ liệu thử production, thay key/model, đổi gói hoặc tạo D1/R2 mới. Dùng lại backup đã có `.wrangler/backups/studyflow-before-quiz-delete-domain-2026-11-15.sql`, kiểm chứng lại SQLite/FK đạt và bảo toàn 793 literal NUL; **đây là snapshot ngày 15/11, không phải backup mới ngày 17/11**. Không xuất thêm database hoặc chạy migration remote trong đợt này; rollback dùng code version, không phục hồi dữ liệu cũ.
- Metadata Cloudflare trước/sau bằng nhau ở Worker ID `ea80ab23da5a415ea179a7c2b4e34597`, D1 ID, R2 bucket, các binding/secrets names, biến Gemini và placement `aws:ap-southeast-1`. Chỉ deploy ứng dụng chính bằng cấu hình sinh `dist/server/wrangler.json`; proxy host cũ không redeploy.
- Sau phát hành: **44 kiểm tra HTTP đạt** trên cả host mới/cũ; trang chủ 200, 7 assets JS/CSS/icon mỗi host khớp byte bản build; bank/quiz mutation/progress/draft/report/AI trả 401 khi chưa login; login thiếu dữ liệu trả 400. Host cũ có header cầu nối đúng. Không đăng nhập bằng tài khoản thật hoặc kiểm thử sửa nội dung trên production; AI provider thật không được gọi.
- Bằng chứng không nhạy cảm: `.wrangler/qa/release-2026-11-17/`, Git bỏ qua. README cập nhật trạng thái đã phát hành. **Chưa commit/push Git** vì yêu cầu hiện tại chỉ phê duyệt deploy.

## Xóa và khôi phục nguồn ngân hàng — ngày 17/11/2026

- Chủ dự án duyệt riêng bản đã hoàn tất local cùng migration `0016`, yêu cầu deploy để ôn thi. Version: `fca4e009-5737-4ee1-ae2f-f79add9b54d1`; version trước để rollback code: `6a693cd0-933e-4e32-90b5-ab3357f5913a`.
- Thêm quản lý bank theo khóa học và đường mở từ picker: xóa từng câu/nhóm đã chọn, xác nhận có preview và cảnh báo câu ngoài bộ lọc, lỗi/retry tại chỗ, mục Đã xóa để khôi phục. Không xóa cứng source/options hoặc sửa snapshot quiz, điểm, tiến độ, draft và report đã có. Câu đã xóa bị loại khỏi lựa chọn vào quiz và đề luyện tập mới; lưu quiz cũ không làm nguồn tự xuất hiện lại.
- Sửa count khóa học bao gồm câu chưa gắn chương; thống kê khóa/chương loại nguồn đã xóa và dùng cùng điều kiện learner với tạo đề. Truy vấn archive theo nguồn dùng INTEGER PRIMARY KEY; actor dùng chỉ mục riêng. Audit FK nhận biết chỉ mục rowid PK, không tạo chỉ mục nguồn thừa.
- Schema production trước nâng cấp chưa có archive. Đã áp dụng **chỉ** `0016_question_bank_archives.sql`: một bảng và một chỉ mục, 2 câu DDL, không sửa/xóa bản ghi học tập. Kiểm tra sau migration xác nhận đúng định nghĩa, 0 nguồn archive ban đầu và cả hai lookup dùng SEARCH theo PK/index. Không replay migration lịch sử.
- Trước nâng cấp đã ghi mốc D1 Time Travel hiện tại vào bằng chứng local. Backup có sẵn ngày **15/11**, `.wrangler/backups/studyflow-before-quiz-delete-domain-2026-11-15.sql`, được phục hồi kiểm chứng lại SQLite/FK đạt, bảo toàn 793 literal NUL. **Không xuất backup mới; bản ngày 15/11 không đại diện dữ liệu hiện tại.** Không khôi phục database về snapshot cũ để rollback code. Giữ bảng và marker archive; code cũ bỏ qua marker nên có thể hiển thị lại nguồn đã xóa, cần phối hợp với chủ dự án nếu rollback.
- Chạy lại production-config audit/build và **142 test đều đạt**; TypeScript và deploy dry-run đạt. Playwright local đã đạt 7 kịch bản quản lý/xóa/khôi phục, giữ lịch sử/report, practice và thêm câu, desktop/mobile 320/390px, hai theme; không có pageerror. Changed-file lint 0 lỗi, một cảnh báo openQuiz có sẵn. Chi tiết: [QUESTION_BANK_MANAGEMENT.md](QUESTION_BANK_MANAGEMENT.md).
- Sau deploy **48 kiểm tra HTTP đạt** trên hai host; 7 assets mỗi host khớp byte bản build; bank GET/DELETE/PATCH và API quiz/progress/report/AI trả 401 khi chưa đăng nhập, login thiếu dữ liệu trả 400. Không dùng tài khoản thật, không xóa/khôi phục câu thử trên production, không gọi AI thật. Luồng ghi đã kiểm tra bằng dữ liệu giả lập trên Worker/D1 local riêng.
- Metadata trước/sau bằng nhau: Worker UUID, D1 ID, R2 bucket, tên binding/secrets, biến Gemini và placement Singapore. Không thay key/model/gói dịch vụ hoặc redeploy proxy host cũ.
- Bằng chứng Git bỏ qua: `.wrangler/qa/bank-source-release-2026-11-17/` và `.wrangler/qa/bank-source-delete-2026-11-17/`. README và hướng dẫn đã cập nhật trạng thái phát hành. **Không commit/push Git** trong đợt này.
