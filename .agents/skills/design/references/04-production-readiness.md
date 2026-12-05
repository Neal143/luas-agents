# Mô-Đun 04: Sẵn Sàng Vận Hành Production (`Production Readiness`)

> **Điều kiện nạp:** Chỉ bật cho dự án có `productScope === "commercial"` HOẶC dự án `mod-software` chạy công khai cho người ngoài dùng (`public`). Bỏ qua hoàn toàn cho dự án `internal` cục bộ hoặc `Topology A` thuần tài liệu.

Áp dụng **`Default-First`** (AI tự đề xuất dựa trên `product-vision.md` & `system-architecture.md`, dịch sang ngôn ngữ hệ quả về chi phí & giới hạn để người không chuyên dễ duyệt):

1. **Tách Môi Trường & Bí Mật (`Environments & Secrets`):** Tách tối thiểu `Local` $\leftrightarrow$ `Preview/Staging` $\leftrightarrow$ `Production`; chỉ lưu `.env.example` (chỉ có tên biến, `0` giá trị thật) trong Git, khóa bí mật thật lưu trên kho bảo mật của nền tảng deploy.
2. **Đường Lùi Production (`Expand-and-Contract`):** Mọi thay đổi DB đang chạy Production phải thêm cột/bảng mới tương thích ngược trước; **cấm** chạy `DROP TABLE`, `DROP COLUMN` hoặc `TRUNCATE TABLE` trong cùng lượt phát hành với code đang đọc dữ liệu cũ (chỉ dọn ở đợt sau kèm chú thích `-- safe-drop`) để lùi phiên bản trong 1 phút không làm vỡ dữ liệu.
3. **Báo Lỗi & Nhật Ký Chủ Động (`Observability & Alerting`):** Chọn `1` kênh cảnh báo lỗi/sập trang tự động (Sentry / Healthcheck / Email–Telegram alert) và ghi log có cấu trúc sạch PII/token.
4. **Công Tắc Tắt Nóng & Chống Lạm Dụng (`Kill Switch & Anti-Abuse`):** Thiết kế biến môi trường tắt nóng tính năng mới hoặc ngắt AI tức thì không cần deploy lại; kèm `Rate-limit` theo IP/user và CAPTCHA/Turnstile ở cổng đăng ký hoặc gọi AI chống đốt hóa đơn.
5. **Bản Quyền Thư Viện & Tương Thích (`License & Versioning`):** Không đưa thư viện copyleft mạnh (`GPL`/`AGPL`/`SSPL`) vào sản phẩm thương mại đóng; chỉ khai báo `min_supported_version` khi làm Mobile / Extension / Desktop / Public API.
6. **Kiểm Kê Dữ Liệu Cá Nhân & Bên Thứ 3 (`PII Map` — `<= 5 dòng`):** Chốt rõ theo `Default-First`: *thu trường PII nào $\rightarrow$ gửi bên thứ 3 nào (LLM/Auth/Payment/Analytics) $\rightarrow$ lưu giữ bao lâu $\rightarrow$ khi người dùng xóa tài khoản thì dọn những đâu* (bỏ qua cho dự án `internal` cục bộ).

- **Bàn giao:** Tóm tắt 6 chốt vận hành (`<= 20 dòng`) vào `.brain/docs/system-architecture.md` và khởi tạo `.brain/docs/deploy-runbook.md` (không chứa bí mật) khi chuẩn bị phát hành bằng `/deploy`.
