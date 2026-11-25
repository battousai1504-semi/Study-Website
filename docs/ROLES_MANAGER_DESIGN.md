# Thiết kế vai trò Manager — 1 Manager, nhiều Admin, nhiều Learner

Trạng thái: **HOÃN — chưa triển khai.** Ngày 25/11/2026 chủ dự án quyết định giữ mô hình **1 Admin, nhiều Learner** vì quy mô hiện còn nhỏ. Tài liệu này được giữ làm kế hoạch để dùng khi cần mở rộng; khi đó bắt đầu từ Giai đoạn 0. Chưa có dòng code nào được viết. Soạn dựa trên mã nguồn tại commit `e9ad67e`, nên cần rà lại với code hiện hành trước khi làm.

Trong thời gian hoãn: code mới nên tránh thêm biểu thức hai nhánh kiểu `user.role === "admin" ? … : …` để việc mở rộng sau này không khó hơn.

Quyết định của chủ dự án (25/11/2026):

1. Mỗi Admin **chỉ thấy khóa học và Learner được phân công cho mình**.
2. **Manager không làm được việc của Admin** (không soạn quiz, không nhập PDF, không tạo Learner...).

Theo `AGENTS.md`, mọi migration và deploy production cần chủ dự án duyệt riêng cho từng lần phát hành. Toàn bộ phần dưới được thiết kế để làm và kiểm thử ở local trước.

---

## 1. Mô hình vai trò

```text
Manager (1)  ── tạo/khóa Admin, phân công, giám sát
   └── Admin (nhiều) ── mỗi Admin có tập khóa học + tập Learner được phân công
          └── Learner (nhiều) ── học các khóa học được cấp quyền
```

| | Learner | Admin | Manager |
| --- | --- | --- | --- |
| Học, làm quiz, báo cáo câu hỏi | ✅ | ❌ | ❌ |
| Soạn học liệu (khóa, PDF, ngân hàng, quiz) | ❌ | ✅ trong phạm vi | ❌ |
| Quản lý tài khoản Learner (tạo, khóa, reset) | ❌ | ✅ trong phạm vi | ❌ |
| Cấp quyền học cho Learner | ❌ | ✅ khi cả khóa và Learner đều trong phạm vi | ❌ |
| Xử lý báo cáo câu hỏi | ❌ | ✅ trong phạm vi | ❌ |
| Quản lý tài khoản Admin (tạo, khóa, reset) | ❌ | ❌ | ✅ |
| Phân công khóa học và Learner cho Admin | ❌ | ❌ | ✅ |
| Xem nhật ký thao tác | ❌ | Của chính mình | Của tất cả |
| Xem tổng quan, tiến độ | Của mình | Trong phạm vi | Toàn hệ thống (số liệu tổng hợp) |

**Ranh giới dữ liệu của Manager** (giả định, chủ dự án có thể đổi): Manager thấy tên, username, trạng thái của Admin và Learner, số liệu tổng hợp, và danh sách khóa học (mã, tên, trạng thái). Manager **không** thấy nội dung câu hỏi, đáp án, giải thích, PDF hay chi tiết báo cáo. Đây là hệ quả trực tiếp của quyết định 2.

---

## 2. Phân vai 32 luồng

Mã F01–F32 lấy từ [WORKFLOW_AUDIT_2026-11-16.md](WORKFLOW_AUDIT_2026-11-16.md).

### 2.1. Learner

F02 đăng nhập lần đầu · F10 xem PDF · F21 danh sách khóa/quiz · F22 làm bài có điểm · F23 tiếp tục bài đang làm · F24 ôn tập tức thì · F25 tiến độ ôn tập · F26 tự tạo đề theo chương · F27 kết quả và ôn câu sai · F28 báo cáo câu hỏi · F31 flashcard (tạm dừng).

### 2.2. Admin (chỉ trong phạm vi được phân công)

| Nhóm | Luồng |
| --- | --- |
| Khóa học | F05 tạo/sửa · F06 lưu trữ · F08 cấp quyền học |
| Người học | F07 quản lý tài khoản Learner |
| Tài liệu | F09 PDF |
| Nhập PDF | F11 phân tích · F12 AI trích xuất · F13 lưu import |
| Soạn quiz | F14 tạo thủ công · F17 sửa/sắp xếp/nhân bản/xóa câu · F18 AI giải câu · F19 duyệt nhanh/hàng loạt |
| Ngân hàng | F15 khám phá · F16 lọc/chọn/thêm |
| Xuất bản | F20 xuất bản/ẩn/bản sao |
| Phản hồi | F28 xử lý báo cáo của Learner |
| Theo dõi | F30 dashboard học viên và nhật ký (phạm vi của mình) · F31 quản lý flashcard |

### 2.3. Manager (mới)

| Mã | Luồng | Nguồn |
| --- | --- | --- |
| M1 | Tạo, sửa, khóa/mở khóa, đặt lại mật khẩu **Admin** | mới (mô phỏng F07 cho Admin) |
| M2 | Phân công khóa học và Learner cho Admin: xem trước, xác nhận, chống xung đột | mới (mô phỏng F08) |
| M3 | Xem nhật ký thao tác của **mọi** tài khoản quản trị | nâng từ F30 |
| M4 | Tổng quan: số khóa/Learner/lượt làm bài theo Admin và khóa học; danh sách khóa/Learner chưa có Admin | nâng từ F30 |
| M5 | Duyệt việc nhạy cảm (xuất bản, lưu trữ) | **chưa chốt, không nằm trong kế hoạch này** |
| M6 | Xem hạn mức hệ thống (D1, R2, AI) | liên quan F32, ưu tiên thấp |

### 2.4. Dùng chung cho cả ba vai trò

F01 đăng nhập · F03 đăng xuất/hết phiên · F04 điều hướng, theme, tìm kiếm · F29 thông báo (nội dung theo vai trò). F32 (phát hành, backup) là việc của người vận hành kỹ thuật, không thuộc vai trò nào trong ứng dụng.

---

## 3. Điểm khó nhất: hiện trạng trong code

Hiện `admin` là quyền cao nhất và **thấy tất cả**. Phạm vi được tính ở nhiều nơi, không có một chỗ tập trung:

- **12 route trong `app/api/admin/`** chỉ gọi `requireAdmin` và không kiểm tra khóa học nào: `content`, `course-access`, `users`, `quizzes`, `quiz-imports`, `question-bank`, `question-reports`, `flashcards`, `audit` và 3 route `ai/*`. Thêm `upload` (tải/xóa PDF) ngoài thư mục đó.
- **Route dùng chung có nhánh "admin"**: `bootstrap`, `quizzes` (GET), `documents`, `progress`. Ở đó `user.role === "admin" ? <thấy hết> : <nhánh Learner>`.
- Toàn bộ mã máy chủ có **37 chỗ** kiểm tra `role`, giao diện có **26 chỗ** (`isAdmin`, `role`).
- **Mối nguy lớn nhất:** nếu thêm vai trò thứ ba mà không sửa các nhánh `admin ? … : learner`, Manager sẽ **rơi vào nhánh Learner** (hoặc tệ hơn, nhánh Admin) một cách âm thầm. Mọi chỗ phải được viết lại thành rẽ nhánh ba chiều tường minh, mặc định là từ chối.
- `course-access` (PUT) hiện **thay toàn bộ tập quyền** của Learner. Với nhiều Admin, nó chỉ được thay phần thuộc khóa học trong phạm vi của Admin đó, nếu không Admin B sẽ vô tình xóa quyền Admin A đã cấp.
- Mã khóa học (`courses.code`) là duy nhất toàn hệ thống; hai Admin có thể đụng mã của nhau. Chấp nhận, thông báo lỗi chỉ nói "mã đã tồn tại", không lộ tên khóa của người khác.

### Vấn đề lưu vai trò trong cơ sở dữ liệu

Bảng `users` có ràng buộc `CHECK(role IN ('admin','learner'))` (ở `scripts/remote-schema.sql`, `scripts/local-schema.sql`, `db/setup.ts`) và **17 khóa ngoại khác trỏ tới `users`** (đếm theo `scripts/remote-schema.sql`). SQLite không cho sửa `CHECK` tại chỗ, nên muốn có `role = 'manager'` phải dựng lại bảng `users`. Với D1, đây là thao tác rủi ro: xóa bảng cha có thể kích hoạt `ON DELETE CASCADE` và **xóa lịch sử làm bài**, và em chưa kiểm chứng hành vi của D1 trong trường hợp này.

| Phương án | Cách làm | Ưu | Nhược |
| --- | --- | --- | --- |
| **A. Dựng lại `users`** | Thêm `manager` vào `CHECK` | Mô hình sạch | Migration nguy hiểm trên dữ liệu thật, phải diễn tập kỹ |
| **B. Bảng phụ `manager_accounts`** (**đề xuất**) | Tài khoản Manager nằm trong `users` (giữ `role='admin'`) cộng một dòng trong `manager_accounts`. Tầng xác thực tính *vai trò hiệu lực*: có dòng trong bảng phụ ⇒ `manager`, và `requireAdmin` từ chối | Migration chỉ thêm bảng, không đụng dữ liệu cũ | Hơi lệch chuẩn; mọi truy vấn "liệt kê Admin" phải loại Manager; có thể dọn sang A sau |

Phương án B là mặc định của kế hoạch. **Task 0** có một bước diễn tập phương án A trên bản sao dữ liệu; chỉ đổi sang A nếu diễn tập chứng minh an toàn.

---

## 4. Thiết kế dữ liệu (migration `0018`, chỉ thêm bảng)

```text
manager_accounts   (user_id PK → users)
admin_courses      (admin_id, course_id, assigned_by, assigned_at)  PK(admin_id, course_id), index(course_id)
admin_learners     (admin_id, learner_id, assigned_by, assigned_at) PK(admin_id, learner_id), index(learner_id)
assignment_versions(admin_id PK, revision, operation_id)            -- chống xung đột như learner_access_versions
```

- Khóa học ↔ Admin và Learner ↔ Admin đều là **nhiều–nhiều** để một khóa có thể do vài Admin cùng phụ trách và để chuyển giao khi một Admin nghỉ. Giao diện mặc định gán một Admin cho mỗi mục.
- `courses.created_by` giữ nghĩa "người tạo", **không** dùng làm quyền sở hữu.
- **Điền dữ liệu cũ:** mọi khóa học và mọi Learner hiện có được gán cho Admin duy nhất hiện nay (`INSERT OR IGNORE`, chạy lại được). Tài khoản `minhthu` vẫn là **Admin**, Manager là tài khoản mới. Làm vậy vì Manager không soạn được nội dung, nếu thăng `minhthu` lên Manager thì không còn ai làm Admin.
- Mật khẩu Manager **không** đi qua SQL migration. Có script `npm run manager:create` cho local (giống `admin:reset`).
- `admin_audit_events` giữ nguyên cấu trúc. Thêm loại đối tượng `admin`, `assignment`; Admin lọc theo `actor_id = chính mình`, Manager xem tất cả.

### Quy tắc phạm vi (một nơi duy nhất: `db/scope.ts`, mới)

- Khóa học trong phạm vi Admin ⇔ có dòng trong `admin_courses`. Quiz, tài liệu, chương, câu ngân hàng, job nhập PDF, báo cáo, flashcard đều thuộc một khóa học nên kế thừa phạm vi.
- Learner trong phạm vi Admin ⇔ có dòng trong `admin_learners`.
- Cấp quyền học (`enrollments`) chỉ hợp lệ khi **cả khóa học lẫn Learner** đều trong phạm vi của Admin thao tác. Sửa quyền chỉ chạm các dòng thuộc khóa học trong phạm vi.
- Lượt làm bài hiển thị cho Admin khi **khóa học và Learner đều trong phạm vi**.
- Truy cập ngoài phạm vi trả **404** (không phải 403) để không lộ sự tồn tại của dữ liệu.
- Hàm dùng chung: `assertCourseInScope`, `assertQuizInScope`, `assertLearnerInScope`, `assertBankQuestionInScope`, `assertDocumentInScope`, `assertReportInScope`, `assertImportJobInScope`, cùng đoạn SQL `courseScopeSql(adminId)` để bootstrap dùng chung.

---

## 5. Thiết kế quyền (`db/authz.ts`)

- `AppRole = "manager" | "admin" | "learner"`; `currentUser` trả vai trò hiệu lực (phương án B: tra `manager_accounts`).
- `requireAdmin`: chỉ Admin; **Manager bị 403**. `requireManager`: chỉ Manager. `requireReadyUser` giữ nguyên cho route dùng chung.
- Mọi biểu thức `user.role === "admin" ? A : B` được thay bằng hàm chọn nhánh ba chiều, ví dụ `viewerBranch(user)` trả `"manager" | "admin" | "learner"` và có `default: throw`. Không còn mệnh đề "không phải admin thì là learner".
- Tạo Learner ⇒ tự gán cho Admin vừa tạo. Tạo khóa học ⇒ tự gán cho Admin vừa tạo. Cả hai nằm trong cùng một `db.batch` với việc tạo.
- Thông báo của Admin (số báo cáo đang mở) hiện đếm **toàn hệ thống**; phải đếm theo khóa học trong phạm vi.

### API mới của Manager

| Route | Việc |
| --- | --- |
| `GET/POST/PATCH /api/manager/admins` | Danh sách, tạo (mật khẩu tạm một lần), sửa, khóa/mở khóa, đặt lại mật khẩu Admin. Không xóa vĩnh viễn, chỉ khóa |
| `GET/PUT /api/manager/assignments` | Ảnh chụp phân công của một Admin (kèm `revision`); PUT có xem trước và chống xung đột |
| `GET /api/manager/overview` | Số liệu tổng hợp, danh sách khóa/Learner chưa có Admin |
| `GET /api/manager/audit` | Nhật ký của mọi tài khoản quản trị, có lọc và phân trang |

Khóa Admin ⇒ thu hồi mọi phiên của họ. Khóa/xóa phân công **không** làm Learner mất quyền học đã cấp. Khóa học không còn Admin nào sẽ hiện trong mục "chưa có người phụ trách" để Manager gán lại.

---

## 6. Giao diện

- Thêm vai trò vào `app/types.ts` (`Role`, `View`) và `app/lib/navigation.ts`; Manager có menu riêng (Tổng quan, Admin, Phân công, Nhật ký, Cài đặt) và **không** thấy menu Khóa học/Quiz.
- Màn Admin: thông báo khi chưa được phân công gì ("Chưa có khóa học nào được giao cho bạn"), danh sách Learner chỉ gồm người của mình, khung tạo Learner ghi rõ "sẽ được gán cho bạn".
- Giao diện kiểm tra quyền chỉ để ẩn/hiện; **bảo vệ thật nằm ở máy chủ**.
- Hash URL hiện chặn Learner vào `learners/settings/reports`; mở rộng cho ba vai trò, Manager gõ URL của Admin phải bị đưa về trang Manager.

---

## 7. Thứ tự thực hiện

Nguyên tắc: **làm nền trước, không đổi hành vi nhìn thấy được; khóa phạm vi và kiểm thử xong rồi mới cho phép có Admin thứ hai.** Hệ thống chỉ có một Admin cho đến Giai đoạn 3 nên các giai đoạn đầu không thể bị khai thác; cổng chặn nằm ở cuối Giai đoạn 2.

| # | Giai đoạn | Nội dung | Phụ thuộc | Quy mô |
| --- | --- | --- | --- | --- |
| 0 | **Chốt thiết kế** | Duyệt tài liệu này. Diễn tập phương án A (dựng lại `users`) trên bản sao dữ liệu để quyết định A/B. Chốt các điểm ở mục 9 | — | S |
| 1 | **Nền móng, không đổi hành vi** | Migration `0018` + điền dữ liệu cũ; cập nhật `schema.ts`, `local-schema.sql`, `remote-schema.sql`, `setup.ts`; vai trò hiệu lực và `requireManager` trong `authz.ts`; `db/scope.ts` kèm test với fixture D1 | 0 | M |
| 2 | **Khóa phạm vi cho Admin** | Áp phạm vi lên mọi route, chia theo cụm: (2a) `bootstrap`, `content`, `users`, `course-access`; (2b) `upload`, `documents`, `quizzes`, `quiz-imports`, `question-bank`, `question-reports`, `flashcards`, `ai/*`; (2c) `progress`, `audit`, thông báo. Viết lại các nhánh `admin ? … : learner` | 1 | **L** |
| 2★ | **Cổng chặn** | Bộ test chéo chạy xanh: Admin B không đọc/sửa được gì của Admin A qua **từng** route; Manager bị 403 ở mọi route Admin; Admin bị 403 ở route Manager. Có test quét tĩnh để route mới trong `app/api/admin/` mà thiếu kiểm tra phạm vi sẽ làm test đỏ | 2 | M |
| 3 | **Backend Manager** | `manager/admins`, `manager/assignments`, `manager/overview`, `manager/audit`; `npm run manager:create` | 2★ | M |
| 4 | **Giao diện** | Khung và menu Manager (M1–M4), chỉnh màn Admin (trạng thái rỗng, nhãn), điều hướng ba vai trò | 3 | L |
| 5 | **Nghiệm thu local** | `npm test`, lint, `tsc`; kiểm thủ công 3 vai trò trên trình duyệt (tối thiểu 2 Admin, 3 Learner); rà các kênh rò rỉ (thông báo, tìm kiếm, nhật ký, thông báo lỗi, số đếm); cập nhật SPECIFICATION (v3), README, HOSTING, PRODUCTION | 4 | M |
| 6 | **Phát hành production** | **Cần anh duyệt riêng.** Backup và kiểm tra khôi phục → áp `0018` (chỉ thêm bảng) → deploy → tạo tài khoản Manager → Manager tạo Admin thứ hai → kiểm tra bằng tài khoản thật | 5 | S |

Gợi ý chia commit: một commit cho mỗi giai đoạn 1, 2a, 2b, 2c, 2★, 3, 4, 5. Mỗi commit đều phải qua `npm test`. Không push khi chưa có sự đồng ý của anh cho đúng lần push đó.

### Ghi chú về rollback (Giai đoạn 6)

Với phương án B, hàng của Manager trong `users` mang `role='admin'`. Nếu phải quay về mã cũ, mã cũ sẽ coi Manager là Admin có toàn quyền. Trước khi rollback mã, **khóa tài khoản Manager** (hoặc để chính chủ dự án giữ tài khoản đó). Các bảng mới là thuần thêm nên mã cũ bỏ qua chúng và không hỏng dữ liệu.

---

## 8. Kiểm thử cần có

- **Ma trận quyền:** 3 vai trò × từng route × {trong phạm vi, ngoài phạm vi}. Trong phạm vi: đúng kết quả. Ngoài phạm vi: 404 (Admin) hoặc 403 (Manager/Learner), **không** có thay đổi dữ liệu.
- **Hai Admin cùng chạm một Learner/khóa:** `course-access` của Admin B không xóa quyền Admin A đã cấp; tranh chấp hai Manager sửa cùng phân công trả 409.
- **Rò rỉ:** tên khóa/Learner của Admin khác không xuất hiện trong bootstrap, tìm kiếm, thông báo, nhật ký, thông báo lỗi và số đếm.
- **Phân công:** gán mới, rút lại, rút người cuối cùng của một khóa (cảnh báo, không hỏng), khóa Admin thu hồi phiên, Learner vẫn học bình thường.
- **Dữ liệu cũ:** sau migration và điền dữ liệu, Admin hiện tại thấy đúng những gì họ thấy trước đó, không mất khóa nào.
- **Quét tĩnh:** không còn biểu thức `role === "admin" ? … : …` hai nhánh ở route nào; mọi route trong `app/api/admin/` gọi `requireAdmin` và một hàm phạm vi (hoặc nằm trong danh sách ngoại lệ có chú thích, như `ai/*` không chạm dữ liệu).

---

## 9. Điểm cần chủ dự án chốt trước Giai đoạn 1

1. **Phương án lưu vai trò:** B (đề xuất, an toàn) hay A (sạch nhưng cần diễn tập). Quyết định sau khi diễn tập ở Giai đoạn 0.
2. **Khóa học ↔ Admin:** nhiều–nhiều (đề xuất) hay một khóa chỉ một Admin.
3. **Manager thấy gì:** đề xuất là thấy tên/username/trạng thái và số liệu tổng hợp, không thấy nội dung học liệu. Có muốn Manager xem thêm điểm từng Learner không?
4. **M5 (Manager duyệt xuất bản/lưu trữ):** đề xuất để ngoài phạm vi lần này.
5. **Admin có được nhìn thấy Admin khác không:** đề xuất là không (chỉ thấy bản thân).

## 10. Ngoài phạm vi

Nhiều Manager; phân cấp sâu hơn ba tầng; tự đăng ký; quên mật khẩu qua email; chia sẻ ngân hàng câu hỏi giữa các khóa hoặc Admin; Manager đóng vai Admin (đã bị loại theo quyết định 2).
