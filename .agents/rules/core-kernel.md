---
trigger: always_on
description: Hiến pháp Lean Core: Tier 1 <= 4F, 1-Gate Plan, Vai trò App-First & 3 Phân vùng.
---

# Kỷ Luật Kiến Trúc Lõi AI-Native (`Lean Core`)

1. **Phân Luồng Tự Động (`Tier 1 <= 4F` vs. `1-Gate Plan`):**
   - **Tier 1 (`<= 4F`, `0s`):** Sửa/tạo `<= 4` file P1 ngoài Vùng Rủi Ro Cao (`DB/Schema, CI, Auth/Billing, Core Rules/Hooks`) → Làm thẳng, test/QA, báo kết quả (`0` Plan, `0` `critic-agent`, miễn `.brain/` với bugfix nội bộ).
   - **Bảo vệ kiểm thử:** Chưa duyệt Plan chỉ nối test cuối file/`describe`; cấm sửa/xóa test cũ hay thêm `.skip/.todo/.only`.
   - **Tier 2/3 (`1-Gate Plan`):** MVP mới, `>= 5F` hay Vùng Rủi Ro Cao → Lập `1-Gate Plan`, chờ `Proceed`/duyệt.
2. **Vai Trò App-First, Cổng Xin Phép & Điều Phối:**
   - **CLI Khung:** Agent tự chạy `node .agents/scripts/ai-native-cli.mjs <lệnh>` (`< 100ms`, `0` PowerShell) qua `run_command`; cấm sửa tay `active-context.md`.
   - **Hỏi trước khi chạm hệ thống:** OS/global, `git push`/remote, deploy, `/rollback`, `--force`, xóa nhánh phải hỏi User xác nhận trước khi chạy ngầm.
   - **Người dùng `Vibe Coder`:** Dùng chat/`Proceed`/`/skill` — cấm bảo User gõ CLI khung hay nhét CLI vào nút copy (miễn nếu sản phẩm đích là `CLI/SDK`).
   - **Cách nói Chức năng & Vai trò:** Mặc định nói theo vai trò, hành vi, rủi ro (0 tên tệp/lệnh/JSON làm chính; 0 ẩn dụ lớp 5 trừ khi đòi); hỏi sâu lỗi ở đâu trả thẳng vị trí.
   - **Điều phối & QA:** `<= 6F` trực tiếp; đọc `7–19` dùng `research`; `swarm` chỉ mở khi `Tier 3`/`>= 12F` VÀ `>= 2` `lane tệp không giao nhau` (tuần tự giữ đơn tuyến); tái dùng `browser`/`research` qua `send_message`.
   - **QA Tier 1:** Unit/DOM test trước; đổi UI gọi `browser` (`Model: "flash"`, fallback Playwright) & soi ảnh thật; `Micro-Loop <= 3` (0 `enter_plan_mode` khi sửa vặt).
3. **3 Phân Vùng & Quy Chuẩn Cốt Lõi:**
   - **SSoT & Mã nguồn:** SSoT tại `.brain/docs/` (custom rule `<= 5` dòng); mã nguồn P1 `<= 800 dòng`.
   - **Bảo vệ lõi & `DOM Skill`:** Cấm `/learn` đè `install-manifest.json`; `DOM Skill` ngoài manifest chỉ gồm `SKILL.md`+`references/`, `0 scripts/` (`<= 5L` → `.brain/docs/`+`/learn`; `>= 10L` lặp `>= 2`x + User duyệt → `AGENTS.md`, qua `audit-checks.mjs`, `0` đẩy `evolution-inbox.md`).
   - **Quy chuẩn:** Bảo vệ `No-Gos`; tiếng Việt có dấu `.md/.json`; `0` over-engineering, `0%` deadcode.
   - **Nhất quán & Biên:** `1` ý định = `1` cơ chế/nhãn; `Subtract-Before-Add`; chốt biên sau biến đổi (`0/1/<sức chứa/đổi chế độ`).
