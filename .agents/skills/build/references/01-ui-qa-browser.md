# Hồ Sơ QA Giao Diện Web/PWA (`browser` — Lớp 2)

> Nạp lười khi sửa UI Web/PWA trên Antigravity App (`v2.30+`). Gọi `browser` subagent (`Model: "flash"`, không dò CLI trước) song song với Lớp 1 tại các viewport khai báo (`Web responsive`: `1440x900` & `390x844`; **cấm tiêm `page.evaluate`** vì sandbox chặn `EVALUATE_UNSUPPORTED_IN_SANDBOX`).

## 1. Giao Thức `2-Part Blind-First`
- **Phần A — Đặt đầu prompt (kiểm đối kháng mù, cấm nhét lỗi vào `(Note: ...)` dưới `PASS`):**
  - Liệt kê thô nhãn/nút của mọi khối anh em (lệch hoặc thiếu $\rightarrow$ `FAIL`).
  - Kiểm nút trùng/vô dụng theo từng thiết bị (`Subtract-Before-Add`).
  - **Soi Hình Học & Độ Cân Đối (`Visual Geometry Sweep`):** ô nhập/nút giãn rộng bất thường (`width: 100%`) hoặc nút ngắn gãy `2` dòng; đệm trên/dưới lệch rõ rệt hoặc chữ/pill chạm sát viền kẻ; thứ bậc chữ/số liệu dồn bẹt `1` dòng.
  - Nếu có CRUD hoặc đổi chế độ, xóa sâu `< cols` / về `1` mục / chuyển sang Khách rồi chụp thêm ảnh sau biến đổi.
- **Phần B — Kịch bản kiểm chứng:**
  - Chỉ truyền mục tiêu & điểm vào `JS-xx`/`Observable Result` (không mớm nhãn hay `data-testid` đơn lẻ).
  - Chụp **trạng thái đầu chưa cuộn (`scrollTop = 0`)** của màn/modal/panel vừa sửa trước khi cuộn kiểm **`below-the-fold`**, kiểm `single-line desktop nav` và tách nền sạch cho fixed header khi cuộn.
  - **`Touched-Variant Coverage`:** nếu diff thêm hoặc sửa variant, tab, header/layout hoặc chế độ hiển thị, bắt buộc chuyển đúng tới biến thể đó để chụp ảnh kiểm chứng.
  - Kiểm `DOM Text Hygiene`: `0` mảnh `` ` ``/`**`/`undefined`/`NaN`, `0` lộ `data-testid`, `0` tràn ngang/cụt dấu tiếng Việt.
  - Rà sạch `transition: all` / rác trang trí (giữ nguyên status badge gắn dữ liệu thật) và trả đường dẫn PNG tuyệt đối.

## 2. Xác Minh Ảnh Thực Tế & Vòng Đời Preview Daemon
- **Đọc đủ ảnh đa màn hình (`Desktop + Mobile`):** Main Agent (cả Tier 1 lẫn Tier 2/3 sửa UI) bắt buộc `read_file` tối thiểu **`1` ảnh Desktop (`>= 1024px`) VÀ `1` ảnh Mobile (`<= 540px`)** khớp bề mặt khai báo để soi hình học & 3 lỗi (*thừa nút / lệch anh em / hổng sau xóa*).
  - **Cấm chỉ đọc duy nhất `final_step_*.png` từ `BROWSER_HOST_FACTS`**; khi `gate` cảnh báo `UI_PROOF_PENDING`, chốt bằng `gate --full --verify --screenshots <desktop,mobile>`.
- **Tái dùng xuyên `Micro-Loop <= 3`:** Giữ nguyên preview daemon (`IsDaemon: true`) và tái dùng phiên `browser` đang mở qua `send_message`; khi sửa token/theme dùng chung, kiểm cả bề mặt liên đới trong `matchedContracts`/`omissionCandidates`.
- **Thời điểm tắt daemon (khớp `Ready-to-Review Handover`):**
  - Nếu đang ở nhánh nháp `draft/*` có bàn giao UI trực tiếp, giữ daemon sống cho `Ready-to-Review Handover` và chỉ `manage_task kill` ngay trước khi chuyển, gộp hoặc xóa nhánh.
  - Nếu làm thẳng trên nhánh chính, gọi `manage_task kill` sau khi hoàn tất QA (trước `gate --full --verify`).
- **Dự phòng (`Fallback`):** Gặp `NO_ACTIVE_BROWSER_WINDOW` tự chuyển sang Playwright/DOM test (`PASS_FALLBACK`).
