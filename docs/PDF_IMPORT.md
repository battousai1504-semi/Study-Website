# Import PDF với parser và AI

Luồng: **Phân tích PDF → kiểm tra kết quả → AI hỗ trợ phần khó (tùy chọn) → tạo quiz nháp → Admin đối chiếu và duyệt → xuất bản**.

## Cách dùng

1. Admin mở khóa học, tải PDF lên và chọn **Tạo câu hỏi**.
2. Nhập tên quiz, phạm vi trang và số câu dự kiến nếu biết. Chọn **Phân tích PDF**. Bước này đọc văn bản trong trình duyệt, chưa gọi AI và chưa thay thế ngân hàng cũ.
3. Xem số câu, số câu có giải thích, trang có vấn đề và bản xem trước cạnh PDF nguồn. Phần **Giải thích từ tài liệu** hiển thị nội dung sẽ được lưu. Dùng nút Trước/Sau hoặc mở PDF tại đúng trang để đối chiếu cả câu hỏi, đáp án và giải thích.
4. Nếu có trang khó, bật **AI hỗ trợ các trang khó** rồi chọn **Dùng AI cho các trang này**. Giao diện nêu số trang sẽ gửi, bao gồm trang liền kề để giữ câu nối trang. Ảnh JPEG và văn bản của các trang này được gửi qua API Admin tới dịch vụ AI đang cấu hình, tối đa 3 trang mỗi đợt; không gửi cả file mặc định.
5. Có thể **Dừng AI**, tiếp tục/thử lại, hoặc **Lưu nháp để duyệt thủ công** nếu không muốn dùng AI hoặc provider đang lỗi. Kết quả đã hoàn thành vẫn được giữ.
6. Chọn **Tạo quiz nháp** để lưu ngân hàng và mở Quiz Editor. Mọi câu AI hỗ trợ đều có trạng thái `needs_review`, kèm trang nguồn và dấu hiệu nhận diện đáp án. Đối chiếu PDF, sửa nếu cần và duyệt từng câu trước khi xuất bản.

Mỗi lần import tạo một quiz mới; quiz và kết quả cũ giữ nguyên. Câu đã được duyệt trong ngân hàng, trùng cả nội dung lẫn các lựa chọn, được dùng lại thay vì tạo bản thứ hai. Nếu đáp án trong PDF khác ngân hàng, quiz dùng bản trong ngân hàng và câu đó được đánh dấu cần xem lại. Mỗi quiz tối đa 1.500 câu.

## Phân định trích xuất và giải bài

- Endpoint `/api/admin/ai/extract-quiz` yêu cầu sao chép câu và lựa chọn từ nguồn, giữ nguyên ngôn ngữ, ký hiệu và công thức. Nó không giải bài hoặc tự tạo câu hỏi.
- Trường `explanation` chép phần giải thích có sẵn dưới các nhãn `Giải thích`, `Lời giải`, `Explanation`, `Rationale`, `Solution`. Giữ ngôn ngữ gốc, dấu toán học và xuống dòng; không biến đoạn giải thích thành lựa chọn hoặc nội dung câu kế tiếp. Nếu nguồn không có giải thích, để trống; không tự sinh lời giải trong bước nhập.
- Đáp án chỉ được đề xuất khi model trả kèm bằng chứng dấu hiệu trong nguồn. Thiếu bằng chứng thì không gán đáp án.
- JSON đúng cấu trúc không bảo đảm nội dung đúng; vì vậy toàn bộ câu do AI hỗ trợ vẫn phải được Admin duyệt. Khả năng hiểu công thức/sơ đồ còn tùy chất lượng tài liệu và model.
- Nút **AI giải câu hỏi** trong Quiz Editor là tính năng riêng, không được tự gọi trong luồng import.
- Parser hỗ trợ `Câu`, `Question`, `Q`, số thứ tự thông thường, đáp án ghi rõ Việt/Anh và định dạng in đậm, bao gồm nhãn không có dấu hai chấm như `Đáp án B`, và bảng đáp án ở cuối tài liệu hoặc cuối chương (`1-B 2-AC 3.D`, hoặc hàng số câu với hàng chữ cái bên dưới). Phạm vi trang phải gồm cả bảng. Nếu số câu lặp lại ở nhiều chương mà bảng không ghi tên chương, câu đó được để trống đáp án thay vì đoán. Các trang có dấu hiệu chỉ số/công thức tách dòng, câu/đáp án mơ hồ, thiếu số câu, bản scan hoặc không nhận diện được cấu trúc được đưa vào diện cần kiểm tra/AI.
- Giữ bản parser đáng tin cậy khi trộn kết quả; AI chỉ thay câu cần duyệt hoặc bổ sung câu bị thiếu, không tự ghi đè các câu parser đã xác định rõ.

## PDF có phần giải thích dạng ảnh

Một PDF có thể cho bôi chọn được số câu và nhãn đáp án nhưng câu hỏi/lựa chọn/giải thích lại là ảnh. Khi đó số đầu câu được nhận diện không chứng minh đã đọc được nội dung. Các câu thiếu nội dung được giữ ở diện cần duyệt; dùng AI đọc trang nguồn và đối chiếu trước khi lưu/xuất bản.

Với tài liệu dài, nên thử một phạm vi nhỏ trước, kiểm tra phần **Giải thích từ tài liệu**, rồi phân tích lại phạm vi đầy đủ và điền số câu dự kiến. AI chỉ được gọi khi Admin chọn nút tương ứng. Các câu trích xuất bằng AI luôn cần duyệt, kể cả khi đã có lời giải trong nguồn.

Giải thích được lưu cùng câu hỏi và ngân hàng câu hỏi, giữ khi tạo đề cá nhân hoặc thêm câu từ ngân hàng. Learner xem giải thích sau khi kiểm tra đáp án trong **Ôn tập**, hoặc trong phần xem lại sau khi nộp bài. Không gọi AI lại mỗi lần học. Bản nhập cũ không tự được bổ sung giải thích; cần nhập lại từ nguồn hoặc chỉnh sửa thủ công theo quy tắc khóa quiz có lịch sử làm bài.

## Cấu hình

Đọc PDF và giải câu hỏi dùng chung một cấu hình. Trong `.dev.vars` local (không commit):

```dotenv
# Chỉ cần MỘT trong hai khóa. Có cả hai thì web dùng Claude.
ANTHROPIC_API_KEY=YOUR_KEY
# GEMINI_API_KEY=YOUR_KEY
# Tùy chọn, chỉ khi muốn đổi model:
# AI_MODEL=claude-sonnet-5-6
```

- Có `ANTHROPIC_API_KEY`: dùng `claude-opus-5-6`. Chỉ có `GEMINI_API_KEY`: dùng `gemini-4-hydrogen`. Các biến `GEMINI_PROVIDER`, `GEMINI_BASE_URL`, `GEMINI_IMPORT_MODEL`, `GEMINI_SOLVE_*` cũ không còn được đọc.
- Đọc PDF dùng mức suy nghĩ thấp vì chỉ chép lại nội dung; mỗi đợt tối đa 3 trang, 170 giây.
- Khởi động lại local sau khi đổi biến. Trên production, đặt khóa bằng `wrangler secret put`; xem [PRODUCTION.md](PRODUCTION.md#cấu-hình-ai-production). Không đưa khóa vào frontend.
- Dữ liệu gửi đi: gói miễn phí của Gemini cho phép Google dùng nội dung để cải thiện sản phẩm. Claude Opus 5.6 yêu cầu lưu dữ liệu 30 ngày ở phía Anthropic. Không gửi tài liệu riêng tư nếu không chấp nhận điều này.

Mã gọi AI nằm ở một chỗ duy nhất là `lib/ai.ts`; thông báo lỗi ở `lib/ai-errors.ts`.

## Tiến độ, cache và lỗi

Bảng `quiz_import_ai_batches` lưu trạng thái, số trang, kết quả đã chuẩn hóa, model và token sử dụng. Không lưu ảnh trang trong bảng này. Dịch vụ AI vẫn nhận dữ liệu trang và áp dụng chính sách dữ liệu của dịch vụ/tài khoản được sử dụng.

Kết quả được nhận diện bằng hash gồm tài liệu, cấu hình model, văn bản, ảnh từng trang và phiên bản prompt. Cùng dữ liệu gửi sẽ dùng lại kết quả đã hoàn thành, không gọi provider lần nữa. Mở lại modal cần phân tích lại; khi tiếp tục AI, các đợt có cùng hash được dùng lại. Đổi ảnh/cấu hình/model có thể tạo đợt mới.

Phiên bản trích xuất 3 bổ sung giải thích từ nguồn và không dùng lại cache phiên bản 2 vốn bỏ trường giải thích. Cache cũ vẫn được giữ; lần trích xuất mới có thể phát sinh lượt gọi provider. Nếu AI không đọc được giải thích trong một câu parser cần duyệt, việc trộn kết quả giữ phần giải thích parser đã có thay vì xóa rỗng. Dữ liệu AI thiếu trường giải thích hoặc vượt 12.000 ký tự bị từ chối thay vì cắt âm thầm.

Đợt đang chạy không bị gọi trùng. Đợt thất bại có thể thử lại; đợt bị ngắt lâu hơn 2 phút có thể được nhận xử lý lại. Khi đóng trang hoặc dừng, kết quả đã lưu server không mất. Mỗi lượt gọi provider có timeout 60 giây.

Token hiển thị là số liệu provider trả về cho các đợt thành công trong lượt này; output gồm cả thinking token nếu provider cung cấp. Đợt cache không phát sinh lượt gọi mới. Đây không phải hóa đơn hay mức trần chi phí: request lỗi/thử lại vẫn có thể phát sinh phí ở provider.

Thiếu key trả 503, hết hạn mức trả 429, kết quả/model không hợp lệ trả lỗi có thể thử lại. Các trường hợp này không tự xuất bản hoặc xóa bản phân tích. Có thể lưu nháp để xử lý thủ công.

## Schema và kiểm tra

Migration mới: `drizzle/0011_violet_vapor.sql`, tạo bảng cache AI và index. Local tự tạo bảng còn thiếu khi `npm run dev`/`npm start`; không cần xóa `.wrangler`.

Sites áp dụng migration còn chờ trong quy trình phát hành. Với database Cloudflare hiện có, backup rồi chỉ áp dụng migration này nếu bảng chưa tồn tại và migration chưa được áp dụng; với database bootstrap từ `remote-schema.sql` mới, bảng đã có sẵn nên không chạy lại `CREATE TABLE` của migration.

```bash
npm test
npx tsc --noEmit
npm start
```

Tự kiểm tra với file PDF thật: đủ số câu/chương, không lẫn đầu/chân trang; đối chiếu công thức và đáp án; dừng/thử lại AI; thử lưu nháp khi thiếu key; xác nhận không thể xuất bản khi còn câu AI chưa duyệt.
