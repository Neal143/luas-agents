# Tham Chiếu `Topology A` — Tách Nhánh `git subtree` (`agents-only`)

Mặc định `/checkpoint` trên dự án `Topology A` chạy nguyên tử qua `node .agents/scripts/ai-native-cli.mjs checkpoint` trên nhánh chính (`master`/`main`).
Chỉ sau khi Người dùng yêu cầu và xác nhận rõ việc tách riêng mã nguồn `<ProductDir>/.agents` sang nhánh `agents-only`, AI mới tự chạy ngầm:

1. **Khi dùng chung 1 kho GitHub (`agents-origin` trùng URL với `origin`, hoặc đẩy thẳng lên `origin`):** **Cấm** ghi đè `origin/master` hoặc dùng chung tag `v<Version>` của dự án chính — chỉ đẩy vào nhánh riêng `agents-only` và tag tách riêng `agents-v<Version>`:

```bash
git branch -D agents-only 2>/dev/null || true
git subtree split --prefix="<ProductDir>/.agents" -b agents-only
git push --force origin agents-only:refs/heads/agents-only agents-only:refs/tags/agents-v<Version>
```

2. **Chỉ khi `agents-origin` trỏ tới 1 kho GitHub tách riêng hoàn toàn (khác URL với `origin`)** mới được đẩy nhánh tách vào `master` của kho phụ đó:

```bash
git push --force agents-origin agents-only:refs/heads/master agents-only:refs/tags/v<Version>
```
