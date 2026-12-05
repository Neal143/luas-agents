# Lăng Kính Kiểm Toán 02: Giao Diện Đa Bề Mặt & In-App AI / RAG

> Chỉ đọc mục khớp với bề mặt (`Surface`) và `mod-ai-node` của dự án.

## A. Giao Diện Web/PWA & Đa Bề Mặt (`UI / UX / A11y`)
1. **DOM XSS & Thoát Chuỗi Inline Handler:** Rà mọi điểm `innerHTML`, `dangerouslySetInnerHTML`, `v-html`, `{@html}`, `javascript:` URL; dữ liệu nhúng vào sự kiện `on*="..."` phải qua bộ thoát JS-string + HTML attribute (`escJsAttr`), không dùng `escHtml` đơn thuần.
2. **Độ Sạch Hiển Thị (`1440x900` & `390x844`), `State <-> Surface` & 4 Trạng Thái:** Kiểm cả khung mở đầu lẫn **phần cuộn below-the-fold**, *single-line desktop nav* và tách nền sạch cho fixed header khi cuộn; đối chiếu khớp Telemetry/State (`live-state.json`, `audit-state.json`, `readiness.json` `F-06.6`) với bề mặt (`F-10.8`).
   - Bấm mở toàn bộ nhánh gập/tab lọc/ngăn chi tiết kiểm `0` mảnh `` ` ``/`**`/`undefined`/`NaN`, `0` lộ `data-testid`/mã lỗi thô (`it.code`)/tên biến kỹ thuật ra mặt User/PO, `0` tràn chữ viền bảng/horizontal scroll ở mobile, không cụt dấu tiếng Việt ở tiêu đề/nút, đủ `loading`, `empty`, `error`, `success`.
   - Soi **hình học bố cục** (ô nhập giãn lỗi, nút ngắn gãy `2` dòng, đệm lệch/sát viền) ở cả ảnh đầu `scrollTop = 0` và biến thể vừa chạm.
3. **Bộ Gõ Tiếng Việt (IME) & Khả Năng Tiếp Cận (`WCAG AA`):** Ô nhập văn bản (`<input>` text/search, `<textarea>`, `contenteditable`) không render đè khi `isComposing === true`; đủ `<label>`/`aria-label`, `tabindex`/`Enter`/`Escape` trap ở modal/drawer, độ tương phản đạt chuẩn, vùng chạm mobile `>= 44x44px`.
4. **Tính Nhất Quán Design System, Anti-Slop & Trạng Thái Tương Tác:** Nếu dự án có `.brain/docs/design-system.md`, kiểm Semantic Tokens từ file SSoT (không hardcode màu lệch), đối xứng Light/Dark Mode, `focus-visible`, inline validation (`aria-describedby`), khóa double-submit khi mutate, xác nhận hủy/thanh toán và chuẩn thuật ngữ `Product Glossary`.
   - Rà anti-slop: không `transition: all` / `transition-all`, tôn trọng `prefers-reduced-motion`, đúng định dạng mở đầu (không gắn hero `100vh` vào dashboard/tool), không chữ `< 13px` above-the-fold hay eyebrow/badge/card lồng trang trí rỗng (giữ status badge gắn dữ liệu thật & đánh số quy trình thật).
   - Dự án tự duy trì CSS tiện ích tĩnh không dùng compiler Tailwind/JIT (như `*-tw.css`) cần kiểm thử tĩnh đối chiếu class dùng trong mã UI với stylesheet gốc (`P1` nếu vỡ bố cục, `P2` nếu class chết).
   - **Chỉ xếp `P2`** nếu thuần gu thẩm mỹ chưa ghi vào `Domain Anti-Patterns` của `design-system.md` (giữ `P0/P1` cho lỗi hợp đồng/WCAG AA/tràn đè/mất `focus-visible`).
5. **Đa Bề Mặt Ngoài Web (chỉ kiểm khi dự án có):**
   - *Mobile (RN/Flutter/Native):* Safe-area tai thỏ, offline/retry, token lưu Keychain/Keystore (cấm AsyncStorage/SharedPreferences trần), xác thực deep-link.
   - *Desktop (Electron/Tauri):* `contextIsolation: true`, `nodeIntegration: false`, kiểm đầu vào IPC `preload` và CSP chặt.
   - *Extension MV3:* `host_permissions` tối thiểu, `postMessage` kiểm `event.origin`, Service Worker không giữ state quan trọng chỉ trên RAM.
6. **Đo Lường Hành Vi & Góp Ý (Dự án `Public / Commercial` có `Tracking Plan`):** Sự kiện analytics và góp ý định tính giữ **`0% PII`** (không gửi email, SĐT, tên thật, nội dung riêng tư); có tách `prod/dev` + lọc `owner/dev/bot` + `is_sample`; các hành động lõi Server-side có `event_id` chống đếm trùng và chuẩn `UTC`.
7. **Nhất Quán Thao Tác Anh Em, Cắt Nút Trùng & Hậu Quả Biên Sau CRUD (`Action-Surface Parity`):** Soi xuyên khối/màn hình anh em trên máy tính và di động xem cùng `1` hành động (*Thêm / Xóa / Đổi chỗ / Lọc...*) có lệch nhãn/cơ chế hay thiếu định danh kiểm thử không, có `>= 2` nút trùng hoặc nút vô dụng theo thiết bị (`Subtract-Before-Add`) không.
   - Thử thao tác biến đổi sâu (`xóa < số cột`, về `1` mục, chuyển Khách/Read-only) để bắt hổng khoảng trắng cột hoặc lộ nút sửa; lỗi vỡ bố cục/lộ nút Khách xếp `P1`, phân mảnh nhãn/nút thừa xếp `P2` (hoặc `P1` nếu lệch hợp đồng `design-system.md`/`feature-map.md`) và gom `1` đợt sửa qua `/design` hoặc `/refactor`.

## B. In-App AI / LLM / RAG (`mod-ai-node`)
1. **Chống Prompt Injection, `Confused Deputy` & Leo Thang Công Cụ:** Dữ liệu không tin cậy (input người dùng, email, web, RAG) tách biệt khỏi system instructions; tool calling giới hạn least-privilege, bắt buộc HITL với hành động ghi/xóa/thanh toán.
   - Với hệ thống đa người dùng/hành động đại diện user, kiểm `User-Scoped Tool Auth` (tool gọi DB/API theo quyền user đang hỏi, tách bạch luồng M2M).
2. **Tách Bước Tất Định, Chặn Đội Chi Phí & Vòng Lặp Vô Hạn:** Tác vụ tính toán, tra DB, gọi API hay rẽ nhánh điều kiện cứng đã tách sang mã `L0` (không nhồi vào Mega-Prompt/LLM Router).
   - Mọi lệnh LLM/Agent có `max_tokens`, `max_steps`/`max_depth` (khi đệ quy), timeout, rate limit theo user/tenant, `response_schema` chặt kèm tối đa `3` retry + fallback an toàn.
   - Khi mã nguồn thật có vòng lặp AI Agent/Chat đa lượt gọi Tool *(bỏ qua app LLM 1 lượt)*, kiểm thêm giữ `system prompt` + `tool schema` bất biến ăn Prompt Cache, spill output tool quá lớn ra tệp tạm (cô lập `tenantId`/`sessionId`, che PII trước khi ghi đĩa, có TTL dọn rác) và cắt tỉa kết quả tool cũ trước khi tóm tắt.
3. **Cô Lập RAG Multi-Tenant & PII Egress:** Bộ lọc quyền (`tenantId`/`role`) áp dụng **trước hoặc ngay trong truy vấn Vector DB** (cấm retrieve rộng rồi mới lọc ở tầng app); kèm kiểm đồng bộ re-index khi đổi embedding/chunk, che PII trước khi gửi ra nhà cung cấp LLM ngoài.
4. **Kiểm Định Thực Chứng (`Golden Evals`, Quỹ Đạo & `--mock-ai`):** Có ít nhất `3–5` kịch bản Golden Eval hồi quy (gồm nhánh tiêm prompt & fallback lỗi) và chế độ mock/replay chạy nhanh `< 2s`.
   - Khi mã nguồn có vòng lặp Agent đa lượt gọi Tool *(bỏ qua app LLM 1 lượt)*, kiểm thêm `Tool Trajectory` (đúng công cụ, tham số, thứ tự nghiệp vụ — không ghi/trừ tiền trước bước kiểm tra) và đổi ý giữa hội thoại đa lượt.
