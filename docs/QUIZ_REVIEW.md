# Duyệt nhiều câu và giải bằng AI

## Duyệt hàng loạt

Trong Quiz Editor, mỗi câu cần duyệt có checkbox riêng. Checkbox **Chọn tất cả đang hiển thị** chọn các câu cần duyệt nằm trong kết quả tìm kiếm/bộ lọc hiện tại. Các câu đã duyệt không cần chọn lại.

Lựa chọn được giữ khi đổi bộ lọc; giao diện ghi rõ tổng số câu đã chọn và số câu ngoài bộ lọc. **Bỏ chọn tất cả** xóa toàn bộ lựa chọn.

Nhấn **Duyệt N câu đã chọn** để xác nhận nội dung đã kiểm tra. Server kiểm tra từng câu: có nội dung, 2–8 lựa chọn đầy đủ và ít nhất một đáp án đúng. Câu đạt được duyệt, câu chưa đạt được giữ lại trong danh sách đã chọn cùng lý do để sửa. ID không thuộc quiz hoặc không tồn tại khiến toàn bộ yêu cầu bị từ chối trước khi ghi dữ liệu. Tối đa 1.500 câu mỗi yêu cầu, chia truy vấn để phù hợp giới hạn D1.

Duyệt cập nhật cả câu trong quiz và mục ngân hàng liên kết. Badge/số cần duyệt được tải lại. Quiz đã có bài làm vẫn khóa chỉnh sửa/duyệt; cần tạo bản sao. Không thể xuất bản khi còn câu cần duyệt. Khi đã sửa nội dung hoặc nhận lời giải AI chưa lưu, dùng **Lưu & xác nhận câu hỏi** trước khi duyệt hàng loạt.

## Giải bằng AI

Nút **Giải bằng AI** lấy đúng nội dung và lựa chọn hiện đang nhập. AI chỉ điền đề xuất đáp án và giải thích vào form; không tự lưu, duyệt hoặc xuất bản. Cần kiểm tra lại công thức, điều kiện và đáp án rồi nhấn Lưu.

Model mặc định: `gemini-3.1-flash-lite`; dự phòng: `gemini-3.8-flash`. Có thể cấu hình trong `.dev.vars` local hoặc vars/secrets của Worker production:

```dotenv
GEMINI_API_KEY=YOUR_KEY
GEMINI_PROVIDER=google
GEMINI_SOLVE_MODEL=gemini-3.1-flash-lite
GEMINI_SOLVE_FALLBACK_MODEL=gemini-3.8-flash
# Đặt GEMINI_SOLVE_FALLBACK_MODEL=none để tắt dự phòng.
# Bỏ GEMINI_PROVIDER=google nếu chủ động dùng gateway tương thích riêng:
# GEMINI_BASE_URL=https://your-compatible-endpoint.example
```

Khởi động lại server sau khi đổi biến. Key chỉ nằm ở backend, không commit `.dev.vars`. Cấu hình này độc lập với `GEMINI_IMPORT_MODEL` của luồng trích xuất PDF và không thay đổi model tạo flashcard.

Mỗi model có timeout 25 giây, tắt retry tự động của SDK, tối đa 2 lượt gọi. Chỉ chuyển sang model dự phòng khi gặp lỗi xử lý/timeout, model không còn khả dụng hoặc đầu ra không hợp lệ. Lỗi key/quyền, tham số hoặc quota không gọi lại sang model khác. Lượt dự phòng có thể phát sinh phí provider và được thông báo sau khi giải thành công.

Đầu ra JSON phải có chỉ số nguyên nằm trong phạm vi lựa chọn và giải thích dạng văn bản. Nếu AI báo thiếu hình/công thức/dữ kiện thì hiển thị phần cần bổ sung; không tự chọn đáp án. Khi lỗi, đáp án/giải thích đang có trên form được giữ nguyên. Nếu PDF đã bị đọc sai ký hiệu, đối chiếu PDF và sửa đề trước khi giải.

## Kiểm tra local

```bash
npm test
npx tsc --noEmit
npm start
```

Thử light/dark và màn hình nhỏ: badge Khóa học chỉ hiện số, không tràn sidebar; tên đầy đủ nằm trong tooltip/nhãn truy cập. Thử chọn lẻ/chọn tất cả, đổi bộ lọc, duyệt hỗn hợp câu hợp lệ và câu chưa có đáp án; tải lại để kiểm tra trạng thái đã lưu. Thử giải một câu hợp lệ, xác nhận dữ liệu chỉ được lưu sau khi nhấn Lưu.

Đợt sửa này không thêm schema hoặc migration mới; bảng cache của luồng import PDF trước đó vẫn theo `0011_violet_vapor.sql`.
