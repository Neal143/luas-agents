---
name: brainstorm
description: Khám phá sản phẩm (JTBD, BMC), đột phá chiến lược/VC, growth hack & giải pháp.
---

# Chế Độ 1: Khám Phá Sản Phẩm & Kiến Trúc (`/brainstorm`)

## 1. Nhánh `(E) Engineering Pure` *(tối ưu hiệu năng, hạ tầng, refactor nội bộ không đổi luồng người dùng)*
- Chạy `node .agents/scripts/ai-native-cli.mjs context`; đọc `.brain/docs/system-architecture.md`; **`0` đọc `references/`**, **`0` sửa `.brain/docs/product-vision.md`**.
- Chốt baseline số học (`Before`) nếu tối ưu hiệu năng; dùng khung 4 khối (**Tame Ceiling** $\rightarrow$ **Đòn bẩy `1.5x–3x` / `10x` + `Honest Floor`** $\rightarrow$ **Hard Invariant** $\rightarrow$ **Proof Bar**) trước khi chọn phương án.
- Đánh giá 3 tiêu chí (*Mức quan trọng, Có cần làm ngay, Trigger*) và so sánh `2–3` phương án 2 chiều `(+)/(-)` (tùy chọn `generative_ui <= 450px`).

## 2. Nhánh `(P-Discovery) Product & Feature Discovery` *(sản phẩm mới, tính năng người dùng mới hoặc đổi UX / AI Trust)*
- **Khảo sát sạch (chống nhiễm giải pháp ở Bước 1):** Chỉ chạy `node .agents/scripts/ai-native-cli.mjs context` + đọc `.brain/docs/product-vision.md` (nếu có); **trì hoãn đọc `.brain/docs/system-architecture.md` sang Pha 2**.
  - Codebase `> 6` files dùng `research` (không mạng); thị trường/đối thủ dùng `search_web`; URL/UI tham chiếu gọi `browser` (`Model: "flash"`). Gợi ý 1 dòng `/grill-me` hoặc `/boost` nếu `Tier 3` còn mơ hồ.
- **Rào chắn đọc tệp cứng:** **Cấm** gọi song song `read_file` của `01-core-product-lens.md` (Pha 1) cùng `01b-scope-risk-ssot.md` hoặc `02..06` (Pha 2) trong cùng một batch tool.
- **Pha 1 — Problem-Space Thuần JTBD (`Hypothesis-First`, `0` yêu cầu phỏng vấn trước):** Chỉ đọc `.agents/skills/brainstorm/references/01-core-product-lens.md` (`0%` công nghệ, giải pháp, giá bán):
  - *Greenfield hoặc Đổi định vị lớn:* Đề xuất giả thuyết JTBD theo 8 ô Canvas + bảng `Job Map Thực Tế & Điểm Cơ Hội 2 Tầng` gắn ODI $\rightarrow$ tự kiểm bằng **4-Rule Sanity Check**.
    - Dừng nhẹ **1 nhịp Adaptive Checkpoint** (gộp `Ask-Once` 4 công tắc bằng ngôn ngữ tự nhiên + bản nháp JTBD `<= 12` dòng) để User thẩm định & chốt lần 1 trước khi sang Pha 2.
  - *Brownfield — Giao thức 2 nhánh:*
    - (1) `product-vision.md` đã đạt chuẩn: kế thừa `Main Job`, dùng `Laddering` xếp tính năng mới vào Stage `1..8` (`Little/Micro-Job`), giảm `Consumption Job`, hoặc gắn cờ `Related Job` (`No-Gos` / `/waitlist`) — **cấm nối `HOẶC` vào `Main Job`**, đi thẳng sang Pha 2.
    - (2) `product-vision.md` cũ bẩn hoặc rỗng: **Non-Disruptive Repair** — neo 3 dòng JTBD sạch tạm trong chat để phân tích đúng và hỏi opt-in 1 dòng tại `[GATE]` xem có chuẩn hóa lại `product-vision.md` luôn không.
- **Pha 2 — Solution, Scope & Business (`Adaptive Fan-Out`):** Đọc `.agents/skills/brainstorm/references/01b-scope-risk-ssot.md` + `.brain/docs/system-architecture.md` (nếu có), kết hợp lăng kính phù hợp (`02` AI/LLM; `03` `commercial`/habit; `04` BMC/Chi phí/Giá; `05` `Go/Pivot/Kill`/`10x`/`Moat`/VC; `06` growth/`Cold-Start`/`ICE`):
  - **`<= 1` lăng kính mở rộng (`02` hoặc `03`):** Main Agent làm trực tiếp cùng `01b`.
  - **`>= 2` lăng kính mở rộng cùng lúc (vd: `02` + `03`, hoặc + `05`):** **Cấm** Main Agent đọc gộp trong cùng ngữ cảnh $\rightarrow$ gói kết quả Pha 1 (`<= 20` dòng) gọi song song `2–3` `built-in self` subagents (`Workspace: "inherit"`, chỉ đọc, cấm sửa file), mỗi subagent đọc đúng `1` lăng kính và trả báo cáo `<= 25` dòng `(+)/(-)`.
    - Main Agent đọc `01b`, tổng hợp & lọc xung đột qua `Appetite / No-Gos`, rồi ghi `.brain/docs/product-vision.md` **1 lần duy nhất**.
  - **Thứ tự & Pivot-Back:** `05` chỉ chạy ở Pha 2 sau Pha 1; nếu `05` kết luận `Tarpit/Pivot`, bật **Pivot-Back** cập nhật lại `Job Performer / Main Job` Pha 1 trước khi ghi `product-vision.md`.
- **`Intent-First & Auto-Upgrade Commercial`:** Hồ sơ ghi `"internal"` nhưng User hỏi thương mại hóa/VC/hack growth $\rightarrow$ không chặn, vẫn qua Pha 1 (hoặc kế thừa vision chuẩn / `(P-Targeted)`) rồi nạp `03/04/05/06` ở Pha 2.
  - Hỏi gọn 1 dòng tại `[GATE]`; khi User chốt chuyển `"commercial"`, chạy `node .agents/scripts/ai-native-cli.mjs provision --target . --product-scope commercial` (nếu thiếu framework host thì cập nhật JSON + ghi chú).

## 3. Nhánh `(P-Targeted)` Fast-Path *(Chỉ hỏi riêng BMC/Giá `04`, Hack Growth `06`, hoặc VC Red-Team `05` trên dự án đã có)*
  - Kế thừa `Main Job + Job Performer + No-Gos` từ `.brain/docs/product-vision.md` (hoặc neo 3 dòng JTBD tạm nếu thiếu/bẩn), **bỏ qua `01b`**, không gọi subagent, đọc đúng `1` playbook đích.
  - Chỉ cập nhật đúng SSoT đích (`business-gtm-canvas.md` ghi **1 lần** trạng thái `LOCKED`, mở link `.brain/telemetry/cockpit.html` trên kho gốc; hoặc `/waitlist` / `/gtm`).

## 4. Chốt Phạm Vi & Chuyển Tiếp
- Trình bày rõ **`MLP Now`** vs **`No-Gos`**, đánh giá 2 chiều `(+)/(-)`.
- Sau khi User chốt: cập nhật `.brain/docs/product-vision.md` (`P-Discovery`) hoặc SSoT đích (`P-Targeted`); nếu sản phẩm có UI/luồng tính năng rõ rệt thì gieo bảng `.brain/docs/feature-map.md` với các dòng `F-xx` trạng thái `PLANNED` (cấm tạo file rỗng trên dự án CLI/nội bộ).
- Đẩy `No-Gos`/P2 sang `/waitlist`; chuyển sang `/design`, `/spec-plan` (`Tier 2/3`), làm thẳng (`Tier 1 <= 4 files`), hoặc `/gtm` khi cần Chiến lược Truyền thông. Không sửa tay `.brain/active-context.md`.
