---
name: refactor
description: Tái cấu trúc mã nguồn bảo toàn hành vi, tách file > 800 dòng & dọn deadcode.
---

# Chế Độ 6: Tái Cấu Trúc Bảo Toàn Hành Vi (`/refactor`)

1. **Khảo sát & Chốt Đường Cơ Sở:** Chạy bộ test hiện có (`< 2s`) và `node .agents/scripts/ai-native-cli.mjs gate` để xác định `God Files > 800 dòng`, cụm **Module Nông (`Shallow Modules`)** phân mảnh, vi phạm `boundaries` và mã chết (`deadcode`).
2. **Thực Thi Theo Phân Tầng (`The Gardener` — tách riêng đợt dọn cấu trúc khỏi PR thêm tính năng):**
   - Khi `audit` phát `P2 GARDENER_REFACTOR_DUE` (phình mã hoặc `>= 2` file sát ngưỡng), ưu tiên chạy `/refactor` trước khi thêm tính năng.
   - Áp dụng **Radical Subtraction** (xóa mã chết, lớp bọc nông và nhánh trùng dưới lưới test xanh trước khi tách file mới), tách `God Files > 800 dòng` đi đôi với hợp nhất cụm *Module Nông* cùng ngữ cảnh thành **Module Sâu (`Deep Modules`)** bề mặt công khai tối giản.
   - **Đúng Vai Trò & Chống Nén Dòng (`Role-Fit / Anti-Junk-Drawer` & `CODE_LINE_DENSE`):** Khi tách file sát trần, gom hàm về đúng module nghiệp vụ (cấm nhét vào file tiện ích thành *Junk Drawer* hay nén ngang mã thành dòng siêu dài né trần `800 dòng`); dọn các file dính `CODE_LINE_DENSE` cùng đợt `/refactor`.
   - **Tách file / dọn deadcode `<= 4 files`** (kể cả tạo file module mới vừa tách ra, **không chạm Vùng Rủi Ro Cao theo `core-kernel.md`**!) $\rightarrow$ Thi công thẳng trong **`Tier 1`** (`0s` Plan, `0` `critic-agent`).
   - **Tái cấu trúc lớn `>= 5 files` hoặc chạm kiến trúc** $\rightarrow$ Lập `1-Gate Plan` gọn (`/spec-plan`), chỉ cập nhật `.brain/docs/system-architecture.md` nếu đổi cấu trúc module, và gọi `critic-agent` (1-Pass `<= 5 reads`) sau khi hoàn tất.
3. **Nghiệm Thu & Đồng Bộ Docs Chuẩn 100%:**
   - Bảo toàn nguyên vẹn `data-testid` và cập nhật đường dẫn trong `.brain/docs/feature-map.md` (nếu dự án mới gắn khung mà `system-architecture.md` hoặc `feature-map.md` còn ở dạng mẫu, điền hoàn chỉnh tài liệu chuẩn + `invariants`/`verifyCommands` vào `.brain/project-profile.json`).
   - Khi xóa hoặc đổi cơ chế ngoài `Tier 1 <= 4 files`, chạy `node .agents/scripts/ai-native-cli.mjs impact --mode pre --files <tệp_sửa>` và kiểm trọn *Complete Effect Path* (`code -> test -> Hợp đồng Dùng Chung -> env/config -> .brain/docs & feature-map.md`) để sửa đúng `anchors`, không sót mã/tài liệu mồ côi nhưng giữ đường biên dự phòng có chủ đích.
   - Chạy lại toàn bộ test + `ai-native-cli.mjs gate` xác nhận `godFiles == 0`, `invariantViolations == 0` và hành vi không đổi (`Keep-or-Revert` kèm số đo `Before -> After` khi tối ưu hiệu năng `Perf`).
   - Nếu thấy nút thắt lớn ngoài phạm vi dọn, gắn tối đa `1` dòng tọa độ nóng `file#L..` gợi ý `/100x`; không sửa tay `.brain/active-context.md`.
