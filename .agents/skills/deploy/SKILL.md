---
name: deploy
description: Cổng an toàn Go-Live mỏng: Pre-deploy, ủy quyền deploy, Smoke Test & Runbook.
disable-model-invocation: true
---

# Kỹ Năng Phát Hành Lên Môi Trường Chạy Thật (`/deploy`)

> **Kỷ luật cốt lõi (`Delegate, Don't Wrap`):** Không tự viết CLI/script bọc Vercel, Cloudflare, Netlify, Railway hay GitHub Releases; chỉ chạy lớp kiểm an toàn mỏng, gọi thẳng CLI/plugin nền tảng có sẵn, kiểm chứng thực tế và ghi sổ tay không chứa bí mật.
> Không kích hoạt cho dự án `internal` cục bộ nếu chưa có nhu cầu phát hành cho người dùng bên ngoài hoặc nhiều máy.

1. **Bước 1 — Pre-Deploy Guard & Phiên Bản Bất Biến (`Immutable Version`):**
   - Chạy `node .agents/scripts/ai-native-cli.mjs gate` và `node .agents/scripts/ai-native-cli.mjs audit --exec` (`0` lỗi `P0`, xử lý `P1` `LICENSE_COPYLEFT_RISK`/`UNSAFE_DROP_MIGRATION`, đủ `.env.example` & `04-production-readiness.md`). Kiểm đang ở nhánh chính (`!isDraftBranch`).
   - Nếu cần nối GitHub mà mới lưu cục bộ, chạy `node .agents/scripts/ai-native-cli.mjs git-check` và nạp lười `../checkpoint/references/git-vibecoder-guide.md`.
   - **Lần đầu chưa có `.brain/docs/deploy-runbook.md`:** AI tự dò `package.json` scripts (`desktop:dist`/`build`...) hoặc `.agents/product-distribution.json`, chỉ hỏi gọn `1` chạm bằng tiếng Việt đời thường để Người dùng chốt **Hình thái phát hành** (`Web/Cloud` vs `Binary/Package` vs `Agentic Package`).
   - **Nếu chọn `Agentic Package`:** Nạp lười `references/agentic-package-guide.md`; lần đầu bắt buộc hỏi rõ chế độ truy cập (`Private GitHub` | `Public GitHub` kèm cảnh báo lộ lõi | `Offline .zip`) và khởi tạo Bộ Kit Tự Chứa (`references/product-updater-kit/`).
   - **Nếu đã có `deploy-runbook.md`:** Kiểm tra **`Immutable Version`** và `manifest version == tag` — cấm đóng gói hoặc đẩy trùng số version đang ở trạng thái `Public`:
     - Bắt buộc nâng `SemVer` trong manifest app rồi chạy `node .agents/scripts/ai-native-cli.mjs checkpoint ... --version X.Y.Z` trước.
     - Nếu đồng thời đẩy từ xa sau khi xác nhận 1 chạm thì ưu tiên `--push` qua `ai-native-cli.mjs` (**không** tự gõ `git push` trần dễ vướng `schannel`/proxy; nếu bắt buộc chạy tay trên Windows có proxy phải thêm `-c http.sslBackend=openssl`).
     - Chỉ cho build lại cùng số version khi bản đó đang ở trạng thái `Draft/Pre-release`.
2. **Bước 2 — Ủy Quyền Phát Hành (`Staging / Build` + Xác Nhận `1` Chạm):**
   - *(Bước 1 kiểm tra `gate`, `audit --exec`, `git-check` và Bước 3 kiểm `HTTP 200`, `browser` luôn do AI tự chạy thẳng; nếu thiếu CLI nền tảng hoặc chưa đăng nhập thì hỏi xác nhận 1 câu đời thường trước khi AI tự cài/kích hoạt đăng nhập trình duyệt).*
   - **Nhánh A (`Web/Cloud`):** AI tự chạy ngầm CLI/plugin (`vercel`, `wrangler`/`cf`, `netlify`, `railway`...) đẩy **Preview / Staging** trước $\rightarrow$ **dừng hỏi xác nhận 1 chạm** (URL Staging + tác động DB migration) $\rightarrow$ AI tự chạy ngầm đẩy **Production**.
   - **Nhánh B (`Binary/Package` — Desktop `.exe`/`.dmg`, Mobile APK/IPA, CLI, Extension):** AI tự chạy ngầm lệnh đóng gói chuẩn trong runbook (hoặc kích hoạt CI theo tag `vX.Y.Z`) $\rightarrow$ **dừng hỏi xác nhận 1 chạm** (tên file artifact, dung lượng, version mới, Release Notes).
     - Sau khi User xác nhận, AI tự chạy ngầm xuất bản qua `gh release create vX.Y.Z <artifact> --notes ...` (hoặc Store/Registry).
     - **Lưu ý proxy Windows:** Nếu `gh` báo `x509: certificate signed by unknown authority` trong sandbox proxy, **dừng** thử `gh auth login` (do Go TLS trên Windows không đọc `SSL_CERT_FILE`), chuyển thẳng sang báo đường dẫn artifact cục bộ + hướng dẫn kéo thả lên trang Releases trình duyệt hoặc chạy `gh release create` ở terminal ngoài sandbox.
   - **Nhánh C (`Agentic Package` — Sản phẩm Agentic AI chạy trên Antigravity):**
     - AI tự chạy ngầm `node <ProductDir>/.agents/scripts/product-updater.mjs pack --version X.Y.Z` để đóng gói sạch lõi + SHA-256, chạy `User-Data Leak Guard` và dò đổi cấu trúc.
     - **Dừng hỏi xác nhận 1 chạm** (chế độ `Private/Public/Offline`, danh sách migration, file `.zip`) $\rightarrow$ xuất bản qua Releases `.zip`, Git Repo tách riêng hoặc bàn giao tệp cục bộ.
3. **Bước 3 — Post-Deploy Smoke Test:**
   - **Nhánh A (`Web/Cloud`):** Kiểm `HTTP 200` / healthcheck và gọi `browser` subagent (`Model: "flash"`, `1440x900` & `390x844`) kiểm `0 console.error` + ưu tiên chạy `2–3` bước `Smoke Check cốt lõi` khai báo trong `.brain/docs/deploy-runbook.md` (fallback `1` luồng lõi nếu chưa khai báo).
   - **Nhánh B (`Binary/Package`):** Xác minh file artifact mới sinh đúng version mới (không còn stale), kiểm khởi chạy theo `Smoke Check cốt lõi` (nếu có)/test bản đóng gói và xác nhận link tải công khai trả `200`. Nếu lỗi, dừng phát hành hoặc chạy Rollback/Thu hồi ở Bước 4.
   - **Nhánh C (`Agentic Package`):** Chạy ngầm `node <ProductDir>/.agents/scripts/product-updater.mjs smoke-test --source <zip>` kiểm thử 2 kịch bản (cài mới + nâng cấp bảo toàn `100%` SHA-256 dữ liệu giả lập + migration lũy đẳng), đối chiếu `Smoke Check cốt lõi` và ghi nhận đường lùi `.update_backups/`.
4. **Bước 4 — Cập Nhật Sổ Tay Phát Hành (`.brain/docs/deploy-runbook.md`):**
   - Nếu chưa có `.brain/docs/deploy-runbook.md`, nạp lười `references/deploy-runbook-template.md` tạo mới (và nhắc lưu commit sạch).
   - Nếu đã có, dùng `edit_file` (cấm `Overwrite=true`) cập nhật hình thái, trạng thái (`Public | Draft/Pre-release`), lệnh đóng gói/kênh phân phối, mốc version, **tên biến môi trường** (`0` bí mật/token), kênh Alerting/Kill Switch, `Smoke Check cốt lõi` và lệnh Rollback/Thu hồi 1 dòng.
   - Sau khi ghi `.brain/docs/deploy-runbook.md`, chạy ngầm lại `node .agents/scripts/ai-native-cli.mjs audit --exec --write-state` xác nhận runbook sạch bí mật & đồng bộ, gộp commit sạch (cùng đổi version nếu có) rồi đẩy qua `checkpoint` / `-c http.sslBackend=openssl` thay vì để working tree dôi dư. Không sửa tay `.brain/active-context.md`.
