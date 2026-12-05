---
name: build
description: Thực thi tốc độ cao (Tier 1 <= 4 files & 1-Gate Plan) kèm Browser QA chịu lỗi.
---

# Chế Độ 4: Thi Công & Nghiệm Thu Thực Chứng (`/build`)

1. **Bước 1 — Phân Luồng & Kiểm Tra Khóa (`< 20ms` qua `plan-approval-gate.mjs`):**
   - **Tier 1 (`<= 4F`, `0s`):** Sửa/tạo tối đa `4` file P1 ngoài Vùng Rủi Ro Cao theo `core-kernel.md` $\rightarrow$ làm thẳng (`0s` Plan, `0` `critic-agent`; miễn sửa `.brain/` cho bugfix nội bộ không đổi cấu trúc/tính năng/env).
   - **Tier 2/3 (`1-Gate Plan` sau khi User xác nhận / bấm `Proceed`):** Tôn trọng khóa `locks.json`. Chỉ cập nhật `system-architecture.md` khi đổi Node/Path/DB Schema thật.
2. **Bước 2 — Thi Công & Hợp Đồng Kỹ Thuật:**
   - **Điều phối mã nguồn:** `<= 6 files` làm thẳng; `Tier 2` (`7–11 files`) nếu tách được `2` nhánh độc lập gọi `self` (`workspace: "share"`, merge trước khi `kill`); tác vụ phụ thuộc tuần tự giữ `Orchestrator` đơn tuyến (cấm ép vào `swarm`).
   - **Tripwire Chế Độ Đặc Thù (`-> references/02-swarm-and-special-modes.md`):** Bắt buộc `read_file` tài liệu này nếu vào `Tier 3` / `>= 12 files` (`swarm`, `@verifier` khác model), task `Perf` (`Keep-or-Revert` — cấm tối ưu chen ngang), hoặc dự án `public / commercial` đã chốt `Tracking Plan` (`0% PII`, `event_id` server-side).
   - **Rađa & Vùng Chưa Phủ Test:** Đối chiếu `omissionCandidates`/`matchedContracts` và `read_file(StartLine, EndLine)` quanh `anchors` trước khi sửa; nếu `untestedTargetSeam: true` hoặc `TEST_SHIELD_GAP:UNTESTED_SEAM`, chụp Characterization Test qua `Public Seam` xác minh xanh trước khi sửa logic.
   - **Chống Vá Mò & Hợp Đồng Thiếu:** Khi gặp `RECOVERY_HINT:THRASHING`, dừng vá mò và hỏi User chuyển `/debug`, `draft/*` hoặc `/rollback`; `undeclaredContracts` gom về SSoT `T1` hoặc khai báo vào `## Hợp Đồng Dùng Chung`.
   - **Tuân thủ đặc tả:** Bám sát `design-system.md`, `blueprints/F-xx.md` (chỉ sửa khi đổi luồng logic/điều kiện/lỗi; miễn với `Tier 1` không đổi luồng), `Bất biến Nghiệp vụ (BR-xx)` (gắn mã test khi xong), Error/State/RBAC/`AI Node Contract`; dựng thẳng codebase thật (`<= 800 dòng/file`, `No-Gos`, `isComposing`, 4 trạng thái & `data-testid`) và cập nhật `feature-map.md` sang `ACTIVE`.
3. **Bước 3 — Nghiệm Thu 3 Lớp (`Micro-Loop <= 3`, cấm `enter_plan_mode` khi sửa vặt):**
   - **Lớp 1 — Nhịp 1 (`Micro-Loop`):** Chạy `node .agents/scripts/ai-native-cli.mjs gate` (`< 2,5s`, kiểm `verticalDrifts`/`THRASHING`) + lọc **chỉ đường dẫn tệp test** từ `impact.relatedTests` hoặc test vừa sửa để chạy bằng runner gốc; sửa lỗi nêu tên bài test hồi quy `Red -> Green` (Brownfield có test đỏ sẵn chụp `Pre-Existing Green Baseline` trước khi sửa).
   - **Lớp 1 — Nhịp 2 (`1x Final Proof`):** Chạy `1` lần `node .agents/scripts/ai-native-cli.mjs gate --full --verify` (thêm `--screenshots <p1,p2|fallback:ly-do>` khi sửa UI; kiểm `hardErrors`, `uiProof`, `verify`) sau khi xong `Micro-Loop` và tắt preview daemon (trừ nhánh `draft/*` cần giữ UI sống cho bước bàn giao).
   - **Chuẩn kiểm thử hành vi:** Chạm `F-xx.y` có `JS-xx` ở Mục 3 `feature-map.md` thì chạy test xác minh `Observable Result` (`Auto-Skip`: Mức `0`, `GUARD`/`ENABLER`/`CJ`, hoặc thiếu Mục 3 — Brownfield chỉ nhắc `/audit-docs`, cấm bịa `JS-xx`). Test mới ưu tiên `Public Seam`, cấm **kiểm thử giả mạo (`Deceptive Tests`)**.
   - **Lớp 2 — Tripwire QA Giao diện (`-> references/01-ui-qa-browser.md`):** Khi sửa UI Web/PWA, bắt buộc `read_file` tài liệu này trước khi gọi `browser` (`Model: "flash"`, `1440x900` & `390x844`, cấm `page.evaluate`) song song Lớp 1 theo giao thức **`2-Part Blind-First`** (gặp `NO_ACTIVE_BROWSER_WINDOW` lùi sang Playwright/DOM `PASS_FALLBACK`).
   - **Lớp 3 — `critic-agent` (`Tier 2/3`, KHÔNG tái dùng qua `send_message`):** *(No Double-Review: Miễn gọi trùng `critic-agent` nếu phiên `swarm` có `@verifier` khác model đã tự chạy `gate --full --verify`, kiểm `git diff` file test không xóa assertion và sign-off đủ 3 trục; mọi `Tier 2/3` khác vẫn gọi bình thường.)*
   - **Hồ sơ gửi Critic (`1-Pass <= 5 read_file`):** Truyền inline `F-xx.y`/`JS-xx`/`Observable Result` (`N/A`), `topology`/`untestedTargetSeam`, biên lai `gate --full --verify` (gồm `uiProof` & nguyên văn `warnings`), kết quả test, toàn bộ ảnh PNG, `FAIL_FINDINGS`/ghi chú `browser` và danh sách file đổi. Xử lý `PASS_FALLBACK|BLOCKED|NOT_RUN`, `ESCALATE_HUMAN`, hoặc `downgrade_to` (`T1..T4`); quá `3` vòng sửa chuyển `/debug`.
   - **Đối chiếu `cannot_verify`:** Nếu `critic-agent` trả `cannot_verify`, Orchestrator tự kiểm tra trước khi chốt; hổng thật sửa như `REVISE`.
4. **Bước 4 — Hoàn Tất & Bàn Giao:**
   - Mở đầu bằng **Trước → Sau thay đổi hành vi gì & đã kiểm chứng tình huống thực tế nào** theo vai trò & hành vi (không dán lệnh máy hay JSON thô); báo cáo 3 ngăn khớp `buckets` (*Đã kiểm chứng thực tế / An toàn* | *Điểm lệch & Vùng liên đới chưa chạy trực tiếp* | *Điểm mờ ngoài tầm kiểm tra tĩnh*).
   - Đính kèm tóm tắt `impact` và gợi ý `/checkpoint` (nếu User hỏi điểm nghi ngờ từ Cockpit, đọc `.brain/telemetry/audit-state.json#impactHighlight` + `git diff` rà đúng phạm vi trước).
   - **Bàn giao bản nháp (`draft/*`):** Thực hiện **`Ready-to-Review Handover`** theo `../checkpoint/references/git-vibecoder-guide.md` Mục 4 trước khi hỏi chọn **"Áp dụng vào bản chính"**, **"Giữ bản nháp để kiểm tra thêm"**, hay **"Hủy bản nháp"** (tắt preview daemon ngay trước khi chuyển/gộp nhánh).
   - **Dự án đã phát hành (`.brain/docs/deploy-runbook.md`):** `Next Steps` nêu đủ `2` hướng: **(1)** gom thêm sửa/cải tiến ở vòng Dev, hoặc **(2)** phát hành bản vá (tự nâng version manifest app $\rightarrow$ `/checkpoint` trên nhánh chính $\rightarrow$ `/deploy`); cấm gợi ý đóng gói đè bản `Public`.
   - **Phản hồi lỗi từ chính Khung:** Khi có bằng chứng ma sát từ Khung, AI tự ghi nhận ngầm qua `node .agents/scripts/ai-native-cli.mjs feedback --tier FIX|UPGRADE --store <store> --title "..." --evidence "..."`.
