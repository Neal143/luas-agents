# Sổ Tay Phát Hành & Khôi Phục Nhanh (`.brain/docs/deploy-runbook.md`)

> **Bảo mật tuyệt đối & Phân vai:** File này được lưu trong Git. Chỉ ghi **tên biến môi trường** và **lệnh mẫu** (là đặc tả kỹ thuật để **AI tự chạy ngầm sau khi Người dùng xác nhận qua `/deploy`**, không đưa cho Người dùng tự gõ tay), tuyệt đối **`0` mật khẩu, API key, token hay chuỗi kết nối thật**.

## 1. Hình Thái, Kênh Phân Phối & Phiên Bản
- **Hình thái phát hành:** `<Web/Cloud | Binary/Package | Agentic Package>`
- **Chế độ truy cập (nếu Agentic Package):** `<Private GitHub | Public GitHub | Offline .zip | N/A>`
- **Nền tảng / Kênh phân phối:** `<Vercel / Cloudflare / Netlify / Railway | GitHub Releases / Git Repo tách riêng / Offline>`
- **Preview / Staging URL (hoặc Trang tải Release):** `<https://staging.example.com | https://github.com/org/app/releases>`
- **Production URL (nếu Web/Cloud):** `<https://app.example.com | N/A>`
- **Lệnh đóng gói chuẩn (nếu Binary/Package):** `<vd: npm run desktop:dist | N/A>`
- **Phiên bản hiện tại:** `<vX.Y.Z>` | **Trạng thái:** `<Public | Draft/Pre-release>` | **Ngưỡng Rollback (`RTO`):** `<vd: < 5 phút>`

## 2. Danh Sách Tên Biến Môi Trường Bắt Buộc *(Tham chiếu `.env.example`)*
- `DATABASE_URL` • `AUTH_SECRET` • `AI_API_KEY` *(bổ sung tên biến thực tế; không ghi giá trị)*

## 3. Giám Sát Lỗi, Công Tắc Tắt Nóng & `Smoke Check cốt lõi`
- **Kênh Báo Lỗi / Uptime:** `<Sentry / BetterStack / Email / Telegram>`
- **Biến Tắt Nóng (`Kill Switch`):** `<vd: FEATURE_AI_ENABLED=false | MAINTENANCE_MODE=true>`
- **Smoke Check cốt lõi (`2–3` luồng sau phát hành):**
  1. `<Luồng 1: Đăng nhập / mở màn hình chính trả 200 & 0 console.error>`
  2. `<Luồng 2: Tác vụ tạo/lưu cốt lõi hoặc gọi API/AI hoạt động đúng>`

## 4. Quy Trình Rollback 1 Dòng (`Code & DB`)
- **Lùi Code Production:** `<vd: vercel rollback <deployment-url> | netlify api restoreSiteDeploy ... | Tải lại Release cũ / khôi phục .update_backups/>`
- **An toàn DB (`Expand-and-Contract`):** Đảm bảo migration hiện tại chỉ thêm mới (`-- safe-drop` cho bước dọn cũ ở đợt sau) để lùi code về bản trước không bị lỗi thiếu cột.

## 5. Nhật Ký Phát Hành Gần Nhất *(Cuốn Chiếu `<= 10 dòng`)*
- `<DD/MM/YYYY HH:mm>` — `<vX.Y.Z>` — Staging/Prod OK — Smoke test HTTP 200 & Browser `0 console.error`.
