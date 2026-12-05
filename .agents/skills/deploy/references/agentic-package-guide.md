# Hướng Dẫn Phát Hành Gói Sản Phẩm Agentic AI (Nhánh C)

> Tài liệu nạp lười của `/deploy` cho sản phẩm Agentic AI chạy trên Antigravity (ví dụ `<ProductDir>/`), tách biệt hoàn toàn dữ liệu người dùng và hỗ trợ 3 nhóm người dùng cuối.

## 1. Mô Hình 3 Nhóm Người Dùng & Rào Bảo Vệ
- **Nhóm 1 (`Developer`):** Làm việc trên kho dev (`.brain/`, `.agents/`), phát triển sản phẩm trong `<ProductDir>/`; lưu mốc dev bằng `/checkpoint` và xuất bản lõi sạch bằng `/deploy`.
- **Nhóm 2 (`End User`):** Chỉ mở `<ProductDir>/` (không cài `AI-Native-Framework`), không tự sửa vùng lõi, chỉ sử dụng và sinh dữ liệu gốc; tự cập nhật bằng `/update-product`.
- **Nhóm 3 (`Developer + End User`):**
  - `3A` (Máy dev dùng dữ liệu thật): sửa mã trong `<ProductDir>/`, chạy `local-migrate` để đồng bộ khung & migration lên dữ liệu thật của mình; **Dev Guard** tự động chặn `/update-product` tải đè mã đang phát triển khi phát hiện `.brain/project-profile.json` tại thư mục cha.
  - `3B` (Máy phụ chỉ chạy sản phẩm): mở `<ProductDir>/` và cập nhật qua kênh `Private` như Nhóm 2.

## 2. Chế Độ Truy Cập & Câu Hỏi Bắt Buộc Lần Đầu
- Lần đầu thiết lập Nhánh C, AI bắt buộc hỏi rõ Người dùng chọn chế độ nào và giải thích hệ quả:
  1. **`Private GitHub` (Khuyến nghị):** Đóng gói `.zip` + SHA-256 trên GitHub Releases của kho `Private` (hoặc Git Repo tách riêng `Private`). Máy nhận xác thực GitHub 1 lần; token (nếu dùng) đọc từ biến môi trường, tuyệt đối không lưu vào file cấu hình.
  2. **`Public GitHub`:** Bất kỳ ai có liên kết đều tải và đọc được toàn bộ prompt, kỹ năng và mã vận hành sản phẩm; chỉ chọn khi muốn chia sẻ công khai.
  3. **`Offline .zip`:** Xuất ra tệp `.zip` + `.sha256` gửi trực tiếp cho máy khác; giữ kín `100%`, không cần tài khoản GitHub hay Git ở máy nhận.

## 3. Khởi Tạo Bộ Kit Tự Chứa Lần Đầu Trong Sản Phẩm
1. Sao chép `references/product-updater-kit/product-updater.mjs` vào `<ProductDir>/.agents/scripts/product-updater.mjs`.
2. Sao chép `references/product-updater-kit/update-product-skill.md` vào `<ProductDir>/.agents/skills/update-product/SKILL.md`.
3. Tạo `<ProductDir>/.agents/product-distribution.json` khai báo rõ:
   - `productName`, `version`, `corePaths` (vd `[".agents", "docs"]`), `userDataPaths` (vùng dữ liệu gốc bất khả xâm phạm), `scaffoldDir`, `migrationsDir`, `managedUserAssets`, `jsonArrayMerge`, `requiredCoreDirs`, `excludePatterns`.
   - `channel`: `mode` (`private-github` | `public-github` | `offline-zip`), `transport` (`release-zip` | `git-repo`), `repo`, `branch`, `tokenEnvVar` (chỉ ghi tên biến môi trường, `0` giá trị thật).
   - 3 mục tùy chọn: `mcpTemplates` (render đường dẫn máy nhận theo `{{PRODUCT_ROOT}}`), `depBuildSteps` (đệm hash lockfile), `envChecks` (kiểm tra công cụ trên máy nhận).

## 4. Quy Trình 4 Bước Phát Hành & Chuẩn Viết Migration
1. **Đóng gói & Kiểm rò dữ liệu:** Chạy `node <ProductDir>/.agents/scripts/product-updater.mjs pack --version X.Y.Z` để dựng gói sạch, chạy `User-Data Leak Guard` (chặn dữ liệu thật, `.env`, token, đường dẫn máy dev) và `Structure-Change Detector` (nhắc nếu thiếu migration khi đổi/di chuyển thư mục).
2. **Kiểm khói cô lập:** Chạy `node <ProductDir>/.agents/scripts/product-updater.mjs smoke-test --source <duong-dan-zip>` để kiểm cài mới và nâng cấp giữ nguyên `100%` SHA-256 dữ liệu giả lập + tính lũy đẳng.
3. **Xác nhận 1 chạm & Xuất bản:** Trình bày phiên bản, chế độ `Private/Public/Offline`, danh sách migration mới và kết quả kiểm khói -> chờ xác nhận -> đăng GitHub Release (`gh release create`), đẩy Git Repo tách riêng (`--publish-git`) hoặc bàn giao tệp `.zip` + `.sha256`.
4. **Chuẩn viết Migration (`<migrationsDir>/NNN_mo-ta.mjs`):**
   - Đánh số tăng dần `001_...mjs`, `002_...mjs`; xuất hàm `export async function run(productRoot, { cfg })`.
   - Bắt buộc lũy đẳng (idempotent): kiểm tra trạng thái trước khi tạo/di chuyển, tuyệt đối không xóa dữ liệu người dùng; khi đổi tên thư mục đã có trong scaffold thì gộp nội dung từ cũ sang mới thay vì đổi tên trực tiếp.
