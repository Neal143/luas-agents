# Mô-Đun Lăng Kính 03: Động Lực Chuyển Đổi Thương Mại, Đơn Vị Tài Khoản & Vòng Lặp Thói Quen Đạo Đức (`Commercial & Habit Growth Lens`)

---

## Phần A — Lăng Kính Sản Phẩm Thương Mại (`Chỉ áp dụng khi productScope == "commercial"`)

### A1. Bốn Lực Chuyển Đổi Của Bob Moesta (`JTBD Switch — Four Forces`, Áp Dụng ở Pha 2)
Dùng cho tâm lý **chuyển đổi sang sản phẩm mới** ở Pha 2 (không ghi đè `Main Job` độc lập giải pháp ở Pha 1). Khách hàng bên ngoài chỉ chuyển sang sản phẩm mới khi: **`(Lực Đẩy Nỗi Đau Cũ [Push] + Lực Hút Giải Pháp Mới [Pull]) > (Nỗi Lo Rủi Ro Mới [Anxiety] + Quán Tính Thói Quen Cũ [Habit])`**.
- Thay vì chỉ quảng cáo `Pull`, phương án kiến trúc sản phẩm phải **chuyển hóa việc triệt tiêu `Anxiety` và `Habit` thành tính năng kỹ thuật cụ thể**:
  - *Giảm quán tính cũ (`Habit`):* Hỗ trợ nhập (`Import`) 1 chạm dữ liệu/cấu hình từ công cụ phổ biến mà khách hàng đang dùng (Excel/CSV, Notion, Markdown, JSON...), giữ phím tắt/luồng quen thuộc.
  - *Xóa nỗi sợ rủi ro (`Anxiety`):* Chế độ dùng thử không phá hủy dữ liệu gốc (`Sandbox / Dry-Run`), cam kết xuất dữ liệu mở (`Zero Lock-in Export`) và minh bạch quyền riêng tư.

### A2. Trải Nghiệm Dặm Đầu Tiên & Khoảnh Khắc `Aha!` (`Scott Belsky First-Mile UX & Time-to-Value`)
- Thiết kế con đường ngắn nhất (`<= 60 giây` hoặc `<= 3 thao tác`) để người dùng mới nhìn thấy **kết quả có giá trị thực đầu tiên (`Aha! Moment`)** trước khi bắt họ điền biểu mẫu dài, cấu hình phức tạp hay gắn thẻ thanh toán.
- Ưu tiên trang bị sẵn **Dữ liệu mẫu sống động (`Interactive Sample Project / Templates`)** cho trạng thái trống (`Zero-State`) để người dùng bấm thử và hiểu giá trị ngay lập tức.

### A3. Mũi Nhọn Khác Biệt Kano (`Kano Wedge`)
- Phân tách rõ tính năng **Điều kiện cần (`Table-Stakes` — làm đủ gọn, chuẩn mực)** với **1–2 Mũi nhọn Tạo Bất Ngờ (`Delighter Wedge` — nơi sản phẩm tốt gấp nhiều lần giải pháp thay thế)** để giữ đúng `MLP Now` & `Khác biệt cốt lõi` mà không dàn trải nguồn lực làm hàng chục tính năng trung bình.

### A4. Đơn Vị Tài Khoản & Thước Đo Giá Trị (`Account Unit & Value Metric`)
Đây là chốt kỹ thuật bắt buộc truyền thẳng sang mô-đun `(B) 02-data-architecture.md` ở `/design` để không phải đập đi xây lại Database về sau:
1. **Đơn vị Sở hữu Dữ liệu (`Account / Tenant Unit`):** Dữ liệu thuộc về **`Individual User` (`user_id`)** hay thuộc về **`B2B Team / Organization Workspace` (`workspace_id` + thành viên/vai trò `RBAC`)**? Nếu có khả năng bán cho đội nhóm, thiết kế khóa ngoại theo `workspace_id` ngay từ bảng đầu tiên.
2. **Đơn vị Đo Giá Trị & Hạn Ngạch (`Value Metric & Quota Enforcement`):** Giá trị thương mại gắn với đơn vị nào (*số dự án, lượt xử lý AI, dung lượng lưu trữ, số thành viên, hay tính năng nâng cao*)?
   - Nếu có hạn ngạch, đồng bộ theo 3 thực thể chuẩn tại `04-bmc-cost-gtm-playbook.md` (`subscriptions`, `credit_ledger`, `usage_events` + `Soft-Cap 80% / Hard-Cap 100%`).
3. **Liên Thông Playbook Khác:** Giữ `03` tập trung vào **ma sát chuyển đổi (`Switch`), `First-Mile 60s`, `Kano`, `Tenant/Quota` và thói quen đạo đức (`Hooked`)**; các phần BMC/Định giá, Đột phá `10x`/VC, Hack Growth `ICE` và Chiến lược Truyền thông điều phối qua `brainstorm/SKILL.md` (`04`/`05`/`06` và `/gtm`).

---

## Phần B — Lăng Kính Nhịp Gắn Kết Lặp Lại (`Chỉ áp dụng khi engagementCadence == "habit"`)

### B1. Mô Hình `Hooked` Đạo Đức (`Ethical Hooked`)
Thiết kế vòng lặp hành vi lặp lại 4 pha lành mạnh phục vụ lợi ích thực của người dùng:
1. **Tác nhân Kích hoạt Đúng Ngữ Cảnh (`Contextual Trigger`):** Xác định rõ khoảnh khắc nội tại nào trong ngày/tuần người dùng nhớ tới sản phẩm, và điểm nhắc bên ngoài nào vừa đúng lúc mà không gây phiền nhiễu.
2. **Hành động Cốt lõi Tối Thiểu Ma Sát (`Friction-Cut Core Action`):** Cắt giảm tối đa rào cản thao tác để tăng khả năng hoàn thành ngay (lưu sẵn ngữ cảnh phiên trước, 1 chạm tiếp tục công việc đang dở, nhập liệu nhanh).
3. **Phần thưởng Giá trị Thực Biến Thiên (`Core-Value Variable Reward` — Kỷ luật Đạo đức):** Phần thưởng phải đến từ **sự tiến bộ thực chất, phát hiện tri thức mới hoặc hoàn thành gọn công việc của người dùng**.
   - **Nghiêm cấm 100% Dark Patterns**: không thiết kế thông báo giả tạo nỗi sợ bỏ lỡ, chuỗi điểm danh ép buộc vô nghĩa làm lệch mục tiêu công việc, hay gây cản trở khi người dùng muốn tạm nghỉ.
4. **Đầu tư Tích lũy Giá trị Bền vững (`Stored Value Investment` $\rightarrow$ Liên thông Phân vùng 2):** Sau mỗi lần sử dụng, hệ thống lưu lại tài sản gì ở Phân vùng 2 (bộ quy tắc cá nhân, lịch sử tri thức, mẫu tái sử dụng, hồ sơ phong cách) để **càng dùng lâu sản phẩm càng phục vụ chính xác và nhanh hơn**?

### B2. Vòng Lặp Tăng Trưởng Tự Thân (`Product-Embedded Growth Loop` — Khi kết hợp `commercial + habit`)
- Kiểm tra xem đầu ra tự nhiên của một chu kỳ làm việc có tạo được hiệu ứng lan tỏa nội sinh ngay trong kiến trúc sản phẩm không (*chia sẻ báo cáo/link xem chỉ đọc hoặc mẫu workflow tái sử dụng*); kịch bản thí nghiệm phá băng và đo `ICE` thực hiện theo `06-growth-hacking-playbook.md`.
