# Đặc tả sản phẩm StudyFlow

Phiên bản tài liệu: 2.0

Cập nhật: 25/11/2026 (đồng bộ với mã nguồn sau đợt phát hành Admin workflows 23/11/2026)

## 1. Tổng quan

StudyFlow là website học tập dành cho một Admin và nhiều Learner. Admin chuẩn bị học liệu: tạo tài khoản, tổ chức khóa học, tải PDF, nhập câu hỏi từ PDF vào ngân hàng câu hỏi, duyệt và xuất bản quiz. Learner đăng nhập bằng tài khoản được cấp, đọc tài liệu, làm quiz, ôn tập, xem lại câu sai và theo dõi tiến độ.

```text
Khóa học
├── Tài liệu PDF
├── Chương → Ngân hàng câu hỏi (câu nguồn)
├── Quiz (đầy đủ / thủ công / đề luyện tập của Learner)
└── Flashcard (đã bỏ ngày 27/12/2026)
```

Giao diện hiện bằng tiếng Việt, có theme tối/sáng và thanh bên thu gọn được. Hệ thống không có đăng ký công khai, nhiều Admin hoặc phân cấp quản lý.

## 2. Mục tiêu

- Không gian học tập yên, tập trung, dùng được trên máy tính và điện thoại.
- Biến PDF môn học thành ngân hàng câu hỏi có thể kiểm chứng: mỗi câu giữ trang nguồn, độ tin cậy, cảnh báo và giải thích gốc.
- Admin luôn là người duyệt cuối; AI chỉ hỗ trợ và không tự xuất bản.
- Learner chỉ thấy nội dung được cấp quyền, đáp án thi được chấm ở server.
- Lịch sử làm bài, tiến độ và báo cáo câu hỏi được bảo toàn khi nội dung thay đổi.
- Không lưu bí mật (mật khẩu, khóa API) trong mã nguồn hay Git.

## 3. Vai trò

### 3.1. Admin

Có đúng một tài khoản Admin (username `minhthu`). Tài khoản này **không có mật khẩu mặc định trong mã nguồn**: người vận hành tạo hoặc đặt lại nó bằng `npm run admin:reset` (local) hoặc cung cấp mật khẩu khởi tạo khi chuẩn bị database mới, và Admin phải đổi mật khẩu ở lần đăng nhập đầu. Trên production, tài khoản đã tồn tại và giữ mật khẩu hiện tại.

Admin được phép:

- Quản lý Learner: tạo, sửa họ tên/username, khóa/mở khóa, đặt lại mật khẩu tạm. Không xóa vĩnh viễn Learner; khóa thay thế xóa.
- Quản lý khóa học: tạo (mặc định ở trạng thái nháp), sửa, xuất bản/ẩn, lưu trữ và khôi phục.
- Cấp quyền học theo từng Learner, có ngày hết hạn tùy chọn.
- Tải PDF lên khóa học và bật/tắt hiển thị tài liệu cho Learner.
- Nhập câu hỏi từ PDF, tạo/sửa quiz, duyệt từng câu hoặc hàng loạt, xuất bản/hủy xuất bản, tạo bản sao khi quiz đã có bài làm.
- Quản lý ngân hàng câu hỏi: tìm, lọc, đưa vào quiz, xóa mềm và khôi phục câu nguồn.
- Dùng AI tùy chọn (Gemini) để chuyển trang PDF khó thành chữ, đề xuất lời giải, tạo flashcard.
- Xem và xử lý báo cáo câu hỏi, đọc thông báo, xem nhật ký quản trị.

### 3.2. Learner

Learner được phép:

- Đăng nhập, đổi mật khẩu bắt buộc ở lần đầu.
- Xem khóa học đã xuất bản mà mình được cấp quyền (còn hạn) và mở các tài liệu PDF được hiển thị.
- Làm quiz đã xuất bản (thi có tính giờ, lưu nháp), nhận điểm và xem đáp án sau khi nộp.
- Ôn tập không tính điểm với phản hồi tức thì và làm lại các câu sai.
- Tự tạo đề luyện tập theo chương từ ngân hàng câu hỏi.
- Xem lại câu sai, tiến độ cá nhân và lịch sử điểm.
- Báo cáo câu hỏi có vấn đề; ôn flashcard đến hạn (chức năng cũ được giữ nguyên).

Learner không được: tự đăng ký, gọi API quản trị, xem khóa học nháp/đã lưu trữ hoặc khóa chưa được cấp, xem đề luyện tập của Learner khác.

## 4. Yêu cầu chức năng

### FR-01 — Giao diện

- Mặc định theme tối, có nút chuyển tối/sáng; lựa chọn lưu trên thiết bị (`localStorage`).
- Thanh bên thu gọn được; điều hướng bằng URL hash (`#/courses/3/quizzes/12/study`) hỗ trợ Back/Forward và tải lại.
- Tìm kiếm bằng bàn phím (Ctrl/Cmd+K), hộp thoại thông báo có lọc đã đọc/chưa đọc.

### FR-02 — Đăng nhập và phiên

- Một form đăng nhập duy nhất (username + mật khẩu); **vai trò do server xác định sau khi xác thực**, không do người dùng chọn.
- Thông báo lỗi chung, không tiết lộ username có tồn tại hay không; tài khoản bị khóa không đăng nhập được.
- Giới hạn tần suất lưu bền vững theo IP (40 lần/10 phút) và theo cặp IP+username (10 lần/10 phút); chỉ lưu giá trị băm.
- Session cookie `HttpOnly`, `SameSite=Lax`, `Secure` trên HTTPS, thời hạn 7 ngày; token lưu dạng băm SHA-256 trong D1.
- Khi phiên hết hạn, giao diện mở khung khôi phục phiên mà không làm mất form đang nhập; thao tác thất bại không tự gửi lại.
- Đăng xuất hủy session trên D1 và cookie.

### FR-03 — Đổi mật khẩu bắt buộc

- Tài khoản có cờ `must_change_password` (Learner mới/được reset, Admin mới khởi tạo) chỉ thấy màn đổi mật khẩu cho đến khi hoàn tất.
- Mật khẩu mới dài ít nhất 8 ký tự, có chữ hoa, chữ thường và chữ số, và phải khác mật khẩu tạm.

### FR-04 — Quản lý Learner

- Tạo Learner với họ tên và username; hệ thống sinh **mật khẩu tạm ngẫu nhiên, duy nhất cho từng tài khoản**, chỉ hiện một lần trong hộp thoại bàn giao, không ghi vào log, audit hay README.
- Sửa hồ sơ, khóa/mở khóa và đặt lại mật khẩu là ba thao tác riêng. Đặt lại mật khẩu thu hồi mọi session cũ và bắt đổi mật khẩu lần tới; reset không tự mở khóa tài khoản.
- Username dài 4–32 ký tự, gồm chữ thường, số, `.`, `_`, `-`, và là duy nhất.
- API chỉ thao tác trên tài khoản vai trò `learner`.

### FR-05 — Quản lý khóa học và quyền học

- Khóa học có mã duy nhất, tên, mô tả, màu nhận diện, trạng thái `published` hoặc `draft` (mặc định `draft`).
- Lưu trữ khóa học **có thể khôi phục**: không xóa R2, câu hỏi, quyền học, bài làm, báo cáo hay tiến độ; khóa được khôi phục về trạng thái nháp.
- Cấp quyền: xem trước thay đổi (cấp/thu hồi/đổi hạn), xác nhận, có kiểm soát đồng thời (phiên bản theo Learner). Hết hạn tính theo giờ Việt Nam.
- Learner chỉ thấy khóa `published`, chưa lưu trữ và còn quyền học.

### FR-06 — Tài liệu PDF

- Chỉ nhận `application/pdf`, tối đa 20 MB, kiểm tra tại server.
- Nội dung lưu trong R2; D1 lưu metadata và cờ hiển thị cho Learner.
- Tài liệu được mở qua `/api/documents?id=...` sau khi kiểm tra quyền truy cập khóa học.

### FR-07 — Nhập PDF và ngân hàng câu hỏi

- Việc đọc PDF chạy **trong trình duyệt của Admin**: nhận diện chương, cấu trúc `Câu N`, lựa chọn A–H và đáp án in đậm; giữ trang nguồn, độ tin cậy, cảnh báo và giải thích in trong tài liệu.
- Gemini là tùy chọn: chuyển trang khó (kể cả ảnh) thành chữ, đề xuất lời giải. Khóa API chỉ nằm ở server; câu do AI đề xuất luôn cần Admin xem và lưu thủ công.
- Mỗi lần nhập tạo câu nguồn trong ngân hàng của khóa (theo chương) và một quiz nháp chứa các câu đó; câu không chắc chắn bị gắn `needs_review`.
- Xóa câu nguồn là xóa mềm, khôi phục được; quiz cũ, bài làm, tiến độ và báo cáo giữ liên kết và bản chụp.

### FR-08 — Quiz

- Quiz thuộc ba loại: `full` (từ PDF), `manual` (thủ công) và `practice` (do Learner tự tạo, chỉ chủ sở hữu thấy).
- Admin sửa nội dung, 2–8 lựa chọn với ít nhất một đáp án đúng, giải thích; thêm, xóa, nhân bản, đổi thứ tự, thêm câu từ ngân hàng (chọn xuyên trang/bộ lọc).
- Chỉ xuất bản được khi mọi câu đã duyệt và hợp lệ; việc này kiểm tra cả ở UI lẫn API.
- Quiz đã có bài nộp bị **khóa chỉnh sửa**; Admin tạo bản sao nháp để sửa mà không làm sai lịch sử.
- Chấm bài ở server: câu nhiều đáp án phải chọn đúng và đủ mới được điểm. Đáp án đúng không gửi cho Learner trước khi nộp.
- Bài đang làm được lưu nháp theo tài khoản (`course_quiz_drafts`).

### FR-09 — Ôn tập và tiến độ

- Chế độ **Ôn tập**: không tính giờ, phản hồi ngay (câu nhiều đáp án có nút kiểm tra), tóm tắt cuối lượt và làm lại riêng câu sai; điểm lượt đầu không đổi.
- Tiến độ ôn tập đồng bộ lên tài khoản, có checkpoint trên thiết bị khi mất mạng, xử lý xung đột giữa thiết bị bằng lựa chọn rõ ràng; thay đổi câu hỏi/đáp án vô hiệu hóa câu trả lời đã lưu của riêng câu đó.
- Ôn tập **không phải chế độ thi an toàn**: bộ đáp án được tải về trình duyệt sau khi kiểm tra quyền truy cập.
- Bảng tiến độ và danh sách câu sai theo từng Learner.

### FR-10 — Báo cáo câu hỏi và thông báo

- Learner báo câu hỏi khi làm bài, ôn tập hoặc xem kết quả; báo cáo lưu bản chụp câu hỏi, thứ tự đáp án và giải thích.
- Câu bị báo vào danh sách "Cần duyệt" và bị loại khỏi đề luyện tập mới tạo cho đến khi xử lý; duyệt/lưu câu hoặc xác nhận báo cáo sẽ đóng các báo cáo liên quan trong cùng giao dịch.
- Thông báo cho Admin (bài nộp, báo cáo) và trạng thái đã đọc được lưu theo tài khoản; thông báo được tải khi mở/làm mới dữ liệu, chưa đẩy realtime.

### FR-11 — Nhật ký quản trị

Giao dịch quản trị quan trọng (khóa học, tài khoản, quyền học, xuất bản/hủy xuất bản/xóa quiz) ghi sự kiện cùng giao dịch: người thực hiện, hành động, đối tượng, thời gian; không chứa mật khẩu hay nội dung câu hỏi. Admin xem có lọc và phân trang.

### FR-12 — Flashcard (đã bỏ ngày 27/12/2026)

Phần dưới mô tả bản cũ.

Admin quản lý thẻ (thêm/sửa/xóa, kéo-thả, AI tạo thẻ); Learner lật thẻ và đánh giá để xếp lịch ôn lặp lại. Chức năng được giữ nguyên nhưng không phát triển thêm.

## 5. Mô hình dữ liệu

Schema chi tiết nằm ở `db/schema.ts` và `drizzle/` (migration 0000–0017). Các nhóm bảng chính:

| Nhóm | Bảng | Mục đích |
|---|---|---|
| Tài khoản | `users`, `sessions`, `login_rate_limits`, `user_notification_reads` | Tài khoản, phiên, giới hạn đăng nhập, trạng thái đã đọc thông báo |
| Khóa học | `courses`, `course_archives`, `chapters`, `documents`, `enrollments`, `learner_access_versions` | Khóa học, lưu trữ, chương, tài liệu, quyền học và phiên bản quyền |
| Ngân hàng | `question_bank_items`, `question_bank_options`, `question_bank_archives` | Câu nguồn, lựa chọn, xóa mềm |
| Quiz | `course_quizzes`, `course_questions`, `course_answer_options` | Quiz, câu hỏi và lựa chọn (bản sao nội dung từ ngân hàng) |
| Bài làm | `course_quiz_attempts`, `course_quiz_responses`, `course_quiz_drafts`, `course_study_progress` | Điểm, câu trả lời, nháp thi, tiến độ ôn tập |
| Nhập PDF | `quiz_import_jobs`, `quiz_import_ai_batches` | Tiến độ nhập và cache lô AI |
| Báo cáo | `course_question_reports` | Báo cáo của Learner kèm bản chụp |
| Quản trị | `admin_audit_events` | Nhật ký quản trị |
| Flashcard | `flashcards`, `course_flashcards`, `course_flashcard_reviews`, ... | Thẻ và lịch ôn |
| Cũ (MVP) | `lessons`, `quizzes`, `questions`, `answer_options`, `quiz_attempts`, ... | Giữ lại để không xóa dữ liệu ngoài ý muốn, giao diện hiện tại không dùng |

## 6. Bảo mật

- Mật khẩu băm PBKDF2-SHA256 (100.000 vòng, giới hạn của Workers) với salt ngẫu nhiên; token session băm SHA-256.
- **Không có mật khẩu mặc định hay khóa API trong mã nguồn.** Khóa Gemini chỉ ở `.dev.vars` (bị Git bỏ qua) hoặc secret của Worker.
- Mọi API quản trị gọi `requireAdmin`; API người học gọi `requireReadyUser` (chặn tài khoản chưa đổi mật khẩu) và kiểm tra quyền theo khóa học.
- Tài khoản bị khóa không dùng được session cũ; reset mật khẩu thu hồi mọi session của Learner đó.
- Mật khẩu tạm dùng nguồn ngẫu nhiên mật mã, chỉ xuất hiện một lần trong phản hồi `no-store`.
- Tệp tải lên được kiểm tra MIME và kích thước ở server; lỗi quota D1 trả về dưới dạng lỗi dịch vụ tạm thời.
- Lịch sử Git trước ngày 25/11/2026 từng chứa mật khẩu khởi tạo của Admin; mật khẩu đó phải được xem là đã lộ và cần đổi ở mọi bản triển khai (xem [PRODUCTION.md](PRODUCTION.md)).

## 7. Lưu trữ và runtime

- D1 lưu dữ liệu quan hệ; R2 lưu nội dung PDF; `localStorage` chỉ lưu theme và checkpoint ôn tập/nháp trên thiết bị.
- Ứng dụng chạy trên Cloudflare Workers qua Vinext; local dùng Wrangler/Miniflare (`npm start`), không chạy Node ESM thuần.
- Cấu hình production: `wrangler.studyflow.jsonc`; địa chỉ cũ được giữ bằng cầu nối `wrangler.legacy.jsonc`.
- Phát hành và migration production luôn cần sự đồng ý của chủ dự án cho đúng lần phát hành đó (xem `AGENTS.md`).

## 8. Tiêu chí nghiệm thu

1. Trang chủ trả HTTP 200 và các route hash khôi phục đúng màn hình sau khi tải lại.
2. Theme tối mặc định, chuyển theme hoạt động.
3. Admin đăng nhập được bằng tài khoản đã được người vận hành khởi tạo; mã nguồn không chứa mật khẩu Admin.
4. Learner không tự đăng ký được; không truy cập được API quản trị hoặc khóa/quiz/đề của người khác.
5. Admin tạo, sửa, khóa/mở khóa, đặt lại mật khẩu Learner; mật khẩu tạm duy nhất và chỉ hiện một lần.
6. Learner mới (và Admin mới khởi tạo) buộc đổi mật khẩu ở lần đăng nhập đầu.
7. Admin tạo, lưu trữ, khôi phục khóa học; cấp quyền học có hạn và xử lý xung đột.
8. Admin tải, mở, ẩn PDF theo khóa học.
9. Nhập PDF → ngân hàng → duyệt → xuất bản; không xuất bản được khi còn câu chưa duyệt.
10. Learner làm quiz, nộp bài và nhận điểm đúng; quiz đã có bài nộp bị khóa chỉnh sửa.
11. Ôn tập lưu và khôi phục tiến độ, làm lại câu sai; báo cáo câu hỏi tới Admin và được đóng khi câu được duyệt.
12. Learner tự tạo đề luyện tập từ câu đã duyệt, không dùng câu đang bị báo cáo hoặc đã xóa mềm.
13. `npm run lint`, `npx tsc --noEmit` và `npm test` đều đạt.

## 9. Ngoài phạm vi hiện tại

- Learner tự đăng ký hoặc quên mật khẩu qua email.
- Nhiều Admin và vai trò Manager: **đã thiết kế nhưng hoãn**, xem [ROLES_MANAGER_DESIGN.md](ROLES_MANAGER_DESIGN.md); chưa triển khai. Phân lớp và gán khóa học theo nhóm Learner.
- Bài học nhiều tầng bên trong chương.
- Phát triển thêm tính năng flashcard.
- Video, audio hoặc tài liệu ngoài PDF.
- AI tự sáng tác câu hỏi hoặc tự đoán đáp án mà không qua Admin duyệt.
- Thông báo realtime/push và hộp thư sự kiện đầy đủ.
- Thi có giám sát: chế độ ôn tập không bảo vệ đáp án khỏi trình duyệt.

## 10. Hướng phát triển tiếp theo

1. Quy trình phát hành tái lập được, diễn tập khôi phục dữ liệu.
2. Phản hồi chất lượng nội dung chặt hơn từ báo cáo và lỗi của Learner.
3. Vòng ôn tập xây trên câu sai và tiến độ cá nhân.
4. Màn hình soạn thảo/quản lý phiên bản câu nguồn trong ngân hàng.
5. Quên mật khẩu và gán khóa học theo nhóm khi sản phẩm cần mở rộng.
