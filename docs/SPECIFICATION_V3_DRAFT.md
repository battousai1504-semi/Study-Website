# Đặc tả StudyFlow 3.0: web học tập cá nhân, chia sẻ cho bạn bè

Chủ dự án duyệt ngày 25/12/2026. Bản này thay cho đặc tả 2.0 ngày 25/11/2026.

## 1. Tóm tắt

StudyFlow là nơi một người tải tài liệu của mình lên, biến tài liệu thành quiz, ôn cho tới khi nhớ, và chia sẻ cho vài người bạn cùng học. Web không có mục đích thương mại.

Thay đổi lớn nhất so với đặc tả 2.0 là vai trò của người chủ. Bản 2.0 coi chủ web là quản trị viên, chỉ soạn nội dung cho người khác học. Trong bản này, chủ web là người học chính. Bạn bè cũng có khóa học của riêng mình và chia sẻ lại được.

Các quyết định chính:

- Giữ vòng lặp cốt lõi: tài liệu, quiz, ôn tập, ôn lại câu sai.
- Thu gọn phần quản lý cho vừa một nhóm bạn: chia sẻ khóa học đơn giản, bỏ ngày hết hạn quyền học, ẩn nhật ký quản trị.
- Bỏ kế hoạch nhiều quản trị viên và vai trò Manager.
- Điểm số chỉ để tự luyện, không dùng để đánh giá ai.

Câu trả lời của chủ dự án cho từng điểm được ghi ở mục 11.

## 2. Mục đích và nguyên tắc

Web được coi là đạt mục đích khi chủ web có thể tải một tài liệu mới lên, có quiz để ôn ngay trong buổi học đó, và hôm sau biết mình còn yếu câu nào.

Nguyên tắc để quyết định thêm, giữ hay bỏ một tính năng:

1. Tính năng phải giúp học nhanh hơn hoặc nhớ lâu hơn. Nếu chỉ phục vụ việc quản lý, cần có lý do rõ ràng.
2. Một người vận hành được, không cần theo dõi hằng ngày.
3. Chạy được trong gói miễn phí của Cloudflare.
4. Không bao giờ làm mất bài đang làm hoặc báo thành công khi chưa thành công.
5. Mỗi việc chỉ có một lối vào chính, với một tên gọi thống nhất.

## 3. Người dùng

| Người dùng | Làm được gì |
|---|---|
| Chủ web (1 người) | Mọi việc của bạn học, thêm: duyệt, khóa và đặt lại mật khẩu tài khoản, dùng AI đọc trang khó |
| Bạn học | Tải tài liệu và tạo quiz trong khóa của mình, chia sẻ khóa cho bạn khác, học trong các khóa được chia sẻ, ôn câu sai, xem tiến độ của mình, báo lỗi câu hỏi |

Ai cũng gửi được yêu cầu tạo tài khoản, nhưng tài khoản chỉ dùng được sau khi chủ web duyệt. Trong tài liệu này, "chủ khóa" là người tạo ra khóa học, có thể là chủ web hoặc một người bạn.

Đặc tả giả định nhóm có khoảng 20 người trở xuống. Lần kiểm tra ngày 11/11/2026, web có 7 tài khoản, 3 khóa học, 42 quiz và 3.167 câu hỏi.

## 4. Các luồng chính

### 4.1. Từ tài liệu đến quiz

1. Mở khóa học, chọn "Thêm tài liệu" và chọn tệp PDF.
2. Web đọc PDF, hiện số câu nhận diện được và những câu cần xem lại.
3. Sửa các câu cần xem lại. Câu đã rõ đáp án không phải duyệt từng câu.
4. Bấm "Bắt đầu ôn" để tự học, hoặc "Chia sẻ" để bạn bè cùng dùng.

Nếu PDF không có câu hỏi sẵn, tài liệu vẫn được lưu để đọc và chủ web có thể soạn câu hỏi bằng tay.

### 4.2. Ôn tập

1. Mở web, thấy ngay bài đang làm dở và số câu cần ôn lại.
2. Chọn một trong hai cách: "Ôn tập" (hiện đáp án sau từng câu) hoặc "Làm bài" (chấm điểm ở cuối, có thể đặt giờ).
3. Xem kết quả và lời giải thích.
4. Bấm "Ôn lại câu sai" cho tới khi hết câu sai.

### 4.3. Mời bạn cùng học

1. Bạn tự tạo tài khoản bằng Google, hoặc bằng tên đăng nhập và mật khẩu.
2. Chủ web thấy yêu cầu ở trang chủ và bấm "Duyệt".
3. Bạn đăng nhập, học trong các khóa được chia sẻ hoặc tạo khóa của riêng mình.

## 5. Phạm vi tính năng

| Tính năng | Quyết định | Ghi chú |
|---|---|---|
| Khóa học, tài liệu PDF | Cốt lõi | Giữ |
| Tạo quiz từ PDF | Cốt lõi | Giữ, rút gọn các bước |
| Soạn và sửa câu hỏi | Cốt lõi | Giữ, làm lại màn soạn |
| Ôn tập có phản hồi ngay | Cốt lõi | Giữ, mở cho chủ web |
| Làm bài tính điểm, đặt giờ | Cốt lõi | Giữ, mở cho chủ web |
| Ôn lại câu sai | Cốt lõi | Giữ, sửa lỗi dùng đáp án cũ |
| Tiến độ của bản thân | Cốt lõi | Giữ, thêm "câu còn yếu" theo chương |
| Tài khoản và chia sẻ cho bạn | Cốt lõi | Bạn tự đăng ký, chủ web duyệt |
| Đề luyện tập theo chương | Hỗ trợ | Giữ, mở cho chủ web |
| Ngân hàng câu hỏi | Hỗ trợ | Giữ, chỉ còn một chỗ để tìm và sửa câu |
| AI đọc trang khó, AI gợi ý lời giải | Hỗ trợ | Giữ, luôn là tùy chọn, chỉ chủ web dùng được vì có thể tốn phí |
| Báo lỗi câu hỏi | Hỗ trợ | Giữ, thu gọn thành một danh sách |
| Tìm kiếm, giao diện sáng/tối | Hỗ trợ | Giữ |
| Thẻ ghi nhớ | Bỏ | Không hợp với các môn đang học (quyết định ngày 27/12/2026) |
| Ngày hết hạn quyền học | Bỏ khỏi giao diện | Không cần với nhóm bạn |
| Nhật ký quản trị | Bỏ khỏi giao diện | Vẫn ghi ngầm để tra khi có sự cố |
| Bảng thống kê toàn bộ học viên | Thu gọn | Xem YC-11 |
| Hộp thông báo | Thu gọn | Thay bằng khối "Việc cần làm" ở trang chủ |
| Nhiều quản trị viên, vai trò Manager | Bỏ | Đã có thiết kế, không triển khai |

## 6. Yêu cầu chi tiết

### YC-01. Chủ web học được bằng chính tài khoản của mình

- Tài khoản chủ dùng được mọi tính năng học: lưu bài làm dở, lưu tiến độ ôn tập, ôn câu sai, tạo đề luyện tập, xem tiến độ.
- Bài làm của chủ web không khóa việc sửa câu hỏi.
- Đạt khi: chủ web tạo một quiz, làm dở, tải lại trang, làm tiếp, nộp bài rồi ôn câu sai mà không cần tài khoản thứ hai.

### YC-02. Khóa học

- Có tên, mô tả ngắn và màu. Mã khóa học không bắt buộc.
- Mỗi khóa có một trong ba chế độ: "Chỉ mình tôi", "Mọi bạn học", "Chọn bạn". Khóa mới mặc định "Chỉ mình tôi".
- Trạng thái chia sẻ luôn hiện ở đầu trang khóa học và đổi được ngay tại đó.
- Khóa không dùng nữa thì lưu trữ, khôi phục được.
- Đạt khi: tạo khóa mới xong là vào thẳng khóa đó, và nhìn vào biết ngay ai đang xem được.

### YC-03. Tài liệu

- Nhận tệp PDF tối đa 20 MB. Báo rõ khi sai loại tệp hoặc quá dung lượng, trước khi tải lên.
- Đọc được ngay trên web. Chủ khóa có thể giữ riêng một tài liệu dù khóa đã chia sẻ. Mỗi bạn học lưu tối đa 300 MB tài liệu.
- Xóa tài liệu không làm mất quiz và kết quả đã có.

### YC-04. Tạo quiz từ PDF

- Nhận diện câu hỏi, lựa chọn, đáp án, lời giải thích và bảng đáp án ở cuối tài liệu.
- Tách rõ câu đã dùng được và câu cần xem lại. Cảnh báo gắn đúng câu, đúng trang.
- Nhập lại cùng một PDF tạo ra bản mới, không ẩn hay xóa quiz đang dùng.
- AI chỉ chạy khi chủ web bấm. Câu do AI đọc phải được xem lại trước khi dùng.
- Đạt khi: với PDF mà mọi câu đều rõ đáp án, có thể bắt đầu ôn mà không phải duyệt từng câu.

### YC-05. Soạn và sửa câu hỏi

- Mỗi câu có 2 đến 8 lựa chọn, một hoặc nhiều đáp án đúng, lời giải thích tùy chọn.
- Thêm liên tiếp nhiều câu mà không phải cuộn lên đầu trang.
- Sửa câu không tự gỡ quiz khỏi bạn học. Nếu buộc phải gỡ, web hỏi trước.
- Quiz đã có người làm vẫn sửa được chính tả và lời giải thích. Đổi đáp án thì tạo phiên bản mới, và lượt làm cũ được ghi chú "đáp án đã đính chính".
- Đạt khi: soạn 5 câu, mỗi câu 4 lựa chọn, cần không quá 20 lần bấm (trước ngày 25/12/2026 là 46).

### YC-06. Ôn tập có phản hồi ngay

- Chọn đáp án xong thấy đúng, sai và lời giải thích.
- Tiến độ lưu theo tài khoản, học tiếp được trên thiết bị khác.
- Cuối lượt có thể làm lại riêng các câu sai.

### YC-07. Làm bài tính điểm

- Đặt giờ là tùy chọn. Hết giờ thì tự nộp.
- Câu nhiều đáp án phải chọn đúng và đủ mới được điểm.
- Rời trang, mất mạng hoặc đổi sang quiz khác không làm mất câu đã trả lời.
- Nộp hai lần do mạng chậm chỉ tính một lượt.
- Điểm chỉ để tự luyện. Web không ngăn việc xem đáp án trước, và không dùng cho thi cử.

### YC-08. Ôn lại câu sai và đề luyện tập

- Danh sách câu sai luôn dùng nội dung và đáp án mới nhất.
- Con số "cần ôn lại" bằng đúng số câu ôn được khi bấm vào.
- Trả lời đúng ở lần gần nhất thì câu đó ra khỏi danh sách.
- Tạo đề luyện tập bằng cách chọn chương và số câu.

### YC-09. Trang chủ và tiến độ của bản thân

- Trang chủ hiện bài đang làm dở, số câu cần ôn lại và khóa học gần đây.
- Trang chủ có thêm "Việc cần làm": câu cần xem lại và câu bị báo lỗi trong khóa của mình, riêng chủ web có yêu cầu tạo tài khoản. Bấm vào là tới đúng chỗ cần xử lý.
- Trang tiến độ cho biết kết quả theo chương và những chương còn yếu.

### YC-10. Tài khoản

- Bạn tự tạo tài khoản bằng Google, hoặc bằng tên đăng nhập và mật khẩu. Google đã xác minh email nên web không gửi thêm mã xác nhận.
- Tài khoản mới phải chờ chủ web bấm "Duyệt" hoặc "Từ chối". Chủ web vẫn tạo hộ tài khoản được.
- Khi chủ web tạo hộ hoặc đặt lại mật khẩu, mật khẩu tạm có 12 ký tự, dễ đọc, hiện một lần, và phải đổi ở lần đăng nhập đầu.
- Đổi mật khẩu thì các thiết bị khác bị đăng xuất.
- Tài khoản bị khóa thấy đúng lý do nếu đang mở web.
- Tài khoản chưa có bài làm thì xóa được, còn lại thì khóa.

### YC-11. Riêng tư giữa bạn bè

- Bạn học không thấy kết quả của nhau.
- Chủ web chỉ thấy lần học gần nhất và số quiz đã làm của từng bạn, không thấy từng câu trả lời.
- Chủ web không thấy khóa riêng của bạn, trừ khi được chia sẻ.
- Khi chọn người để chia sẻ, các tài khoản đã duyệt thấy tên của nhau.
- Tài liệu và quiz chỉ mở được sau khi đăng nhập và được chia sẻ.

### YC-12. Báo lỗi câu hỏi

- Bấm một nút ở câu đang xem, ghi chú tùy chọn.
- Chủ khóa mở báo lỗi là tới đúng câu đó. Lưu câu đã sửa là báo lỗi tự đóng, còn đáp án vốn đúng thì chọn "Đáp án đã đúng".
- Người báo lỗi thấy kết quả xử lý.

## 7. Các màn hình

| Màn hình | Nội dung chính |
|---|---|
| Trang chủ | Học tiếp, câu cần ôn, khóa gần đây, việc cần làm |
| Khóa học | 3 tab: Quiz, Tài liệu, Ngân hàng câu hỏi (tab cuối chỉ chủ khóa thấy) |
| Tạo quiz từ PDF | 3 bước: chọn tệp, xem kết quả, sửa câu cần xem lại |
| Soạn quiz | Danh sách câu bên trái, nội dung câu bên phải, nút Lưu luôn nhìn thấy |
| Ôn tập / Làm bài | Một câu mỗi màn, dùng được bằng điện thoại và bàn phím |
| Kết quả | Điểm, câu sai, lời giải thích, nút ôn lại câu sai |
| Tiến độ | Kết quả theo chương, lịch sử làm bài |
| Bạn học | Duyệt yêu cầu và quản lý tài khoản (chỉ chủ web) |
| Cài đặt | Đổi mật khẩu, giao diện sáng/tối |

Quy tắc giao diện: mỗi màn chỉ có một nút chính, dùng chung một bộ nút và cỡ chữ, chữ nhỏ nhất 12px, vùng chạm trên điện thoại tối thiểu 44px. Giao diện dùng tiếng Việt và thống nhất từ "bạn học", "quiz", "ôn tập".

## 8. Yêu cầu chung

- **Không mất dữ liệu học:** bài đang làm được lưu khi chuyển trang, ẩn tab hoặc đóng web.
- **Thông báo đúng sự thật:** lỗi hiện là lỗi, nằm ngay cạnh thao tác vừa làm, viết bằng tiếng Việt dễ hiểu.
- **Điện thoại:** mọi việc học làm được trên màn rộng 390px. Việc soạn quiz ưu tiên máy tính.
- **Chi phí:** chạy trong gói miễn phí. Giới hạn đáng chú ý nhất là 5 triệu dòng đọc mỗi ngày của cơ sở dữ liệu, từng bị vượt ngày 11/11/2026.
- **Bảo mật:** mật khẩu được băm, không có mật khẩu hay khóa API trong mã nguồn, thư viện có lỗ hổng nghiêm trọng được cập nhật sớm.
- **Sao lưu:** xuất dữ liệu trước mỗi lần đổi cấu trúc cơ sở dữ liệu, và thử khôi phục được bản sao lưu.

## 9. Ngoài phạm vi

- Tài khoản dùng được ngay mà không cần duyệt, thanh toán, quảng cáo.
- Nhiều quản trị viên, phân cấp, lớp học.
- Thi có giám sát hoặc chống gian lận.
- Diễn đàn, nhắn tin, bảng xếp hạng.
- Tài liệu ngoài PDF, video, ghi âm.
- Thẻ ghi nhớ.
- AI tự tạo câu hỏi hoặc tự xuất bản mà không có người xem lại.
- Ứng dụng cài trên điện thoại.

## 10. So với web trước khi sửa

Bảng dưới ghi tình trạng của web trước đợt sửa ngày 25/12/2026.

| Phần | Web hiện tại | Cần làm theo đặc tả này |
|---|---|---|
| Dữ liệu (câu hỏi, quiz, kết quả) | Dùng được | Giữ nguyên, bổ sung chế độ chia sẻ khóa |
| Đăng nhập, phân quyền, chấm bài | Hoạt động, có lỗi đã khoanh vùng | Sửa lỗi, mở tính năng học cho chủ web |
| Đọc PDF, AI | Hoạt động, còn thiếu vài trường hợp | Giữ, bổ sung |
| Màn hình học | Có lỗi mất bài và lẫn bài | Sửa trước, làm lại giao diện sau |
| Trang khóa học, soạn quiz, quản lý bạn học | Rối, nhiều bước thừa | Làm lại theo mục 7 |

Hướng đã chọn là giữ phần lõi và dữ liệu cũ, sửa các lỗi làm mất bài, rồi làm lại từng màn hình. Mỗi khóa học vốn đã ghi người tạo, nên cho bạn bè tạo nội dung riêng không cần xây lại từ đầu.

Theo đặc tả này, một số mục trong danh sách rà soát R01 đến R109 không cần làm nữa: R30 (giấu đáp án), R54 và R55 (ngày hết hạn và hộp cấp quyền), R62 (nhật ký quản trị), R63 (xem chi tiết bài làm của học viên). Các mục về thẻ ghi nhớ (R05, R10, R29, R53, R81, R89, R100) cũng không cần nữa vì tính năng đó đã bỏ.

Thứ tự thực hiện (giai đoạn 1 và 2 đã xong trên máy ngày 25/12/2026 và đã phát hành cùng ngày):

1. **Giai đoạn 1, học được và không mất bài:** các lỗi ở Đợt 1 của danh sách rà soát, YC-01, và cập nhật thư viện bảo mật.
2. **Giai đoạn 2, làm lại các màn chính:** khóa học, tạo quiz từ PDF, soạn quiz, trang chủ, chia sẻ cho bạn.
3. **Giai đoạn 3, xem lại sau khi dùng thật:** các đề xuất mới từ bạn bè.

## 11. Quyết định của chủ dự án ngày 25/12/2026

1. **Bạn bè có được tự tải tài liệu và tạo quiz riêng không?** Có. Mỗi người có khóa riêng, và quyền sửa thuộc về người tạo khóa.
2. **Ba chế độ chia sẻ khóa học ở YC-02 đã hợp lý chưa?** Có. Khóa mới mặc định "Chỉ mình tôi".
3. **Tạm ẩn thẻ ghi nhớ?** Có. Ngày 27/12/2026 chủ dự án quyết định bỏ hẳn, vì chưa hợp với các môn đang học.
4. **Chủ web xem được gì về việc học của bạn?** Chỉ lần học gần nhất và số quiz đã làm.
5. **Bỏ ngày hết hạn quyền học?** Có, bỏ hẳn. Quyền đã hết hạn từ trước không tự mở lại.
6. **Nhóm có thể vượt 20 người không?** Hiện tại chưa. Khi nhóm lớn hơn sẽ tính tiếp.
7. **Tài khoản được tạo thế nào?** Bạn bè tự đăng ký, chủ web duyệt.
