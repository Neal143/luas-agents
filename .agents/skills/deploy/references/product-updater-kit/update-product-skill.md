---
name: update-product
description: Cập nhật lõi sản phẩm an toàn, bảo toàn dữ liệu gốc và chạy migration.
disable-model-invocation: true
---

# Cập Nhật Sản Phẩm (`/update-product`)

1. **Kiểm Tra Trước Khi Chạm Đĩa (AI tự chạy ngầm):**
   - Đọc `.agents/product-distribution.json` để xác định kênh cập nhật và vùng dữ liệu gốc.
   - Chạy kiểm tra phiên bản:
     ```bash
     node .agents/scripts/product-updater.mjs update --check
     ```
   - Nếu gặp `DEV_WORKSPACE_DETECTED` (đang mở trên máy phát triển có hồ sơ khung ở thư mục cha):
     dừng tải đè, báo người dùng đây là máy dev và chỉ chạy chế độ đồng bộ cục bộ nếu được xác nhận:
     ```bash
     node .agents/scripts/product-updater.mjs local-migrate
     ```
   - Nếu đang dùng gói ngoại tuyến `.zip`, hỏi đường dẫn tệp `.zip` và truyền `--source "<đường-dẫn>"`.
2. **Xác Nhận 1 Chạm Từ Người Dùng:**
   - Báo rõ phiên bản hiện tại $\rightarrow$ phiên bản mới, vùng dữ liệu người dùng sẽ được giữ nguyên `100%`,
     và dừng chờ người dùng xác nhận đồng ý trước khi cập nhật.
3. **Thực Thi Cập Nhật & Hoàn Nguyên Tự Động:**
   - Sau khi người dùng đồng ý, chạy lệnh:
     ```bash
     node .agents/scripts/product-updater.mjs update [--source "<đường-dẫn>"]
     ```
   - Báo kết quả bằng tiếng Việt đời thường: phiên bản mới, số mục khởi tạo mới, danh sách migration đã chạy,
     thư mục sao lưu tại `.update_backups/` và tình trạng công cụ môi trường.
   - Nếu lỗi, thông báo trạng thái đã tự hoàn nguyên vùng lõi từ bản sao lưu mà không mất dữ liệu gốc.
