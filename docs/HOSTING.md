# Kiến trúc hosting của StudyFlow

## 1. Website hiện đang được host như thế nào?

StudyFlow hiện được triển khai bằng **OpenAI Sites** tại:

`https://studyflow-hoc-tap.battousai1504.chatgpt.site`

Kiến trúc hiện tại:

```text
Người dùng
   │
   ▼
OpenAI Sites
   ├── Quyền truy cập riêng tư và Sign in with ChatGPT
   ├── Cloudflare Worker chạy ứng dụng Vinext/React
   ├── Cloudflare D1 lưu dữ liệu có cấu trúc
   └── Cloudflare R2 lưu tài liệu PDF
```

OpenAI Sites đang đảm nhiệm:

- Cung cấp URL và HTTPS.
- Build và phát hành phiên bản production.
- Quản lý quyền truy cập của website.
- Cấp và gắn tài nguyên D1/R2 vào ứng dụng.
- Chuyển thông tin người dùng đã đăng nhập đến ứng dụng qua header bảo mật.
- Quản lý phiên bản và rollback ở tầng nền tảng.

Mã nguồn vẫn nằm trong repository của dự án và không bị khóa vào giao diện kéo-thả của Sites.

## 2. Dữ liệu được lưu ở đâu?

### D1

D1 lưu:

- Tài khoản và vai trò.
- Khóa học, chương và bài học.
- Flashcard, quiz, câu hỏi và đáp án.
- Enrollment.
- Tiến độ bài học.
- Lịch sử ôn flashcard.
- Lịch sử làm quiz và từng câu trả lời.
- Metadata của tài liệu.

### R2

R2 lưu phần byte thực tế của PDF. D1 chỉ lưu tên, dung lượng, content type, object key và thời điểm upload.

## 3. Có thể host độc lập không?

Có. Mã nguồn hiện dùng React 19, Vinext, Vite và Cloudflare Worker-compatible ESM. Phương án ít phải sửa nhất là host trực tiếp trong tài khoản Cloudflare của chủ dự án.

### Phương án đề xuất: Cloudflare Workers + D1 + R2

```text
Tên miền riêng
   │
   ▼
Cloudflare Workers
   ├── StudyFlow frontend và API
   ├── D1 database của chủ dự án
   ├── R2 bucket của chủ dự án
   └── Nhà cung cấp đăng nhập độc lập
```

Các bước chuyển đổi:

1. Tạo tài khoản Cloudflare thuộc quyền sở hữu của dự án.
2. Tạo D1 database và R2 bucket.
3. Áp dụng các migration trong thư mục `drizzle/`.
4. Khai báo binding `DB` và `DOCUMENTS` trong cấu hình Worker.
5. Chọn nhà cung cấp danh tính: Auth.js, Clerk, Auth0 hoặc Supabase Auth.
6. Thay adapter đọc danh tính từ OpenAI Sites bằng adapter của nhà cung cấp đã chọn.
7. Build và deploy Worker.
8. Gắn tên miền riêng và bật HTTPS.
9. Chuyển dữ liệu D1/R2 từ môi trường Sites nếu cần giữ dữ liệu production.
10. Thiết lập backup, monitoring và cảnh báo chi phí.

Phần giao diện, mô hình dữ liệu và hầu hết API không cần viết lại. Phần thay đổi chính là adapter xác thực và cấu hình tài nguyên.

## 4. Các lựa chọn hosting khác

### Vercel + PostgreSQL/Supabase + object storage

Phù hợp nếu đội ngũ muốn dùng hệ sinh thái Next.js truyền thống. Cần thay:

- D1 bằng PostgreSQL.
- R2 bằng Supabase Storage, S3 hoặc Vercel Blob.
- Cloudflare bindings bằng biến môi trường và SDK tương ứng.

### VPS/Docker

Cho quyền kiểm soát cao nhất nhưng phải tự quản lý:

- Reverse proxy và HTTPS.
- Runtime Node.js.
- PostgreSQL.
- S3-compatible storage như MinIO.
- Backup, bảo mật, cập nhật và giám sát.

Chỉ nên chọn khi đội ngũ đã có kinh nghiệm vận hành máy chủ.

## 5. Khuyến nghị

Trong giai đoạn phát triển và kiểm thử, tiếp tục dùng OpenAI Sites để phát hành nhanh và có môi trường riêng tư.

Khi chuẩn bị mở cho người dùng thật:

- Tạo tài khoản Cloudflare riêng của dự án.
- Chọn một nhà cung cấp đăng nhập độc lập.
- Thiết lập tên miền riêng.
- Di chuyển D1/R2 và chạy kiểm thử hồi quy.

Cloudflare Workers + D1 + R2 là đích đến phù hợp nhất với kiến trúc hiện tại và yêu cầu thay đổi mã nguồn ít nhất.

## 6. Ranh giới xác thực trong v1.1

Ở bản đang chạy trên Sites:

- Sites thực hiện đăng nhập.
- StudyFlow nhận email/tên đã xác thực.
- StudyFlow tạo hồ sơ người dùng trong D1.
- Người dùng đầu tiên được khởi tạo làm Admin.
- Người dùng tiếp theo mặc định là Learner.
- Mọi API ghi dữ liệu kiểm tra vai trò ở phía server.

Khi host độc lập, chỉ lớp lấy danh tính cần thay thế. Quyền `admin`/`learner` vẫn tiếp tục được quản lý trong bảng `users` của StudyFlow.
