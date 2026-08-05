# Đặc tả sản phẩm StudyFlow

Phiên bản tài liệu: 1.2

Cập nhật: 04/08/2026

## 1. Tổng quan

StudyFlow là website học tập dành cho một Admin và nhiều Learner. Admin chịu trách nhiệm tạo tài khoản, tổ chức khóa học, tải tài liệu và tạo quiz. Learner đăng nhập bằng tài khoản được cấp, xem tài liệu và làm quiz để ôn tập.

Phiên bản này chủ động giữ cấu trúc đơn giản:

```text
Khóa học
├── Tài liệu PDF
└── Quiz
```

Chưa triển khai hệ thống chương/bài học nhiều tầng, flashcard, nhiều Admin hoặc cấp quản lý.

## 2. Mục tiêu

- Cung cấp không gian học tập tối, yên và tập trung.
- Phân tách rõ cổng đăng nhập Admin và Learner.
- Không cho phép Learner tự đăng ký.
- Bảo vệ tài khoản Learner bằng quy trình đổi mật khẩu lần đầu.
- Giúp Admin đưa một khóa học lên hệ thống trong ít thao tác.
- Cho Learner mở được PDF và hoàn thành quiz mà không gặp đường dẫn lỗi.
- Lưu bền vững tài khoản, phiên đăng nhập, khóa học và kết quả quiz.

## 3. Vai trò

### 3.1. Admin

Hệ thống hiện có đúng một tài khoản Admin khởi tạo từ cấu hình nội bộ. Username hoặc gợi ý tài khoản Admin không được điền sẵn hay hiển thị trên giao diện đăng nhập.

Admin được phép:

- Đăng nhập qua cổng Admin.
- Tạo, sửa, khóa, đặt lại mật khẩu và xóa Learner.
- Tạo, sửa, ẩn/hiện và xóa khóa học.
- Upload/xóa PDF trong từng khóa học.
- Tạo/xóa quiz trong từng khóa học.
- Xem thử tài liệu và quiz.

### 3.2. Learner

Learner được phép:

- Đăng nhập qua cổng Learner bằng tài khoản Admin đã cấp.
- Đổi mật khẩu bắt buộc trong lần đăng nhập đầu tiên.
- Xem các khóa học đang được xuất bản.
- Mở tài liệu PDF của khóa học.
- Làm quiz, nhận điểm và xem đáp án sau khi nộp.
- Xem lịch sử quiz cá nhân.

Learner không được phép:

- Tự đăng ký tài khoản.
- Truy cập API quản trị.
- Xem khóa học đang ở trạng thái nháp.
- Tạo, sửa hoặc xóa nội dung.

## 4. Yêu cầu chức năng

### FR-01 — Dark mode

- Website mặc định mở ở giao diện tối.
- Người dùng có nút chuyển dark/light.
- Lựa chọn được lưu trên thiết bị và áp dụng lại khi tải trang.
- Màu chữ, đường viền và trạng thái phải đủ tương phản ở cả hai theme.

### FR-02 — Đăng nhập

- Màn hình đăng nhập có hai lựa chọn rõ ràng: Admin và Learner.
- Form yêu cầu username và password.
- Không điền sẵn username và không hiển thị thông tin tài khoản Admin mặc định.
- Backend kiểm tra đồng thời thông tin đăng nhập, trạng thái tài khoản và vai trò đã chọn.
- Đăng nhập thành công tạo session cookie `HttpOnly`, `SameSite=Lax`, thời hạn 7 ngày.
- Đăng xuất hủy session trên D1 và cookie trình duyệt.

### FR-03 — Đổi mật khẩu lần đầu

- Tài khoản Learner mới luôn có cờ `must_change_password`.
- Sau lần đăng nhập đầu, Learner chỉ được thấy màn đổi mật khẩu.
- Mật khẩu mới phải dài ít nhất 8 ký tự, có chữ hoa, chữ thường và số.
- Mật khẩu mới phải khác mật khẩu tạm.
- Sau khi đổi thành công, cờ bắt buộc được tắt và Learner vào được website.

### FR-04 — Quản lý Learner

Admin có thể:

- Tạo Learner chỉ bằng username.
- Hệ thống tự đặt tên hiển thị ban đầu bằng username và cấp mật khẩu tạm `1234567@`.
- Lưu chính xác thời điểm tạo tài khoản trong `created_at` để phục vụ gói tháng/năm sau này.
- Sửa họ tên và username.
- Đặt lại mật khẩu về `1234567@`; thao tác này đăng xuất các session cũ và buộc đổi mật khẩu lần tới.
- Khóa/mở tài khoản.
- Xóa tài khoản Learner.

Ràng buộc:

- Username dài 4–32 ký tự, chỉ gồm chữ thường, số, `.`, `_`, `-`.
- Username là duy nhất.
- API chỉ cho phép thao tác trên tài khoản có vai trò `learner`.
- Không có endpoint đăng ký công khai.

### FR-05 — Quản lý khóa học

Admin có thể tạo khóa học với:

- Mã khóa học duy nhất.
- Tên khóa học.
- Mô tả.
- Màu nhận diện.
- Trạng thái `published` hoặc `draft`.

Admin có thể sửa hoặc xóa khóa học. Khi xóa, metadata D1 và các PDF liên quan trên R2 cũng phải được xóa.

Learner chỉ nhìn thấy khóa học `published`.

### FR-06 — Tài liệu PDF

- Admin chọn khóa học trước khi upload.
- Chỉ chấp nhận `application/pdf`.
- Kích thước tối đa 20 MB.
- Byte của file được lưu trong R2.
- D1 lưu id, khóa học, object key, tên, kích thước, MIME type và thời gian tạo.
- Người đã đăng nhập có thể mở PDF qua endpoint `/api/documents?id=...`.
- Learner không mở được tài liệu thuộc khóa học nháp.

### FR-07 — Quiz

Admin có thể tạo quiz thủ công hoặc tạo tự động từ PDF. Luồng PDF:

- Chọn tài liệu và khoảng trang cần nhập.
- Hệ thống đọc tiêu đề chương, cấu trúc `Câu N`, các lựa chọn A–H và nhận diện đáp án in đậm.
- Mỗi câu được lưu vào ngân hàng câu hỏi của khóa học theo chương; đồng thời hệ thống tạo một quiz đầy đủ chứa toàn bộ câu trong phạm vi nhập.
- Quiz được tạo ở trạng thái nháp; các câu không chắc chắn được gắn cờ cần duyệt.
- Admin sửa tên, nội dung, lựa chọn, đáp án đúng và giải thích; có thể thêm, xóa, nhân bản và đổi thứ tự câu.
- Quiz chỉ hiển thị cho Learner sau khi Admin xuất bản.
- Khi quiz đã có bài làm, nội dung bị khóa; Admin tạo bản sao nháp để chỉnh sửa mà không làm sai lịch sử kết quả.

Learner có thể:

- Tự tạo đề luyện tập từ ngân hàng theo một hoặc nhiều chương, số câu và thời gian mong muốn.
- Chọn đáp án.
- Nộp bài để server chấm điểm.
- Xem đáp án đúng và giải thích sau khi nộp.
- Làm lại quiz.
- Xem lịch sử điểm gần đây.

Đáp án đúng không được gửi cho giao diện Learner trước khi nộp bài.

## 5. Mô hình dữ liệu

| Bảng | Mục đích |
|---|---|
| `users` | Admin/Learner, username, mật khẩu băm, trạng thái đổi mật khẩu và trạng thái hoạt động |
| `sessions` | Phiên đăng nhập bằng token đã băm và thời hạn |
| `courses` | Thông tin khóa học và trạng thái xuất bản |
| `documents` | Metadata PDF và liên kết tới khóa học/R2 |
| `chapters` | Chương thuộc khóa học dùng để phân loại ngân hàng câu hỏi |
| `question_bank_items` | Câu hỏi nguồn dùng để sinh các đề luyện tập |
| `question_bank_options` | Các lựa chọn và đáp án đúng của câu hỏi trong ngân hàng |
| `course_quizzes` | Quiz thuộc khóa học |
| `course_questions` | Câu hỏi của quiz |
| `course_answer_options` | Bốn lựa chọn và cờ đáp án đúng |
| `course_quiz_attempts` | Điểm và thời gian nộp bài của từng người dùng |
| `course_quiz_responses` | Lựa chọn ở từng câu trong một lần làm bài |
| `quiz_import_jobs` | Tiến độ, kết quả và lỗi của một lần tạo quiz từ PDF |

Các bảng cũ của MVP được giữ lại trong schema để tránh xóa dữ liệu ngoài ý muốn, nhưng không còn được giao diện hiện tại sử dụng.

## 6. Bảo mật

- Mật khẩu được băm PBKDF2-SHA256 với salt ngẫu nhiên, không lưu plaintext.
- Token session được băm SHA-256 trước khi lưu D1.
- Mọi API ghi dữ liệu quản trị gọi `requireAdmin` phía server.
- Tài khoản bị khóa không thể dùng session cũ hoặc đăng nhập mới.
- Reset password làm mất hiệu lực mọi session của Learner đó.
- Thông báo đăng nhập sai không tiết lộ username có tồn tại hay không.
- File upload được kiểm tra MIME type và kích thước tại server.

## 7. Lưu trữ và runtime

- D1 lưu dữ liệu quan hệ.
- R2 lưu nội dung PDF.
- `localStorage` chỉ lưu lựa chọn dark/light trên thiết bị.
- Local production chạy bằng Wrangler/Miniflare, không chạy bằng Node ESM thuần.
- Build đầu ra là Cloudflare Worker-compatible ESM.

## 8. Tiêu chí nghiệm thu

1. Trang chủ trả HTTP 200, không chuyển sang Not Found khi thao tác trong ứng dụng.
2. Dark mode là mặc định và nút chuyển theme hoạt động.
3. Admin đăng nhập được bằng tài khoản mặc định.
4. Learner không thể tự đăng ký.
5. Admin tạo/sửa/khóa/reset password/xóa Learner được.
6. Learner mới bắt buộc đổi mật khẩu ở lần đăng nhập đầu.
7. Learner đăng nhập lại được bằng mật khẩu mới.
8. Admin tạo/sửa/xóa khóa học được.
9. Admin upload/mở/xóa PDF theo khóa học được.
10. Admin tạo quiz thủ công hoặc từ PDF, phân chương, duyệt/chỉnh sửa/xuất bản; Learner làm quiz và nhận điểm đúng.
11. Learner tự tạo đề theo chương, số câu, thời gian; chỉ dùng câu đã duyệt thuộc quiz Admin đã xuất bản.
12. Learner không truy cập được API quản trị hoặc đề cá nhân của learner khác.
13. Build, TypeScript và test tự động đều pass.

## 9. Ngoài phạm vi hiện tại

- Learner tự đăng ký hoặc quên mật khẩu qua email.
- Nhiều Admin hoặc cấp quản lý.
- Bài học nhiều tầng bên trong chương.
- Flashcard.
- Video, audio hoặc tài liệu ngoài PDF.
- OCR cho PDF scan chỉ chứa ảnh.
- AI tự sáng tác câu hỏi hoặc tự đoán đáp án khi tài liệu không có đáp án.
- Phân lớp và gán khóa học cho từng nhóm Learner.

## 10. Hướng phát triển tiếp theo

1. Bổ sung OCR cho tài liệu scan và các format bảng đáp án phức tạp.
2. Gán khóa học cho nhóm Learner thay vì hiển thị toàn bộ khóa đang mở.
3. Thêm trang cài đặt để Admin đổi mật khẩu mặc định.
4. Thêm quên mật khẩu và audit log.
5. Thêm dashboard phân tích sau khi đủ dữ liệu thực tế.
6. Mở rộng mô hình `Manager → Admin → Learner` khi sản phẩm cần nhiều đơn vị vận hành.
