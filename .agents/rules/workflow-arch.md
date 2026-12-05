---
trigger: model_decision
description: Agentic Workflow: Skill-Native, Subagents gọn & YAML <= 90 chars.
---

# Tiêu Chuẩn Kiến Trúc Agentic Workflow (`mod-workflow`)

1. **100% Skill-Native:** Quy trình đặt tại `skills/<name>/SKILL.md` (`name` khớp tên thư mục cha); các phần chi tiết ít dùng đặt trong `references/`.
2. **Bảo Vệ Lệnh Nhạy Cảm:** Skill thay đổi trạng thái Git/lịch sử/triển khai (`/checkpoint`, `/rollback`, `/deploy`) bắt buộc bật `disable-model-invocation: true` và giữ `description <= 90 ký tự`.
3. **Subagents Gọn Context:** Ưu tiên dùng built-in `research`, `self`, `browser`. Nếu tạo custom subagent (như `critic-agent`), bắt buộc đặt `inheritCustomizations: false`, `inheritMcp: false`, khóa rõ danh sách `tools:` tối thiểu và tránh cấp `run_command` khi chỉ cần đọc diff.
4. **Cập Nhật Skill/Rule Gọn:** Khi lập Plan sửa `SKILL.md` hoặc `rules/*.md`, chỉ tóm tắt thay đổi quy tắc cốt lõi (**không** dán lặp toàn văn file `.md` hai lần).
5. **Obsidian Vault / Frontmatter:** Chỉ dùng kiểu dữ liệu phẳng (`Text`, `Number`, `Checkbox`, `Date`, `List`), liên kết qua `[[WikiLink]]` thay vì nhân đôi dữ liệu, tách payload thô lớn ra thư mục phụ và cô lập `.env`/tokens khỏi Git.
