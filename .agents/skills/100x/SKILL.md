---
name: 100x
description: Rà soát chỉ đọc tìm cơ hội đột phá 10x–100x, cắt mã thừa & khóa bất biến.
disable-model-invocation: true
---

# Chế Độ Rà Soát & Đề Xuất Đột Phá Chỉ Đọc (`/100x`)

> **Bất biến (`100% Read-Only` & `Manual-Only`):** Chỉ chạy khi User gọi tay; cấm sửa mã nguồn sản phẩm hay ghi đè luồng `/build`. Mọi nhận định phải kèm `file#L..` và số liệu thực.

1. **Pha 1 — Nạp Bằng Chứng Nền (`Evidence First`):**
   - Đọc `.brain/telemetry/audit-state.json` (nếu có), danh sách tọa độ nóng vừa đánh dấu từ `/audit` hoặc `/refactor`, `.brain/docs/system-architecture.md` và chạy `node .agents/scripts/ai-native-cli.mjs context` (cộng `gate` / benchmark nền nếu có) để tránh quét mù từ đầu.
   - Điều phối phân tầng: `<= 6` files đọc trực tiếp; `7–19` files gọi song song `research` theo 4 trục không chồng lấn; `>= 20` files gọi `run_workflow`.
2. **Pha 2 — Quét 4 Trục Đột Phá (Không Chồng Chéo `/audit`):**
   - **Trục 1 — Bước nhảy `10x–100x` (*Quantitative Leap*):** Tìm nút thắt chiếm `>= 80%` thời gian/chi phí (*Amdahl's Law*): N+1, I/O tuần tự, thuật toán `O(n²)`, parse/regex lặp, gọi LLM/mạng nối tiếp thay vì batch/precompute/streaming.
   - **Trục 2 — Cắt gọn cực đoan (*Radical Deletion* `30–50%`):** Tìm cụm *Shallow Modules*, lớp bọc trung gian vô ích, nhánh trùng lặp hoặc mã chết có thể xóa/hợp nhất không đổi hành vi.
   - **Trục 3 — Hệ thống hóa lỗi lặp (*Bug-to-Property*):** Rà `checkpoints.md` & `tests/` tìm hàm thuần (parser, regex, tiền tệ/toán học, serialize) chỉ có test 1 mẫu rời rạc để gom thành Property Test seed cố định (`>= 100` đầu vào, `< 2s`).
   - **Trục 4 — Khai thác bất biến ngầm (*Implicit Invariants*):** Rà máy trạng thái `>= 3` pha (auth, thanh toán, sync, retry, khóa song song) tìm bất biến ngầm chưa có kiểm thử chuỗi chuyển trạng thái giới hạn.
3. **Pha 3 — Bộ Lọc Phản Biện 5 Khối (`Top 3–5` hoặc `NO_100X_WORTHY_NOW`):**
   - Mọi ứng viên giữ lại bắt buộc có đủ 5 khối:
     - **(1) `Tame Ceiling`:** Trần tối ưu cục bộ ~10–20%.
     - **(2) `Lever + Honest Floor`:** Đòn bẩy kiến trúc + trần thực tế trung thực theo giới hạn I/O, mạng hoặc phần cứng.
     - **(3) `Hard Invariant`:** Rào chắn cấm phá vỡ; **(4) `Proof Bar`:** Lệnh benchmark/test tái lập trên dữ liệu thật cho `Keep-or-Revert`; **(5) Đánh giá `(+)/(-)` & Mức hoàn tác** (Cửa 2 chiều vs Cửa 1 chiều).
   - Nếu dự án nhỏ, chạy nhanh, không có nút thắt thực chất $\rightarrow$ kết luận thẳng **`NO_100X_WORTHY_NOW`**, cấm bịa đề xuất hình thức.
4. **Pha 4 — 3 Ngã Rẽ Chốt Kết Quả (`No-Go 4` Tách SSoT):**
   - **(1) Lưu `⚡ REVOLUTION` để đánh giá sau:** Nếu là dự án con, ghi vào Mục 3 `.brain/plans/INDEX.md` (`/waitlist`) với Phân loại `⚡ REVOLUTION`; nếu là Kho Khung Gốc, ghi vào `.brain/evolution-inbox.md`.
   - **(2) Triển khai ngay `1` mục chọn lọc:** Bàn giao Hợp đồng 5 khối sang `/spec-plan` (`1-Gate Plan`, tách `draft/<slug>` nếu cần, nghiệm thu `Keep-or-Revert`).
   - **(3) Bỏ qua.**
