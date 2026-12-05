---
name: rollback
description: CHỈ kích hoạt khi người dùng gõ trực tiếp lệnh /rollback. Khôi phục Phân vùng 1.
disable-model-invocation: true
---

# Kỹ Năng Khôi Phục Mã Nguồn Cô Lập (`/rollback`)

> **Bất biến:** Chỉ hoàn tác **Phân vùng 1** (`partition1Paths` trong `.brain/project-profile.json`), tuyệt đối bảo toàn Phân vùng 0 (`.brain/`, `AGENTS.md`).

1. AI tự đọc 40 dòng đầu `.brain/checkpoints.md` (hoặc tự chạy ngầm `git for-each-ref --sort=-creatordate --count=10 --format="%(refname:short)" refs/tags`) để xác nhận mốc `<ref>` (Tag hoặc Commit Hash) và phạm vi file cần hoàn tác với Người dùng.
2. Chỉ sau khi Người dùng chốt mốc và xác nhận hoàn tác, AI mới tự chạy ngầm lệnh khôi phục theo đường dẫn Phân vùng 1:
   ```bash
   node .agents/scripts/ai-native-cli.mjs rollback --to "<tag-hoặc-hash>"
   ```
   (Hoặc đọc [references/topology-a.md](references/topology-a.md) / [references/topology-b.md](references/topology-b.md) nếu chỉ khôi phục riêng 1 file lẻ; nếu trả về `gitGuidance`, nạp lười `../checkpoint/references/git-vibecoder-guide.md` để giải thích bằng tiếng Việt đời thường).
