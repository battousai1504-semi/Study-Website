# Ôn tập tức thì

Trong tài khoản **Learner**, mở khóa học rồi chọn **Ôn tập** bên cạnh quiz. **Làm bài** vẫn là luồng nộp bài và lưu kết quả như trước.

## Cách sử dụng

1. Câu một đáp án: chọn một lựa chọn để xem kết quả ngay.
2. Câu nhiều đáp án: chọn đủ các lựa chọn rồi bấm **Kiểm tra đáp án**. Chỉ đúng khi chọn đúng toàn bộ tập đáp án, không thừa hoặc thiếu.
3. Đáp án đúng có dấu ✓ và màu xanh. Lựa chọn sai có dấu ✕ và màu đỏ. Phần giải thích xuất hiện sau khi kiểm tra; câu chưa có giải thích sẽ hiển thị thông báo tương ứng.
4. Bấm **Câu tiếp theo** sau khi đọc. Có thể dùng danh sách số để chuyển câu hoặc quay lại xem phản hồi. Câu đã kiểm tra được khóa trong lượt hiện tại.
5. Kiểm tra hết các câu để xem tổng kết. Chọn **Ôn lại … câu sai** để bắt đầu lượt mới chỉ gồm các câu sai của lượt vừa xong, hoặc **Ôn lại toàn bộ** để bắt đầu phiên mới.

Mỗi lượt chỉ tính lần kiểm tra đầu của từng câu. Điểm lượt đầu luôn giữ nguyên khi ôn lại câu sai. Không có đồng hồ đếm ngược.

## Dữ liệu và giới hạn

- Tiến độ chỉ nằm trong bộ nhớ của phiên đang mở. Tải lại, đóng hoặc rời trang sẽ mất tiến độ ôn tập.
- Không tạo quiz/câu hỏi mới, không lưu hoặc xóa bản nháp làm bài, không nộp lượt thi và không thay đổi lịch sử điểm, badge quiz mới hay thông báo.
- Một lần tải `GET /api/quizzes?quizId=<id>&mode=study` lấy câu hỏi và đáp án. Các lần chọn, kiểm tra, chuyển câu và ôn lại đều xử lý tại trình duyệt, không gọi AI và không ghi database.
- Backend áp dụng cùng quyền truy cập quiz: đăng nhập hợp lệ, đã đổi mật khẩu bắt buộc, khóa học và quiz đã xuất bản, quiz chưa lưu trữ, quyền học còn hạn. Đề cá nhân chỉ chủ sở hữu được truy cập.
- Quiz rỗng, câu chưa duyệt hoặc thiếu nội dung/đáp án hợp lệ sẽ bị từ chối để tránh học nhầm. Admin cần sửa và duyệt nội dung.
- Response dùng `Cache-Control: private, no-store`. Luồng làm bài thông thường không trả chỉ số đáp án đúng cho learner.
- Chế độ ôn tập chủ động cung cấp đáp án cho trình duyệt sau khi kiểm tra quyền. Người học có thể xem đáp án bằng công cụ trình duyệt; đây là tính năng tự học, không phải cơ chế bảo mật đề thi.

## Kiểm tra trước khi phát hành

`npm test` bao gồm kiểm tra máy trạng thái ôn tập, phản hồi được render, ranh giới tài khoản, câu nhiều đáp án, ôn lại câu sai và tải nội dung quiz 506 câu bằng hai truy vấn chỉ đọc (ngoài truy vấn xác thực). Kiểm tra thủ công bằng tài khoản learner: thử cả hai nút **Làm bài / Ôn tập**, quay lại câu cũ, hoàn thành một lượt, ôn lại câu sai, và mở lại bản nháp làm bài để xác nhận dữ liệu giữ nguyên.

Tính năng này không cần migration hoặc thay đổi dữ liệu production.
