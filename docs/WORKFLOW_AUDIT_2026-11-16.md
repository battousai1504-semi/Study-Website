# StudyFlow — rà soát luồng và trải nghiệm ngày 16–17/11/2026

## Phạm vi và trạng thái phát hành

> **Cập nhật 25/11/2026.** Tài liệu này là ảnh chụp tại 16–17/11. Sau đó đã phát hành: bản sửa ngân hàng (17/11), mười luồng Admin (23/11) và bốn cải tiến ngày 25/11 (F09, F17, F21/F24, F26). Cột “Điểm bất hợp lý” bên dưới **không** còn đúng cho các luồng đã đánh dấu “Đã xử lý”. Danh sách luồng còn mở nằm ở cuối mục “Cập nhật 25/11/2026”.

Rà soát bắt đầu ngày 16/11 và hoàn tất kiểm thử ngày 17/11/2026. Bản báo cáo đã được trình trước khi phát hành; ngày 17/11/2026, chủ dự án cho phép deploy riêng bản sửa bank và reset editor. Bản sửa đã lên **https://studyflow.battousai1504.workers.dev**, version `6a693cd0-933e-4e32-90b5-ab3357f5913a`. Chưa có phê duyệt/push Git cho đợt này. Các đề xuất P1 bên dưới chưa được triển khai. Các thay đổi chưa commit từ đợt phát hành 15/11 vẫn được giữ nguyên. README được cập nhật cùng đợt này; mỗi lần push sau đó cũng phải cập nhật README theo yêu cầu của chủ dự án.

Nguồn kiểm kê: `app/studyflow-app.tsx`, toàn bộ route trong `app/api`, các component Admin/Learner, parser PDF, schema và bộ regression. “Có trong mã” không đồng nghĩa đã bấm thử mọi nhánh. Kết quả kiểm thử được tách riêng ở cuối tài liệu. Không gọi AI thật, không thao tác tài khoản/nội dung production, không áp dụng migration.

## Cập nhật ngày 23/11/2026 — đã phát hành

Mười luồng Admin/chung đã được cải thiện và **đã lên production ngày 23/11/2026 sau khi chủ dự án duyệt**: F01, F03, F04, F05, F06, F07, F08, F29, F30 và F32 (migration `0017`). [Bảng thay đổi và nghiệm thu](ADMIN_WORKFLOWS_2026-11-23.md) là trạng thái mới cho nhóm Admin; các điểm lỗi/đề xuất trong bảng audit gốc bên dưới phản ánh thời điểm 16–17/11 và không được coi là lỗi còn nguyên.

## Cập nhật ngày 25/11/2026 — đã phát hành

Bốn cải tiến, **không có migration**, production version `97312a76-9cb7-4320-89fc-03b2f28b1a55` (phiên bản trước: `42a29bc0-3e72-47b1-894b-238950eaac19`):

| Luồng | Thay đổi | Kiểm thử |
| --- | --- | --- |
| F17 bản nháp Admin | Cảnh báo khi rời trình soạn quiz có câu chưa lưu: nút Về khóa học, menu bên, mở khóa/quiz khác, nút Back/Forward của trình duyệt (khôi phục URL nếu hủy) và tải lại/đóng tab (`beforeunload`). Không cảnh báo khi không có chỉnh sửa. | 11 kiểm tra trên Chrome thật + 2 test hồi quy |
| F09 xóa PDF | Hộp thoại nêu tên tài liệu, số quiz (kèm số quiz đã có bài làm) và số câu ngân hàng đang lấy nguồn từ PDF; nói rõ liên kết “Đối chiếu PDF” sẽ mất, gợi ý ẩn thay vì xóa. API `GET /api/upload?id=` (chỉ Admin) chỉ đếm, không xóa. | 4 kiểm tra Chrome + 3 test (đếm, quyền, dữ liệu được giữ) |
| F21/F24 nhãn chế độ | Nút quiz là **Làm bài có điểm** và **Ôn tập (không tính điểm)**, có chú thích khi rê chuột. | Chrome + test |
| F26 tạo đề | Chọn **Làm bài có điểm** hoặc **Ôn tập ngay** ngay khi tạo; ô thời gian khóa ở chế độ ôn tập; hiện số câu thực tế đủ điều kiện theo chương đã chọn và cảnh báo khi yêu cầu vượt quá; bỏ chữ “đã phân chương” gây hiểu nhầm. | 10 kiểm tra Chrome (desktop + 390px) + test |

Chạy trên Worker local với database tạm và dữ liệu giả lập (**26/26 kiểm tra Chrome đạt**, không dùng dữ liệu thật). Toàn bộ regression: **164 test đạt**; `tsc` và `npm run lint` sạch (hết 3 lỗi và 3 cảnh báo cũ).

**Các luồng chưa làm**, vẫn đúng như bảng bên dưới: F10 (viewer nhớ trang), F12/F13 (trang quản lý job nhập PDF), F20 (quan hệ “bản thay thế”), F22 (nhãn đồng bộ), F27/F28 (tách kết quả thi khỏi tiến độ ôn; báo lại cho Learner khi báo cáo được xử lý), ngân hàng độc lập (tạo/sửa/phiên bản câu nguồn).

## Bảng kiểm kê các luồng hiện tại

Mỗi dòng là một hành trình có đầu vào và kết quả riêng; bước con không được tính thành tính năng độc lập.

| ID | Vai trò / luồng | Các bước và kết quả hiện tại | Điểm bất hợp lý hoặc giới hạn | Giải pháp đề xuất / trạng thái |
| --- | --- | --- | --- | --- |
| F01 | Chung — đăng nhập | Chọn Admin/Learner → tài khoản/mật khẩu → session cookie 7 ngày → bootstrap dữ liệu theo vai trò | Chọn nhầm vai trò gây lỗi như sai mật khẩu; mã nguồn chưa có throttle riêng cho login, cấu hình WAF ngoài repo chưa xác minh | Giữ thông báo xác thực không tiết lộ tài khoản; cân nhắc tự xác định vai trò sau xác thực, throttle ở server/Cloudflare, hướng dẫn khôi phục rõ |
| F02 | Learner — lần đăng nhập đầu | Admin cấp tài khoản → mật khẩu tạm → bắt đổi mật khẩu → vào học | Mật khẩu tạm hiện giống nhau; không có tự khôi phục qua email | Tiếp theo dùng mật khẩu tạm ngẫu nhiên/one-time và luồng giáo viên cấp lại; chưa đổi cơ chế trong bản này |
| F03 | Chung — đăng xuất / hết session | Logout xóa session server và state app; API hết session trả 401 | Cần kiểm tra trải nghiệm khi session hết giữa lúc soạn bài, học offline hoặc đang lưu | Giữ checkpoint, đưa về login kèm thông báo và lựa chọn khôi phục, không tự mất nội dung |
| F04 | Chung — điều hướng, theme, tìm kiếm | Sidebar ẩn/hiện → chọn mục; sáng/tối lưu thiết bị; tìm khóa/tài liệu/quiz qua modal | Điều hướng là state trong SPA, chưa có URL/deep link cho từng quiz; overlay tìm kiếm chưa chuẩn hóa dialog | Router có URL ổn định và back/forward; dùng dialog chuẩn, focus trap/Escape; làm sau giai đoạn ôn thi |
| F05 | Admin — tạo/sửa khóa học | Khóa học → Tạo/Sửa → mã/tên/màu/mô tả/trạng thái → lưu | Form tạo có trạng thái nhưng POST tạo luôn `published`; lựa chọn nháp bị bỏ qua (xác nhận từ mã) | P1: dùng đúng trạng thái đã chọn và thêm kiểm thử tạo nháp; trình bày chủ dự án duyệt, chưa đổi trong đợt bank |
| F06 | Admin — xóa khóa học | Xác nhận → xóa DB cascade → dọn file R2; lỗi dọn file được log | Là thao tác phá hủy nhiều dữ liệu, dialog chỉ xác nhận ngắn; DB/R2 không có transaction chung | P1: archive mặc định, hiển thị số đối tượng bị ảnh hưởng, tác vụ dọn R2 có retry; không xóa thử production |
| F07 | Admin — quản lý learner | Tạo → mật khẩu tạm; sửa thông tin, bật/tắt, reset hoặc xóa | Xóa có thể cascade lịch sử; reset và chỉnh thông tin cùng một form dễ thao tác nhầm | Ưu tiên vô hiệu hóa; tách reset thành thao tác rõ ràng, hiển thị phạm vi tác động trước khi xóa |
| F08 | Admin — cấp quyền khóa học | Learner → Khóa học → checkbox, ngày hết hạn → lưu tập quyền trong transaction | Ngày trống nghĩa không hết hạn; bấm lưu thay toàn bộ tập quyền, chưa có diff xem trước | Hiển thị “cấp mới/thu hồi/gia hạn”; phân biệt rõ khóa học nháp và hết hạn; test timezone +07 |
| F09 | Admin — tải/xem/ẩn/xóa PDF | Tải PDF ≤20 MB → lưu R2 + metadata → xem; bật/tắt learner; xóa metadata và file | Nhãn file đầu vào chưa luôn cho biết bước kế tiếp; xóa nguồn có thể ảnh hưởng khả năng đối chiếu câu | Giữ “Tạo câu hỏi” cạnh file; hiển thị quiz liên quan trước khi xóa/ẩn; cân nhắc archive nguồn **Đã xử lý 25/11/2026: hộp thoại xác nhận nêu quiz/câu ngân hàng bị ảnh hưởng.** |
| F10 | Learner — xem tài liệu | Vào khóa được cấp → mở PDF hiển thị → API kiểm tra quyền và visibility | Mở tab mới rời ngữ cảnh học; chưa có bookmark trang đọc | P2: viewer có quay lại khóa và nhớ trang, vẫn kiểm tra quyền ở server |
| F11 | Admin — phân tích PDF | Tạo câu hỏi từ PDF → tên quiz, khoảng trang, số câu dự kiến → đọc lớp text trong browser → preview | PDF scan/công thức khó nhận diện; số câu dự kiến là đối chiếu chứ không bảo đảm nhận đủ | Giữ preview đáp án/giải thích/nguồn; thể hiện rõ thiếu bao nhiêu và trang nào cần kiểm; chưa tự chấp nhận kết quả |
| F12 | Admin — AI trích xuất PDF | Sau phân tích → tùy chọn AI các trang khó → gửi ảnh/text từng đợt, cache → hợp nhất → tiếp tục/dừng | Có phụ thuộc key/quota/vùng; hủy/đóng trang không bảo đảm dừng công việc provider đã nhận; khôi phục import chưa thành một hàng đợi quản trị | P1: trang quản lý job, số trang còn lại, chi phí/tokens và retry theo job; không phát sinh AI thật trong lần audit |
| F13 | Admin — lưu import | Preview → lưu batch 40 câu/job → quiz nháp + bank/chương/nguồn → editor; lỗi đánh dấu job failed | Người dùng cần hiểu bank và quiz đều có bản ghi; import lỗi có thể cần xem trạng thái thay vì nhập lại toàn bộ | Hàng đợi import có tiếp tục/xóa bản thất bại; đối chiếu số lượng trước khi xuất bản |
| F14 | Admin — tạo quiz thủ công | Tạo tên/thời gian → quiz rỗng → thêm câu trống → prompt/options/đáp án/giải thích/chương → lưu xác nhận | Dễ nhầm tạo quiz với tạo câu trực tiếp trong bank; phải vào editor mới soạn được câu | Bản này thêm hướng dẫn đường đi và nút tạo quiz từ bank ở khóa học. Trang quản trị bank độc lập là đề xuất riêng |
| F15 | Admin — khám phá bank | Chi tiết khóa → mục bank; editor → Thêm câu từ ngân hàng | Trước đây khu vực khóa chỉ thống kê; hộp chọn checkbox kéo rộng, nội dung ép phải; count bootstrap cộng theo chương nên bỏ sót nguồn có chapter_id NULL (phát hiện từ mã, chưa sửa) | **Đã sửa local:** hướng dẫn + CTA, native dialog, ô chọn 22px, nội dung toàn chiều rộng, preview đóng/mở, trạng thái và nguồn |
| F16 | Admin — lọc/chọn/thêm từ bank | Tìm nội dung/số câu gốc, chương/trạng thái → chọn → xem số lượng → thêm vào quiz nháp | Trước đây cắt 300 câu; lọc client trên dữ liệu thiếu, select-all thay tập chọn, lỗi phía sau modal, thông báo không dùng số thêm thực tế | **Đã sửa local:** keyset pagination, lọc trước phân trang, 30 câu/lượt; lựa chọn qua bộ lọc/trang giữ nguyên; số ngoài danh sách rõ; lỗi/retry tại chỗ; API số thực tế |
| F17 | Admin — sửa, sắp xếp, nhân bản, xóa câu | Editor chọn câu → sửa/lưu; lên/xuống, nhân bản; xóa đơn hoặc tập needs_review có xác nhận | Quiz có bài làm bị khóa; Admin draft chỉ sống trong editor, rời/reload có thể mất; bulk delete hiện chọn tập cần duyệt | Giữ khóa lịch sử; P1 thêm guard khi rời và draft bền vững. Nếu cần xóa nhiều câu đã duyệt, thiết kế chế độ quản lý riêng, không mở rộng checkbox duyệt âm thầm **Đã xử lý 25/11/2026: cảnh báo mọi đường rời trình soạn khi còn chỉnh sửa chưa lưu; bản nháp bền vững theo tài khoản vẫn chưa có.** |
| F18 | Admin — AI giải câu | Câu đang soạn → Giải bằng AI → gợi ý đáp án/giải thích → Admin xem/lưu | Gợi ý không tự duyệt, có thể sai; lỗi provider từng xảy ra; lưu bank rồi các bản quiz cũ không tự thay toàn bộ | Giữ đối chiếu và lưu tường minh; có retry có kiểm soát; cần test provider thật ở đợt riêng nếu có lỗi, không kiểm tra trả phí trong audit |
| F19 | Admin — duyệt nhanh/hàng loạt | Câu cần duyệt → chọn một/tập → validation → ready, cập nhật bank và đóng report đã chụp revision | Duyệt hàng loạt không đồng nghĩa đã đọc từng câu; hidden selection hoặc unsaved draft có thể gây nhầm | Giữ chặn draft chưa lưu, số lượng và lý do câu bị từ chối; thêm màn tổng kết phạm vi duyệt trước khi xác nhận |
| F20 | Admin — xuất bản/ẩn/copy quiz | Hết lỗi và đủ cấu trúc → xuất bản; ẩn về draft; quiz có bài làm → tạo bản sao để sửa | **Đã sửa local qua kiểm thử:** editor được khởi tạo mới theo quiz ID khi copy để không giữ câu/state của bản cũ. Bản sao không tự thay thế bản cũ hoặc chuyển learner; “sửa đã lưu” không có nghĩa learner đang mở bản mới | P1 quan hệ “phiên bản mới thay thế”, màn so sánh và quyết định ẩn bản cũ; tuyệt đối không sửa điểm cũ |
| F21 | Learner — danh sách khóa/quiz | Login → khóa được cấp/còn hạn → tài liệu/quiz published; private practice chỉ chủ sở hữu | “Làm bài”, “Ôn tập”, “Tạo đề luyện tập” đều gần nghĩa; dễ chọn nhầm chế độ | Dùng nhãn và mô tả nhất quán: thi có điểm / học phản hồi ngay / tạo bộ câu cá nhân **Đã xử lý 25/11/2026: nhãn nút đổi thành “Làm bài có điểm” / “Ôn tập (không tính điểm)”.** |
| F22 | Learner — làm bài có điểm | Làm bài → trả lời, gắn cờ, điều hướng, timer → autosave draft → nộp → server chấm | Quiz thường không trả answer key trước nộp; offline và chuyển thiết bị cần trạng thái lưu rõ | Giữ server grading, hiển thị “đã đồng bộ/chỉ trên máy/chưa lưu”; tránh nộp hai lần và cảnh báo chưa trả lời |
| F23 | Learner — tiếp tục bài đang làm | Vào lại quiz → tải draft đáp án/vị trí/cờ/timer → tiếp tục → nộp xóa draft | Đồng bộ bản thi và bản ôn là hai luồng; không được dùng chung timer/revision | Giữ tách biệt, gọi tên chế độ ngay trong bản nháp; mở đúng quiz từ danh sách tiếp tục |
| F24 | Learner — ôn tập tức thì | Ôn tập → câu đơn chấm ngay, câu nhiều chọn bấm kiểm tra → giải thích → tổng kết → ôn lại câu sai | Không tạo attempt/điểm chính thức; có answer key trong browser; thống kê điểm học chính thức chưa bao gồm phiên ôn | Ghi rõ “không tính điểm”; theo dõi streak/độ thành thạo ôn tập ở đợt sau, không biến thành đề thi bảo mật **Đã xử lý 25/11/2026: đã có nhãn “không tính điểm” ở nút và trong chế độ ôn.** |
| F25 | Learner — tiến độ ôn tập | Checkpoint thiết bị → debounce/serialized sync server revision → mở lại → khôi phục; conflict có lựa chọn | Cùng lúc hai tab/thiết bị và đổi host cần hiểu nguồn dữ liệu; câu đã đổi fingerprint mất phản hồi cũ có chủ đích | Giữ lựa chọn xung đột tường minh; dùng thời gian và nhãn thiết bị; không hứa “không bao giờ mất” nếu chưa đồng bộ |
| F26 | Learner — tạo đề cá nhân theo chương | Chọn chương/số câu/thời gian → lấy ngẫu nhiên bank ready từ quiz published, không có report → copy thành practice → làm | Tạo đề mở ngay chế độ làm có điểm, chưa có chọn “ôn ngay”; thiếu câu thì số thực tế thấp hơn yêu cầu; count hiển thị chưa luôn phản ánh mọi điều kiện đáp án | P1 chọn làm bài/ôn tập ngay sau tạo, hiển thị số đủ điều kiện; chỉ tạo bản snapshot một lần **Đã xử lý 25/11/2026: chọn làm bài có điểm hoặc ôn ngay, hiển thị số câu đủ điều kiện.** |
| F27 | Learner — kết quả, tiến độ, ôn câu sai | Sau nộp xem điểm/đáp án/giải thích → dashboard theo chương → tạo đề từ câu sai | Lịch sử chính thức dựa trên attempts, không gộp tiến độ ôn; lý do giới hạn/hết quyền cần giải thích | Phân biệt “kết quả thi” và “tiến độ ôn”; giữ lịch sử snapshot khi giáo viên sửa nội dung |
| F28 | Learner/Admin — report và tái duyệt | Learner báo lý do + snapshot → câu/ngân hàng cần duyệt; Admin xem/sửa hoặc xác nhận → đóng revision report liên quan | Xác nhận riêng report không sửa nội dung, bản quiz đã copy không tự cập nhật; người học có thể còn nhìn bản cũ | P1 hiển thị rõ “đóng báo cáo” và “sửa nguồn”; quản lý bản thay thế và thông báo cho người báo khi có kết quả |
| F29 | Chung — thông báo/badge | Sinh từ quiz/lịch sử/report trong bootstrap → đọc một/tất cả → lưu user_notification_reads → login lại vẫn đọc | Không là hàng đợi event đầy đủ; refresh theo thao tác, không realtime/push; lịch sử bootstrap giới hạn gần nhất | Giữ miễn phí trước; nếu cần mở rộng dùng event bền vững, phân trang, retention. Không polling dày toàn bộ DB |
| F30 | Admin — báo cáo, cài đặt | Dashboard học viên/chương, quản lý tài khoản Admin/mật khẩu; refresh từng phần bootstrap | Chưa có audit log quản trị chung; các màn lỗi chưa luôn có retry sát hành động | P1 audit log tối thiểu cho publish/delete/access; P2 loading/empty/error/retry thống nhất |
| F31 | Admin/Learner — flashcard (tạm dừng phát triển) | Admin danh sách, sửa/tạo/xóa, kéo-thả, AI tạo; learner lật, đánh giá again/hard/good/easy → lịch ôn | Vẫn có trên UI nhưng chưa phải trọng tâm; lint cũ ở manager/player đã được sửa ngày 25/11; không chạy đủ chu kỳ spaced repetition trong audit này | Giữ nguyên phạm vi đóng băng; đưa tính năng phụ xuống thấp, không mở rộng khi cần ổn định ôn thi |
| F32 | Vận hành — DB, backup, release/URL | Build/test local → chủ dự án duyệt từng release → backup khi được phép → deploy Workers; D1/R2, proxy host cũ | Free tier vẫn có quota: index giảm rủi ro không loại bỏ giới hạn; host cũ thêm một hop; backup chứa dữ liệu riêng tư | Ngân sách đọc/ghi, query plan, theo dõi quota; backup kiểm chứng/giới hạn lưu; cutover host cũ khi user không còn bản lưu chờ sync. Mọi release/push phải được duyệt; README cập nhật mỗi push |

## Phân tích sâu ngân hàng câu hỏi

### Nguyên nhân có bằng chứng trong mã

1. Picker dùng `.modal input:not([type="file"])`: checkbox thừa hưởng `width:100%`, `min-height`, padding của text input. Nó nằm trong flex row, phần nội dung bị ép về phía phải như ảnh phản ánh. Đây là lỗi phạm vi CSS, không do bản thân câu tiếng Anh.
2. Query `ORDER BY b.id DESC LIMIT 300` không có trang tiếp theo. UI tìm/lọc trên đúng tập 300 dòng đã tải, rồi loại câu đã có trong quiz ở client. Vì vậy không tìm thấy không đồng nghĩa bank không có câu.
3. Checkbox có `onChange={() => {}}`, click được xử lý trên div cha không có tên/keyboard semantics tương đương. Screen reader và người dùng bàn phím khó biết câu nào được chọn.
4. “Chọn tất cả” gán `new Set(filteredIds)`, xóa lựa chọn trước ở bộ lọc khác. Ngược lại, tập chọn ẩn có thể còn nhưng không được giải thích rõ.
5. Lỗi tải/thêm đi vào error chung của editor, phía sau overlay; modal không có retry tại chỗ. Các bộ lọc cũ không reset đồng bộ lúc mở lại, dữ liệu cũ có thể thoáng xuất hiện.
6. Mỗi câu mở cả đáp án ngay, gây danh sách dài và khó quét; giải thích không có trong preview. Không có nhãn ready/needs_review rõ trên card.
7. Add-from-bank có preflight nhưng chưa kiểm lại toàn bộ phạm vi trong transaction: thay đổi đồng thời có thể thêm một phần rồi vẫn thành công. Preview report mới là needs_review nhưng bản copy dùng raw ready của bank.
8. Trang khóa chỉ có số liệu bank, không có hành động đi tiếp. Đây là khu vực thống kê và dùng lại câu, **chưa phải trang CRUD bank độc lập**. Tạo/sửa nguồn hiện đi qua import hoặc editor.

### Cách bản local giải quyết

- Component `QuestionBankPicker.tsx` dùng native dialog (`showModal`), focus vào tìm kiếm, Escape/hủy và trả focus; nền inert, khóa cuộn nền; không đóng trong lúc đang thêm. CSS riêng, không dùng `.modal` của form cũ.
- Row có ô chọn 22px gắn label thật, prompt 16–17px, xuống dòng tự nhiên. Nguồn/trạng thái gọn; details hiển thị lựa chọn, chữ “Đáp án đúng” và giải thích, không chỉ dựa vào màu.
- Bộ lọc chạy server trước phân trang: khóa học/quiz, chương thực hoặc null, ready/needs_review, nội dung/số câu gốc. Tìm `%`/`_` theo ký tự thật, giữ tìm hoa/thường tiếng Việt dù SQLite LOWER chỉ hỗ trợ ASCII. Mỗi trang 30 câu, tối đa 100 ở API; “Tải thêm” nối trang bằng ID giảm dần, không COUNT toàn bank mỗi lần. Tìm chứa chuỗi và sắp xếp vẫn có thể đọc nhiều dòng trong khóa học; phân trang giới hạn payload, không phải cam kết chỉ đọc đúng 30 dòng D1.
- Câu đã có được loại ở query. Tập chọn giữ qua bộ lọc/trang; “Chọn N câu đã tải” cộng/bỏ đúng phần đang hiển thị, có checkbox indeterminate. Footer nêu tổng, số ngoài danh sách và quiz sẽ về nháp. Tối đa 1.500 câu/lần.
- Lỗi tải/thêm và nút retry nằm ngay trong dialog. Thêm thất bại giữ tập chọn. Nếu API đã ghi thành công nhưng refresh lỗi, thông báo yêu cầu tải lại, không khuyến khích thêm lần nữa. Thành công dùng `addedCount` thực và mở câu đầu mới thêm.
- Transaction thêm bank kiểm lại số nguồn, tập đã có, quiz còn hoạt động và chưa có attempt. Guard thất bại trả 409, không thêm một phần; lỗi copy options rollback. Copy giữ explanation, đáp án, chapter/source và trạng thái có report.
- Course có mục ngân hàng trong nav, chỉ đường ba bước và nút tạo quiz từ ngân hàng/chọn quiz sẵn. Kiểm thử mobile phát hiện nút thêm bị ẩn theo navigator; nay hai nút thêm ở toolbar riêng, luôn hiện kể cả khi danh sách câu đang thu gọn. Không tự tạo thêm một màn quản trị nguồn chưa được duyệt thiết kế.

### Thiết kế dài hạn cần chủ dự án duyệt

**Ngân hàng là nguồn; quiz là bản sử dụng.** Nên có màn bank theo khóa học gồm danh sách/tìm trùng, soạn câu, import, xem các quiz đang dùng, lịch sử phiên bản và archive. Khi sửa nguồn phải cho chọn phạm vi áp dụng; quiz đã có bài làm giữ snapshot. Không thêm nút “sửa bank” rồi âm thầm đổi tất cả điểm/câu cũ.

Quy trình đề xuất: **Thêm nguồn → Kiểm tra nguồn → Duyệt nguồn → Chọn vào quiz → Kiểm tra đề → Xuất bản**. Một nút chính cho mỗi bước, còn hành động nguy hiểm ở menu riêng. Hệ thống hiện cần editor làm trung gian; bản này làm rõ đường đi thay vì tuyên bố đã có quản trị bank đầy đủ.

### Lỗi giao nhau report → tạo bản sao → duyệt được tái hiện

Playwright tạo report ở câu 2 của quiz đã có bài làm, mở quiz rồi tạo bản sao. Component editor cũ không có React key theo quiz ID: selectedId của bản cũ không có trong bản mới nên UI rơi về câu đầu; bấm lưu có thể duyệt nhầm câu, report câu 2 còn mở. Bản local gắn key theo quiz ID, reset đúng state của editor và chọn câu cần duyệt của bản sao. Không đổi API đóng report hoặc điểm bài cũ. Kiểm thử phải xác nhận prompt đang mở đúng câu bị báo trước khi lưu, rồi kiểm tra queue và trạng thái bank.

## Ưu tiên đề xuất sau đợt này

| Ưu tiên | Việc | Giá trị / điều kiện nghiệm thu |
| --- | --- | --- |
| P1 | Bảo vệ draft Admin khi rời editor | A → B → A giữ được như hiện tại; reload/đóng/rời có cảnh báo hoặc draft khôi phục theo tài khoản |
| P1 | Archive thay xóa khóa/quiz có lịch sử | Xác nhận phạm vi ảnh hưởng; điểm và snapshot cũ không bị cascade mất do thao tác dọn học liệu |
| P1 | Đếm bank cả câu chưa gắn chương và thống nhất điều kiện tạo đề | Bootstrap hiện cộng số câu theo chương, bỏ sót chapter_id NULL; API tạo đề cho phép nguồn này khi đã publish. Cần count đúng số đủ điều kiện và kiểm thử khóa chỉ có câu thủ công |
| P1 | Sửa trạng thái tạo khóa học | Chọn nháp tạo đúng nháp; learner không thấy trước publish; test API/UI |
| P1 | Phân biệt sửa nguồn, đóng report và thay phiên bản đề | Report hoàn tất không khiến người học hiểu nhầm bản đề đang mở đã đổi; có đường sang phiên bản mới |
| P1 | Trải nghiệm bank độc lập theo khóa | Tạo/sửa/archive câu, dùng lại, tìm trùng có preview; không tự xóa câu giống nhau |
| P2 | Sticky lưu và chuẩn hóa dialog | Save dễ thấy, keyboard/focus/zoom tốt cho import/search/access như picker mới |
| P2 | Chọn mục tiêu sau tạo đề | “Ôn ngay” hoặc “Làm bài có điểm”, dùng cùng một bộ câu; count đủ điều kiện chính xác |
| P2 | Theo dõi vận hành miễn phí | Quota và lỗi query/provider có mã; tránh polling toàn bootstrap; backup có kiểm chứng và retention |

Không đề xuất đổi hosting, nâng gói hoặc mở rộng flashcard để giải quyết lỗi picker. Không có hệ thống chạy trên quota hữu hạn nào có thể cam kết không bao giờ hết hạn mức.

**Cập nhật ngày 17/11, sau bản phát hành picker:** yêu cầu xóa nguồn đã được triển khai thành màn quản lý theo khóa học, xóa từng câu/hàng loạt và khôi phục. Đồng thời sửa count bỏ sót câu chưa gắn chương và thống nhất điều kiện bank với tạo đề. Các thay đổi này cùng migration `0016` đã **lên production sau khi chủ dự án duyệt riêng bản phát hành**; xem [phạm vi và kết quả kiểm thử](QUESTION_BANK_MANAGEMENT.md). Những mô tả thiếu CRUD/count ở trên là kết quả của đợt audit ban đầu; tạo/sửa nguồn độc lập và version management vẫn chưa được triển khai.

## Kiểm thử và hướng dẫn duyệt local

### Kết quả xác nhận

| Nhóm | Phạm vi thực hiện | Kết quả |
| --- | --- | --- |
| Regression tự động | `STUDYFLOW_WORKER_CONFIG=wrangler.studyflow.jsonc npm test`: audit DB, build và 10 file suite | Đạt; thêm 8 ca bank, giữ các regression trước |
| Bank API / SQLite mô phỏng D1 | Đủ 506 câu qua nhiều trang, không trùng/thiếu/lẫn khóa; số câu gốc; wildcard literal; hoa/thường tiếng Việt; nguồn/chương null; trạng thái report; giải thích và thứ tự options | Đạt; mỗi trang 3 truy vấn dữ liệu trong fixture, không query options từng câu |
| API trên Worker local thật | Chưa login 401, learner 403; chặn nguồn sai khóa không thay đổi quiz; bank ready sau duyệt; giữ attempt gốc; tìm tiếng Việt hoa/thường | 6 kiểm tra đạt, chỉ dữ liệu giả lập |
| Ghi bank an toàn | Không thêm nguồn sai khóa/đã có; rollback lỗi options; attempt/xóa nguồn/thêm trùng đồng thời; vị trí câu đầu thêm | Đạt; không thêm một phần và không báo thành công giả |
| Playwright bank | 9 kịch bản: login, desktop/preview, Tab/Escape/focus, tải lỗi/retry, qua trang/bộ lọc, câu ngoài 300 đầu, thêm lỗi/retry, loại câu đã có, mobile/theme, mở lại, quiz có lịch sử | Đạt; viewport desktop 1440px, 320/360/390/768px; không tràn ngang; nút thêm/footers tiếp cận được |
| Hành trình học liệu/học tập | Tạo quiz từ bank, soạn tay thành nguồn, lỗi AI giả lập, upload PDF mẫu → parse text → giải thích → lưu nháp → duyệt → publish; learner ôn/report/resume, thi/draft/nộp/tiến độ, đề cá nhân/ẩn đề, noti sau login, Admin copy và duyệt đúng report | 8 hành trình đạt; thêm 1 ca riêng tái hiện lỗi F05 để báo chủ dự án |
| Tài khoản và quyền qua UI | Tạo learner → cấp đúng một khóa/hạn dùng → lần đầu đổi mật khẩu, lỗi xác nhận → thu hồi quyền → khóa login | 4 kịch bản đạt, chỉ tài khoản giả lập |
| TypeScript / lint phần sửa | `npx tsc --noEmit`; eslint các file sửa | TypeScript đạt; lint 0 lỗi, còn 1 cảnh báo `openQuiz` có sẵn |
| Lint toàn dự án | `npm run lint` | Thời điểm 17/11: còn 5 lỗi và 8 cảnh báo. **Từ 25/11/2026: 0 lỗi, 0 cảnh báo.** |

Tổng Playwright **22 ca**, gồm **21 kịch bản nghiệm thu đạt và 1 ca xác nhận lỗi F05 đang được đề xuất sửa**; không có `pageerror` trong các kết quả cuối. Các lần chạy lại sau sửa tập trung vào bước thất bại và các luồng bị tác động; kết quả cuối được lưu riêng, không dùng lần lỗi để tuyên bố đã đạt.

Dùng Chrome headless thật với Worker/D1/R2 **local riêng**, hai khóa học, bank hơn 500 câu, tài khoản Admin/Learner giả lập. PDF chỉ là tài liệu mẫu tự tạo tại local, có một câu/đáp án/giải thích. Không gửi tài liệu thật cho AI. AI UI chỉ giả lập provider lỗi; tests API dùng mock. Không xác nhận provider production, Safari/iOS, bàn phím ảo, chu kỳ flashcard dài ngày hoặc mọi nhánh của cả 32 luồng. Chưa kiểm thử release này trên phiên production đã đăng nhập.

Bằng chứng không nhạy cảm, Git bỏ qua: `.wrangler/qa/workflow-audit-2026-11-16/`, gồm `verification-summary.json`, `browser-results.json`, `journey-results.json`, `account-results.json`, log kiểm tra và ảnh. Database, credential và session QA tạm được dọn sau kiểm thử; dữ liệu local của chủ dự án không bị dùng làm fixture.

### Xem bản local

```bash
npm run dev
```

Mở URL terminal hiển thị (thường `http://localhost:3000`), dùng tài khoản local của bạn. Dừng server local cũ nếu cổng đang bị chiếm. Không chạy lệnh deploy hoặc migration remote để kiểm tra bản này.

1. Admin → Khóa học → mở khóa → phần bank có chỉ đường và **Tạo quiz từ ngân hàng**; tạo quiz mới hoặc mở quiz chưa có bài làm.
2. Nút **Thêm câu từ ngân hàng** luôn hiện ngoài danh sách câu thu gọn, kể cả mobile. Mở, tìm câu ở đầu/cuối nguồn; lọc chương, chưa gắn chương và trạng thái.
3. Chọn một câu, tải thêm, đổi bộ lọc và chọn tiếp. Tổng vẫn giữ; **Chọn N câu đã tải** chỉ cộng/bỏ nhóm hiện thấy; footer báo câu ngoài danh sách. Mở đáp án/giải thích để đối chiếu.
4. Bấm **Thêm N câu vào quiz**. Đối chiếu số thêm thực, thứ tự và giải thích; quiz trở về nháp. Mở bank lại: câu đã có biến mất; bộ lọc/tập chọn bắt đầu mới.
5. Dùng Escape/Tab, sáng/tối và màn hình hẹp. Thử quiz có bài làm: không được thêm/sửa/xóa, cần copy. Dùng quiz thử để kiểm tra thao tác phá hủy.
6. Với report trên quiz đã có bài làm: mở quiz → tạo bản sao → kiểm tra editor mở đúng câu cần duyệt → lưu/xác nhận → hàng đợi hết report tương ứng. Bản đề có điểm cũ được giữ nguyên.

### Đề nghị duyệt

Bản sửa bank và reset editor đã được chủ dự án cho phép deploy ngày 17/11/2026; README đã cập nhật theo trạng thái phát hành. **Không có migration, không commit hoặc push Git.** Sau deploy, 44 kiểm tra HTTP đạt trên host mới/cũ và metadata xác nhận giữ nguyên D1/R2/secrets/placement. Chi tiết: [PRODUCTION.md](PRODUCTION.md). F05, count theo chương và các đề xuất P1 chưa được thay đổi; không đánh đồng bản đã phát hành với danh sách hướng phát triển.
