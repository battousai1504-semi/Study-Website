# Lưu tiến độ ôn tập và báo cáo câu hỏi

**Đã phát hành ngày 14/11/2026**, sau khi chủ dự án kiểm tra local và cho phép deploy/đồng bộ Git. Version: `c8da62d9-8e0e-48a6-b485-d0605654f5af`. Migration 0015 đã áp dụng sau khi backup được phục hồi thử thành công. Xem [biên bản phát hành](PRODUCTION.md).

**Hotfix ngày 15/11/2026:** version `c331675a-9f99-4d35-9d54-126cf94023bd` đồng bộ duyệt câu hỏi/report và bỏ nhập lý do giáo viên. Không cần migration. Các hướng dẫn dưới đây phản ánh hotfix này.

## Chạy local

```bash
npm run dev
```

Mở URL mà terminal hiển thị (thường là `http://localhost:3000`, hoặc `5173` tùy chế độ). `predev` chỉ nâng cấp database local bằng `CREATE TABLE IF NOT EXISTS`, giữ nguyên dữ liệu hiện có. Muốn chạy bản build:

```bash
npm test
npx tsc --noEmit
npm start
```

`npm start` mặc định mở `http://localhost:3000`. Không đặt `STUDYFLOW_WORKER_CONFIG` khi kiểm tra local.

## Tiến độ ôn tập

- **Làm bài** tiếp tục dùng `/api/quiz-drafts`; **Ôn tập** dùng bảng riêng `course_study_progress` và `/api/study-progress`.
- Tiến độ theo cặp learner/quiz, giữ vị trí, các đáp án đã chọn, câu đã kiểm tra, lượt ôn lại câu sai, màn hình hoàn thành và kết quả lần đầu.
- Mỗi thay đổi có checkpoint ngay trên thiết bị. Sau khoảng 2 giây không đổi, hệ thống đồng bộ bản mới lên server; rời màn hình, ẩn tab hoặc đóng trang cũng cố gửi phần còn lại. Không có heartbeat ghi dữ liệu liên tục.
- Khi mất mạng hoặc quota, giữ bản trên thiết bị và hiển thị lỗi đồng bộ. Đăng nhập cùng tài khoản trên thiết bị khác chỉ có phần đã đồng bộ lên server. Thiết bị chặn/hết dung lượng lưu trữ sẽ có cảnh báo riêng.
- Mỗi lần lưu có revision để ngăn tab/thiết bị cũ ghi đè bản mới. Nếu còn bản chưa đồng bộ khác với server, learner được chọn bản muốn khôi phục; hệ thống không tự xóa bản đang chờ.
- Khi câu hỏi/đáp án được sửa hoặc đổi thứ tự lựa chọn, chỉ bỏ phản hồi cũ của câu bị thay đổi. Giữ tiến độ các câu còn nguyên. Đổi lời giải hoặc trạng thái report không làm mất tiến độ.
- API checkpoint kiểm tra quyền học và kích thước/cấu trúc snapshot; không quét lại toàn bộ câu hỏi/đáp án mỗi lần lưu. Snapshot không tham gia tính điểm quiz chính thức; tính đúng/sai ôn tập được tính lại từ nội dung quiz hiện tại khi khôi phục.
- Tiến độ của các phiên chỉ nằm trong bộ nhớ trước bản cập nhật này đã bị đóng thì không có dữ liệu để khôi phục.

## Báo cáo câu hỏi

Learner bấm **Báo câu hỏi có vấn đề**, chọn lý do và gửi mô tả. Mỗi learner chỉ có một report mở cho cùng câu; báo cáo đã xử lý có thể được gửi lại nếu vẫn còn vấn đề. API lưu snapshot từ database, gồm thứ tự lựa chọn mà learner thực sự gặp, không lấy đáp án từ nội dung người gửi tự khai.

Giáo viên/Admin mở **Khóa học → Báo cáo câu hỏi** hoặc thông báo report. Report cũng hiển thị trong Quiz Editor và câu liên quan có trạng thái hiệu lực **Cần duyệt**. Report từ đề cá nhân được liên kết về ngân hàng/quiz giáo viên khi còn nguồn tương ứng.

1. Đọc lý do, mô tả và mở snapshot nội dung lúc learner báo cáo.
2. Đối chiếu PDF nếu có; mở quiz để sửa khi cần.
3. Quiz có lịch sử làm bài phải tạo bản sao như trước. Bản cũ không tự được thay thế: ẩn quiz cũ và xuất bản bản đã sửa khi phù hợp.
4. Nhấn **Lưu & xác nhận câu hỏi**, **Duyệt đạt câu này** hoặc duyệt các câu đã chọn: các báo cáo hiện có của câu/ngân hàng liên quan được chuyển sang đã duyệt trong cùng giao dịch. Cũng có thể nhấn **Xác nhận đã duyệt báo cáo** cho một report riêng. Không cần nhập lý do của giáo viên.

Trạng thái cần duyệt và badge được tính từ cả cờ import và các report mở. Duyệt câu hỏi và report đã được đồng bộ: chỉ câu hợp lệ được xác nhận; câu bị từ chối không đóng report. Revision bảo vệ report mới/mở lại trong lúc lưu, nên các report đó vẫn chờ duyệt. Xuất bản vẫn bị chặn khi còn report mở. Xác nhận riêng một report không tự xóa các lỗi import khác, sửa nội dung/đáp án hay ghi lại điểm bài cũ. Ghi chú giáo viên cũ vẫn đọc được; giao diện mới không yêu cầu nhập thêm.

Câu có report mở vẫn đọc được trong quiz đang có, với cảnh báo cho learner. Câu đó tạm không được đưa vào đề cá nhân/đề ôn câu sai tạo mới. Không xóa câu hoặc làm mất phiên ôn tập hiện có.

Danh sách report phân trang 20 mục, có tab đã duyệt và nút làm mới; không polling liên tục. Thông báo report được đánh dấu đã đọc theo từng tài khoản, với ID mới khi report được mở lại. Teacher tải lại/làm mới dữ liệu để nhận báo cáo mới.

## Checklist tự kiểm tra

1. Learner mở **Ôn tập**, làm vài câu, chọn dở câu nhiều đáp án; chờ trạng thái lưu rồi tải lại: vị trí và phản hồi giữ nguyên.
2. Thoát về khóa học rồi mở lại; đăng xuất/đăng nhập lại; mở tài khoản learner khác: tiến độ tách biệt.
3. Hoàn thành lượt đầu, ôn lại câu sai, thoát và mở lại: vẫn đúng lượt và kết quả lần đầu.
4. Tắt mạng, chọn đáp án rồi tải lại sau khi bật mạng: bản trên thiết bị được phục hồi. Thử hai tab và xác nhận cảnh báo xung đột, không ghi đè âm thầm.
5. Báo một câu sai từ **Ôn tập**, **Làm bài**, và phần xem kết quả. Chọn lý do khác phải nhập mô tả đủ dài; gửi trùng không tạo thêm report.
6. Admin mở thông báo/list report và bộ lọc **Cần duyệt**; đối chiếu đúng nội dung, thứ tự đáp án và lời giải.
7. Lưu và xác nhận/duyệt nhanh/duyệt hàng loạt câu hợp lệ: report liên quan biến khỏi tab cần duyệt, xuất hiện trong tab đã duyệt, badge giảm. Câu không hợp lệ vẫn chờ; xuất bản bị chặn nếu còn report mở.
8. Sửa hoặc tạo bản sao nếu đã có lượt làm; xác nhận duyệt không cần nhập lý do. Learner mở lại để xem trạng thái đã duyệt. Report treo từ bản cũ có thể xử lý bằng lưu/xác nhận lại câu hoặc nút xác nhận report; không tự đóng hàng loạt dựa vào suy đoán từ dữ liệu cũ.
9. Nếu hai learner cùng báo một câu, xác nhận riêng một report không đóng report còn lại; duyệt câu hỏi xử lý các report liên quan đã tồn tại lúc bắt đầu lưu. Report mới/mở lại trong lúc lưu không bị đóng nhầm.
10. Bản nháp **Làm bài**, điểm quiz và lịch sử nộp trước đây giữ nguyên.

## Migration

`drizzle/0015_study_progress_question_reports.sql` thêm hai bảng và chỉ mục FK/status cần thiết. Bootstrap SQL local/remote và khai báo Drizzle đã đồng bộ. File migration dùng `IF NOT EXISTS`.

Production hiện tại đã có hai bảng và sáu chỉ mục của migration 0015; schema khớp file migration và `PRAGMA quick_check` đạt. Khi triển khai sang môi trường khác: xin duyệt đúng bản, backup, đối chiếu schema rồi chỉ áp dụng migration còn thiếu; không chạy lại toàn bộ lịch sử migration. Sau đó build/publish theo runbook và kiểm tra phiên learner/admin thật. Không chạy lệnh remote trong giai đoạn review local.

## Kết quả kiểm tra local

- Bộ regression gồm 109 test: khôi phục lượt đầu/lượt ôn sai, lựa chọn nhiều đáp án chưa kiểm tra, cache offline, hai tab/revision, giữ câu không đổi khi sửa nội dung, account boundary, report từ đề cá nhân, cảnh báo/duyệt/pagination và migration có thể chạy lại.
- Audit chỉ mục FK và query plan đạt. Checkpoint lớn không quét lại bảng câu hỏi/đáp án; lookup report theo question/bank dùng chỉ mục, không quét tất cả report mở cho mỗi lựa chọn.
- Build local và TypeScript đạt; lint phần sửa không có lỗi, còn cảnh báo dependency `openQuiz` có sẵn trong app chính.
- Đã thử HTTP qua Worker local bằng hai tài khoản giả lập trong database tạm riêng: đăng nhập, lưu tiến độ, đăng xuất/đăng nhập lại, giữ bản nháp, từ chối revision cũ, gửi report, thông báo Admin, duyệt và hiển thị ghi chú cho learner. Nộp quiz chính thức không xóa tiến độ ôn tập.
- Browser automation host không khả dụng nên chưa kiểm thử tự động bằng thao tác bấm trên trình duyệt. Dùng checklist phía trên để xác nhận lại trên phiên learner/admin thật sau phát hành.
- Giai đoạn phát triển chỉ dùng local; migration/deploy được thực hiện riêng sau khi chủ dự án cho phép. Không dùng credential thật hoặc tạo phiên Admin production để kiểm thử. Các kiểm tra HTTP production và version được ghi trong runbook.
