---
name: design
description: Thiết kế đồ thị kiến trúc, dữ liệu DB và hệ thống UI/UX gọn.
---

# Chế Độ 2: Thiết Kế Mô-Đun Hóa (`/design`)

Đọc `project-profile.json`, `system-architecture.md` và `product-vision.md` (kế thừa `Job Performer`, `Job Map`, `Top ODI`, `No-Gos`). Khi trình bày phương án cho User, luôn mở đầu theo vai trò từng khối, luồng đi và đánh đổi `(+)/(-)` (0 mở đầu bằng tên tệp/hàm nội bộ), rồi nạp mô-đun liên quan tại `.agents/skills/design/references/`:
1. **`(A) System Topology` (`references/01-system-topology.md`):** Tự động bật cùng `(B)` ở bước **Chốt Móng Mặc Định (`CTO Default-First`)** khi dự án có `mod-software` chưa có mục `Nền Tảng Kỹ Thuật & Quyết Định Khó Đảo Ngược` trong `system-architecture.md`, vừa đổi quy mô (`internal -> commercial`, thêm auth/DB/thanh toán), hoặc thêm/tách/xóa Node.
   - Bỏ qua `(A)` với `Topology A` không `mod-software` hoặc gọi lại chỉ sửa UI nhỏ.
2. **`(B) Data Architecture` (`references/02-data-architecture.md`):** Chỉ bật khi chốt móng cùng `(A)` hoặc thiết kế/sửa DB Schema (`SQL/Prisma/migrations`), Persistent State, API/Error/Async Contract, State Transitions, RBAC/Analytics hay `AI Node Contract` (`mod-ai-node`).
3. **`(C) GUI UX/UI` (`references/03-ui-ux-design.md`):** Chỉ bật khi làm giao diện theo Khung 3 Tầng (`Job Step → DO → F-xx` $\rightarrow$ `JS-xx [Mức 2]` $\rightarrow$ `F-xx.y`), kiểm Nhất quán / `Subtract-Before-Add` / Biên & `Change-Tiered UI Preview` Mức `0/1/2` (chi tiết tại `references/03-ui-ux-design.md`; Plan Mode khóa ghi dùng Preview Mức `1` hoặc `ASCII + 1 Bảng 4 cột <= 6 dòng`).
   - Gộp `Ask-Once` `5` nhóm UI nếu chưa có `.brain/docs/design-system.md` $\rightarrow$ ghi `design-system.md`, `Skeleton`/States, `data-testid` vào `feature-map.md` và Mục 4 `Bất biến Nghiệp vụ (BR-xx <= 12)` nếu lõi phức tạp (`Skip` với sửa thẩm mỹ nhỏ, `(A)/(B)` thuần kỹ thuật hay `GUARD/CJ/ENABLER`).
4. **`(D) Production Readiness` (`references/04-production-readiness.md`):** Chỉ nạp lười khi `productScope === "commercial"` hoặc chạy công khai (`public`) để chốt ``6` rào chắn CTO`` (*Staging/Prod & `.env.example`, `Expand-and-Contract`, `Error Alerting`, `Kill Switch & Rate-limit`, `License & min_supported_version`, `PII Map`*); bỏ qua cho `internal` cục bộ / `Topology A`.
5. **`(E) Feature Logic Blueprints` (`references/05-feature-blueprints.md`):** Bật khi thiết kế tính năng con mới hoặc đổi rẽ nhánh logic/dữ liệu/lỗi (`Tier 2/3` hoặc theo yêu cầu); lập bản vẽ 2 mức bằng tiếng Việt đời thường tại `.brain/docs/blueprints/F-xx.md` để User duyệt trước Plan (`Skip` với Mức `0` hay `Tier 1` không đổi luồng).
6. **Gọi Lặp Phạm Vi, Xác Nhận `Job Story` & Phản Biện Ngược:**
   - Khi gọi lại riêng `(C) UX/UI`, kế thừa `100%` `design-system.md` và mục nền tảng đã chốt (không hỏi lại nếu không đổi quy mô; không vẽ lại `(A)/(B)` trừ khi thiếu `Decision Evidence Fields`).
   - Khi User dán prompt duyệt `Job Story` từ Cockpit (`📋 Copy prompt`), rà `JS-xx` theo *Domain Context vs. Solution Leak* (`❌/✅`), nêu đánh đổi `(+)/(-)`, chỉ gắn `VERIFIED` vào `[F-xx · Step X · DO-xx · VERIFIED]` sau khi User xác nhận.
   - Nếu phát hiện giả thuyết JTBD ở `product-vision.md` bị hổng, sai điểm nghẽn hay lẫn `Related Job` $\rightarrow$ phản biện `(+)/(-)` và đề xuất sửa ngược `product-vision.md` ngay tại phiên (chỉ ghi sau xác nhận + `1` dòng Nhật ký Mục 5).
7. **Bản Đồ Tính Năng SSoT & Bàn Giao:** Đặt nhóm năng lực lõi (`CLI / Backend / Workflow / AI`, `data-testid: N/A`) lên đầu `feature-map.md`, cân đối với UI; bảo đảm đủ 4 liên kết vô hình (`Feature -> Entry/Contract`, `Contract -> Blueprint F-xx.md`, `BR-xx -> Test`, `## Hợp Đồng Dùng Chung` trong `system-architecture.md`).
   - Cập nhật cột `Tính năng (F-xx)` ở `product-vision.md`, khai báo `invariants`/`verifyCommands` vào `project-profile.json`, rồi chuyển `/spec-plan` (`Tier 2/3`) hoặc làm thẳng (`<= 4F`, ngoài Vùng Rủi Ro Cao).
