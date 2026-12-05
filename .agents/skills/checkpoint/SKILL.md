---
name: checkpoint
description: CHỈ kích hoạt khi người dùng gõ trực tiếp lệnh /checkpoint. Lưu mốc 1 commit.
disable-model-invocation: true
---

# Kỹ Năng Lưu Điểm Khôi Phục Nguyên Tử (`/checkpoint`)

Chạy trước `node .agents/scripts/ai-native-cli.mjs gate` để kiểm cảnh báo `DRIFT_*` (cập nhật docs nếu phát sinh module/env mới hoặc nhiều thay đổi tích lũy), rồi gọi **1 lệnh Node.js duy nhất** (`< 3–5 giây`, **1 commit nguyên tử**, không sửa tay `active-context.md`, không đồng bộ Fleet lặp).
`checkpoint` tự chạy `runFastStaticAudit` chặn lỗi `P0` `FAST_AUDIT_FAILED` và đính kèm `auditAdvisory` nếu còn cảnh báo `P1/P2` mà không chặn lưu nháp `cp-*`/`draft/*`:

```bash
node .agents/scripts/ai-native-cli.mjs checkpoint \
  --title "<Tiêu đề ngắn gọn của cột mốc>" \
  --business-summary "<Tóm tắt giá trị cho PO/PM>" \
  --tech-summary "<Tóm tắt các thay đổi kỹ thuật>" \
  --version "<X.Y.Z nếu nâng version>" \
  --tag "<tag tùy chọn nếu không dùng version>" \
  --close-waitlist "<WL-001 nếu đóng Waitlist>" \
  --scope "<f1,f2 CHỈ truyền nếu có phiên song song đang sửa file khác>" \
  --full-bench \
  --push
```

- `/checkpoint` tự động chụp nhanh chỉ số kỹ thuật (`release-metrics.mjs`) và tái dùng đệm `.brain/telemetry/last-bench.json` (từ `node .agents/scripts/ai-native-cli.mjs bench --record`); dùng `--skip-metrics` để bỏ qua khi lưu mốc khẩn cấp hoặc `--full-bench` để đo sâu trực tiếp.
- Bỏ `--version`, `--tag` và `--push` nếu Người dùng chỉ yêu cầu lưu checkpoint cục bộ (hệ thống tự sinh tag `cp-YYYYMMDD-HHmm` cho `/rollback`). **Bắt buộc hỏi xác nhận 1 câu bằng tiếng Việt đời thường trước khi dùng `--push`** đẩy bản lưu lên kho từ xa.
- Khi đứng trên nhánh nháp (`draft/*`), chỉ tạo mốc cục bộ `cp-...` (không gắn `--version` trước khi gộp nhánh chính; CLI chặn `RELEASE_VERSION_ON_DRAFT_BRANCH`, ngoại lệ dùng `--allow-branch-version`). Trên dự án con, AI nâng version manifest app (`package.json`...) trước khi chạy `--version`.
- Chỉ đọc `references/topology-a.md` khi Người dùng yêu cầu tách nhánh `git subtree` `agents-only` trên dự án `Topology A` (**cấm** dùng `agents-only` ghi đè `origin/master` hay tag `v*` khi dùng chung 1 kho GitHub).
- Đọc thẳng JSON trả về (`commitHash`, `tag`, `version`, `pushed`, `elapsedMs`) và báo cáo ngắn gọn bằng tiếng Việt đời thường cho Người dùng (không trưng cờ CLI).
- **Hướng dẫn Vibe Coder (`Zero-Git`):** Nếu kết quả trả về `gitGuidance`, `cloudBackupNudge` hoặc `draftBranch` (hay Người dùng hỏi Git/GitHub/bản nháp), nạp lười `references/git-vibecoder-guide.md` xử lý phần nền.
  - Nhắc sao lưu 1 lần sau mốc cục bộ đầu tiên (`git-check --snooze` nếu *"Để sau"*), hoặc hỏi áp dụng/hủy bản nháp theo PA3.
