# Xóa câu hỏi, favicon và rà soát UI/UX — 15/11/2026

## Trạng thái

Bản sửa đã được chủ dự án cho phép phát hành và đổi địa chỉ ngày **15/11/2026**. Production: **https://studyflow.battousai1504.workers.dev**, version `fdedd75b-83d7-4ea9-ae96-a56bc91637f0`. Địa chỉ cũ giữ cầu nối tương thích. Không cần migration và không push Git trong đợt này.

Browser automation host của CUA không khả dụng; sau đó chủ dự án đã cho phép dùng Playwright. Đã bấm kiểm thử bằng Chrome headless trên dữ liệu giả lập/database local riêng, gồm Admin desktop 1440px và mobile 360/390/768px, sáng/tối, cùng luồng Learner mobile. Không dùng credential thật hoặc thao tác nội dung production để kiểm thử. Đây là kiểm thử các luồng nêu dưới, không khẳng định đã kiểm tra mọi màn hình trên mọi trình duyệt.

## Đã sửa

### Xóa câu trong Quiz Editor

- Thêm **Xóa N câu đã chọn** cạnh nút duyệt. Dùng cùng tập câu cần duyệt đã chọn; chọn tất cả chỉ chọn câu đang hiển thị. Câu đã chọn ngoài bộ lọc vẫn nằm trong tập chọn và được cảnh báo rõ trước khi xóa.
- Xóa đơn và nhiều câu dùng chung hộp xác nhận ngay trong app, có xem trước nội dung, số câu, cảnh báo thay đổi chưa lưu và quiz chuyển về bản nháp. Nút hủy nhận focus đầu tiên; Escape hủy khi chưa gửi yêu cầu. Không còn phụ thuộc `window.confirm` cho xóa câu.
- API hỗ trợ `questionId` cũ hoặc `questionIds` (1–1.500 mục), loại ID trùng, xác nhận toàn bộ tập thuộc quiz trước khi xóa. ID không tồn tại/thuộc quiz khác trả 404 và không xóa một phần.
- Xóa câu, các dữ liệu phụ thuộc và chuyển quiz về nháp trong một transaction. Kiểm tra lại ngay trong batch để bảo vệ bài nộp hoặc danh sách thay đổi đồng thời. Lỗi cập nhật quiz phải rollback toàn bộ.
- Giữ câu gốc/ngân hàng. Các report trực tiếp của câu bị gỡ được cascade theo schema hiện có; không xóa report của câu khác. Quiz có lịch sử làm bài vẫn cần tạo bản sao để sửa/xóa.
- Sau khi xóa, cập nhật câu đang mở, checkbox, các trạng thái thay đổi chưa lưu và danh sách cần duyệt. Lỗi API hiển thị ngay trong hộp xác nhận; nếu API đã xóa nhưng tải lại danh sách thất bại, thông báo phân biệt rõ hai tình trạng.
- Kiểm thử bấm phát hiện thêm mất prompt/options chưa lưu khi đổi câu và editor mở ở vị trí cuộn của màn hình trước. Đã giữ draft theo ID câu trong phiên editor, hiển thị cảnh báo chưa lưu, về đầu trang khi mở quiz và giữ item đang chọn trong vùng nhìn của navigator. Draft này chưa được lưu server; vẫn cần lưu trước khi rời editor/tải lại trang.
- Trên mobile, navigator thu gọn bằng nút **Danh sách câu hỏi**, chọn câu đưa focus về editor. Banner duyệt và nút xác nhận được bố trí lại để tránh xuống dòng từng chữ; độ tương phản nút đo trong Chrome đạt 5,56:1 ở cả sáng/tối.

**Về phản ánh nút xóa cũ:** chưa tái hiện được chính xác lần bấm trên browser của người dùng. Đã xác nhận API cũ trả `ok` cả khi không tìm thấy câu và không dùng transaction giữa xóa/cập nhật quiz. Hộp xác nhận native cũng là điểm phụ thuộc browser, không coi đó là nguyên nhân đã được chứng minh của lần bấm vừa rồi.

### Favicon

Đã tái hiện từ HTML local: `metadataBase` dùng `https://studyflow.openai-site.example`, khiến icon trở thành URL tuyệt đối tới domain mẫu. SVG tồn tại trong repo nhưng browser không nhận được icon của website.

- Thẻ icon nay dùng đường dẫn tương đối cùng host, không phụ thuộc metadata resolver.
- Bỏ domain mẫu khỏi metadata; mặc định metadata chia sẻ dùng URL production hiện có, có thể ghi đè bằng `NEXT_PUBLIC_SITE_URL`.
- Biểu tượng sách StudyFlow tím/trắng được tinh giản, nét dày để đọc ở kích thước nhỏ; có SVG, ICO 16/32/48, PNG 32 và Apple touch icon 180.
- URL icon có `v=2` để thay cache cũ. Đã đối chiếu HTML, HTTP 200, MIME và cấu trúc ICO/PNG trên local.

## Kiểm thử đã làm

- Toàn bộ `npm test`, TypeScript và lint các file sửa đạt.
- Thêm 8 test: xóa đơn, xóa 506 câu, ID trùng/sai quiz/không hợp lệ, quyền Admin/lịch sử, rollback, bài nộp đồng thời, xóa đồng thời, cấu trúc favicon.
- Đăng nhập bằng tài khoản giả lập trên Worker local/database tạm riêng; thử xóa đơn, xem danh sách còn lại, từ chối tập chọn một phần sai, xóa nhiều, quiz chuyển nháp và chặn request chưa đăng nhập. Không dùng credential hoặc dữ liệu production.
- Lint toàn dự án còn 5 lỗi/9 cảnh báo có sẵn, chủ yếu SearchModal và flashcard; không thay đổi các tính năng flashcard đang tạm dừng.
- Playwright đã bấm: đăng nhập Admin; chuyển câu và giữ draft; mở/hủy/Escape; giả lập lỗi DELETE rồi thử lại; xóa đơn; chọn tất cả qua bộ lọc có câu ngoài bộ lọc; xóa nhiều; lưu câu có report; xác nhận quiz có bài làm bị khóa; navigator và dialog mobile; chuyển sáng/tối. Không ghi nhận `pageerror` trong các kịch bản đạt.
- Learner mobile: đăng nhập, vào khóa học, chọn đáp án sai và thấy giải thích ngay, gửi report qua UI, lưu/thoát/mở lại và khôi phục vị trí/phản hồi.
- Kết quả và ảnh QA không nhạy cảm giữ tại `.wrangler/qa/quiz-delete-domain-2026-11-15/`, được Git bỏ qua. Database, mật khẩu và session thử được dọn sau kiểm thử.

## Checklist chủ dự án kiểm tra local

Chạy `npm run dev`, mở URL terminal hiển thị (mặc định `http://localhost:3000`). Muốn chạy build: `npm test` rồi `npm start` khi cổng không bị server dev chiếm. Dừng server cũ trước khi đổi chế độ.

1. Dùng quiz thử hoặc bản sao chưa có lịch sử làm bài. Xóa một câu, thử hủy trước rồi xác nhận; kiểm tra số câu và nội dung câu kế tiếp.
2. Lọc **Cần duyệt**, chọn tất cả, bỏ chọn vài câu rồi bấm **Xóa N câu đã chọn**. Đối chiếu đúng số/nội dung trong hộp xác nhận.
3. Chọn câu rồi đổi bộ lọc/tìm kiếm: số câu ngoài bộ lọc phải được cảnh báo. Thử để lại câu đang sửa chưa lưu trong tập xóa.
4. Xóa hết các câu đã chọn: hiển thị quiz rỗng hợp lệ, vẫn thêm câu mới được. Quiz published phải chuyển nháp; câu gốc trong ngân hàng còn nguyên.
5. Thử quiz có lịch sử: thao tác xóa phải bị khóa, API cũng phải từ chối. Không dùng quiz thật để thử xóa.
6. Tab local có biểu tượng sách tím. Nếu browser giữ cache, mở tab mới hoặc tải cứng; thử sáng/tối và màn hình nhỏ.
7. Kiểm tra hộp xác nhận bằng Tab, Shift+Tab, Escape; hủy trả về vùng thao tác; lỗi mạng hiển thị ngay trong hộp và không báo thành công giả.

## Kết quả rà soát UI/UX và việc còn lại

| Ưu tiên | Phát hiện từ mã nguồn | Chỉnh sửa đề xuất | Tiêu chí nghiệm thu |
| --- | --- | --- | --- |
| Đã sửa / còn lại P1 | Đã xác nhận và sửa mất draft khi đổi câu; chưa có lưu draft Admin bền vững khi đóng editor | Tiếp theo: cảnh báo khi rời editor và lưu draft theo tài khoản Admin | Hiện A → B → A giữ nguyên nội dung/lựa chọn; bản sau cần chịu được thoát/reload |
| P1 | Editor gom thêm đáp án, nhân bản, AI, xóa và lưu vào cùng hàng; phải cuộn tới cuối để lưu | Giữ **Lưu & xác nhận** là hành động chính, sticky trong vùng editor; nhóm nhân bản/sắp xếp vào menu phụ; tách hành động xóa | Rõ một hành động chính ở 360px và desktop; không che nội dung, không bấm nhầm |
| P1 | Danh sách câu chỉ cắt một dòng, chưa có công cụ tìm trùng | Bộ lọc nhóm nghi trùng theo prompt + lựa chọn chuẩn hóa, xem cạnh nhau; chỉ gợi ý, không tự xóa | Xử lý được 500+ câu trên client, không thêm lượt đọc D1; không gộp câu chỉ giống prompt nhưng khác đáp án |
| Đã sửa / còn lại P2 | Item active đã được đưa vào vùng nhìn, mở quiz về đầu trang, chọn câu mobile trả focus về editor | Tiếp theo: phím tắt điều hướng chuyên dụng | Duyệt liên tục không phải tìm lại câu đang mở; không cướp focus khi đang gõ |
| P1 | SearchModal/bank picker dùng overlay tự dựng; chưa thấy đủ ngữ nghĩa dialog và vòng focus; sidebar mobile đã có xử lý tốt hơn | Chuẩn hóa một dialog dùng chung: focus trap, Escape, restore focus, inert nền và tên truy cập | Dùng được chỉ bằng bàn phím; screen reader đọc tên hộp; focus không lọt ra nền |
| Đã sửa / còn lại P2 | Mobile navigator đã thu gọn, banner duyệt xếp dọc và nút đủ rộng | Tiếp theo: thêm kiểm thử 320px/zoom 200% và tinh chỉnh thanh lưu | Đã kiểm tra 360/390/768px không tràn ngang; dialog vừa màn hình |
| P2 | Lỗi nhiều thao tác vẫn nằm đầu editor; CSS chia nhiều lớp ghi đè và inline style | Đưa lỗi sát hành động, dùng status/alert nhất quán; chuẩn hóa typography/spacing/button theo token | Cỡ chữ nội dung 16–18px, vùng bấm ~44px; kiểm tra tương phản sáng/tối, ít CSS ghi đè |

Thứ tự tiếp theo: **bảo vệ draft khi rời editor → thanh lưu rõ ràng → tìm câu trùng → hoàn thiện keyboard/zoom**. Giữ flashcard ngoài phạm vi đợt này.

## Địa chỉ miễn phí ngắn hơn — đã đổi

### Khuyến nghị: rút tên Worker trên Cloudflare

Địa chỉ chính hiện tại: **`studyflow.battousai1504.workers.dev`**. Đây là **subdomain miễn phí**, không phải quyền sở hữu một tên miền `.com`/`.vn`. Không đổi account subdomain hoặc mua tên miền.

Cloudflare quy định dạng `<worker-name>.<account-subdomain>.workers.dev` và cho phép đổi account subdomain: [workers.dev documentation](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/).

Đã đổi tên trực tiếp Worker ID `ea80ab23da5a415ea179a7c2b4e34597` qua PATCH API, đối chiếu cùng ID/D1/R2/secret names và placement trước/sau. Không chỉ sửa `name` rồi tạo app mới. Địa chỉ cũ giữ Worker proxy không có DB/R2/secrets; cờ `global_fetch_strictly_public` là bắt buộc để gọi Worker chính qua `workers.dev`. Proxy giữ body, cookie, status và Set-Cookie, không ép redirect làm mất bản lưu trên thiết bị cũ. Host mới cần đăng nhập lại; cache/draft chỉ nằm trên host cũ không tự chuyển, nên phải đồng bộ tiến độ trước khi chuyển.

### Tên miền riêng qua ưu đãi sinh viên

[GitHub Student Developer Pack](https://education.github.com/pack) hiện liệt kê `.me` của Namecheap hoặc `.tech` miễn phí một năm, tùy điều kiện và tên còn trống. Ví dụ chỉ để chọn ý tưởng: `studyflow-fpt.me`, `hocstudyflow.me`. Không coi là miễn phí lâu dài; cần kiểm tra quyền lợi, giá gia hạn và auto-renew lúc đăng ký. [Namecheap FAQ](https://nc.me/faq) mô tả năm đầu miễn phí và điều kiện chương trình; chưa xác nhận tài khoản sinh viên của chủ dự án đủ điều kiện.

Một subdomain FreeDNS/DuckDNS không tự trở thành custom domain của Worker chỉ bằng CNAME. Cloudflare yêu cầu zone đủ quyền quản lý trong tài khoản cho [Workers Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/). Vì vậy không đề xuất thêm proxy hoặc chuyển hosting chỉ để có địa chỉ ngắn trong lúc cần ổn định ôn thi.
