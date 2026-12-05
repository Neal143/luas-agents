# Mô-Đun 02: Kiến Trúc Dữ Liệu & Schema Migration

Chỉ áp dụng cho Database Schema (`migrations/`, `*.sql`, `schema.prisma`), Persistent Store hoặc API/AI Contract (không bắt buộc lập bảng dài cho State/DTO nội bộ nhỏ của Frontend):
1. **Chốt Móng Dữ Liệu Tầng 1 (`Storage Mix`, `Single Schema` & `Lifecycle`):**
   - **Chọn Kho Lưu Trữ (`Storage Mix`):** Tách rõ dữ liệu cấu trúc (`File/SQLite` cho cá nhân/cục bộ vs. `Postgres` cho đa người dùng/web), tệp nặng (`Object Storage` như R2/S3 thay vì nhét vào DB), và ngữ nghĩa AI (`Vector DB` khi có RAG).
   - **Single Schema Validation:** Dùng `1` nguồn định nghĩa kiểu dữ liệu duy nhất (Zod/Prisma/Drizzle/Pydantic) kiểm chặt xuyên suốt Giao diện $\rightarrow$ API $\rightarrow$ DB chống dữ liệu rác.
   - **Vòng Đời Dữ Liệu & Sao Lưu (`Lifecycle & Backup`):** Chốt rõ `Soft Delete vs. Hard Delete` (tránh xóa nhầm & đáp ứng xóa tài khoản), lưu mốc thời gian chuẩn `UTC`, tách/che dữ liệu cá nhân (`PII`), và quy ước sao lưu/khôi phục tối thiểu (snapshot/backup định kỳ).
2. **5 Yếu Tố Dữ Liệu Thực Tế:** **Single Source of Truth** (không lưu trùng), **Khóa chính / Idempotency** (tránh ghi đúp khi retry), **Giới hạn tăng trưởng** (cuốn chiếu/phân trang cho log), **Index truy vấn** đúng luồng đọc, và **Tương thích ngược (`Migration / Default`)**.
3. **Đối Xứng JTBD & Hợp Đồng Thương Mại (khi có `product-vision.md`):** Tách đường dữ liệu thực thi tốc độ cao của `Job Performer` khỏi bảng quản trị/audit của `Buyer`; đủ **trường bằng chứng quyết định (`Decision Evidence Fields`)**.
   - Nếu `commercial`, thiết kế sẵn `workspace_id` (khi có đội nhóm) cùng `subscriptions`, `credit_ledger`, `usage_events` + `Soft-Cap 80% / Hard-Cap 100%`.
4. **Hợp Đồng API/Lỗi & Vòng Đời Thực Thể (`API/Error & State Contract`):**
   - `1` Error Envelope thống nhất: `{ code, message, fieldErrors?, retryable, actionHint? }` và bảng ứng xử `401` (hết phiên) / `403` (thiếu quyền) / `409` (xung đột) / `422` (dữ liệu) / `429` (hạn mức) / `5xx` (retry).
   - Mô hình thực thi: `Sync (< 2s)` | `Streaming (2–10s, hỗ trợ Cancel & giữ phần đã sinh)` | `Async (> 10s, trả jobId + Idempotency-Key)` + `Partial Failure` (không mất dữ liệu đang nhập).
   - **Entity State Transitions:** Thực thể có `>= 3` trạng thái hoặc bước phê duyệt/không đảo ngược ghi `1` dòng vòng đời hợp lệ (`DRAFT -> PROCESSING -> APPROVED | FAILED`).
5. **Nhánh Bật Có Điều Kiện (`Default-First` — AI tự đề xuất từ `product-vision.md`, User chỉ chỉnh ngoại lệ; bỏ qua nếu không áp dụng):**
   - *Mini RBAC & Tenant Isolation* (khi `>= 2` vai trò hoặc `workspace_id`): bảng `<= 5` vai trò × quyền chính + lọc `workspace_id` tại tầng truy vấn/Vector DB.
   - *Event Instrumentation & Góp ý Định tính (`Chặng 3A` — chỉ bật cho `public / commercial`, bỏ qua cho `internal` cục bộ):*
     - **Default-First công cụ đo:** Ưu tiên công cụ không cookie (`Plausible` hoặc bảng `app_events` trong DB sẵn có — chưa cần Consent banner ở `0 -> 1`) hoặc `PostHog Free Tier`; cấm tự xây hệ thống analytics riêng.
     - **Khuôn `4` loại trong `5–8` sự kiện (`Tracking Plan` — trình bày tiếng Việt cho người dùng duyệt):** `1 Entry` (lượt vào), `1–2 Activation` (hoàn thành việc lõi lần đầu), `1 Retention` (`D7/W2`), `1 Error/Drop-off` (+ `Revenue` nếu thương mại); đặt tên `Object + Action` và gắn mã neo `F-xx` / `DO-xx` / `KA-xx`.
     - **AI tự cài ngầm phần kỹ thuật:** Gắn `env` (`prod/dev`), lọc traffic nội bộ (`owner/dev/bot`) + nối cờ `is_sample`; bắn **Server-side** kèm `event_id` chống đếm trùng cho `2–3` hành động vốn đã đi qua API/DB (đăng ký, thanh toán, hoàn thành việc lõi); chuẩn `UTC ISO-8601` và `TTL 90d` dọn bản ghi thô nếu dùng bảng DB nội bộ.
     - **Quyền riêng tư & Góp ý (`0% PII` + `DO-26`):** Cấm gửi email, SĐT, tên thật, nội dung riêng tư vào sự kiện; chốt `1` kênh thu góp ý `2` câu gọn (form trong app/Tally hoặc gom góp ý chat). Ghi gọn vào `system-architecture.md` hoặc **dạng gạch đầu dòng cuối `feature-map.md`** (**cấm dùng bảng `>= 6` cột** để không vấp `verifyFeatureMap`).
   - *Sample/Template Isolation (`is_sample`)* (khi `Onboard 2x2` chọn `Q2/Q4`): tách khỏi quota và báo cáo thật.
   - *Offline Policy* (khi Surface là Mobile/PWA/Local-first): chính sách cache/hàng đợi/đồng bộ lại.
   - *AI Node Contract* (chỉ bật khi `.brain/project-profile.json` có `mod-ai-node`; `0` tạo tệp tham chiếu mới):
     - Kế thừa `Hợp đồng AI` (`L0/L1/L2`, `Trust UX`, `Golden Evals`) từ `product-vision.md` (`02-ai-product-lens.md`) và kỷ luật `in-app-ai-node.md`; tách bước tất định `L0` + bộ định tuyến cứng khỏi LLM trước khi viết prompt.
     - Dùng `Default-First` tiếng Việt đời thường chốt mỗi điểm AI trên `1` dòng vào phụ lục `system-architecture.md` (`Node | L0 vs LLM & Schema I/O | Model/Fallback | Cost/Depth Cap | User-Scoped Auth & PII | Eval Fixture & Trajectory`).
6. **Cập Nhật SSoT Gọn:** Ghi tóm tắt `Storage Mix`, `Single Schema`, `Lifecycle/Backup` và phụ lục Contract (**tổng phụ lục Contract `<= 30 dòng`**, cộng tối đa `1` dòng/AI Node nếu có `mod-ai-node`, cấm liệt kê từng endpoint CRUD) vào `.brain/docs/system-architecture.md` và đính kèm đường dẫn file Migration trong `/spec-plan`.
