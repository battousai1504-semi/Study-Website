# Production StudyFlow — Cloudflare độc lập

Đích production hiện tại là Cloudflare Workers riêng, không phải GPT Sites. File `.openai/hosting.json` giữ metadata của đợt hosting cũ; không dùng project ID đó để phát hành bản production này.

**Quy tắc phát hành:** chỉ phát triển/kiểm thử local trước. Chủ dự án phải xác nhận cho đúng bản hiện tại trước khi deploy hoặc chạy migration remote; quyền phát hành từ các lần trước không được kế thừa. Bản lưu tiến độ ôn tập/report và migration `0015_study_progress_question_reports.sql` đã phát hành ngày **14/11/2026**, sau khi chủ dự án kiểm tra và cho phép; xem [hướng dẫn tính năng và kiểm tra](STUDY_PROGRESS_REPORTS.md).

| Tài nguyên | Giá trị |
| --- | --- |
| Website | https://site-creator-vinext-starter.battousai1504.workers.dev |
| Worker | `site-creator-vinext-starter` |
| Cloudflare Account ID | `a6ff50cc8aebd9c2154c11b21f447a7b` |
| D1 binding | `DB` → `studyflow-d1` |
| D1 database ID | `3b81f9ef-e9be-4ca0-ac52-1cdc1fb6f69b` |
| R2 binding | `DOCUMENTS` → `site-creator-r2` |
| Images binding | `IMAGES` |
| Cấu hình có thể tái sử dụng | `wrangler.studyflow.jsonc` |

Cấu hình này chỉ chứa tên/ID tài nguyên, không chứa secret. `keep_vars: true` giữ biến đã cấu hình trên Dashboard; Wrangler giữ nguyên secret hiện có. Không tạo database hoặc bucket mới khi cập nhật Worker này.

## Cấu hình AI production

`wrangler.studyflow.jsonc` đặt `GEMINI_PROVIDER=google` và cố định model giải/trích xuất ở `gemini-3.1-flash-lite`. Chế độ này bỏ qua `GEMINI_BASE_URL` lịch sử, dùng endpoint Google chuẩn của SDK. Gateway riêng chỉ được dùng khi chủ động đổi cấu hình provider; không tự chuyển endpoint khi gặp lỗi xác thực.

`GEMINI_API_KEY` phải là secret của Worker. Key local và production không tự đồng bộ khi build/deploy. Cập nhật bằng prompt/stdin của Wrangler; không đặt key trong file cấu hình, shell arguments, tài liệu hay Git. Kiểm tra trực tiếp provider bằng dữ liệu mô phỏng trước khi cập nhật key production.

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

Ghi lại version ID trước mỗi lần deploy bằng `wrangler deployments list --name site-creator-vinext-starter --config wrangler.studyflow.jsonc`. Dùng `wrangler rollback <version-id> --config wrangler.studyflow.jsonc` để quay lại code đã biết hoạt động. Rollback code không đảo ngược schema hoặc dữ liệu; hai bảng mới của đợt này tương thích với code cũ.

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
