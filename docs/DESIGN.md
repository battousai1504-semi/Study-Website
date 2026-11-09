# Nhận diện và giao diện StudyFlow

## Nhận diện

Logo là sách mở với nét chuyển động nối hai trang, gợi liên kết giữa đọc, luyện tập và ghi nhớ. Màu tím là điểm nhấn; nền và bề mặt dùng màu trung tính cho cả sáng/tối.

- Vector gốc: `public/brand/studyflow-mark.svg`.
- PNG 512px: `public/brand/studyflow-mark.png`.
- Biểu tượng tab: `public/favicon.svg`; Apple Touch: `public/brand/apple-touch-icon.png`.
- Ảnh chia sẻ: `public/og.png` (1200 × 630), có nguồn SVG tại `public/brand/studyflow-social.svg`.
- Component dùng chung: `StudyFlowBrand`, gắn ở sidebar, header khi ẩn sidebar, đăng nhập, đổi mật khẩu và màn tải.

## Chữ và bố cục

`app/styles/experience.css` là lớp thiết kế chung, được import sau stylesheet của các component. Font ưu tiên Segoe UI, Arial, Noto Sans rồi sans-serif của hệ thống, hỗ trợ tiếng Việt và không phụ thuộc tải Google Fonts khi mở trang.

Nội dung cơ bản 16px, chú thích 13–14px, đề/đáp án 17–27px tùy vị trí. Câu hỏi có khoảng cách dòng rộng; tên tài liệu và quiz xuống dòng thay vì bị cắt quá sớm. Màu chữ phụ được tăng tương phản; nút chính dùng nền tím đặc riêng để giữ chữ trắng dễ đọc ở cả hai theme.

Trang learner đưa danh sách khóa học và lịch sử lên trước. Trang khóa học có liên kết tới tài liệu, quiz và flashcard; ngân hàng theo chương nằm trong khối mở rộng, còn nút tạo đề luyện tập nằm ngay phần đầu. Dashboard Admin giữ thống kê và thao tác chính, bỏ khối giới thiệu lớn. Luồng import, duyệt, làm bài và flashcard giữ nguyên chức năng.

## Sidebar

- Nút menu trên header luôn có thể mở lại sidebar. Nút × trong sidebar có thể đóng nó.
- Desktop: ẩn hoàn toàn để phần nội dung dùng thêm không gian. Trạng thái ghi vào localStorage `studyflow-sidebar` với giá trị `hidden`/`visible`.
- Mobile (≤780px): mặc định đóng. Khi mở có lớp nền, khóa cuộn và giới hạn focus trong menu; đóng bằng nút ×, Escape, chạm nền hoặc chọn một mục.
- Sau khi đóng menu mobile, focus trở về nút menu. Preference desktop được giữ riêng, không bị các thao tác mobile ghi đè. Nếu trình duyệt chặn localStorage, thao tác vẫn hoạt động trong phiên hiện tại.

Không có schema/migration hoặc cấu hình AI mới trong đợt thay đổi giao diện này. Tự kiểm tra bằng `npm test`, `npx tsc --noEmit`, rồi `npm start`.
