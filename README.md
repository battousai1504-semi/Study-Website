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

## Tài khoản Admin mặc định

- Username: `minhthu`
- Password: `Thu@03112006`

Hệ thống hiện chỉ có một Admin. Learner không thể tự đăng ký; Admin phải tạo username và mật khẩu tạm trong màn hình **Học viên**.

## Luồng tài khoản Learner

1. Admin tạo tài khoản và mật khẩu tạm.
2. Learner chọn cổng đăng nhập Learner và dùng thông tin được cấp.
3. Trong lần đăng nhập đầu tiên, Learner bắt buộc đổi mật khẩu.
4. Các lần sau, Learner dùng username và mật khẩu mới.
5. Admin có thể sửa thông tin, đặt lại mật khẩu, khóa hoặc xóa tài khoản.

## Nội dung giai đoạn đầu

- Admin: tạo/sửa/xóa khóa học, upload PDF vào khóa học, tạo/xóa quiz.
- Learner: mở khóa học, xem PDF, làm quiz và xem lịch sử điểm.
- Tính năng flashcard và cấu trúc chương/bài học không nằm trong giao diện hiện tại.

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
