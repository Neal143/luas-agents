# Hồ Sơ Chế Độ Đặc Thù (`Swarm`, `Perf`, `Tracking Plan`)

> Nạp lười ngay khi phiên `/build` rơi vào một trong 3 trường hợp: **(1)** `Tier 3` hoặc `>= 12 files` tách `>= 2` lane độc lập; **(2)** Tác vụ tối ưu hiệu năng (`Perf`); **(3)** Dự án `public / commercial` đã chốt `Tracking Plan`.

## 1. Giao Thức `swarm` (`Tier 3` / `>= 12 files` & `>= 2` Lane Độc Lập)
- **Khởi tạo & phân vai:** Gọi `swarm{action:"models"}` chọn workers model nhẹ/nhanh và pin `@verifier` **khác model** workers (fallback tách thread sạch nếu chỉ có `1` model), tỷ lệ `1 @verifier` cho `2–4` workers.
- **Khuôn `public brief` (đủ `4` mảnh):**
  - `OWNS`: phạm vi tệp sở hữu của lane.
  - `MUST NOT TOUCH`: ranh giới tệp cấm đụng.
  - `DONE MEANS`: lệnh kiểm chứng thật; cấm xóa/làm yếu assertion hoặc thêm `.skip`/`.only` trong test (trừ thay đổi đã nêu trong Plan được duyệt).
  - **Bằng chứng trả về:** Neo `path:line` 1-based + output lệnh chạy thật.
- **Trạng thái báo cáo worker & chống retry mù:** Chuẩn hóa 4 trạng thái (`DONE` | `DONE_WITH_CONCERNS` | `NEEDS_CONTEXT` | `BLOCKED`); cấm ép cùng worker/model thử lại y hệt khi `BLOCKED` — bắt buộc cấp thêm ngữ cảnh, đổi model, chia nhỏ task hoặc sửa quyết định.
- **Điểm ngoài tầm diff (`cannot_verify`):** Nếu `@verifier` có yêu cầu nằm ở mã không đổi hoặc ngoài phạm vi đọc, bắt buộc trả rõ vào `cannot_verify` để Orchestrator tự xác minh trước khi bàn giao.
- **Vận hành & dọn dẹp:** Giữ `workspace: "share"`, tạo `plan.json` (không thêm `narrator`), lưu ý board tools trễ `1` lượt; commit + merge/cherry-pick xong từng lane rồi mới `kill` worker để tiết kiệm quota; đổi model qua `swarm{action:"model"}` khi cạn quota; nếu thiếu tool tự lùi sang `self` & gợi ý `/swarm`.
- **Nhắc chế độ bổ trợ:** Sau khi duyệt Plan lớn, nhắc 1 dòng `/boost` (1 bài toán sâu), `/teamwork` (nhiều milestone dài ngày) hoặc `/goal` (tác vụ chạy dài) khi phù hợp.

## 2. Tác Vụ Tối Ưu Hiệu Năng (`Perf`)
- Áp dụng vòng **`Hard Invariant + Proof Bar + Keep-or-Revert`** kèm số đo **`Before -> After`** trên cùng workload.
- **Cấm** tự ý tối ưu chen ngang khi đang xây tính năng/sửa lỗi thường (nếu thấy nút thắt rõ ràng, chỉ ghi `1` dòng gợi ý ở Bước 4 cho `/refactor` hoặc `/100x`).

## 3. Cài Đặt `Tracking Plan` (`public / commercial`)
- Khi dự án `public / commercial` đã chốt `Tracking Plan` từ `/design`, tự động cài ngầm `5–8` sự kiện theo chuẩn `../design/references/02-data-architecture.md` (`0% PII`, lọc `prod/dev` + `owner/dev/bot` + `is_sample`, `event_id` Server-side cho `2–3` hành động lõi, `UTC`) mà không làm chậm `Tier 1 <= 4 files` trên sửa nhỏ nội bộ.
