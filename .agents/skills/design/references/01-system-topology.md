# Mô-Đun 01: Đồ Thị Kiến Trúc (`system-architecture.md` SSoT)

1. Chạy `node .agents/scripts/ai-native-cli.mjs context` để nắm cấu trúc `Topology A/B` và bảng Node hiện tại.
2. **Chốt Móng Mặc Định (`CTO Default-First` — chỉ áp dụng khi dự án có `mod-software`):**
   - Nếu `.brain/docs/system-architecture.md` chưa có mục `Nền Tảng Kỹ Thuật & Quyết Định Khó Đảo Ngược` hoặc dự án vừa đổi quy mô (`internal -> commercial`), kế thừa trước mọi dữ kiện đã có từ `.brain/docs/product-vision.md`.
     - Với phần còn thiếu, gọi `ask_question` gom tối đa `1` lượt `<= 4` câu tiếng Việt đời thường (không hỏi thuật ngữ kỹ thuật):
       - **(1) Nơi chạy** (máy cá nhân / web công khai / mobile-extension); **(2) Đối tượng & tài khoản** (1 mình / nội bộ / nhiều khách); **(3) Dữ liệu nhạy cảm & đặc thù** (ảnh-PDF-video / thanh toán / PII / offline); **(4) Ngân sách vận hành** (`0đ` thử nghiệm vs. phí cloud nhỏ).
   - AI tự đề xuất `1` gói mặc định tối ưu nhất (kèm tối đa `1` phương án thay thế nếu đánh đổi lớn), bắt buộc dịch sang **hệ quả thực tế (chi phí dự kiến + giới hạn chịu tải)** để Người dùng xác nhận trước khi ghi.
3. Cập nhật bằng `edit_file` (cấm `Overwrite=true`) vào **1 tệp duy nhất** là `.brain/docs/system-architecture.md`:
   - Áp dụng nguyên tắc kiến trúc giải pháp từ công việc chính (Kalbach 7.3): nếu có `.brain/docs/product-vision.md`, ánh xạ các giai đoạn nghẽn (`BOTTLENECK`) trên `Universal 8-Stage Job Map` sang cấu trúc module và luồng giá trị `%% @flow(2 > 00)` (không tổ chức hệ thống máy móc theo bảng DB/server; giữ `No-Gos` ngoài phạm vi).
   - Giữ sơ đồ `flowchart LR` phản ánh đúng luồng module thực tế và Bảng Ánh Xạ `Node ID <-> Đường dẫn File Thực tế <-> Vai trò / Hợp đồng`.
   - **2 Luật cứng `DOC_MERMAID_NODE_PARITY` (bắt buộc qua cổng `gate`):**
     - (1) Mọi `Node ID` trong sơ đồ Mermaid phải trùng khớp chuỗi `100%` với cột `Node ID` trong Bảng Ánh Xạ (cấm viết tắt trong sơ đồ rồi ghi tên đầy đủ trong bảng);
     - (2) Sau dấu `:` của mỗi dòng `%% @flow(...)` chỉ ghi danh sách **Node ID** tồn tại trong sơ đồ, phân cách bằng `->` (cấm viết văn xuôi hoặc tên hàm/class nội bộ). Ví dụ chuẩn:
     ```mermaid
     flowchart LR
     %% @flow(1) Luồng chính: client -> server -> db
       client["Web UI"] --> server["API"] --> db[("SQLite")]
     ```
   - **Quy chuẩn Node lớn & Bảng Hợp Đồng Dùng Chung (khi dự án có nhiều bề mặt/tầng):** Chỉ định nghĩa Node theo vùng chức năng (`5–25` nodes tổng thể); với Node gom `>= 8` files dùng `<br>` phân nhóm rõ trong cột `Đường dẫn`, **cấm** hạ Node ID về cấp từng hàm hay đoạn prompt.
     - Khi có quy ước dùng chung giữa các Node không import nhau (`CSS theme`, `JSON state`, `Prompt contract`), thêm 1 mục riêng **`## Hợp Đồng Dùng Chung`** bảng **4 cột** (`| Hợp đồng | Loại | Nơi áp dụng (Files / Nodes) | Tính năng & Test bảo vệ (F-xx / BR-xx / Txx) |` — cột đầu không đặt tên `Node ID` để an toàn với `DOC_MERMAID_NODE_PARITY`).
   - **Mục bắt buộc cho `mod-software` (`<= 30 dòng`, dịch hệ quả chi phí/giới hạn):** Bổ sung `## Nền Tảng Kỹ Thuật & Quyết Định Khó Đảo Ngược` gồm đủ 5 ý:
     - (1) **Gói Công nghệ & Mua hay Tự làm (`Stack & Buy vs. Build`)** — mặc định dự án mới: Python `uv`/`uv run` + `ruff`; Web JS/TS ưu tiên `Vite 8 / Rolldown` trên Node `20.19+` (fallback `Vite 7` nếu dùng plugin Rollup cũ);
     - (2) **Kho Dữ liệu & Kiểm soát Kiểu (`Storage Mix & Single Schema`)**; (3) **Vòng đời Dữ liệu & Sao lưu (`Lifecycle & Backup`)**; (4) **Đánh đổi Khó Đảo Ngược** (`<= 6–8` gạch `(+)/(-)` chọn A, loại B và hệ quả chi phí/giới hạn); (5) **Ngưỡng Nâng Cấp (`Scale Triggers`)** `2–3` mốc khi nào mới tối ưu.
     - Mục `## Điều kiện Chạy thử & Giả lập` (`<= 5` dòng) chỉ thêm khi có công cụ ngoài/mock.
4. Khai báo bất biến kiến trúc (`invariants`: `maxLines`, `boundaries`, `forbidPatterns`, `pathAliases`) và `verifyCommands` vào `.brain/project-profile.json`, rồi chạy `node .agents/scripts/ai-native-cli.mjs gate` xác nhận `0` lỗi.
5. **`verifyCommands.lint` Mặc Định (`mod-software`):** Nếu `.brain/project-profile.json` có `verifyCommands` thiếu `lint`, nêu công dụng bằng tiếng Việt đời thường để Người dùng đồng ý trước rồi AI tự cài/cấu hình ngầm `1` preset theo stack:
   - **JS/TS:** `npx biome check .` (ưu tiên) | `npx oxlint .` | `npx eslint . --max-warnings 0` (kèm rule anti-slop `no-console`, `no-debugger`, `@typescript-eslint/no-explicit-any`); **Python:** `ruff check .`; **Go:** `golangci-lint run`; dự án `commercial` gợi ý thêm `sast` (`semgrep --config auto .` hoặc tương đương).
