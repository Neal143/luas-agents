# Bản Đồ Kiến Trúc & Tiếp Nhận: Lụa's agents (Topology A)

- **Phân vùng 0 (Dev Brain & Khung):** `AGENTS.md`, `.brain/`, `.agents/` (lưu ý: `.agents/` ở root thuộc Tầng 0 của Khung, `lua-agents/.agents/` thuộc Tầng 1 mã nguồn sản phẩm)
- **Phân vùng 1 (Mã nguồn):** `lua-agents`
- **Phân vùng 2 (Dữ liệu/Sandbox):** `sandbox-data`
- **Bootstrap Khung AI-Native (App-First):** Đọc [`.agents/rules/core-kernel.md`](.agents/rules/core-kernel.md) & [`.agents/skills/`](.agents/skills/); **Agent** tự chạy nội bộ `node .agents/scripts/ai-native-cli.mjs context` & `gate` qua `run_command` (chạm OS/global/remote/deploy hay `/rollback`/`--force`/xóa nhánh phải hỏi User xác nhận trước). User (`Vibe Coder`) thao tác qua chat/`Proceed`/`/skill` — không bảo User gõ CLI vận hành khung (không hạn chế sản phẩm đích là CLI/SDK).
- **Lõi bất biến (portable 100%):** `.brain/*`, `.agents/rules/core-kernel.md`, `.agents/skills/*`, `.agents/scripts/core-utils.mjs`, `.agents/scripts/ai-native-cli.mjs`, `.agents/scripts/cli-provision.mjs`, `.agents/scripts/gate-checks.mjs`, `.agents/scripts/audit-checks.mjs`, `.agents/scripts/audit-intent.mjs`, `.agents/scripts/release-metrics.mjs`, `.agents/scripts/git-advisor.mjs`, `.agents/scripts/impact-engine.mjs`.
- **Adapter Antigravity (không cắm trực tiếp sang nền tảng khác):** `.agents/hooks.json`, `plan-approval-gate.mjs`, `pre-invocation-check.mjs`, `stop-telemetry-trigger.mjs`, frontmatter `critic-agent`.
- **Hồ sơ SSoT:** [`.brain/active-context.md`](.brain/active-context.md) | [`system-architecture.md`](.brain/docs/system-architecture.md) | [`feature-map.md`](.brain/docs/feature-map.md) | [`project-profile.json`](.brain/project-profile.json)
