# Duyệt nhiều câu và giải bằng AI

## Duyệt hàng loạt

Trong Quiz Editor, mỗi câu cần duyệt có checkbox riêng. Checkbox **Chọn tất cả đang hiển thị** chọn các câu cần duyệt nằm trong kết quả tìm kiếm/bộ lọc hiện tại. Các câu đã duyệt không cần chọn lại.

Lựa chọn được giữ khi đổi bộ lọc; giao diện ghi rõ tổng số câu đã chọn và số câu ngoài bộ lọc. **Bỏ chọn tất cả** xóa toàn bộ lựa chọn.

Nhấn **Duyệt N câu đã chọn** để xác nhận nội dung đã kiểm tra. Server kiểm tra từng câu: có nội dung, 2–8 lựa chọn đầy đủ và ít nhất một đáp án đúng. Câu đạt được duyệt, câu chưa đạt được giữ lại trong danh sách đã chọn cùng lý do để sửa. ID không thuộc quiz hoặc không tồn tại khiến toàn bộ yêu cầu bị từ chối trước khi ghi dữ liệu. Tối đa 1.500 câu mỗi yêu cầu, chia truy vấn để phù hợp giới hạn D1.

Duyệt cập nhật cả câu trong quiz và mục ngân hàng liên kết. Badge/số cần duyệt được tải lại. Quiz đã có bài làm vẫn khóa chỉnh sửa/duyệt; cần tạo bản sao. Không thể xuất bản khi còn câu cần duyệt. Khi đã sửa nội dung hoặc nhận lời giải AI chưa lưu, dùng **Lưu & xác nhận câu hỏi** trước khi duyệt hàng loạt.

## Giải bằng AI

Nút **Nhờ AI gợi ý đáp án** nằm ngay dưới các lựa chọn và gửi đúng nội dung đang nhập. Trong lúc chờ có đồng hồ đếm giây và nút **Dừng**; vẫn sửa được câu này hoặc sang câu khác.

Kết quả hiện thành một khung gợi ý, nêu đáp án AI chọn giống hay khác đáp án đang có. AI không tự sửa gì: người soạn chọn **Dùng đáp án và giải thích**, **Chỉ lấy đáp án**, **Chỉ lấy giải thích** hoặc **Bỏ qua**, kiểm tra lại rồi nhấn Lưu. Nếu câu hỏi đã đổi sau khi hỏi, gợi ý cũ không còn dùng được.

Hỏi nhiều câu một lần: **Chọn nhiều** → tick tối đa 20 câu → **Nhờ AI gợi ý**. Các câu được hỏi lần lượt, câu nào xong có nhãn "Có gợi ý AI". Hết hạn mức, sai khóa hoặc mất mạng thì dừng và báo còn bao nhiêu câu.

Dùng chung khóa và model với phần đọc PDF: chỉ cần `ANTHROPIC_API_KEY` hoặc `GEMINI_API_KEY`; xem [PDF_IMPORT.md](PDF_IMPORT.md#cấu-hình). Khác biệt là khi giải, AI được đặt mức suy nghĩ cao và có tối đa 60 giây.

AI tự giải trước rồi mới so với các lựa chọn, giải thích cả lý do lựa chọn dễ nhầm bị sai, và gọi lựa chọn theo nội dung thay vì chữ cái vì thứ tự được xáo khi ôn tập.

Gói miễn phí của Gemini có lúc báo quá tải (503), có lúc im lặng không trả lời. Vì vậy, khi model chính lỗi hoặc im lặng quá 10 giây, web hỏi thêm `gemini-3.5-flash-lite`, rồi `gemini-3.1-flash-lite`; câu trả lời tốt đầu tiên được dùng và các lượt còn lại bị hủy. Tên model đã trả lời hiện trong khung gợi ý. Khi đọc PDF, web đợi 45 giây trước khi hỏi model dự phòng. Claude không có model dự phòng và được thử lại một lần. Sai khóa thì báo lỗi ngay. Nếu bộ lọc an toàn của Claude từ chối nhầm một câu, máy chủ của Anthropic tự chuyển câu đó sang một model Claude khác (`fallbacks: "default"`, không áp dụng cho Haiku).

Đầu ra JSON phải có chỉ số nguyên nằm trong phạm vi lựa chọn và giải thích dạng văn bản. Nếu AI báo thiếu hình/công thức/dữ kiện thì hiển thị phần cần bổ sung; không tự chọn đáp án. Khi lỗi, đáp án/giải thích đang có trên form được giữ nguyên. Nếu PDF đã bị đọc sai ký hiệu, đối chiếu PDF và sửa đề trước khi giải.

## Kiểm tra local

```bash
npm test
npx tsc --noEmit
npm start
```

Thử light/dark và màn hình nhỏ: badge Khóa học chỉ hiện số, không tràn sidebar; tên đầy đủ nằm trong tooltip/nhãn truy cập. Thử chọn lẻ/chọn tất cả, đổi bộ lọc, duyệt hỗn hợp câu hợp lệ và câu chưa có đáp án; tải lại để kiểm tra trạng thái đã lưu. Thử giải một câu hợp lệ, xác nhận dữ liệu chỉ được lưu sau khi nhấn Lưu.

Đợt sửa này không thêm schema hoặc migration mới; bảng cache của luồng import PDF trước đó vẫn theo `0011_violet_vapor.sql`.
