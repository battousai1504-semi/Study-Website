# Bật đăng nhập bằng Google

Web chạy bình thường khi chưa bật Google: bạn bè vẫn tự tạo tài khoản bằng tên đăng nhập và mật khẩu. Nút "Tiếp tục với Google" chỉ hiện khi có đủ hai giá trị `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET`.

## 1. Tạo mã ứng dụng trên Google Cloud

1. Mở <https://console.cloud.google.com/>, tạo một project mới (miễn phí).
2. Vào **Google Auth Platform**, điền tên ứng dụng và email hỗ trợ, chọn đối tượng **External**.
3. Vào **Clients**, chọn **Create client**, loại **Web application**.
4. Ở **Authorized redirect URIs**, thêm đúng từng địa chỉ web sẽ dùng:
   - Chạy trên máy: `http://localhost:3000/api/auth/google/callback`
   - Web chính thức: `https://studyflow.battousai1504.workers.dev/api/auth/google/callback`
5. Lưu lại **Client ID** và **Client secret**.
6. Vào **Audience**, bấm **Publish app**. Nếu để ở chế độ Testing, chỉ những email được thêm vào danh sách thử mới đăng nhập được.

Web chỉ xin tên và email (`openid email profile`).

## 2. Đưa mã vào web

Trên máy, thêm vào tệp `.dev.vars` rồi khởi động lại `npm run dev`:

```dotenv
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
```

Với web chính thức, lưu dưới dạng secret khi phát hành. Lệnh này thay đổi production nên chỉ chạy khi đã duyệt phát hành:

```bash
npx wrangler secret put GOOGLE_CLIENT_ID --config wrangler.studyflow.jsonc
npx wrangler secret put GOOGLE_CLIENT_SECRET --config wrangler.studyflow.jsonc
```

Không đưa hai giá trị này vào Git.

## 3. Cách hoạt động

- Lần đầu bấm nút Google, web tạo tài khoản ở trạng thái chờ duyệt. Chủ web duyệt ở mục **Bạn học**.
- Google đã xác minh email, nên web không gửi thêm mã xác nhận.
- Nếu email Google trùng với email của một tài khoản có sẵn, web không tự gộp hai tài khoản.
- Tài khoản Google không có mật khẩu riêng trên StudyFlow.

## Lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| Google báo `redirect_uri_mismatch` | Địa chỉ ở bước 1.4 phải khớp từng ký tự, kể cả cổng và `http`/`https` |
| Không thấy nút Google | Thiếu một trong hai giá trị, hoặc chưa khởi động lại web |
| Chỉ một vài người đăng nhập được | Ứng dụng Google còn ở chế độ Testing, xem bước 1.6 |
