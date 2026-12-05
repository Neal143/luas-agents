# Mô-Đun Lăng Kính 01b (Pha 2): Scope, Value-Theme Milestones, Pre-Mortem HPF & Canonical SSoT

> **Điều kiện nạp:** Chỉ nạp ở **Pha 2** sau khi Pha 1 (`01-core-product-lens.md` hoặc kế thừa `product-vision.md` đạt chuẩn) đã qua **Cổng Tự Kiểm 4 Câu**.

---

## 1. Khẩu Vị Đầu Tư (`Appetite`), `Value-Theme Milestones`, Lát Cắt `MLP` & Hàng Rào `No-Gos`
1. **Khẩu vị Đầu tư (`Appetite`):** Chốt quy mô đầu tư vừa khít bài toán: **Micro-Sprint gọn (`Tier 2` — dứt điểm trong 1 chặng)** hoặc **Lộ trình Đa chặng (`Tier 3` — nhiều Milestone độc lập)** để không phình phạm vi vô tận.
2. **Lộ trình Cột mốc theo Chủ đề Giá trị (`Product Milestones M1..Mn — Value Themes`, Kalbach Ch. 8.3):**
   - Tổ chức các cột mốc `M1, M2, ..., Mn` (`COMPLETED`, `ACTIVE`, `PLANNED`) theo **Chủ đề Giá trị (`Value Themes`)** bắt nguồn từ cụm `Desired Outcomes` / điểm nghẽn `Job Map` mà `Job Performer` đạt được — **không đặt tên Milestone như danh sách tác vụ kỹ thuật thuần túy**.
   - Chi tiết phiên bản và hạng mục kỹ thuật đặt tại cột `Phạm Vi` & `Tiêu Chí Nghiệm Thu Đóng Mốc (Exit Criteria)`.
3. **Lát cắt Xương sống Khả yêu Tối thiểu (`MLP Now`):**
   - Cắt một lát **dọc xuyên suốt từ đầu đến cuối** tập trung vào nhóm **Cơ hội đột phá** ($I_{step} \ge 7, F_{outcome} \ge 7, PS \ge 49$) và **Top `3–5` Underserved ODI** đã chấm điểm ở Pha 1.
   - Giữ lát cắt mỏng nhất có thể chạy thật nhưng giải tỏa đúng nỗi đau điểm cao nhất (không *over-engineer* nhóm *Bảo vệ chất lượng*, bỏ qua nhóm *Cái bẫy phàn nàn*).
4. **Danh sách Cấm Làm Tường Minh (`Explicit No-Gos / Out-of-Bounds`):**
   - Liệt kê `3–5` hạng mục bị loại khỏi chặng hiện tại (`No-Go 1..N`), bao gồm cả các **`Related Jobs`** đã tách ở Pha 1. Mọi mục `No-Gos` là hàng rào cứng cho `/design`, `/spec-plan`, `/build`, `/audit`, và được chuyển sang `/waitlist` (`WL-xxx` gắn `[Mx]` + Trigger kích hoạt).

## 2. Tiền Tử Thi (`Pre-Mortem`), Khung `HPF` (Ch. 7.6) & `Concept Testing`
Rà soát 4 nhóm rủi ro (*`Value Risk`*, *`Usability & Comprehension Risk`*, *`Feasibility Risk`*, *`Viability Risk`*) và phát biểu `2–4` giả định trọng yếu **`KA-01..KA-xx`**:
- **Đưa các giả thuyết JTBD v1 rủi ro cao nhất từ `Hypothesis-First` vào bảng `KA-xx`** (ở trạng thái `OPEN`) để đối chiếu khi có dữ liệu thật sau phát hành.
- **Cột 3 — Phát biểu theo cặp `HPF` dương tính (Ch. 7.6) + Điều kiện bác bỏ (`Kill Condition / Trust Eroder`):**
  - *Mẫu `HPF`:* *"Chúng tôi tin rằng `[Job Performer]` sẽ giải quyết thành công `[rào cản ở giai đoạn X]` bằng `[cơ chế/giải pháp cụ thể]` trong khi thực hiện `[Main Job]`."*
  - *`Kill Condition / Trust Eroder`:* Điều kiện cụ thể khiến niềm tin sụp đổ hoặc bác bỏ giả thuyết khi đo kiểm thực tế.
- **Cột 4 — Giải pháp Hóa giải & Kiểm chứng (`Trust Builder / Concept Testing`):** Cơ chế kiến trúc xây dựng niềm tin cho `Job Performer` và cách đo kiểm (*`OPEN` | `MONITORING` | `MITIGATED` | `INVALIDATED`*).

## 3. Chuẩn SSoT `<WorkspaceRoot>/.brain/docs/product-vision.md` (`<= 150 Dòng`, Chuẩn Two-Tier `I × F` + Cột `F-xx`)
Khi chốt `[GATE]` của Nhánh `(P-Discovery)`, dùng `edit_file` (hoặc tạo mới nếu chưa có) ghi đúng cấu trúc 5 mục và các nhãn khóa sau:

- **`## 1. Hồ Sơ Phân Loại 4 Công Tắc, Hệ Sinh Thái JTBD & Định Vị Cốt Lõi`**
  - `- **4 Công tắc Phân loại (`4-Switch Taxonomy`):** Intelligence: ... | Surface: ... | productScope: internal|commercial | engagementCadence: utility|habit`
  - `- **Đối tượng mục tiêu (`Job Performer` & Vai phụ):** ...` *(tách rõ `Job Performer #1` khỏi `Buyer`, `Approver`, `Reviewer`, `Technician`, `Manager`, `Audience`, `Assistant`)*
  - `- **Bối cảnh & Yếu tố Phân biệt (`Circumstances / Job Differentiators`):** ...`
  - `- **Khát vọng (`Aspiration` — tầng tham chiếu, không phải Main Job):** ...`
  - `- **Công việc Liên quan (`Related Jobs` — tách khỏi `Main Job`):** ...`
  - `- **Công việc Tiêu dùng (`Consumption Jobs` — tách khỏi `Main Job`):** ...` *(nên gắn mã ổn định `` `CJ-01` ``..`` `CJ-nn` `` kèm mã `F-xx` của các năng lực cài đặt/đồng bộ/nâng cấp giải pháp, cách nhau bằng `;`, ví dụ `` `CJ-01` Khởi tạo dự án (`F-01`) ``)*
  - `- **Bốn lực chuyển đổi (`Four Forces`):** Push: ... | Pull: ... | Anxiety: ... | Habit: ...`
  - `- **Khác biệt cốt lõi:** ...`
- **`## 2. Công Việc Cốt Lõi (`Core JTBD`), `Job Map Thực Tế` & Đánh Giá Cơ Hội 2 Tầng (`I_step × F_outcome`)`**
  - `- **Core Job Statement (`Main Job — Verb + Object + Clarifier`):** <1 câu thuần túy, 0% công nghệ/tính từ outcome>`
  - `- **Emotional & Social Jobs:** Cảm thấy... / Tránh cảm giác... | Được nhìn nhận là... / Tránh bị đánh giá là...`
  - Bảng **5 cột Two-Tier** (`5–12` bước thực tế của người dùng viết theo `Verb + Object`, `0%` cột tự chế *"Mục tiêu công việc"*):
    `| Bước công việc (Job Step) | I_step | Desired Outcomes (ODI 4-Part • [F=1..10]) | Phân loại | Tính năng (F-xx) |`
    - Mỗi hàng `**1. <Bước thực tế>** *(Checklist)*`; cột 2 là số nguyên `1..10`; cột 3 giữ `100%` Problem-Space, liệt kê `2–4` ODI ngăn cách `<br>`, gắn tiền tố mã bất biến `` `DO-01:` `` dùng dấu `:` (**cấm** dùng `•`) kèm `[F=x]` hoặc `[F=x★]` ở cuối câu.
    - Cột 4 là `Cơ hội đột phá` / `Bảo vệ chất lượng` / `Cái bẫy phàn nàn` / `Loại bỏ`; cột 5 ghi tên dễ hiểu kèm ánh xạ `(F-xx: DO-01, DO-02)` hoặc `TBD` ở `/brainstorm` (hàng cũ chỉ ghi `(F-xx)` tự phủ cả Step).
  - **Quy tắc ID bất biến & Ẩn mã với Vibe Coder:** Mã `DO-xx` và `CJ-xx` là **định danh bất biến** (khi xóa hoặc gộp mục cũ, **cấm** đánh số lại các mã đang dùng; luôn cấp số tiếp theo cho mục mới). Toàn bộ mã `DO-xx`/`CJ-xx` chỉ lưu trong SSoT để truy vết, **ẩn** khỏi `Ask-Once` và bản tóm tắt đời thường.
  - `- **Desired Outcomes (`ODI 4-Part Formula` — Top `3–5` Underserved cho `MLP Now`):**` theo sau bởi `3–5` dòng con thụt lề (`  - **Minimize/Maximize** ...`, `<= 140` ký tự/câu, `0%` thông số kỹ thuật).
  - `- **Counter-Metric:** <ràng buộc chất lượng và SLA kỹ thuật không được hy sinh>`
- **`## 3. Khẩu Vị Đầu Tư (`Appetite`), Lộ Trình Cột Mốc Sản Phẩm (`Product Milestones M1..Mn`) & Danh Sách Cấm Làm (`No-Gos`)`**
  - `- **Khẩu vị Đầu tư (`Appetite`):** ...`
  - `- **Lát cắt MLP Hiện Tại (`MLP Now`):** ...`
  - Bảng 5 cột: `| Mã Milestone | Tên Cột Mốc & Kết Quả Người Dùng Đạt Được | Phạm Vi Phiên Bản / Hạng Mục | Tiêu Chí Nghiệm Thu Đóng Mốc (Exit Criteria) | Trạng Thái |` (`COMPLETED` | `ACTIVE` | `PLANNED`).
  - Danh sách `- **No-Go 1:** ...` .. `No-Go N`.
- **`## 4. Giả Định Tử Huyệt (`Pre-Mortem & Kill Assumptions Radar — HPF`) & Hợp Đồng Đặc Thù (AI / Thương Mại / Thói Quen)`**
  - Bảng 5 cột: `| Mã Rủi Ro | Nhóm Rủi Ro | Giả Định Tử Huyệt (HPF & Kill Condition) | Giải Pháp Hóa Giải & Kiểm Chứng (Trust Builder) | Trạng Thái Kiểm Chứng |` (`KA-01..KA-xx`), cộng đầu ra từ `02`/`03`/`05` nếu có.
- **`## 5. Nhật Ký Điều Chỉnh Định Vị Sản Phẩm (Cuốn Chiếu `<= 10 Dòng`)`**
  - Ghi ngắn gọn ngày giờ và lý do khi thay đổi chiến lược hoặc phản biện lại giả thuyết JTBD từ `/design`.
- **Gieo Khế Ước Feature Map (khi có UI / luồng tính năng người dùng):** Khởi tạo `.brain/docs/feature-map.md` gồm 6 cột `| ID | Tính năng | Route / Entry | Entry File | data-testid | Trạng thái |` với trạng thái ban đầu `PLANNED` (`TBD` cho đến khi sang `/design`).
