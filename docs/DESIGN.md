# Nhận diện và giao diện StudyFlow

## Nhận diện

Logo "Cà phê đêm": quyển sách mở cũng là một tách cà phê, làn hơi bốc lên từ giữa sách. Bảng màu "Mực cà phê đêm" gồm nâu cà phê, kem và mực nâu đen, dùng chung cho nền sáng và nền tối.

- Vector gốc: `public/brand/studyflow-mark.svg` (nền trong suốt); PNG 512px: `public/brand/studyflow-mark.png`.
- Biểu tượng tab: `public/favicon.svg`, `favicon-32.png`, `favicon.ico`; Apple Touch: `public/brand/apple-touch-icon.png`. Các bản này có nền kem để nhìn rõ trên thanh tab sáng lẫn tối.
- Ảnh chia sẻ: `public/og.png` (1200 × 630), nguồn SVG tại `public/brand/studyflow-social.svg`.
- Component dùng chung: `StudyFlowBrand`. Hình và chữ "StudyFlow" (Quicksand Bold, đã chuyển thành nét vẽ) lấy màu từ theme, nên ở nền tối logo tự sáng lên.

## Màu và chữ

`app/styles/vars.css` là nơi duy nhất khai báo màu và cỡ chữ. File CSS khác chỉ dùng biến; `tests/screens.test.mjs` báo lỗi nếu có cỡ chữ ghi trực tiếp.

| Biến | Cỡ | Dùng cho |
|---|---|---|
| `--fs-note` | 14px | Ghi chú, nhãn nhỏ. Không có chữ nào nhỏ hơn |
| `--fs-body` | 16px | Nội dung, nút, ô nhập |
| `--fs-item` | 18px | Tên quiz, tên khóa, đáp án |
| `--fs-title` | 22px (điện thoại 20px) | Tiêu đề mục, đề bài, đồng hồ, điểm |
| `--fs-page` | 30px (điện thoại 26px) | Tiêu đề trang |
| `--fs-number` | 34px | Con số lớn ở Tiến độ và Kết quả |

Độ đậm: 400 nội dung, 500 đáp án và menu, 600 nút và tên, 700 tiêu đề và con số. Màn đăng nhập trên máy tính có thêm một cỡ lớn riêng.

Font Be Vietnam Pro (giấy phép OFL) nằm trong `public/fonts`, không gọi dịch vụ ngoài.

Màu có nghĩa cố định: vàng là việc cần xử lý, xanh là đúng, đỏ là sai hoặc xóa, nâu đậm là nút chính. Mọi chữ đạt tương phản tối thiểu 4.5:1 ở cả hai nền. Khóa học còn giữ màu tím mặc định cũ (`#8b5cf6`) được hiển thị bằng màu nâu của theme.

## Bố cục

- Mỗi nhóm nút có tối đa một nút đậm. Thao tác ít dùng (ẩn, xóa, khóa tài khoản, lưu trữ) nằm trong nút "⋯" (`MoreMenu`).
- Trang chủ: Học tiếp, Việc cần làm, Câu sai cần ôn lại, rồi tới khóa học. Số lượng nằm trong huy hiệu tròn đầu dòng.
- Màn làm bài và ôn tập: thanh tiến độ cùng đồng hồ luôn dính phía trên; đề bài nằm ngay dưới. Báo câu sai hoặc sửa câu nằm sau đáp án.
- Dòng quiz hiện điểm lần gần nhất thành số lớn. Dòng bạn học hiện lần học gần nhất và số quiz đã làm thành cột riêng.
- Mỗi màn có một `<main>`, một `h1` và tên tab riêng. Chuyển màn hoặc nộp bài thì focus về tiêu đề mới; phím Tab đầu tiên hiện nút "Tới nội dung chính".
- Mọi màn phải vừa bề ngang 320px. Từ 360px trở xuống, header chỉ hiện biểu tượng logo.

## Sidebar

- Nút menu trên header luôn có thể mở lại sidebar. Nút × trong sidebar có thể đóng nó.
- Desktop: ẩn hoàn toàn để phần nội dung dùng thêm không gian. Trạng thái ghi vào localStorage `studyflow-sidebar` với giá trị `hidden`/`visible`.
- Mobile (≤780px): mặc định đóng. Khi mở có lớp nền, khóa cuộn và giới hạn focus trong menu; đóng bằng nút ×, Escape, chạm nền hoặc chọn một mục.
- Sau khi đóng menu mobile, focus trở về nút menu. Preference desktop được giữ riêng, không bị các thao tác mobile ghi đè. Nếu trình duyệt chặn localStorage, thao tác vẫn hoạt động trong phiên hiện tại.

Đợt thay đổi giao diện này không có migration. Tự kiểm tra bằng `npm test`, `npx tsc --noEmit`, rồi `npm run dev`.
