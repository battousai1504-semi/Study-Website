# Chạy local và phát hành StudyFlow

**Đích production:** Cloudflare Workers độc lập tại `studyflow.battousai1504.workers.dev`. Dùng [PRODUCTION.md](PRODUCTION.md) và `wrangler.studyflow.jsonc` cho website đang hoạt động; địa chỉ cũ được giữ bằng cầu nối tương thích `wrangler.legacy.jsonc`. Phần Sites bên dưới là quy trình hosting cũ, không dùng để cập nhật production hiện tại.

Các lệnh dưới đây dùng Bash trên Linux, chạy từ thư mục dự án. Chỉ phần deploy mới ghi lên Cloudflare; local dùng D1/R2 mô phỏng trong `.wrangler/state`.

## 1. Chạy và kiểm tra local

Yêu cầu Node.js >=22.13.0 (có module `node:sqlite`) và npm. Nên dùng bản Node.js LTS đầy đủ.

```bash
node --version
npm --version
```

Nếu cài mới hoặc thay đổi dependency, chạy `npm ci`. Nếu đã có `node_modules` phù hợp thì bỏ qua bước này.

```bash
npm ci
npm run dev
```

`predev` tự chạy `prepare:local-db` để tạo các bảng còn thiếu. Vite in URL local, mặc định `http://localhost:3000`; dùng đúng URL trong terminal nếu cổng đã được thay đổi. Dữ liệu được giữ lại giữa các lần khởi động.

Để tự kiểm tra đúng bản build trước khi phát hành:

```bash
npm test
npx tsc --noEmit
npm start
```

`npm test` đã bao gồm build và test tự động. `npm start` tự chuẩn bị schema local và chạy bản build qua Wrangler tại `http://127.0.0.1:3000`. Không dùng trực tiếp `vinext start`. Dừng bằng Ctrl+C. Nếu cổng bận:

```bash
npm start -- --port 4000
```

Lệnh `npm run lint` kiểm tra toàn bộ repository và hiện không còn lỗi hay cảnh báo (kể từ 25/11/2026); chạy cả lint, `npx tsc --noEmit` và `npm test` trước khi xin duyệt phát hành.

### Tài khoản và AI

Ứng dụng hiện dùng username/password riêng, cookie `studyflow_session` và bảng `sessions`, không phụ thuộc adapter đăng nhập ChatGPT để xác định vai trò trong ứng dụng. Sites vẫn có thể áp dụng một lớp giới hạn truy cập bên ngoài.

Tài khoản Admin có username `minhthu`. **Mã nguồn không chứa mật khẩu Admin.** Database đã có tài khoản giữ nguyên mật khẩu hiện tại. Với database local mới (hoặc khi cần đặt lại tài khoản local), chạy:

```bash
npm run admin:reset
```

Lệnh tạo hoặc đặt lại Admin trong D1 local, in một mật khẩu tạm ngẫu nhiên đúng một lần và bắt đổi mật khẩu ở lần đăng nhập đầu. Muốn tự chọn mật khẩu (≥ 8 ký tự, có chữ hoa, chữ thường, chữ số), đặt `STUDYFLOW_ADMIN_PASSWORD='...' npm run admin:reset`. Lệnh chỉ tác động `.wrangler/state`, không bao giờ chạm production. Không reset/xóa database chỉ để đăng nhập lại.

Tạo learner từ Admin, cấp khóa học, đăng nhập learner và đổi mật khẩu lần đầu. Dùng một cửa sổ ẩn danh hoặc trình duyệt khác để kiểm tra hai vai trò cùng lúc.

Chỉ các chức năng AI mới cần API key. File `.dev.vars` ở gốc dự án (được Git bỏ qua) có dạng:

```dotenv
# Chỉ cần MỘT trong hai khóa. Có cả hai thì web dùng Claude.
ANTHROPIC_API_KEY=YOUR_KEY
# GEMINI_API_KEY=YOUR_KEY
# Tùy chọn, chỉ khi muốn đổi model:
# AI_MODEL=claude-sonnet-5-6
```

Khởi động lại server sau khi đổi biến. Không đưa API key vào mã frontend, Git hay file cấu hình production. Có thể kiểm tra toàn bộ luồng quiz/ngân hàng/thông báo mà không gọi AI.

### Các ca tự kiểm tra trước release

1. **Duyệt quiz:** tạo quiz nháp, thêm câu trống. Duyệt phải báo lỗi nếu chưa chọn đáp án đúng, lựa chọn rỗng hoặc nội dung rỗng. Sửa và lưu một câu có 2–8 lựa chọn cùng ít nhất một đáp án đúng.
2. **Câu cần duyệt:** dùng quiz import có câu `needs_review`. Chưa duyệt hết thì nút xuất bản bị khóa và API cũng từ chối. Duyệt hết thì số cần duyệt giảm về 0 và xuất bản được. Nhân bản câu cần duyệt vẫn phải giữ trạng thái cần duyệt.
3. **Ngân hàng:** chọn câu cùng khóa để thêm vào quiz. API từ chối toàn bộ yêu cầu nếu chứa câu thuộc khóa khác, ID không tồn tại hoặc câu đã có trong quiz. Câu hỏi không bị thêm một phần khi phát hiện lựa chọn sai.
4. **Hai learner:** A làm quiz; B chưa làm vẫn thấy “MỚI”. B nộp bài thì badge biến mất ngay trên sidebar, danh sách quiz và thông báo của B.
5. **Thông báo Admin:** learner nộp bài, tải lại tab Admin rồi mở chuông. Phải thấy đúng tên learner, quiz và điểm. Lịch sử của learner chỉ chứa bài của chính họ. Thông báo hiện lấy khi tải/làm mới dữ liệu, chưa đẩy realtime giữa các tab.
6. **Flashcard:** bật lọc trạng thái hoặc tìm kiếm rồi thử ↑↓ và kéo-thả. Chỉ các thẻ nhìn thấy đổi chỗ; thẻ bị ẩn giữ vị trí. Tải lại trang để kiểm tra thứ tự đã lưu.
7. Đăng xuất/đăng nhập lại, kiểm tra PDF và đổi mật khẩu. Quiz đã có bài làm vẫn bị khóa chỉnh nội dung; cần tạo bản sao.

Không xóa `.wrangler/`: thư mục này chứa dữ liệu local. Luồng AI import PDF bổ sung bảng cache qua `drizzle/0011_violet_vapor.sql`. Local tự tạo bảng còn thiếu; production cần áp dụng migration chưa chạy. Xem [PDF_IMPORT.md](PDF_IMPORT.md).

## 2. Phát hành lên Site đang có

`.openai/hosting.json` xác định Site hiện có bằng `project_id`, binding D1 `DB` và R2 `DOCUMENTS`. Build giữ phần tích hợp `sites()` và đóng gói migration trong `dist/.openai`.

Sau khi bạn kiểm tra local xong:

1. Giữ các thay đổi cần release trong checkout hiện tại; rà lại các thay đổi có sẵn, như SearchModal/dependency, trước khi chọn phạm vi commit.
2. Yêu cầu agent phát hành bản đã kiểm tra lên **đúng Site hiện có**. Quy trình Sites đọc trạng thái/quyền truy cập hiện tại, đồng bộ source, build, đóng gói, lưu version và deploy; giữ nguyên `project_id` và đối tượng được phép truy cập.
3. Sites áp dụng migration còn chờ trong luồng phát hành. Không chỉnh sửa các migration đã áp dụng hoặc chạy lại toàn bộ SQL thủ công vào database đang có dữ liệu.
4. Sau khi deploy thành công, mở URL được trả về, đăng nhập và kiểm tra nhanh các ca quan trọng ở mục 1. Khi cần rollback, chọn version đã biết hoạt động; rollback mã không tự đảo ngược migration dữ liệu.

`git push` lên GitHub riêng không thay thế bước phát hành Sites. Repository hiện chưa có workflow GitHub Actions để tự động deploy. Không có lệnh `npm run deploy` trỏ tới Site hiện có trong repository.

Quy trình tham chiếu: skill Sites, `SKILL.md` và `references/storage.md` trong plugin Sites. Lượt sửa này chỉ chuẩn bị và kiểm tra local, chưa đồng bộ source/commit/push hoặc deploy lên Sites.

## 3. Nếu muốn tự host trong tài khoản Cloudflare riêng

Đây là một đích deploy khác với Site ở mục 2. Cần quyền tài khoản Cloudflare, D1/R2 riêng và cấu hình thật. Các lệnh tạo tài nguyên/deploy dưới đây chỉ chạy sau khi bạn quyết định dùng phương án này.

### Chuẩn bị một lần

```bash
cp wrangler.production.example.jsonc wrangler.production.jsonc
npx wrangler login
npx wrangler d1 create studyflow-production --config wrangler.production.jsonc
npx wrangler r2 bucket create studyflow-documents-production --config wrangler.production.jsonc
```

Sửa `wrangler.production.jsonc`: điền `database_id` thật do lệnh tạo D1 trả về, kiểm tra `name`, `database_name`, `bucket_name`. ID toàn số 0 trong file mẫu chỉ là placeholder. File cấu hình riêng này được Git bỏ qua.

Với **database mới hoàn toàn**, tạo schema hiện tại:

```bash
npx wrangler d1 execute DB --remote --config wrangler.production.jsonc --file scripts/remote-schema.sql
```

Không dùng bước bootstrap này để nâng cấp database production đã tồn tại: `CREATE TABLE IF NOT EXISTS` không thêm các cột thiếu. Với database đang có, kiểm tra schema và lịch sử migration trước. Bản AI import bổ sung migration `0011_violet_vapor.sql`; nếu database đã ở schema cũ, backup và áp dụng đúng migration còn thiếu trước khi phát hành. Không chạy lại migration nếu bảng cache đã tồn tại từ bootstrap schema mới.

Database bootstrap bằng `remote-schema.sql` không tự đánh dấu các migration Drizzle cũ là đã áp dụng; không chạy tiếp toàn bộ `drizzle/` lên database đó. Cần thiết lập baseline migration trước lần nâng cấp schema sau này. Các migration lịch sử có cả thay đổi dữ liệu, nên không coi chúng là lệnh bootstrap an toàn để chạy lại tùy ý.

Dữ liệu trong `.wrangler/` hoặc Sites không tự chuyển sang D1/R2 mới. Nếu muốn giữ tài khoản, điểm và PDF, cần di chuyển cả D1 lẫn các object R2 tương ứng.

### Build và deploy

```bash
STUDYFLOW_WORKER_CONFIG=wrangler.production.jsonc npm run build
npx wrangler deploy --dry-run --config dist/server/wrangler.json
npx wrangler deploy --config dist/server/wrangler.json
```

`STUDYFLOW_WORKER_CONFIG` làm Vite dùng cấu hình riêng, tránh binding placeholder local ghi đè D1/R2 production. Deploy file Worker cấu hình **đã sinh sau build**, không deploy trực tiếp entry TypeScript bằng cấu hình local.

Nếu dùng AI, đặt một khóa (`ANTHROPIC_API_KEY` hoặc `GEMINI_API_KEY`) làm secret cho Worker vừa tạo:

```bash
npx wrangler secret put ANTHROPIC_API_KEY --config wrangler.production.jsonc
```

Nhập key qua prompt. Sau deploy, dùng URL Wrangler trả về, đăng nhập Admin, đổi mật khẩu khởi tạo và chạy các ca kiểm tra nhanh trước khi mời người dùng. Cổng truy cập riêng tư của Sites không được tự sao chép sang Worker độc lập.

Sau một build production riêng, muốn quay lại local thì chạy `npm run build` không đặt `STUDYFLOW_WORKER_CONFIG`, rồi `npm start`, để build lại với đúng database ID local.

### Các lần cập nhật sau

Nếu không đổi schema: test local, build với cấu hình production rồi deploy như trên. Nếu có đổi schema: xuất backup D1 trước, kiểm tra baseline/migration chờ áp dụng và dùng migration tăng dần; chuẩn bị bản rollback tương thích dữ liệu.

```bash
npx wrangler d1 export DB --remote --config wrangler.production.jsonc --output /tmp/studyflow-backup.sql
```

Backup chứa dữ liệu tài khoản; giữ ở nơi riêng và không commit. R2 cần được sao lưu riêng nếu có thay đổi/xóa file.

Tài liệu chính thức: [cấu hình Wrangler và output build](https://developers.cloudflare.com/workers/wrangler/configuration/), [cấu hình Cloudflare Vite](https://developers.cloudflare.com/workers/vite-plugin/reference/programmatic-configuration/), [lệnh D1](https://developers.cloudflare.com/d1/wrangler-commands/), [lệnh R2](https://developers.cloudflare.com/r2/reference/wrangler-commands/).
