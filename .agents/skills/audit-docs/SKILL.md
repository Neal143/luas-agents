---
name: audit-docs
description: Kiểm toán thiếu/mâu thuẫn và bổ sung/nâng cấp hồ sơ .brain/docs theo chuẩn khung mới.
---

# Mini-Skill Kiểm Toán & Bổ Sung Tài Liệu (`/audit-docs`)

> **Ranh giới an toàn:** Pha 1 tuyệt đối `Read-Only`; không bao giờ sửa mã nguồn Phân vùng 1 hoặc `.brain/active-context.md`, và **không tách nhánh `draft/*`** cho tác vụ thuần `.brain/docs/*` (`DOCS_ONLY_NO_P1`).
> Với `.brain/docs/*.md` đã tồn tại **bắt buộc dùng `edit_file`** (cấm `write_file Overwrite=true`), chỉ dùng `write_file` khi tạo tệp mới.

## 3 Cửa Vào Thông Minh
1. **Gõ trơn `/audit-docs` (kiểm tra trước):** Chạy `node .agents/scripts/ai-native-cli.mjs doctor` và `node .agents/scripts/ai-native-cli.mjs audit` (quét tĩnh không `--exec`, `< 100ms`, lấy đủ `docAudit` + `checkDocConsistency`).
   - Đối chiếu `.agents/skills/audit/references/03-doc-contradiction-matrix.md` $\rightarrow$ xuất bảng `gaps` (thiếu/rỗng), `advisory` (`UPGRADE_HINT` mục mới) và mâu thuẫn chéo $\rightarrow$ **dừng**, hỏi người dùng xác nhận chuyển sang Pha 2.
2. **Đi tiếp từ báo cáo `/audit` trong cùng phiên:** Đã có `docAudit`/phát hiện trong ngữ cảnh $\rightarrow$ **bỏ qua Pha 1**, nhảy thẳng vào Pha 2.
3. **Yêu cầu bổ sung/nâng cấp ngay (hoặc đồng ý sau banner nâng khung / `NEEDS_UPGRADE` / nút Cockpit):** Chạy nhanh `doctor` (`< 30ms`) lấy `docAudit` rồi vào thẳng Pha 2.

## Pha 2: Bổ Sung & Nâng Cấp Trọn Gói Trong 1 Lượt
1. **Nhóm sản phẩm / kinh doanh (ưu tiên nguồn SSoT trước):** Khi thiếu dữ kiện không có trong code cho `product-vision.md` (`JTBD Canvas 2.0`, bảng `I_step × F_outcome` kèm `DO-xx` / `CJ-xx`), `business-gtm-canvas.md` (BMC, Chi phí `L1..L4`, `REV-xx`, `Simulator Baseline`) hoặc `gtm-strategy.md`, gọi `ask_question` tối đa `1` lượt (đánh dấu `DRAFT` phần kinh doanh).
2. **Nhóm kỹ thuật & truy vết (suy từ mã nguồn + đồng bộ mã `DO-xx`/`CJ-xx`):** Gọi `research` chỉ khi codebase `> 6` tệp nguồn (`<= 6` tệp đọc trực tiếp) và chạy `node .agents/scripts/ai-native-cli.mjs impact --mode discover` để cập nhật:
   - `AGENTS.md`, `design-system.md` (nếu có UI thật) và `verifyCommands`.
   - `.brain/docs/system-architecture.md`: dựng/soát mục `## Hợp Đồng Dùng Chung` từ `draftContractRows` & ghi nhận `untestedNodes` gợi ý chạy `/reverse` hoặc `/build` (tuyệt đối không sửa test Phân vùng 1); kèm mục `Nền Tảng Kỹ Thuật & Quyết Định Khó Đảo Ngược` (Stack/Buy vs. Build, Storage Mix, Backup, Scale Triggers) khi `mod-software` có `UPGRADE_HINT`.
   - `.brain/docs/feature-map.md`: gắn `[F-xx · Step X · DO-xx|CJ-xx]` vào `Job Stories`, sơ đồ `UX Flow`, và Mục 3 `6` cột có cột `Mục đích` (`JS-xx`/`CJ-xx`/`GUARD`/`ENABLER`).
   - `.brain/docs/blueprints/F-xx.md` (khuyến nghị mềm `UPGRADE_HINT`, không chặn `gate`): đọc mã nguồn thực tế theo `05-feature-blueprints.md`, ưu tiên nhóm lõi / có rẽ nhánh, dữ liệu hoặc `GUARD` trước; với dự án lớn `> 12` tính năng con có thể chia lô theo nhóm tính năng thay vì vẽ sơ sài cho đủ số lượng.
3. **Tham chiếu chuẩn & kiểm chứng cuối:** Dùng trực tiếp mẫu trong `.agents/skills/{brainstorm,design,gtm}/references/` (`0%` chép lặp; giữ chuẩn `Anti-Vaporware` cho `gtm-strategy.md` kể cả khi thiếu `gtm/SKILL.md`).
   - Ghi tuần tự theo thứ tự phụ thuộc (`product-vision.md -> feature-map.md -> business-gtm-canvas.md -> gtm-strategy.md`) rồi chạy `gate`, `doctor`, `audit --write-state` và `telemetry --force` (trên Brownfield, `gate` tự cập nhật `.brain/telemetry/readiness.json`).
   - **Báo cáo minh bạch độ phủ bản vẽ logic (Hướng A):** Luôn đối chiếu số liệu thực từ `audit`/`doctor` để báo rõ `X/Y` tính năng con thuộc `A/B` nhóm đã có bản vẽ.
     - Nếu còn thiếu, liệt kê cụ thể các nhóm thiếu và hỏi gọn `1` câu để Người dùng chọn **"Sinh tiếp lô tiếp theo"** hoặc **"Giữ mức hiện tại"** (cấm báo chuẩn hóa `100%` khi độ phủ bản vẽ mới đạt một phần).
   - **Đề xuất bọc test cho dự án phần mềm (`mod-software` / `Topology B`; tự miễn cho `Topology A` thuần quy trình):** Nếu `impact --mode discover` phát hiện `untestedNodes` hoặc `readiness.json` báo thiếu test/lệnh kiểm thử, **bắt buộc chủ động hỏi ngay ở cuối báo cáo 1 câu 1-chạm** bằng tiếng Việt đời thường theo tầng rủi ro:
     - *`internal`:* `3–5` test xương sống + hợp đồng dùng chung; *`public`/`commercial` hoặc có `BR-xx`/Auth/Billing/DB:* `3–5` luồng lõi + `100%` `BR-xx` + E2E theo vai trò.
     - Người dùng chỉ cần trả lời **'Đồng ý'** là Agent tự dựng bộ test qua `Public Seam`, tóm tắt hành vi để xác nhận trước khi khóa và chạy `gate` mở trạng thái `READY` (hoặc **'Bỏ qua'**). Giữ Pha 2 chỉ sửa `.brain/docs/*`, chỉ tạo test Phân vùng 1 sau khi Người dùng đồng ý.
