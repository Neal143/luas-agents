---
name: spec-plan
description: Lập kế hoạch 1-Gate gọn <= 120 dòng (không chép code/markdown hai lần).
---

# Chế Độ 3: Kế Hoạch 1 Cổng (`/spec-plan`)

1. **Miễn Trừ `Tier 1 <= 4F`:** Sửa/tạo `<= 4` file ngoài Vùng Rủi Ro Cao (`core-kernel.md`) $\rightarrow$ làm thẳng. Nếu đang ở Planning Mode cho `Tier 1`: **cấm ghi `implementation_plan.md`**, chỉ đọc gộp `1–4` tệp đích và gọi `exit_plan_mode` gọn `<= 15` dòng (Tier, danh sách tệp, lệnh verify).
   - *Bản nháp tách riêng (`PA3`):* Với dự án `commercial`/đã phát hành (`deploy-runbook.md`), hoặc `internal` làm `Tier 2/3` chạm Phân vùng 1 / `untestedTargetSeam` (kiểm `git-check --draft-suggest`, bỏ qua khi `DOCS_ONLY_NO_P1` hoặc `PARALLEL_LOCKS_ACTIVE`), gộp tạo `draft/<slug>` thành Task 0 ngay trong Plan (`../checkpoint/references/git-vibecoder-guide.md`).
2. **Khảo Sát & Hỏi Gọn `Ask-Once` (`< 30ms`):**
   - `Tier 3` phức tạp đang thi công có thể gọi `enter_plan_mode`; chạy `node .agents/scripts/ai-native-cli.mjs context` và `node .agents/scripts/ai-native-cli.mjs impact --mode pre --label "<Tiêu đề>" --files <tệp>` (dùng `research` nếu `> 6` files).
   - Đối chiếu `omissionCandidates`, `matchedContracts`, `affectedFeatures`, `affectedRules`, `affectedBlueprints`, `verticalDrifts` & `anchors` (`read_file(StartLine, EndLine)` quanh `line`), đọc `.brain/docs/blueprints/F-xx.md`.
   - Nếu `impact --mode pre` báo `affectedRules` hoặc `affectedBlueprints` (hay sửa `project-profile.json`/`feature-map.md`), gộp task kiểm test neo `brTestAnchors` và cập nhật `blueprints/F-xx.md` khi đổi luồng.
   - Gom khuyết yêu cầu hoặc trục `design-system.md` vào tối đa `1` lượt `ask_question`. Nếu `Tier 2/3` đổi UI/tương tác Mức `1/2` hay chuẩn hóa `>= 2` khối anh em chưa có preview từ `/design`, dựng `1` mini-preview (`generative_ui`, hoặc `ASCII + 1 Bảng 4 cột <= 6 dòng` khi Plan Mode khóa ghi, hay đề xuất **Living Prototype** ở Task 0) ngay lượt `Ask-Once`.
3. **Trình Bày Kế Hoạch Gọn (`<= 120 dòng`, `0% Write-Code-Twice`):**
   - **Nhánh Artifact (`/plan` chuẩn):** Ghi `implementation_plan.md` với `ArtifactMetadata` (`UserFacing: true, RequestFeedback: true`). **Nhánh Orchestrator Plan Mode (`write_file` khóa):** In trực tiếp trong chat bắt đầu bằng `# Kế Hoạch 1-Gate: <Tiêu đề>` và dừng chờ (**chưa** gọi `exit_plan_mode`).
   - **Định dạng chung:** Bỏ Header hành chính, không khen sáo rỗng, cấm `{{...}}`/`TBD` ngoài khối code; mở đầu ngay dưới tiêu đề bằng `## Tóm Tắt Theo Chức Năng, Vai Trò & Rủi Ro` (`3–5` ý theo vai trò, hành vi đổi, rủi ro — 0 lặp Task hay tên tệp).
   - **(1) Mục tiêu, Phạm vi & `No-Gos`:** Đặt đầu mục **3 dòng tóm tắt**: Khối chức năng (`Node` + `F-xx`), khối liên đới & lá chắn test (`relatedTests`/`zeroTestNodes`), và `blindSpots` từ `impact --mode pre`; đối chiếu `Bất biến Nghiệp vụ (BR-xx)`, **Bán kính ảnh hưởng sản phẩm**, mức hoàn tác **Cửa 2 chiều** / **Cửa 1 chiều** & `matchedContracts`.
   - **(2) Mermaid Delta & Hợp đồng:** Kèm DB Migration/UI/Error-State-RBAC/`AI Node Contract`. Nếu có CRUD/đa khối/đa thiết bị, tái dùng `1` bảng chốt `<= 6` dòng nêu cơ chế/nhãn, bề mặt, biên (`0/1/<sức chứa/đổi chế độ`) và phần cắt/gộp (`Subtract-Before-Add`, không vẽ lại ASCII).
   - **(3) Danh sách Atomic Tasks (`5–10` dòng/task, cấm dán code `Trước/Sau`):** Nêu đường dẫn + Token/I/O; fan-out `>= 3` module/`swarm` buộc Task 1 xong `1 Golden Vertical Slice` PASS; `untestedTargetSeam: true` với `omissionCandidates` đặt Task 1 chụp Characterization Test `Public Seam` xanh trước khi sửa logic & xử lý `undeclaredContracts`.
   - **Làn song song (`Tier 3` / `>= 12 files` + `>= 2` mảng độc lập):** Gom task theo từng **Lane không giao tệp** kèm `OWNS`, `MUST NOT TOUCH`, `DONE MEANS` là lệnh kiểm chứng thực thi được. Chỉ sửa `system-architecture.md` khi đổi Node/Path/DB Schema thật.
   - **(4) `Done Check & Proof`:** Kèm lệnh kiểm chứng thật, kịch bản biên thực tế cho mỗi nhánh bố cục/hành vi khác biệt + **Kênh Review cho User** (nếu có Task 0 `draft/*`) + **`Re-plan if:`**.
   - *Fallback ngoài Antigravity:* Lưu nháp tại `.brain/plans/00-active-plan.md` để tự chạy `node .agents/scripts/ai-native-cli.mjs gate --plan .brain/plans/00-active-plan.md`.
4. **Chờ Duyệt Tự Nhiên (`No-Go 3`):** Trình bày kế hoạch và **dừng chờ Người dùng bấm `Proceed` hoặc xác nhận tự nhiên (`"Đồng ý"`, `"thực thi"`, `"ok làm đi"`...) rồi mới gọi `exit_plan_mode`** — không ép gõ từ khóa cứng.
