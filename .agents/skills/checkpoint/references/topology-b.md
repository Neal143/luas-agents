# Tham Chiếu `Topology B` — Lưu Mốc Chuẩn

Dự án `Topology B` lưu mã nguồn và `.brain/` trên cùng kho Git bằng **1 commit nguyên tử duy nhất** qua:
```bash
node .agents/scripts/ai-native-cli.mjs checkpoint --title "<Tiêu đề>" --summary "<Tóm tắt>" --push
```
File nháp `.brain/plans/20*.md` được loại trừ khỏi Git qua `.gitignore`; lịch sử Plan gói gọn trong `.brain/plans/INDEX.md` và mốc khôi phục nằm trong `.brain/checkpoints.md` + Git Tag.
