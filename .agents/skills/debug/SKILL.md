---
name: debug
description: Chẩn đoán Root Cause thực nghiệm trước khi sửa lỗi.
---

# Chế Độ 5: Chẩn Đoán & Sửa Lỗi Theo Bằng Chứng (`/debug`)

> **Bất biến:** Cấm đoán mò. Phải tái hiện lỗi, cô lập **`firstError`** (lỗi gốc đầu tiên trước nhiễu dây chuyền) và báo cáo User theo mẫu **Nguyên nhân & Bằng chứng / Điểm chưa kiểm / Bước tiếp theo**.
> Mặc định giải thích khâu xử lý bị sai theo vai trò; chỉ nêu tên tệp/dòng/lệnh khi User hỏi sâu *"sai ở đâu"* hoặc cần đối chiếu.

1. **Tái Hiện & Khoanh Vùng Root Cause:**
   - Chạy lệnh tái hiện lỗi; nếu là lỗi giao diện Web/DOM/Network, gọi `browser` subagent (`Model: "flash"`, `1440x900` & `390x844`, cấm `page.evaluate`/JS eval trong sandbox) hoặc Playwright/HTTP test để bắt `console.error`/`pageerror`.
   - Đối chiếu `.brain/docs/system-architecture.md`, `.brain/docs/feature-map.md`, `invariants` trong `.brain/project-profile.json` và chạy `node .agents/scripts/ai-native-cli.mjs impact --mode pre --files <tệp_nghi_lỗi>` để soi `matchedContracts`, `omissionCandidates`, `TEST_SHIELD_GAP:UNTESTED_SEAM` và `anchors`.
   - Nếu gặp `RECOVERY_HINT:THRASHING`, dừng thử-sai ngay, đối chiếu `git diff` + `firstError` và hỏi User 1 câu đời thường (`/debug` truy gốc / tách `draft/*` / `/rollback`).
   - Với Workflow, kiểm đúng tầng (Context, Routing, Prompt, Script Gate hoặc Schema). Trên hệ đa tầng (API/Service/DB hoặc Hook/CLI/UI), chạy **Boundary Probe** đo dữ liệu vào/ra/env tại từng ranh giới trước khi đoán lỗi, và áp **Defense-in-Depth** khi lỗi do dữ liệu bẩn truyền sâu.
2. **Sửa Tận Gốc & Chốt Chặn Tái Phát (`Regression Guard`):**
   - **Sửa `<= 4 files` hiện có/tạo mới** (không chạm DB Migration/Auth/Billing/Core Rules) $\rightarrow$ Sửa thẳng theo `Tier 1` và viết ngay test hồi quy (`< 2s`) xác minh hết lỗi.
     - Trong `Micro-Loop` ưu tiên chạy test mục tiêu/hồi quy liên quan, chỉ chốt `1` lần full verify cuối cùng.
     - Viết test hồi quy tái hiện lỗi trước khi xác nhận sửa xong (`Red -> Green`) qua ranh giới công khai (`Public Seam`); mục `Evidence` cuối phiên bắt buộc nêu rõ tên/ID bài test hồi quy mới và kết quả `Red -> Green` (cấm báo xong chỉ vì test cũ không đỏ, cấm test giả mạo).
     - Nếu lỗi nằm ở **hàm thuần, parser/regex, tính toán/tiền tệ, serialize hoặc chuyển trạng thái** (miễn typo/cú pháp/UI/I/O), nâng test `Red -> Green` lên **Property/Fuzz Test có seed cố định (`>= 100` đầu vào, `< 2s`, `0` phụ thuộc bắt buộc)** phải đỏ được với lỗi gốc trước khi vá.
     - Riêng máy trạng thái `>= 3` pha phải liệt kê bất biến ngầm và chạy kiểm chuỗi chuyển trạng thái giới hạn có seed.
     - Với repo Brownfield vốn có test đỏ sẵn, ghi nhận mốc `Pre-Existing Green Baseline` trước khi sửa để bắt mọi test xanh mới chuyển đỏ là hồi quy tuyệt đối (giữ `Tier 1 = 0s` trên repo sạch).
     - Ưu tiên chốt lỗi lặp ở tầng `T1–T3` (`Downgrade Ladder`, trong đó lỗi lệch đa bề mặt ưu tiên gom SSoT `T1` hoặc thêm Parity Test `T2`) trước khi thêm nhắc văn bản; khi sửa lệch hợp đồng dùng chung, bổ sung test `Red -> Green` phủ cả tệp liên đới trong `omissionCandidates`/`matchedContracts`.
     - Khi chạm `F-xx.y` có `JS-xx` (trừ sửa hạ tầng hoặc chưa có Mục 3 `feature-map.md`), xác minh bản vá giữ nguyên `Observable Result` (chống sửa né bằng tắt assert/rẽ nhánh giả).
     - Nếu là lỗi hiệu năng (`Perf`), áp dụng `Profile -> Keep-or-Revert` và bắt buộc đo, báo cáo số đo **`Before -> After`** trên cùng workload thật.
     - Khi viết test hồi quy bất đồng bộ, dùng **Condition-Based Waiting** (chờ điều kiện/trạng thái thật) thay vì `sleep`/`setTimeout` cứng.
   - **Phạm vi `>= 5 files` hoặc chạm vùng rủi ro cao** $\rightarrow$ Lập `implementation_plan.md` gọn (`/spec-plan`) chờ xác nhận tự nhiên.
   - Nếu là lỗi thuật toán/concurrency khó chưa dứt điểm sau `Micro-Loop 3`, gợi ý 1 dòng `/boost` để chạy luồng suy luận đa tác nhân kiểm chứng lặp.
   - Ở mục `Next Steps` cuối phiên, nếu kiểm thấy tồn tại `.brain/docs/deploy-runbook.md` (chỉ kiểm nhẹ ở bước báo cuối, giữ `Tier 1 = 0s`), tách rõ `2` lựa chọn: **(1)** gom thêm sửa lỗi ở vòng Dev, hoặc **(2)** phát hành bản vá (AI tự nâng version manifest ứng dụng $\rightarrow$ lưu mốc mới `/checkpoint` trên nhánh chính $\rightarrow$ `/deploy`).
     - Cấm gợi ý build đè cùng số phiên bản `Public` đã phát hành.
   - Nếu lỗi bắt nguồn từ lỗ hổng/mâu thuẫn của Khung (hoặc sự cố chéo bề mặt lọt qua `impact-engine`, hoặc User yêu cầu báo về khung), AI tự chạy ngầm `node .agents/scripts/ai-native-cli.mjs feedback --tier FIX --store hooks-store --title "..." --evidence "..." [--origin user|ai]` (không sửa tay `.brain/active-context.md`).
