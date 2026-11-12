# Trạng thái đã đọc thông báo

Thông báo vẫn được tổng hợp từ quiz, kết quả và cảnh báo hiện có. Trạng thái đã đọc được lưu trong D1 ở bảng `user_notification_reads`, khóa chính gồm tài khoản và ID thông báo; không phụ thuộc phiên đăng nhập hoặc thiết bị.

- Bấm một thông báo đánh dấu riêng mục đó đã đọc, sau khi server lưu thành công mới mở nội dung.
- “Đã đọc tất cả” lưu các mục chưa đọc đang có trong danh sách. Các mục đã đọc trước đó được giữ nguyên; thông báo có ID mới vẫn chưa đọc.
- Tải lại trang hoặc đăng nhập lại lấy trạng thái từ `/api/bootstrap`. Mỗi tài khoản chỉ nhận và sửa trạng thái của mình.
- Nếu lưu thất bại, giao diện báo lỗi và giữ trạng thái chưa đọc để thử lại.
- Badge “mới” cạnh khóa học vẫn phản ánh quiz chưa làm; đây là trạng thái học tập riêng với badge thông báo chưa đọc.

## Nâng cấp database

Migration mới: `drizzle/0012_outstanding_next_avengers.sql`, chỉ thêm bảng trạng thái đã đọc. Không xóa hoặc thay đổi bài làm, quiz hay tài liệu.

Local: `npm run dev` hoặc `npm start` tự bổ sung bảng qua script chuẩn bị database, giữ nguyên dữ liệu `.wrangler/`.

Production: backup và kiểm tra schema/lịch sử migration trước khi phát hành. Áp dụng migration 0012 nếu chưa có bảng; với Sites, migration còn chờ nằm trong quy trình phát hành. Không chạy lại toàn bộ migration cũ trên database bootstrap từ `remote-schema.sql`. Database bootstrap bằng schema mới đã có bảng này. Worker mới cần bảng này trước khi phục vụ request bootstrap.

Trạng thái đã đọc từ các phiên của bản cũ không thể khôi phục vì chưa từng được lưu. Sau khi nâng cấp, có thể dùng “Đã đọc tất cả” một lần để xử lý danh sách cũ; các lần đọc sau sẽ được giữ lại.

## Tự kiểm tra

1. Đăng nhập, bấm chuông rồi mở một thông báo. Badge giảm và mục đó hết đánh dấu chưa đọc.
2. Tải lại trang; đăng xuất rồi đăng nhập lại cùng tài khoản. Mục vừa đọc vẫn được giữ.
3. Chọn “Đã đọc tất cả”, đăng nhập lại và kiểm tra chuông không còn số chưa đọc từ các mục đó.
4. Đăng nhập bằng tài khoản khác: trạng thái đọc của tài khoản trước không ảnh hưởng.
5. Tạo một kết quả quiz hoặc xuất bản quiz mới: mục mới vẫn hiện là chưa đọc.
6. Chặn request `/api/notifications/read` khi thử nghiệm: giao diện báo lỗi, không đánh dấu thành công giả.

Kiểm tra tự động: `npm test` và `npx tsc --noEmit`.
