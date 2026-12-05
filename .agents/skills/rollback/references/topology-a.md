# Rollback Cô Lập Cho `Topology A`

- **Toàn bộ Phân vùng 1 (`partition1Paths` trong `.brain/project-profile.json`, vd `<ProductDir>/.agents` hoặc `<ProductDir>`) — sau khi Người dùng xác nhận mốc, AI tự chạy ngầm:**
  ```bash
  node .agents/scripts/ai-native-cli.mjs rollback --to "<ref>"
  ```
- **Chỉ 1 tệp cụ thể (AI tự chạy ngầm sau khi Người dùng xác nhận):** `git checkout <ref> -- "<p1-path/to/file>"`.
- **Tuyệt đối không** dùng `git reset --hard` làm mất lịch sử `.brain/`.
