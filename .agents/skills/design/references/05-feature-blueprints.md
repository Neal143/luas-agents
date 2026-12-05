# Mô-Đun 05: Bản Vẽ Logic Vận Hành Tính Năng (`.brain/docs/blueprints/F-xx.md`)

1. **Cấu Trúc Nạp Lười Theo Nhóm (`1` tệp / Tính năng chính):**
   - Lưu tại `.brain/docs/blueprints/F-xx.md` (không dồn sơ đồ chi tiết vào `feature-map.md` để giữ ngữ cảnh gọn nhẹ `KA-04`).
   - Nhóm có `>= 3` tính năng con phối hợp chặt: đặt `## F-xx — <Tên nhóm> [Overview]` ở đầu tệp vẽ luồng liên kết giữa các `F-xx.y` (nhóm `<= 2` con được miễn sơ đồ nhóm).
   - Phủ `100%` tính năng con ở Mục 3 `feature-map.md` bằng từng mục `## F-xx.y — <Tên đời thường> [Compact|Full]`.
2. **Phân 2 Mức Độ Sâu (`Tiered Blueprint Depth`):**
   - **`[Compact]` (tính năng tuyến tính đơn giản):** Sơ đồ `3–5` khối (`flowchart LR|TD`) + `1` dòng `- **Ngoại lệ & Phục hồi:**` (nếu có điểm chuyển nhánh/lỗi).
   - **`[Full]` (bắt buộc cho tính năng rẽ nhánh `>= 2` hướng, đa trạng thái, chạm DB/API/AI hoặc `GUARD:*`):** Sơ đồ `4–10` khối (trần cứng `<= 12` khối) + đủ `3` gạch đầu dòng:
     - `- **Dữ liệu vào & Lưu trữ:** ...`
     - `- **Quy tắc, Rẽ nhánh & Đồng nhất:**` (các dòng con `- Khi ... -> ...`; nếu áp dụng cho `>= 2` khối/đối tượng anh em hoặc đa thiết bị, chốt `1` cơ chế/nhãn chuẩn & cắt phần cũ trùng `Subtract-Before-Add`)
     - `- **Ngoại lệ, Biên sau biến đổi & Phục hồi:**` (các dòng con `- Nếu ... -> ...`; bắt buộc phủ `0 / 1 / < sức chứa / xóa bản ghi cha / đổi chế độ` cho cả UI, CRUD, API, CLI)
3. **Chuẩn Ký Hiệu & Ngôn Ngữ Đời Thường (`KA-05`):**
   - Chỉ dùng 4 ký hiệu: `(["Vào / Ra"])`, `["Bước xử lý"]`, `{"Điều kiện?"}`, `[("Dữ liệu / SSoT")]`.
   - Luồng chính dùng mũi tên liền `-->`, nhánh lỗi/chặn/dự phòng dùng nét đứt `-.->`. Mọi nhãn bọc trong dấu ngoặc kép `"..."`, **100% tiếng Việt đời thường** (cấm tên hàm/biến kỹ thuật nội bộ).
   - Khi chuyển tiếp sang tính năng con khác, ghi rõ mã `F-xx.y` trong nhãn khối (ví dụ `["Chuyển sang cổng duyệt F-04.2"]`) để Cockpit tự nối nút nhảy trực tiếp.
4. **Kỷ Luật Chống "Bản Vẽ Chết" (`Blueprint Parity`):**
   - Duyệt logic trên `blueprints/F-xx.md` trước khi lập `1-Gate Plan` cho tính năng mới hoặc luồng nghiệp vụ đổi rẽ nhánh.
   - Khi sửa mã nguồn làm đổi luồng/điều kiện/lỗi trong `F-xx.y`, phải cập nhật lại `blueprints/F-xx.md` trong cùng đợt; bugfix nội bộ `Tier 1 <= 4 files` không đổi luồng logic được miễn chạm bản vẽ (`Tier 1 = 0s`).
   - Brownfield chưa có bản vẽ: `/audit-docs` Pha 2 đọc mã nguồn thật để sinh ngược bản vẽ cho các tính năng `ACTIVE` (cấm bịa logic chưa có trong mã).
