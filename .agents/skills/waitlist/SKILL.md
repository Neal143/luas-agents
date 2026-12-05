---
name: waitlist
description: Lưu ý tưởng chờ làm (Waitlist) & đối chiếu cơ hội chưa phủ, tính năng chưa gắn.
---

# Chế Độ 11: Hàng Đợi Tính Năng & Đối Chiếu Cơ Hội (`/waitlist`)

> **Side-Channel (`State-Preserving`):** Chỉ đọc/sửa Mục 3 `Product Waitlist` trong `.brain/plans/INDEX.md`; không đổi trạng thái công việc đang làm và không sửa `.brain/active-context.md`.

1. **Ghi Nhận Nhanh:** Đọc Mục 3 `.brain/plans/INDEX.md` -> chèn 1 dòng `WL-xxx` bằng `edit_file` (Ngày, Phân loại gồm cấp độ `🛠 FIX` | `🚀 UPGRADE` | `⚡ REVOLUTION` tương thích ngược cho Cockpit, Node liên đới, Mô tả ngắn, Ưu tiên `P0/P1/P2` + Lý do hoãn, Trigger kích hoạt, Trạng thái `OPEN`).
   - Phân loại ưu tiên theo **Đánh giá Cơ hội 2 Tầng (`PS = I_step × F_outcome`, ngưỡng đột phá `I_step >= 7`, `F_outcome >= 7`, `PS >= 49`)**:
   - **`P1`:** Mục giải quyết trực tiếp bước thuộc góc `Cơ hội đột phá` chưa có tính năng phủ hoặc điểm nghẽn có `PS >= 49`.
   - **`P2`:** Mục thuộc `Bảo vệ chất lượng` (`I >= 7, F <= 4`), `Related Job`, `No-Go` tạm hoãn, hoặc cải tiến cần đủ dữ liệu tương tác thực tế mới đánh giá được; luôn kèm Trigger kích hoạt rõ ràng.
2. **Đóng Mục Đã Làm:** Khi AI tự chạy ngầm `node .agents/scripts/ai-native-cli.mjs checkpoint --close-waitlist WL-xxx`, Script tự đánh dấu `DONE`.
3. **Đối Chiếu Toàn Cảnh & Cố Vấn Bước Kế Tiếp (Xuất 3 Khối Khi Gọi `/waitlist`):**
   Khi người dùng gọi `/waitlist`, ngoài Mục 3 `.brain/plans/INDEX.md`, đọc thêm `.brain/docs/product-vision.md` + `.brain/docs/feature-map.md` (hoặc `productObservatory.productVision.jtbdCanvas` trong `.brain/telemetry/live-state.json`) và trả về đủ **3 khối ngắn gọn**:
   - **Khối A — Hàng đợi chờ làm (`WL-xxx OPEN`):** Liệt kê các mục đang mở trong `.brain/plans/INDEX.md`, sắp theo độ ưu tiên (`P0 -> P1 -> P2`) và Trigger.
   - **Khối B — Cơ hội đột phá chưa được phục vụ (`Uncovered Opportunities`):** Liệt kê bước/Outcome đạt `I_step >= 7`, `F_outcome >= 7` (`PS >= 49`) chưa có `F-xx` đảm nhận trong `product-vision.md` (`uncoveredBottlenecks`), sắp giảm dần theo `PS`.
   - **Khối C — Tính năng chưa gắn với Outcome/Bước nào (`Orphan Features`):** Liệt kê tính năng trong `feature-map.md` không nằm trong bảng Job Map lẫn `Consumption Jobs` để cân nhắc gắn lại, chuyển sang hạ tầng hoặc loại bỏ.
   *(Nếu dự án chưa có bảng Job Map thì ghi ngắn "Chưa có Job Map để đối chiếu", không báo lỗi giả. Chốt bằng 1 gợi ý bước kế tiếp thiết thực nhất ở `/spec-plan`, `/brainstorm` hoặc `/build`).*
