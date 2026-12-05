# Lăng Kính Kiểm Toán 03: Ma Trận Mâu Thuẫn Tài Liệu & Giới Hạn Cứng

> Kiểm tra xung đột nội tại (`Intra-Doc`), chéo tài liệu (`Cross-Doc`) và giữa Tài liệu $\leftrightarrow$ Mã nguồn (`Doc <-> Code`). Bỏ qua vùng `Lịch sử/Changelog/Archive/references/`.

## 1. Thang Thẩm Quyền SSoT (`Authority Precedence` — Xác Định Bên Chuẩn)
1. **Tầng 1 (`Runtime Truth`):** Mã nguồn chạy thật, DB Migration, CLI Parser, Test *(thắng tài liệu mô tả hiện trạng — **trừ khi** code làm trái Tầng 2 thì kết luận là `CODE_BUG`)*.
2. **Tầng 2 (`Policy & Scope SSoT`):** `product-vision.md` (`No-Gos`, `MLP`, `M1..Mn`, `KA-xx`) | `core-kernel.md` > `rules/*.md` > `skills/*/SKILL.md` | `project-profile.json`.
3. **Tầng 3 (`Design SSoT`):** `system-architecture.md`, `feature-map.md`, `design-system.md`, `business-gtm-canvas.md`.
4. **Tầng 4 (`Derived Surfaces`):** `AGENTS.md`, `README.md`, `gtm-strategy.md`, `INDEX.md` *(khi lệch luôn sửa Tầng 4 theo Tầng 1–3)*.

## 2. Tám Cặp Đối Chiếu Bắt Buộc & Khuôn Đầu Ra
1. `product-vision.md` (`No-Gos`, `MLP`, `M1..Mn`) $\leftrightarrow$ `system-architecture.md`, `feature-map.md`, `INDEX.md` (Waitlist).
2. `system-architecture.md` (Nodes, Data/API/`AI Node Contract`, `## 5. Hợp Đồng Dùng Chung`, `PII Map`) $\leftrightarrow$ Code thật (`Entry Files`, Schema, CLI, Parsers, AI Calls) & `deploy-runbook.md` / `readiness.json`.
3. `feature-map.md` (Routes, `data-testid`, UX Flow, `F-03.5..F-10.8`) $\leftrightarrow$ `design-system.md` / `*-design.md` $\leftrightarrow$ `blueprints/F-xx.md` $\leftrightarrow$ Code UI *(truy vết chuỗi giá trị `DO -> JS -> F-xx.y -> BR-xx -> Test` & `BLUEPRINT_CODE_DRIFT` thực hiện tại Lăng kính `04`)*.
4. *(Nếu `commercial`)* `business-gtm-canvas.md` (`REV-xx`, Billing, COGS) $\leftrightarrow$ `gtm-strategy.md` $\leftrightarrow$ DB Schema $\leftrightarrow$ `deploy-runbook.md` *(bắt Vaporware hứa tính năng chưa ship & rò COGS/SQL)*.
5. `core-kernel.md` & `rules/*.md` $\leftrightarrow$ `skills/*/SKILL.md` & `references/*.md` $\leftrightarrow$ Hooks/Scripts *(ngưỡng `Tier 1`, `isHighRisk`, `FW_SSOT`, quy tắc cũ)*.
6. `project-profile.json` $\leftrightarrow$ `AGENTS.md`, `README.md`, `.env.example`, `.brain/telemetry/*` *(config drift `AUDIT_CONFIG_DRIFT`, tracked draft plan `TRACKED_DRAFT_PLAN`, `State <-> Surface` parity với `audit-state`/`live-state`/`readiness.json`, cùng 4 biên đồ thị vô hình: `Feature -> Entry/Contract`, `Contract -> Blueprint`, `BR -> Test`, `Config -> Repo`)*.
7. **Intra-Doc Pass:** Với mọi tài liệu `> 50` dòng, đối chiếu phần mở đầu/tóm tắt với bảng/chi tiết/chốt cuối bài.
8. **CoT Leakage tại `HEAD` & `One Home Per Fact`:** Kiểm mô tả hiện trạng xem người đọc tại `HEAD` (không có transcript hay PR cũ) có tự xác minh được mọi tham chiếu không; cắt bỏ kể lể lịch sử phiên/mã nháp chết xen trong mô tả hiện tại và gom quy tắc/ngưỡng lặp chéo về đúng `1` SSoT.
   - *(Miễn trừ vùng `Lịch sử/Nhật ký/Archive/INDEX.md` và neo kiểm chứng thật như mã test `Txx/Cxx`, đường dẫn file, lý do đánh đổi kiến trúc.)*

**Định dạng bắt buộc cho mỗi mâu thuẫn:** `File A#Lx <-> File B#Ly | Authority: <SSoT> | Loại: DOC_STALE / CODE_BUG / SPEC_CONFLICT | Mức: P0/P1 | Đích sửa: <file>`

## 3. Giới Hạn Cứng (`Hard Limits` — Bắt Buộc Ghi `UNVERIFIED / REQUIRES_EXTERNAL_TOOL`)
Chỉ in các mục liên quan tới `Surface`/`modules` thực tế của dự án (tuyệt đối không gán `PASS`):
- **Live Pentest / DAST & Cloud IAM:** Cấu hình TLS/WAF/IAM, khai thác chuỗi đa bước $\rightarrow$ cần OWASP ZAP / Nuclei / CSPM.
- **Load, Stress & Chaos Test:** Deadlock tải cao, cạn DB pool, memory leak dài hạn $\rightarrow$ cần k6 / Locust + staging profiling.
- **Runtime Prod Telemetry & Concurrency Hình thức:** Query plan trên dữ liệu thật, APM/SIEM, chứng minh race toàn không gian $\rightarrow$ cần OpenTelemetry / Sentry / fuzzing.
- **Thiết bị Vật lý / Pháp lý / AI Production:** *(Khi có UI/AI)* Screen reader thật, device farm iOS/Android, tuân thủ SOC2/GDPR, online LLM eval trên traffic thật.
