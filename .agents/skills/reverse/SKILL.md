---
name: reverse
description: Giải phẫu repo theo Bảng 3 Màu (Xanh/Đỏ/Vàng), cắt phần thừa & dựng lại phần lõi.
---

# Chế Độ 7: Reverse – Prune – Rebuild (`/reverse`)

1. **Giải Phẫu Toàn Repo (`run_workflow` / `research` & `impact --mode discover`):** Repo `7–19 files` dùng `research`; với repo lớn `>= 20 files` hoặc `>= 3` module độc lập, tự gọi `run_workflow` (đọc `run-workflow` skill trước, ép gọi `finish` & không đặt `WaitMsBeforeAsync > 0`; fallback `research` nếu thiếu Python `>= 3.8`).
   - Kết hợp chạy `node .agents/scripts/ai-native-cli.mjs impact --mode discover` tận dụng `archDraft` (sơ đồ nháp từ cụm thư mục + cạnh import thật), `archDrift` (`unmappedFiles`, `undocumentedEdges`), `coChangePairs`, `literalSeams` và `nodeTestCoverage`/`untestedNodes`, xuất **Bảng Phân Loại 3 Màu**:
   - `🟢 Xanh (Giữ lại cốt lõi)`: Logic tạo giá trị chính.
   - `🔴 Đỏ (Cắt bỏ vĩnh viễn)`: Deadcode, thủ tục thừa, phụ thuộc phình to.
   - `🟡 Vàng (Viết lại / Hợp nhất)`: Code lặp/rối cần chuẩn hóa gọn.
2. **Duyệt 1 Cổng (`1-Gate Plan`):** Lập `implementation_plan.md` gọn (`<= 120 dòng`) kèm bản phác thảo kiến trúc mới, dừng đúng **1 lần** chờ Người dùng xác nhận (`Proceed` hoặc trả lời tự nhiên).
3. **Thực Thi, Bọc Xương Sống Brownfield & Nghiệm Thu Trọn Bộ Docs (`gồm cả /audit-docs`):**
   - Trước khi cắt bỏ `Đỏ` hoặc viết lại `Vàng`, lập **Nhịp 1 — Brownfield Characterization Tests** phân tầng rủi ro dựa trên `impact --mode discover` kèm tóm tắt tiếng Việt đời thường để Người dùng xác nhận đúng hành vi hiện tại trước khi khóa test:
     - *(Miễn cho `Topology A` thuần quy trình; `internal`: `3–5` Smoke/Golden-Path tests qua `Public Seam` + hợp đồng đa bề mặt; `public`/`commercial` hoặc có `BR-xx`/Auth/Billing/DB: `3–5` luồng lõi + `100%` `BR-xx` + E2E theo vai trò).*
   - Dựng lại phần lõi sạch trên cấu trúc mới: cập nhật `.brain/docs/system-architecture.md` kèm `## Hợp Đồng Dùng Chung` gắn mã test vừa tạo, trích xuất ngược `.brain/docs/feature-map.md` cho giao diện hiện hữu và `invariants` vào `.brain/project-profile.json`.
   - **Chạy nối tiếp phần hồ sơ còn thiếu/có `UPGRADE_HINT` theo `../audit-docs/SKILL.md` Pha 2** (`product-vision.md`, `blueprints/F-xx.md`, `design-system.md` nếu có UI — hỏi tối đa `1` lượt `Ask-Once` nếu thiếu dữ kiện kinh doanh).
   - Chạy test + `node .agents/scripts/ai-native-cli.mjs gate` + `doctor` + `audit` + `critic-agent` 1-Pass (`< 30s`), không sửa tay `.brain/active-context.md`.
   - Nếu dự án có `mod-software` và `verifyCommands` thiếu `lint`, bổ sung preset phù hợp theo `../design/references/01-system-topology.md` Mục 5.
