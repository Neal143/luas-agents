# Rollback Cô Lập Cho `Topology B`

- **Toàn bộ Phân vùng 1 (`partition1Paths`):** Sau khi Người dùng xác nhận mốc, AI tự chạy ngầm `node .agents/scripts/ai-native-cli.mjs rollback --to "<ref>"`.
- **Chỉ 1 tệp hoặc 1 thư mục con (AI tự chạy ngầm sau khi Người dùng xác nhận):** `git checkout <ref> -- "<path/to/file-or-dir>"`.
- Toàn bộ Phân vùng 0 (`.brain/`, `AGENTS.md`) được giữ nguyên 100%.
