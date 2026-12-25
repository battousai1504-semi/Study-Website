# Duyệt nhiều câu và giải bằng AI

## Duyệt hàng loạt

Trong Quiz Editor, mỗi câu cần duyệt có checkbox riêng. Checkbox **Chọn tất cả đang hiển thị** chọn các câu cần duyệt nằm trong kết quả tìm kiếm/bộ lọc hiện tại. Các câu đã duyệt không cần chọn lại.

Lựa chọn được giữ khi đổi bộ lọc; giao diện ghi rõ tổng số câu đã chọn và số câu ngoài bộ lọc. **Bỏ chọn tất cả** xóa toàn bộ lựa chọn.

Nhấn **Duyệt N câu đã chọn** để xác nhận nội dung đã kiểm tra. Server kiểm tra từng câu: có nội dung, 2–8 lựa chọn đầy đủ và ít nhất một đáp án đúng. Câu đạt được duyệt, câu chưa đạt được giữ lại trong danh sách đã chọn cùng lý do để sửa. ID không thuộc quiz hoặc không tồn tại khiến toàn bộ yêu cầu bị từ chối trước khi ghi dữ liệu. Tối đa 1.500 câu mỗi yêu cầu, chia truy vấn để phù hợp giới hạn D1.

Duyệt cập nhật cả câu trong quiz và mục ngân hàng liên kết. Badge/số cần duyệt được tải lại. Quiz đã có bài làm vẫn khóa chỉnh sửa/duyệt; cần tạo bản sao. Không thể xuất bản khi còn câu cần duyệt. Khi đã sửa nội dung hoặc nhận lời giải AI chưa lưu, dùng **Lưu & xác nhận câu hỏi** trước khi duyệt hàng loạt.

## Giải bằng AI

Nút **Giải bằng AI** lấy đúng nội dung và lựa chọn hiện đang nhập. AI chỉ điền đề xuất đáp án và giải thích vào form; không tự lưu, duyệt hoặc xuất bản. Cần kiểm tra lại công thức, điều kiện và đáp án rồi nhấn Lưu.

Dùng chung khóa và model với phần đọc PDF: chỉ cần `ANTHROPIC_API_KEY` hoặc `GEMINI_API_KEY`; xem [PDF_IMPORT.md](PDF_IMPORT.md#cấu-hình). Khác biệt là khi giải, AI được đặt mức suy nghĩ cao và có tối đa 100 giây.

AI tự giải trước rồi mới so với các lựa chọn, giải thích cả lý do lựa chọn dễ nhầm bị sai, và gọi lựa chọn theo nội dung thay vì chữ cái vì thứ tự được xáo khi ôn tập.

Khi dịch vụ quá tải, web tự thử lại: Claude một lần, Gemini ba lần cách nhau 1, 2 và 4 giây (gói miễn phí hay bị 503). Lỗi khóa hoặc hết hạn mức không được thử lại. Nếu bộ lọc an toàn của Claude từ chối nhầm một câu, máy chủ của Anthropic tự chuyển câu đó sang một model Claude khác (`fallbacks: "default"`, không áp dụng cho Haiku).

Đầu ra JSON phải có chỉ số nguyên nằm trong phạm vi lựa chọn và giải thích dạng văn bản. Nếu AI báo thiếu hình/công thức/dữ kiện thì hiển thị phần cần bổ sung; không tự chọn đáp án. Khi lỗi, đáp án/giải thích đang có trên form được giữ nguyên. Nếu PDF đã bị đọc sai ký hiệu, đối chiếu PDF và sửa đề trước khi giải.

## Kiểm tra local

```bash
npm test
npx tsc --noEmit
npm start
```

Thử light/dark và màn hình nhỏ: badge Khóa học chỉ hiện số, không tràn sidebar; tên đầy đủ nằm trong tooltip/nhãn truy cập. Thử chọn lẻ/chọn tất cả, đổi bộ lọc, duyệt hỗn hợp câu hợp lệ và câu chưa có đáp án; tải lại để kiểm tra trạng thái đã lưu. Thử giải một câu hợp lệ, xác nhận dữ liệu chỉ được lưu sau khi nhấn Lưu.

Đợt sửa này không thêm schema hoặc migration mới; bảng cache của luồng import PDF trước đó vẫn theo `0011_violet_vapor.sql`.
