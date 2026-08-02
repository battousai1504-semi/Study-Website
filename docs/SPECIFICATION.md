# Đặc tả sản phẩm StudyFlow

**Phiên bản:** 1.1
**Ngày cập nhật:** 02/08/2026  
**Trạng thái:** Đang triển khai

## Thay đổi trong v1.1

- Dùng danh tính đã xác thực của nền tảng thay cho đăng nhập demo trên production.
- Lưu vai trò Admin/Learner trong D1 và kiểm tra quyền tại mọi API ghi dữ liệu.
- Chuẩn hóa snapshot MVP thành các bảng quan hệ cho users, courses, chapters, lessons, flashcards, quizzes, attempts và progress.
- Bổ sung chỉnh sửa, xóa, xuất bản/ẩn và sắp xếp nội dung.
- Lưu tiến độ bài học, kết quả flashcard và lịch sử quiz riêng cho từng learner.
- Giữ chế độ tài khoản demo chỉ trong môi trường phát triển cục bộ.

## 1. Tổng quan

StudyFlow là nền tảng học và ôn thi tập trung, kết nối bốn hoạt động trong một vòng lặp thống nhất:

> Học kiến thức → Ghi nhớ → Luyện tập → Đánh giá

Admin xây dựng khóa học, đăng tài liệu, soạn bài, tạo flashcard và quiz. Learner học theo lộ trình, nhận phản hồi sau bài luyện và theo dõi tiến độ cá nhân.

### 1.1. Vấn đề cần giải quyết

- Tài liệu, câu hỏi và ghi chú ôn thi thường nằm ở nhiều nơi, thiếu liên kết.
- Learner khó biết nên học gì tiếp theo và đang yếu ở chủ đề nào.
- Admin khó theo dõi hiệu quả nội dung và tiến độ của từng learner.
- Kết quả quiz thường chỉ có điểm số, chưa dẫn learner quay lại đúng kiến thức cần ôn.

### 1.2. Giá trị cốt lõi

- Một bài học liên kết trực tiếp với tài liệu, flashcard và quiz tương ứng.
- Learner luôn thấy bài tiếp theo, tiến độ và kế hoạch hôm nay.
- Admin nhìn thấy các chỉ số hành động được: tỷ lệ hoàn thành, điểm trung bình và chủ đề sai nhiều.
- Trải nghiệm tối ưu cho cả máy tính và điện thoại.

## 2. Mục tiêu và phạm vi MVP

MVP phải đáp ứng mười năng lực sau:

| ID | Năng lực | Tiêu chí hoàn thành |
|---|---|---|
| MVP-01 | Đăng nhập và phân quyền | Có luồng vào hệ thống cho Admin và Learner; mỗi vai trò có menu và chức năng riêng. |
| MVP-02 | Cấu trúc nội dung | Admin tạo được khóa học, chương và bài học. |
| MVP-03 | Tài liệu PDF | Admin chọn và tải tệp PDF; hệ thống kiểm tra định dạng, giới hạn 20 MB và lưu metadata. |
| MVP-04 | Flashcard | Admin tạo thẻ câu hỏi/đáp án; learner lật thẻ và đánh dấu mức độ ghi nhớ. |
| MVP-05 | Quiz | Admin tạo câu hỏi trắc nghiệm bốn lựa chọn, đáp án đúng và lời giải. |
| MVP-06 | Học và làm bài | Learner đọc bài học, đánh dấu hoàn thành và làm quiz. |
| MVP-07 | Kết quả chi tiết | Sau khi nộp bài, learner thấy điểm, đáp án đã chọn, đáp án đúng và lời giải. |
| MVP-08 | Theo dõi tiến độ | Hệ thống hiển thị tỷ lệ khóa học, bài đã hoàn thành và tiến độ phiên học. |
| MVP-09 | Dashboard Admin | Hiển thị học viên, hoàn thành, điểm quiz, hoạt động và hiệu quả khóa học. |
| MVP-10 | Responsive | Các màn hình chính sử dụng được từ 360 px trở lên và không mất chức năng cốt lõi. |

### 2.1. Ngoài phạm vi MVP

- Thanh toán và gói thuê bao.
- Lớp học trực tuyến hoặc video call.
- Chấm bài tự luận tự động.
- Mạng xã hội, chat nhóm và bảng xếp hạng.
- Ứng dụng iOS/Android native.
- Sinh nội dung bằng AI và trợ lý hỏi đáp.

Những hạng mục trên có thể được xem xét từ phiên bản 2.

## 3. Người dùng và quyền hạn

### 3.1. Learner

Mục tiêu: hoàn thành lộ trình ôn thi, ghi nhớ kiến thức và cải thiện điểm số.

Được phép:

- Xem khóa học đã được cấp quyền.
- Đọc bài học và tài liệu đã xuất bản.
- Đánh dấu bài học hoàn thành.
- Ôn flashcard và cập nhật trạng thái ghi nhớ.
- Làm quiz, xem điểm và lời giải.
- Xem dashboard, kế hoạch học và tiến độ cá nhân.

Không được phép:

- Tạo, sửa hoặc xóa nội dung khóa học.
- Xem dữ liệu tiến độ của learner khác.
- Xem báo cáo quản trị.

### 3.2. Admin

Mục tiêu: quản lý học liệu và cải thiện hiệu quả học tập của learner.

Được phép:

- Tạo và quản lý khóa học, chương, bài học.
- Upload PDF vào thư viện tài liệu.
- Tạo flashcard và câu hỏi quiz.
- Xuất bản hoặc lưu nháp nội dung.
- Xem danh sách learner và báo cáo tổng hợp.
- Xem chủ đề/câu hỏi có tỷ lệ sai cao.

## 4. Kiến trúc thông tin

### 4.1. Learner

```text
Đăng nhập
└── Tổng quan
    ├── Bài học tiếp theo
    ├── Khóa học đang tham gia
    ├── Kế hoạch hôm nay
    └── Gợi ý luyện tập
├── Khóa học
│   └── Chương
│       └── Bài học
├── Flashcard
└── Quiz
    └── Kết quả và lời giải
```

### 4.2. Admin

```text
Đăng nhập
└── Tổng quan quản trị
├── Nội dung
│   ├── Khóa học
│   ├── Chương
│   ├── Bài học
│   ├── Tài liệu PDF
│   ├── Flashcard
│   └── Quiz
├── Học viên
└── Phân tích
```

## 5. Yêu cầu chức năng

### FR-01 — Xác thực và phân quyền

1. Người dùng chưa đăng nhập nhìn thấy màn hình đăng nhập.
2. Sau đăng nhập, hệ thống xác định vai trò `admin` hoặc `learner`.
3. Menu, màn hình và thao tác ghi dữ liệu thay đổi theo vai trò.
4. Phân quyền sản xuất phải được kiểm tra phía server; không dựa vào trạng thái giao diện.
5. MVP hiện cung cấp tài khoản demo cho hai vai trò để đánh giá sản phẩm. Khi triển khai thực tế, dùng danh tính do nền tảng hosting cung cấp và bảng vai trò phía server.

### FR-02 — Quản lý khóa học

Admin có thể tạo khóa học với:

- Mã khóa học.
- Tên.
- Mô tả ngắn.
- Trạng thái nháp/đã xuất bản ở giai đoạn tiếp theo.

Một khóa học gồm nhiều chương; một chương gồm nhiều bài học. Tên khóa học và bài học là bắt buộc.

### FR-03 — Quản lý bài học

Mỗi bài học gồm:

- Tiêu đề.
- Mục tiêu.
- Nội dung chính.
- Tóm tắt.
- Thời lượng dự kiến.
- Trạng thái hoàn thành riêng của learner.

Learner có thể đánh dấu hoàn thành và đi đến quiz liên quan.

### FR-04 — Upload tài liệu

- Chỉ nhận `application/pdf`.
- Dung lượng tối đa 20 MB/tệp.
- Tệp được lưu trong object storage; thông tin tra cứu được lưu trong cơ sở dữ liệu.
- Metadata gồm: ID, tên gốc, object key, dung lượng, content type, thời điểm tạo.
- Không công khai object key trực tiếp cho client trong phản hồi upload.

### FR-05 — Flashcard

- Admin nhập mặt trước và mặt sau.
- Learner lật thẻ bằng click/chạm.
- Learner đánh dấu “Chưa nhớ” hoặc “Đã nhớ”.
- Giao diện hiển thị số thẻ hiện tại, tỷ lệ thuộc và số thẻ cần ôn lại.

### FR-06 — Quiz

- Mỗi câu có nội dung, bốn phương án, một đáp án đúng và lời giải.
- Learner phải trả lời đủ trước khi nộp.
- Hệ thống tính điểm chính xác theo đáp án tại thời điểm nộp.
- Kết quả hiển thị theo từng câu và phân biệt đúng/sai bằng cả màu sắc lẫn ký hiệu.
- Learner có thể làm lại bài.

### FR-07 — Tiến độ

- Tiến độ bài học gồm hai trạng thái: chưa hoàn thành/đã hoàn thành.
- Tiến độ khóa học là tỷ lệ bài học hoàn thành trên tổng số bài đã xuất bản.
- Dashboard hiển thị khóa học đang học, phần trăm hoàn thành và bài nên học tiếp.
- Thay đổi tiến độ phải được lưu bền vững.

### FR-08 — Dashboard Admin

Dashboard tối thiểu gồm:

- Tổng learner đang học.
- Tỷ lệ hoàn thành trung bình.
- Điểm quiz trung bình.
- Tổng số tài liệu/bài học.
- Hoạt động theo ngày.
- Hiệu quả theo khóa học.
- Lối tắt tạo bài học, upload PDF, tạo quiz và flashcard.

### FR-09 — Báo cáo

- Danh sách learner hiển thị tiến độ, điểm trung bình, chuỗi học và trạng thái.
- Báo cáo chủ đề yếu xếp theo tỷ lệ trả lời sai.
- Learner có tiến độ thấp được gắn nhãn “Cần hỗ trợ”.
- Dữ liệu mẫu trong MVP sẽ được thay bằng truy vấn tổng hợp thực tế khi có dữ liệu sử dụng.

## 6. Luồng nghiệp vụ chính

### 6.1. Admin tạo một bài học hoàn chỉnh

1. Admin đăng nhập.
2. Mở **Nội dung**.
3. Chọn khóa học và chương.
4. Tạo bài học, nhập tên, mô tả và thời lượng.
5. Upload tài liệu PDF liên quan.
6. Tạo flashcard.
7. Tạo các câu hỏi quiz và lời giải.
8. Kiểm tra rồi xuất bản.

### 6.2. Learner hoàn thành một phiên học

1. Learner đăng nhập và xem kế hoạch hôm nay.
2. Chọn **Tiếp tục học**.
3. Đọc bài và xem phần kiến thức cần nhớ.
4. Đánh dấu hoàn thành.
5. Làm quiz.
6. Xem điểm, đáp án và lời giải.
7. Ôn flashcard; đánh dấu thẻ nhớ/chưa nhớ.
8. Dashboard cập nhật tiến độ.

## 7. Mô hình dữ liệu đề xuất

### 7.1. Thực thể lõi

| Thực thể | Trường chính |
|---|---|
| User | id, email, display_name, role, created_at |
| Course | id, code, title, description, status, created_by, created_at |
| Enrollment | user_id, course_id, enrolled_at |
| Chapter | id, course_id, title, position |
| Lesson | id, chapter_id, title, summary, content, duration_minutes, status, position |
| Document | id, lesson_id, object_key, name, size, content_type, created_at |
| Flashcard | id, lesson_id, front, back, position |
| FlashcardReview | user_id, flashcard_id, result, reviewed_at, next_review_at |
| Quiz | id, lesson_id, title, time_limit_minutes, status |
| Question | id, quiz_id, prompt, explanation, position |
| AnswerOption | id, question_id, content, is_correct, position |
| QuizAttempt | id, quiz_id, user_id, score, started_at, submitted_at |
| QuizResponse | attempt_id, question_id, option_id, is_correct |
| LessonProgress | user_id, lesson_id, completed_at |

### 7.2. Lưu trữ trong MVP

- D1 lưu trạng thái ứng dụng có cấu trúc và metadata tài liệu.
- R2 lưu byte của tệp PDF.
- State demo hiện được lưu theo khóa `studyflow-demo` để toàn bộ luồng có thể thử ngay.
- Trước khi mở cho nhiều người dùng, state demo phải được chuẩn hóa thành các bảng ở mục 7.1 và gắn với danh tính người dùng.

## 8. API MVP

### `GET /api/state?key=studyflow-demo`

Trả về snapshot dữ liệu demo đã lưu hoặc `data: null` nếu chưa có.

### `POST /api/state`

Body:

```json
{
  "key": "studyflow-demo",
  "data": {}
}
```

Ghi mới hoặc cập nhật snapshot và thời điểm sửa.

### `POST /api/upload`

- Content-Type: `multipart/form-data`.
- Field: `file`.
- Chỉ nhận PDF tối đa 20 MB.
- Lưu object vào R2 và metadata vào D1.

Phản hồi thành công:

```json
{
  "id": "uuid",
  "name": "tai-lieu.pdf",
  "size": 1200000,
  "createdAt": "02/08/2026"
}
```

## 9. Trạng thái giao diện

Mọi màn hình có thao tác dữ liệu cần xét:

- Loading: đang tải dữ liệu hoặc upload.
- Empty: chưa có khóa học/tài liệu/câu hỏi.
- Success: lưu hoặc nộp bài thành công.
- Validation error: thiếu trường, sai định dạng, chưa trả lời đủ.
- Service unavailable: cơ sở dữ liệu hoặc object storage chưa được gắn.
- Offline: giao diện vẫn đọc dữ liệu đang có nhưng thông báo chưa đồng bộ.

## 10. Yêu cầu phi chức năng

### 10.1. Hiệu năng

- Nội dung chính của trang đầu nên hiển thị trong 2,5 giây ở mạng 4G thông thường.
- JavaScript phía client chỉ dùng cho phần tương tác.
- Tài liệu không được nạp toàn bộ trước khi learner yêu cầu mở.

### 10.2. Responsive

- Desktop: ≥ 1024 px.
- Tablet: 768–1023 px.
- Mobile: 360–767 px.
- Menu trái chuyển thành drawer trên mobile.
- Bảng dữ liệu được cuộn ngang khi không thể rút gọn an toàn.

### 10.3. Accessibility

- Mọi nút icon có nhãn truy cập.
- Điều khiển sử dụng được bằng bàn phím.
- Focus có chỉ báo rõ ràng.
- Không dùng màu sắc làm tín hiệu đúng/sai duy nhất.
- Hỗ trợ `prefers-reduced-motion`.
- Mục tiêu WCAG 2.1 AA cho bản phát hành công khai.

### 10.4. Bảo mật

- Xác thực và phân quyền phải được kiểm tra phía server ở bản production.
- Không tin `role` do client gửi lên.
- Kiểm tra MIME, dung lượng và tên tệp upload.
- Không trả object key hoặc URL không bảo vệ nếu tài liệu chỉ dành cho học viên.
- Dùng prepared statements cho truy vấn D1.
- Giới hạn tần suất đăng nhập, upload và nộp quiz khi ra mắt.
- Nhật ký thao tác tạo/sửa/xóa nội dung là yêu cầu cho giai đoạn production.

### 10.5. Sao lưu và quyền riêng tư

- Không lưu mật khẩu trong ứng dụng nếu sử dụng nhà cung cấp danh tính bên ngoài.
- Chỉ thu thập dữ liệu học tập cần thiết.
- Có chính sách xóa tài khoản và dữ liệu cá nhân trước khi mở công khai.
- Thiết lập quy trình sao lưu/khôi phục D1 và vòng đời tệp R2.

## 11. Phân tích sự kiện

Các sự kiện nên thu thập sau khi được người dùng đồng ý:

- `login_completed`
- `course_opened`
- `lesson_started`
- `lesson_completed`
- `flashcard_reviewed`
- `quiz_started`
- `quiz_submitted`
- `document_uploaded`
- `content_created`

Thuộc tính không chứa nội dung nhạy cảm hoặc toàn văn câu trả lời tự luận.

## 12. Tiêu chí nghiệm thu

1. Người kiểm thử vào được cả giao diện Admin và Learner từ màn hình đăng nhập demo.
2. Menu Admin không xuất hiện trong giao diện Learner và ngược lại.
3. Admin thêm được khóa học, chương, bài học; nội dung mới xuất hiện ngay trong danh sách.
4. Admin upload được PDF hợp lệ; file sai định dạng bị từ chối.
5. Admin tạo được flashcard và câu hỏi quiz.
6. Learner lật được flashcard và trạng thái ghi nhớ được cập nhật.
7. Learner chỉ nộp quiz khi đã trả lời đủ; điểm được tính đúng.
8. Kết quả hiển thị đáp án learner, đáp án đúng và lời giải.
9. Hoàn thành bài học làm thay đổi tiến độ hiển thị.
10. Dashboard Admin hiển thị đủ các chỉ số MVP và danh sách khóa học.
11. Giao diện dùng được ở 360 px, 768 px và 1280 px.
12. Build production hoàn tất không có lỗi TypeScript.

## 13. Lộ trình sau MVP

### Phiên bản 1.1

- Danh tính production và vai trò gắn với tài khoản.
- Chuẩn hóa dữ liệu snapshot thành các bảng quan hệ.
- Soạn thảo rich text và xem PDF trong trang.
- Lịch sử quiz và báo cáo theo từng learner.

### Phiên bản 1.2

- Lặp lại ngắt quãng theo lịch.
- Lịch ôn theo ngày thi.
- Ngân hàng câu hỏi, trộn đề và giới hạn thời gian.
- Thông báo nhắc học.

### Phiên bản 2.0

- Trợ lý AI dựa trên học liệu đã duyệt.
- Tạo nháp flashcard/quiz từ tài liệu.
- Hỏi đáp theo trích dẫn trong tài liệu.
- Cộng đồng hỏi đáp, sổ tay và nhóm học tập.

## 14. Định nghĩa hoàn thành

Một hạng mục được coi là hoàn thành khi:

- Đáp ứng tiêu chí chức năng và phân quyền.
- Có trạng thái loading, empty, success và error phù hợp.
- Dùng được bằng chuột, bàn phím và cảm ứng.
- Hoạt động trên desktop và mobile.
- Không phát sinh lỗi build/type-check.
- Có dữ liệu mẫu hoặc hướng dẫn đủ để người kiểm thử xác nhận luồng.
