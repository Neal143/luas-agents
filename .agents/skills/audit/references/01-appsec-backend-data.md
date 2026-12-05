# Lăng Kính Kiểm Toán 01: AppSec, Backend, Dữ Liệu & Kiểm Thử Thực Chất

> Nạp lười khi dự án có `mod-software` và thành phần Backend/API/DB/CLI. Mọi phát hiện phải kèm trích dẫn `file#L..-L..`.

## 1. Bảo Mật Ứng Dụng & API (`OWASP / API Top 10`)
- **Phân quyền & Cô lập Tenant (`AuthN / AuthZ / IDOR`):** Mọi endpoint đọc/ghi tài nguyên riêng có kiểm tra sở hữu (`userId`/`tenantId` từ session/token đã xác thực, không tin ID từ body/query) và middleware phân quyền theo vai trò (`BFLA`)?
- **Injection & Bề mặt Web/API:** Truy vấn DB dùng parameterized query/ORM an toàn (`0` ghép chuỗi SQL/NoSQL)? Lệnh OS không ghép input trực tiếp (`execFile`/mảng tham số thay `exec` shell)? Khóa SSRF khi fetch URL từ người dùng? Kiểm tra CORS (cấm `*` đi kèm credentials), CSRF, Mass Assignment, Prototype Pollution và Path Traversal/File Upload.
  - *Quét sink tự động (`audit-checks`):* Lớp 1 đã quét tĩnh `SECURITY_SINK_PATTERN` (`eval`/`new Function`/`innerHTML`/`dangerouslySetInnerHTML`/`exec` nối chuỗi/`yaml.load`/`pickle`/`torch.load`/`subprocess shell=True`, ngoại lệ giải trình bằng `// safe-sink` hoặc `# safe-sink`); Lăng kính 01 soi luồng liên tệp như IDOR, AuthZ, SSRF, Race.
- **Webhook, Crypto & Session:** Webhook bên thứ 3 có kiểm chữ ký HMAC (`timingSafeEqual`) + chống replay (`timestamp`/event ID)? Cookie session có `HttpOnly`, `Secure`, `SameSite`? Không dùng JWT `alg:none` hay thuật toán băm mật khẩu yếu.

## 2. Logic Nghiệp Vụ, Đồng Thời & An Toàn Dữ Liệu
- **Race Condition & Idempotency:** Các luồng trừ tiền, trừ quota, đặt chỗ, tạo đơn hoặc xử lý webhook retry có dùng DB transaction (`SELECT FOR UPDATE` / atomic increment) và khóa **Idempotency** chống xử lý đúp?
- **Migration & Tương thích Ngược (`02-data-architecture.md`):** Thay đổi schema DB (`migrations/`, `*.sql`, `prisma`, `alembic`, `drizzle`) có tránh khóa bảng lâu hoặc `DROP` cột đang chạy prod, có `Expand-and-Contract` hoặc migrate 2 pha? Truy vấn nóng có index và giới hạn phân trang (`LIMIT` / TTL) tránh phình vô hạn?
- **Vệ sinh mã nguồn Production:** Phát hiện hàm rỗng, mock data cứng, hoặc `TODO`/`FIXME` còn sót trong đường dẫn runtime `ACTIVE` *(đối chiếu chuỗi mục đích `DO/JS/BR` xem Lăng kính `04`)*.
- **Nhất Quán Anh Em, Cắt Trùng & Biên Sau Biến Đổi (`Subtract-Before-Add`):** Rà các endpoint/cờ CLI/luồng nghiệp vụ anh em có trùng chức năng chưa cắt cũ, lệch hợp đồng đầu ra/mã lỗi, hoặc hổng biên sau biến đổi (`0 / 1 / rỗng / xóa bản ghi cha / đổi quyền`).
  - Lỗi sai hợp đồng/mất toàn vẹn xếp `P1`; trùng lặp cần gom về `1` nguồn gốc `T1` xếp `P2` để dọn gọn qua `/refactor` hoặc `/design`.
- **Ranh giới lỗi có bằng chứng hợp đồng (`Contract-Backed Bug Boundary`):** Chỉ xếp `P0/P1` khi chứng minh được sai lệch so với hợp đồng hiển ngôn (`docs`, docstring, type, `BR-xx`, `DO/JS`, schema) hoặc bất biến phổ quát (crash, mất dữ liệu, vòng lặp vô hạn, treo UI) kèm đường kích hoạt (`Trigger Path`).
  - Mọi góp ý refactor theo gu thiết kế chuyển sang `P2 / Waitlist`.
- **Đúng Vai Trò, Chống Ngăn Kéo Tạp Nham (`Role-Fit / Anti-Junk-Drawer`) & `CODE_LINE_DENSE`:** Kiểm chứng hàm mới/sửa đặt đúng tệp theo trách nhiệm thay vì nhồi vào tệp tiện ích chung để né trần dòng; đối chiếu cảnh báo `P2 CODE_LINE_DENSE` (nén dòng mã quá dài).
  - Nếu không sai hợp đồng, xếp `P2` chuyển `/refactor` dọn gọn đúng vai trò (không nâng `P0/P1`).

## 3. Hiệu Năng, Độ Bền & Kiểm Thử Thực Chất (`Anti-Test-Theater`)
- **N+1, Timeout & Quan sát (`Observability`):** Truy vấn DB có lặp trong vòng `for` (N+1)? Gọi API ngoài có `timeout`, retry backoff có giới hạn và không nuốt `stderr`/lỗi im lặng? Log không rò PII/token?
- **Chống Test Theater, Nhiễu Kiểm Chứng (`Perturbation`), Property/Invariant & Minh Bạch Ngôn Ngữ:** Soi test đã chạy (kể cả `Tier 1 <= 4 files` và `readiness.json` `MISSING_BR_TESTS`):
  - Kiểm tra có mock luôn logic đang test, viết `Shallow Wrappers`/`Deceptive Tests` chỉ assert hằng số hoặc đọc chuỗi code thay vì chạy hành vi thật, thiếu `assert`, dùng `.skip`/`.only`/`#[ignore]`/`t.Skip()`, hay thiếu negative/AuthZ/race tests và dữ liệu thật (tiếng Việt có dấu, biên rỗng/null)?
  - Với cụm logic thuần hay sửa lỗi (parser/regex/tiền tệ/serialize) hoặc máy trạng thái `>= 3` pha, kiểm đã có Property Test (seed cố định) và kiểm bất biến chuỗi chuyển trạng thái (*Implicit Invariants*) chưa?
  - Thử biến thiên giả thuyết (`REA Perturbation`: đổi nhẹ đầu vào biên/trạng thái lỗi xem test có thất bại thật không?).
  - Nếu phát hiện nút thắt hiệu năng/kiến trúc lớn ngoài phạm vi lỗi hợp đồng, chỉ ghi `1` dòng tọa độ nóng `file#L..` ở cuối báo cáo (không giải pháp hóa) để `/100x` tái sử dụng.
  - Ưu tiên đối chiếu `verifyCommands.lint` (không chứa `audit` đệ quy); nếu thiếu khóa `lint`, nhắc bổ sung theo `../../design/references/01-system-topology.md` Mục 5.
- **Lỗi đặc thù theo Ngôn ngữ:**
  - *JS/TS:* Unhandled promise rejection, `any` che lỗi ở biên API, `JSON.parse` không `try/catch`.
  - *Python:* Mutable default arg (`def f(x=[])`), I/O đồng bộ trong `async def`, `pickle`/`yaml.load` không `SafeLoader`.
  - *Go/Rust:* Goroutine leak (`context.WithCancel`), bỏ qua `err`, `unwrap()`/`expect()` ở đường dẫn runtime prod.

## 4. Sẵn Sàng Vận Hành Production (Dự án `Public / Commercial`)
- **Bí mật, Phiên bản & Môi trường (`deploy-runbook.md` & `readiness.json`):** `.brain/docs/deploy-runbook.md` (nếu có) chứa `0` token/mật khẩu (bảo vệ bởi Shared-Doc Overwrite Guard), chốt `Immutable Version`/tag triển khai, `Smoke Check` sau phát hành, `Kill Switch` và `Rollback` hoàn tác.
  - `.env.example` đủ khóa; tách `Staging/Preview` trước `Production`; đối chiếu `projectReadiness` (`F-06.6`, `F-07.4`) không còn `MISSING_*` khi là `public`/`commercial`.
- **An toàn Rollback DB, Hợp Đồng & Bản quyền:** Migration tuân thủ `Expand-and-Contract` (`0` lệnh `DROP TABLE/COLUMN` hoặc `TRUNCATE TABLE` thiếu chú thích `-- safe-drop`); đối chiếu thay đổi API/Schema với `## 5. Hợp Đồng Dùng Chung` (`F-06.5`); dự án `commercial` không dùng thư viện copyleft mạnh (`GPL`/`AGPL`/`SSPL`).
- **Chống Lạm dụng & Ứng cứu:** Cổng đăng ký/gọi AI có `Rate-limit` / bot check; có biến `Kill Switch` tắt nóng tính năng/AI và tối thiểu `1` kênh `Error Alerting` chủ động.
