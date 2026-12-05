# Sổ Tay Git & GitHub Đời Thường Cho Vibe Coder (`Lazy-Load`)

> **Quy tắc phân vai & Cổng xin phép:** AI chạy ngầm **100% lệnh Terminal** (`git`, `gh`, `winget`, `xcode-select`) — không bảo Người dùng mở Terminal gõ lệnh. Các lệnh chỉ đọc/kiểm tra (`git status/diff/log`, `git-check`, `node --test`, `gate/audit/context/doctor`) luôn tự chạy thẳng không hỏi thừa.
> **Bắt buộc hỏi xác nhận 1 câu bằng tiếng Việt đời thường trước** mọi thao tác chạm hệ điều hành (cài phần mềm), tài khoản/kho từ xa (đăng nhập, tạo kho, kéo/đẩy/gộp mạng) hoặc quay lui/xóa nhánh nháp.

---

## 1. Từ Điển Đời Thường (Không Dạy Thuật Ngữ Cho Người Dùng)
| Thuật ngữ kỹ thuật | Nói với Người dùng | Thuật ngữ kỹ thuật | Nói với Người dùng |
| :--- | :--- | :--- | :--- |
| Git Repository (`.git`) | Kho lưu lịch sử trên máy | Commit / Checkpoint | Bản lưu mốc an toàn |
| Remote `origin` (GitHub) | Kho sao lưu riêng tư trên mạng | Push / Pull | Đẩy bản lưu lên mạng / Kéo bản mới về |
| Branch (`draft/*`) | Bản nháp tách riêng | Merge | Áp dụng bản nháp vào bản chính |
| Conflict | Xung đột nội dung giữa 2 bản sửa | Rollback | Quay về bản ổn định cũ |

---

## 2. Xử Lý 17 Mã Lỗi & Tình Huống (`AUTO_FIXABLE` vs. `USER_ACTION_REQUIRED`)

### Nhóm `AUTO_FIXABLE` (AI tự xử lý hoặc hỏi 1 câu)
1. **`NOT_A_GIT_REPO`:** Chạy `git init`, đảm bảo `.gitignore` loại trừ `.env*`, `sandbox-data/`, `.brain/telemetry/*.json`, rồi tiếp tục `/checkpoint`.
2. **`GIT_IDENTITY_MISSING`:** Hỏi đúng 1 câu: *"Bạn muốn ghi tên và email nào làm tác giả cho các bản lưu?"* $\rightarrow$ tự chạy `git config user.name` & `git config user.email`.
3. **`NO_COMMITS_YET`:** Giải thích dự án chưa có bản lưu nào và đề xuất chạy `/checkpoint` để tạo mốc đầu tiên.
4. **`DIRTY_TREE`:** Đề xuất gói thay đổi hiện tại bằng `/checkpoint` trước khi chuyển mốc hoặc gộp bản nháp.
5. **`NO_REMOTE_ORIGIN` (khi `ghAuthenticated === true`):** Hỏi 1 câu chọn kho **Riêng tư (Private — Khuyến nghị)** hay Công khai $\rightarrow$ tự chạy `gh repo create <ten-du-an> --private --source=. --remote=origin --push`.
6. **`ON_DRAFT_BRANCH`:** Xem Mục 4 (*Bản nháp tách riêng PA3*).

### Nhóm `USER_ACTION_REQUIRED` (Hướng dẫn từng bước <= 4 gạch đầu dòng)
7. **`GIT_NOT_INSTALLED`:**
   - Windows: Hỏi xác nhận 1 câu đời thường trước rồi AI tự chạy ngầm `winget install --id Git.Git -e --accept-source-agreements --accept-package-agreements` (nếu máy thiếu `winget` hoặc Người dùng muốn cài thủ công, gửi link đồ họa `https://git-scm.com/downloads` để bấm Next), sau đó mở lại Antigravity.
   - macOS: Hỏi xác nhận 1 câu đời thường trước rồi AI tự kích hoạt hộp thoại bằng lệnh ngầm `xcode-select --install` — Người dùng chỉ bấm **Install** trên cửa sổ hiện lên (không bảo Người dùng mở Terminal gõ lệnh).
8. **`GH_NOT_AUTH` / Nối lần đầu khi máy có `gh`:**
   - Hỏi xác nhận 1 câu đời thường trước rồi AI tự chạy ngầm `gh auth login --hostname github.com --git-protocol https --web`.
   - Đọc mã **8 ký tự** (ví dụ `ABCD-1234`) đưa cho Người dùng mở trình duyệt dán vào xác nhận $\rightarrow$ AI tự tạo kho `--private` và đẩy lên.
9. **`NO_REMOTE_ORIGIN` (máy chưa có `gh` hoặc chưa muốn cài):**
   - Bước 1: Mở `github.com/new` đăng nhập tài khoản GitHub.
   - Bước 2: Đặt tên dự án, chọn **Private**, **tuyệt đối KHÔNG tích vào ô "Add a README file"**, bấm **Create repository**.
   - Bước 3: Copy đường dẫn `https://github.com/<ten>/<du-an>.git` dán vào chat $\rightarrow$ AI tự chạy `git remote add origin` và đẩy lên.
10. **`AUTH_FAILED`:** Phiên đăng nhập hết hạn; hỏi xác nhận 1 câu đời thường trước rồi AI tự chạy lại ngầm `gh auth login --web` (nếu có `gh`) hoặc mời Người dùng bấm đăng nhập trên cửa sổ Git Credential Manager vừa hiện lên.
11. **`UNRELATED_HISTORIES`:** Xảy ra khi kho trên web lỡ tạo sẵn `README`. Hỏi Người dùng bằng tiếng Việt đời thường chọn: (a) Kéo gộp file `README` về trước (AI tự chạy ngầm `git pull origin main --allow-unrelated-histories`) hoặc (b) Tạo kho mới hoàn toàn trống.
12. **`REMOTE_AHEAD_CONFLICT`:** Máy khác hoặc web đang có bản mới hơn. Hỏi Người dùng xác nhận bằng tiếng Việt đời thường trước khi AI tự chạy ngầm `git pull --rebase origin <nhánh>` để gộp an toàn rồi đẩy lại.
13. **`PUSH_SECRET_BLOCKED`:** GitHub chặn vì thấy khóa API/mật khẩu trong bản lưu. Nhắc thu hồi/đổi khóa mới ngay, đưa khóa vào `.env`, rồi tách sạch khỏi lịch sử trước khi đẩy lại.
14. **`LARGE_FILE_BLOCKED` & `DETACHED_HEAD`:**
    - `LARGE_FILE_BLOCKED`: Chỉ ra tên tệp `> 100 MB`, đề xuất dời sang `sandbox-data/` hoặc thêm vào `.gitignore`.
    - `DETACHED_HEAD`: Đề xuất quay về nhánh chính hoặc tạo bản nháp mới giữ nguyên công việc đang mở.
15. **`FILE_LOCK_BLOCKED`:**
    - Xảy ra trên Windows khi bản xem thử/ứng dụng đang mở tệp nên `git checkout`/`merge`/`branch -D` bị `EBUSY`/`EPERM`/`unable to unlink`. **Cấm dùng `git checkout -f`**.
    - Nếu đang dở `merge`, **hỏi xác nhận 1 câu bằng tiếng Việt đời thường trước khi chạy ngầm `git merge --abort`**, kiểm tiến trình chỉ đọc giữ khóa và tắt qua `manage_task` (hoặc hỏi User đóng cửa sổ ứng dụng) trước khi thử lại.
16. **`SSL_PROXY_CONFLICT`:**
    - Xảy ra trên Windows khi proxy hoặc phần mềm quét HTTPS dùng chứng chỉ chưa nằm trong kho chứng chỉ Windows (`SEC_E_UNTRUSTED_ROOT` / `x509`). Hỏi xác nhận 1 câu rồi trợ lý chạy ngầm Git kèm OpenSSL đọc tệp chứng chỉ proxy sẵn có (hoặc tắt tạm VPN/quét HTTPS rồi thử lại; tuyệt đối không tắt kiểm tra chứng chỉ TLS).

---

## 3. Nhắc Sao Lưu Mạng Sau Checkpoint Cục Bộ Đầu Tiên
- Khi `checkpoint` cục bộ thành công mà `cloudBackupNudge` bật (`shouldNudgeCloudBackup === true`, chưa từng nhắc và chưa snooze):
  - Đánh dấu đã nhắc bằng `node .agents/scripts/ai-native-cli.mjs git-check --mark-prompted`.
  - Nhắn nhẹ 2 dòng: *"Bản lưu này hiện mới nằm trên máy bạn. Bạn có muốn tôi dẫn thiết lập sao lưu miễn phí lên kho riêng tư trên mạng (GitHub) không? (Trả lời **'Có'** để làm ngay, hoặc **'Để sau'** để không nhắc lại)."*
  - Nếu Người dùng chọn *"Để sau"*, chạy `node .agents/scripts/ai-native-cli.mjs git-check --snooze`.

---

## 4. Luồng Bản Nháp Tách Riêng Có Điều Kiện (`PA3`) & Bàn Giao Nghiệm Thu (`Ready-to-Review Handover`)
- **Khi nào KHÔNG tách nhánh (`DOCS_ONLY_NO_P1`, `PARALLEL_LOCKS_ACTIVE` & `Auto-Skip`):** Dự án `internal` sửa nhỏ `Tier 1 <= 4 files`, có phiên song song giữ khóa (`activeLocks > 1`), hoặc **chỉ sửa tài liệu `.brain/*`/`AGENTS.md` (không chạm Phân vùng 1)** $\rightarrow$ làm thẳng trên `main`/`master`, **không** tách `draft/*`.
- **Khi nào đề xuất tách `"Bản nháp tách riêng"` (`draft/<slug>`):**
  1. Dự án đã phát hành có người dùng thật (`.brain/docs/deploy-runbook.md` hoặc `productScope === "commercial"` nối auto-deploy) và sắp làm `Tier 2/3` / Vùng Rủi Ro Cao chạm Phân vùng 1; HOẶC
  2. Dự án nội bộ (`internal`) sắp làm `Tier 2/3` chạm Phân vùng 1 (`TIER23_P1_SCOPE`), chạm vùng chưa có lá chắn test (`untestedTargetSeam` / `UNTESTED_SEAM`), hoặc Người dùng muốn thử nghiệm hướng mới nhiều rủi ro / dựng Living Prototype Mức 2.
- **Thao tác an toàn & Chốt `Ready-to-Review Handover` theo 7 tình huống `(a)..(g)`:**
  - *Kiểm an toàn trước khi tách `draft/<slug>`:* Working tree sạch hoặc **chỉ** bẩn `.brain/docs/*` của tác vụ vừa chốt từ `/design` $\rightarrow$ cho tách mang thẳng sang `draft/<slug>`; bẩn mã Phân vùng 1 không liên quan $\rightarrow$ nhắc `/checkpoint` bản chính trước; có `activeLocks` phiên khác $\rightarrow$ **cấm** đổi nhánh.
  - *Bắt buộc mở sẵn trước khi hỏi review (`Ready-to-Review Handover` — bỏ qua server cho `Tier 1` trên `main`):* Chạy `git-check --fast` đọc `reviewHandover.surface` và bàn giao đúng bề mặt:
    - **(a) `WEB_DEV`/`STATIC_HTML`:** bật preview nền (`IsDaemon: true`, kiểm HTTP `200`), gửi URL tới đúng route + ảnh `1440x900`/`390x844` + `2–3` bước bấm thử;
    - **(b) Mobile:** mặc định gửi ảnh `390x844`, chỉ mở HTTPS Preview URL/LAN + QR khi User cần chạm tay thật (nhãn `[XEM THỬ]`);
    - **(c) App có Auth/DB thật:** chạy với DB tạm `sandbox-data/` + dữ liệu mẫu (nhãn `[XEM THỬ — DỮ LIỆU MẪU]`), không chạm dữ liệu thật;
    - **(d) `CHROME_EXTENSION` / `DESKTOP_APP`:** Desktop kiểm bản Tray đang chạy + mở cô lập `--user-data-dir`/port riêng; Extension build unpacked + đường dẫn copy + đúng `3` bước Reload trên `chrome://extensions`;
    - **(e) `DOCS_ONLY`:** `0` bật server, trả bảng Delta đời thường `5–8` dòng + mục cần chốt;
    - **(f) `CLI_OR_LIB` / Logic nền:** `0` bật server thừa, trả Biên lai thực chứng `Trước -> Sau` (`X/X` test PASS, ví dụ đầu vào/ra, vùng test chưa phủ);
    - **(g) Quay lại nhánh nháp cũ (`"Xem thử bản nháp"`):** tóm tắt `< 15` dòng (`git log main..HEAD`, `diff --stat`, `status`) rồi mở đúng bề mặt `(a)..(f)`.
  - *Đầu phiên mới (`PreInvocation` 1x) & cuối `/build`:* Tự phát hiện `draft/*` (`< 1ms`), nêu mức hoàn tác (**Cửa 2 chiều** vs **Cửa 1 chiều**) và phạm vi ảnh hưởng sản phẩm trước khi hỏi qua 3 lựa chọn **"Xem thử bản nháp"**, **"Áp dụng vào bản chính"**, **"Hủy bản nháp"**.
  - *Quy tắc lưu mốc trên nhánh nháp & nâng version:* Trên `draft/*`, `/checkpoint` chỉ lưu mốc cục bộ `cp-...`, không gắn `--version` (CLI chặn `RELEASE_VERSION_ON_DRAFT_BRANCH`, ngoại lệ `--allow-branch-version`). Trên dự án con, nâng version trong manifest app trước khi `/checkpoint --version` trên nhánh chính.
  - *Dừng preview daemon & xử lý khóa tệp Windows trước Git:* Trước mọi `git checkout` / `merge` / `branch -D` khi **Áp dụng** hoặc **Hủy**, gọi `manage_task (list -> kill)` dừng hết preview daemon; kiểm sạch tree, bảo vệ `.brain/*`.
    - Khi **Áp dụng**: gộp (`git merge --no-ff`) + xóa nhánh nháp (`git branch -d`) và đẩy lên mạng; nếu **Hủy**: xác nhận lần cuối, cất ý còn dùng sang `/waitlist` rồi `git branch -D`.
    - Nếu gặp `FILE_LOCK_BLOCKED` (Mục 2 #15) cấm `git checkout -f`; nếu gặp `MERGE_CONFLICT`, chạy `git merge --abort`, bảo toàn `.brain/*` và dịch từng phần xung đột để User chọn.

---

## 5. Đóng Gói & Bàn Giao Dự Án Đa Máy (`PA1` — Remote Control / 2 Máy Windows)
- **Pha 1 — Trên Máy A (đóng gói & giải phóng CPU):**
  1. Dừng các tiến trình xem thử/dev server nền của dự án qua `manage_task (list -> kill)`.
  2. Chưng cất 6 mục vào `.brain/handoff/session.md` (`<= 32 KB`, chỉ nêu sự thật & con trỏ `.brain/docs/*`) và chọn lọc tối đa vài tệp `.md`/`.txt` giá trị cao (`--artifacts`, tổng toàn gói `<= 100 KB`, **cấm** `transcript*.jsonl`, ảnh/video nhị phân, `.env`, `sandbox-data/`).
  3. Chạy `node .agents/scripts/ai-native-cli.mjs git-check --handoff-pack --fast` (nếu báo `HANDOFF_SECRET_BLOCKED` hoặc `TOPOLOGY_A_BRAIN_OUTSIDE_REPO` thì xử lý sạch trước khi đẩy).
  4. Hỏi xác nhận **1 câu** tiếng Việt đời thường (`No-Go 5`) kèm tóm tắt 5 dòng: nếu code sạch chọn `/checkpoint --push`; nếu đang sửa dở/WIP hoặc đang ở nhánh nháp thì commit lên `draft/handoff-*` (hoặc giữ nguyên nhánh `draft/*`) và `git push -u origin <nhánh>` lên kho Private.
  5. Chốt sau khi đẩy xong: nhắc User tự chép `.env` (nếu dự án có biến trong `envKeys`) qua kênh riêng, và **đóng cửa sổ dự án này trên Máy A** để thực sự giải phóng CPU của Language Server.
- **Pha 2 — Trên Máy B (nhận bàn giao & tiếp nối sạch `git status`):**
  1. Kéo kho từ GitHub về đúng nhánh bàn giao (khi User nhắn *"Kéo dự án X về làm tiếp"*, hỏi xác nhận thư mục lưu rồi chạy `gh repo clone` + `git checkout <nhánh>`).
  2. Nhắc User đặt `.env` (nếu cần) vào thư mục và bấm `File -> Open Folder` mở dự án trong Antigravity.
  3. Ở tin nhắn đầu tiên (hoạt động cả khi Máy B chưa cài Kho Khung Gốc), `pre-invocation-check.mjs` tự phát hiện `.brain/handoff/latest.json` (`READY_TO_RESUME`), báo biến `.env` còn thiếu hoặc dữ liệu `sandbox-data/` cần tạo mẫu lại.
     - Sau khi User đồng ý tiếp tục, chạy `node .agents/scripts/ai-native-cli.mjs git-check --handoff-ack <handoffId>` lưu xác nhận cục bộ vào `.brain/telemetry/handoff-ack.json` (`0` bẩn `git status`).
