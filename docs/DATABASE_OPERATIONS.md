# Database StudyFlow: vận hành trong gói miễn phí

## Kết quả rà soát ngày 11/11/2026

Production dùng Cloudflare D1 riêng `studyflow-d1`, binding `DB`, cùng Worker `studyflow` (tên trước đây: `site-creator-vinext-starter`). Đổi tên giữ nguyên ID Worker và D1; địa chỉ cũ dùng cầu nối không có binding database riêng. Không chuyển hosting, đổi database, reset tài khoản hoặc nâng gói dịch vụ.

Đã đối chiếu metadata thật sau migration: **19 bảng ứng dụng, 36 quan hệ khóa ngoại, 53 chỉ mục (kể cả unique/primary key)**. Không còn quan hệ thiếu chỉ mục ở đầu cột khóa ngoại. Cấu trúc các chỉ mục trong migration khớp production. `PRAGMA quick_check` đạt và `PRAGMA foreign_key_check` trả về 0 lỗi trên production; bản backup trước thay đổi cũng đạt.

Các export lịch sử như `lessons`, `quiz_attempts`, `app_state` còn trong Drizzle để tương thích mã cũ nhưng không tồn tại trong database production hiện tại. Không tạo lại những bảng này hoặc chạy toàn bộ migration lịch sử khi deploy.

## Những lỗi đã sửa

| Luồng | Vấn đề | Xử lý |
| --- | --- | --- |
| Xóa khóa học/tài liệu/học viên; thay ngân hàng câu hỏi | Thiếu chỉ mục ở các bảng con khiến kiểm tra FK/CASCADE/SET NULL quét lặp | Chỉ mục cho mọi quan hệ đang dùng, gồm bank/chapter/source document/user/course; không tắt khóa ngoại |
| Tải số câu theo chương; chọn đề luyện tập | Subquery đối chiếu bank question thiếu chỉ mục | `course_questions(bank_question_id)` và `question_bank_items(chapter_id)` |
| Lịch sử cá nhân, đếm lượt làm, kiểm tra bài đã nộp | Chỉ lọc được một phần điều kiện | Chỉ mục `(quiz_id, user_id, submitted_at)` |
| Dọn session hết hạn hoặc thu hồi tài khoản | Quét toàn bảng session | Chỉ mục `expires_at` và `user_id` |
| Sao chép đề dài | Gọi DB riêng theo từng câu; dễ vượt 50 query/request của Free | Hai lệnh INSERT SELECT trong một batch; giữ đúng thứ tự, nguồn, đáp án và trạng thái duyệt; tổng dưới 10 lượt gọi với đề 506 câu |
| Thêm nhiều câu từ bank | Vòng lặp DB theo câu, có thể lưu dở | Kiểm tra toàn bộ phạm vi trước ghi; thêm câu/đáp án/cập nhật quiz trong một batch; giới hạn 1.500 câu/lần |
| Xem 300 câu bank, cấp 200 quyền học | Danh sách IN có thể vượt 100 bind/query của D1 | `json_each(?)` giữ truy vấn tham số hóa, không nối giá trị người dùng vào SQL |
| Import và sửa câu | Xóa dữ liệu cũ rồi ghi qua nhiều lần; lỗi giữa chừng để lại nội dung thiếu | Thay thế câu/đáp án/bank trong transaction batch; lỗi chèn đáp án rollback dữ liệu cũ |
| Hoàn thành import rỗng | Có thể thay thế quiz/bank cũ trước khi phát hiện không có câu | Kiểm tra số câu trước bước hoàn thành/thay thế |
| Nộp bài | Lưu kết quả và xóa nháp riêng; nhóm lựa chọn tốn vòng lặp; chỉ số trùng có thể làm sai điểm | Attempt/responses/xóa nháp chung batch; nhóm lựa chọn một lượt và loại chỉ số trùng |
| Đổi thông tin/mật khẩu học viên | Có thể cập nhật dở hoặc chưa thu hồi session khi lỗi | Gom thay đổi và thu hồi session trong một batch |
| Lưu nháp | Gửi bản không đổi và các request chồng nhau; có thể ghi sau nộp bài | Hàng đợi tuần tự, gộp trạng thái mới nhất, bỏ bản trùng; checkpoint thời gian 30 giây; nộp bài chờ lượt lưu đang chạy; timeout 15 giây |
| Hết quota khi lưu nháp | Lỗi bị giấu và tiếp tục gửi tự động | Hiện lỗi rõ; dừng autosave khi đã nhận DATABASE_DAILY_LIMIT, cho thử lưu lại thủ công; nút lưu và quay lại chỉ rời trang khi lưu thành công |
| Xóa PDF/khóa học | Xóa R2 trước, DB lỗi thì bản ghi còn nhưng file mất | Chỉ dọn file sau khi DB xóa thành công; upload không đăng ký được thì thử dọn file mới |
| Tất cả API | Hết quota bị báo thành lỗi chung hoặc lỗi AI | HTTP 503 DATABASE_DAILY_LIMIT, no-store và Retry-After; bootstrap hiện lỗi rõ thay vì im lặng chuyển về login |

D1 và R2 không có transaction chung. Nếu dọn R2 thất bại sau khi DB đã xóa thành công, hệ thống giữ file không còn tham chiếu và ghi log để xử lý sau; không khôi phục giả một bản ghi đã xóa và không xóa PDF khi D1 thất bại. Không phát triển thêm tính năng flashcard trong đợt này; chỉ áp dụng bảo vệ database chung.

## Kiểm tra trước mỗi bản phát hành

```bash
npm run db:audit
STUDYFLOW_WORKER_CONFIG=wrangler.studyflow.jsonc npm test
npx tsc --noEmit
```

`db:audit` kiểm tra cột đầu của chỉ mục cho mọi FK trong hai schema bootstrap. Bộ test còn đọc trực tiếp khai báo Drizzle hiện tại, đối chiếu bảng đang dùng và kiểm tra query plan. Thiếu chỉ mục/thiếu bootstrap cho bảng mới sẽ làm kiểm tra thất bại.

Fixture D1 ép giới hạn 100 bind/query và mô phỏng transaction/RETURNING của batch. Test bao gồm đề 506 câu, chọn 300 câu bank, 200 quyền học, lỗi chèn dữ liệu, lỗi thu hồi session, import rỗng, lỗi R2/DB và hàng đợi nháp. **72 test đạt**, build/TypeScript đạt; lint không có lỗi, còn cảnh báo có sẵn. Chưa kiểm thử lại phiên đăng nhập người dùng thật sau đợt này vì quota đọc chưa làm mới.

## Migration và backup

- Migration `0013_quiz_delete_indexes.sql` đã áp dụng trong hotfix trước.
- Migration `0014_database_read_audit.sql` đã áp dụng trong đợt này: 19 CREATE INDEX IF NOT EXISTS, trong đó chỉ mục chương đã tồn tại. Không chạy lại toàn bộ lịch sử migration.
- Backup mới nhất, quyền file 0600 và được Git bỏ qua:
  - `.wrangler/backups/studyflow-db-audit-before-2026-11-11.sql`
  - `.wrangler/backups/studyflow-db-audit-before-2026-11-11.sql.portable.sql`
- Bản raw có 793 ký tự NUL trong chuỗi SQL do dữ liệu nguồn PDF. Bản portable thay biểu diễn SQL bằng nối `char(0)`, giữ nguyên giá trị, không sửa nội dung production. Đã phục hồi thử vào SQLite tạm và kiểm tra cấu trúc/khóa ngoại đạt. Giữ cả hai file, không đưa vào Git hoặc chia sẻ công khai.

Kiểm chứng một backup mới mà không chạm production:

```bash
node scripts/verify-database-backup.mjs /duong-dan-rieng/backup.sql --portable
```

Lệnh tạo file `.portable.sql` mới, không ghi đè bản gốc hoặc bản portable đã có. Không tự chạy restore vào production.

## Theo dõi dung lượng và hạn mức

```bash
npm run db:usage
```

Lệnh này đọc Insights trong 24 giờ, chỉ in fingerprint, loại lệnh, tên bảng và số dòng đọc; không in SQL literals/bindings. Kết quả gồm cả truy vấn chạy trước hotfix, không phải tổng quota toàn tài khoản. Xem thêm Cloudflare Dashboard → D1 → `studyflow-d1` → Metrics, và Billing → Billable Usage. Công cụ không chạy nền và không tự nâng gói.

Một số phép tổng hợp báo cáo và chọn ngẫu nhiên vẫn cần đọc các dòng thuộc phạm vi liên quan. Chỉ mục loại bỏ việc quét lặp không cần thiết; không biến gói miễn phí thành tài nguyên vô hạn. Mỗi lượt làm nhiều câu vẫn ghi nhiều responses và các chỉ mục tương ứng. Cần xem cả rows read và rows written khi số học viên/lượt luyện tăng.

Quota đã tiêu thụ không được hoàn lại khi sửa code hoặc thêm chỉ mục. Với sự cố ngày 11/11/2026, kỳ làm mới tiếp theo là **07:00 ngày 12/11/2026, giờ Việt Nam**; bản vá không thể mở lại quota đã cạn trước thời điểm này.

Tham khảo: [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [D1 indexing](https://developers.cloudflare.com/d1/best-practices/use-indexes/), [D1 query metrics](https://developers.cloudflare.com/d1/observability/metrics-analytics/), [D1 quota enforcement](https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/).
