# StudyFlow

Nền tảng học tập hai vai trò Admin/Learner, tập trung vào khóa học, tài liệu PDF và quiz. Giao diện mặc định là dark mode và có thể chuyển sáng/tối.

## Yêu cầu

- Node.js `>=22.13.0`
- npm đi kèm Node.js

## Chạy website

Chế độ phát triển:

```bash
npm install
npm run dev
```

Kiểm thử bản production trên máy:

```bash
npm run build
npm start
```

Mở `http://127.0.0.1:3000`. Nhấn `Ctrl+C` để dừng.

Không dùng trực tiếp `vinext start`: dự án cần Wrangler/Miniflare để chạy Cloudflare D1, R2 và module `cloudflare:workers`.

Nếu cổng 3000 đang bận:

```bash
npm start -- --port 4000
```

Hệ thống hiện chỉ có một Admin. Thông tin đăng nhập quản trị không được hiển thị hoặc điền sẵn trên màn hình đăng nhập.

## Luồng tài khoản Learner

1. Admin nhập họ tên hiển thị và username để tạo tài khoản.
2. Hệ thống tự cấp mật khẩu tạm `1234567@` và lưu ngày tạo tài khoản.
3. Learner chọn cổng đăng nhập Learner và dùng thông tin được cấp.
4. Trong lần đăng nhập đầu tiên, Learner bắt buộc đổi mật khẩu.
5. Các lần sau, Learner dùng username và mật khẩu mới.
6. Admin có thể sửa thông tin, đặt lại mật khẩu về mặc định, khóa hoặc xóa tài khoản.

## Nội dung giai đoạn đầu

- Admin: tạo/sửa/xóa khóa học, upload PDF, trích xuất câu hỏi–đáp án theo chương vào ngân hàng, duyệt và xuất bản quiz đầy đủ.
- Learner: mở khóa học, xem PDF, làm quiz do Admin xuất bản hoặc tự tạo đề luyện tập theo chương, số câu và thời gian.
- Flashcard và cấu trúc bài học nhiều tầng chưa nằm trong giao diện hiện tại.

PDF có text thật được xử lý ngay trên trình duyệt của Admin để giảm tải máy chủ. Câu hỏi được phân chương, lưu vào ngân hàng và đồng thời tạo thành quiz đầy đủ ở trạng thái nháp; câu có cấu trúc không rõ được đánh dấu để duyệt thủ công.

## Các lệnh hữu ích

- `npm test`: build và chạy test tự động.
- `npx tsc --noEmit`: kiểm tra TypeScript.
- `npm run lint`: kiểm tra quy tắc mã nguồn.
- `npm run db:generate`: tạo migration Drizzle sau khi đổi schema.

## Lưu trữ local

Dữ liệu D1/R2 local nằm trong `.wrangler/`. Xóa thư mục này sẽ làm mất tài khoản, khóa học, quiz và tài liệu đã tạo trên máy.

Tài liệu dự án:

- `docs/SPECIFICATION.md`: đặc tả sản phẩm hiện tại.
- `docs/HOSTING.md`: kiến trúc hosting và phương án triển khai độc lập.
