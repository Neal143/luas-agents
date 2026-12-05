# Lăng Kính Kiểm Toán 04: Chuỗi Vận Hành, Mục Đích & Luật Nghiệp Vụ (`Operational Intent Chain`)

> Nạp lười khi `recommendedLenses` chứa `04-intent-chain-audit.md` (dự án có mã nguồn Phân vùng 1 và hồ sơ mục đích `DO/CJ/F-xx/JS/BR`). Mọi phát hiện phải gắn `chainId` + trích dẫn `file#L..-L..`.

## 1. Bốn Chuỗi Vận Hành Tổng Quát (`Universal Operation Chains`)
1. **Chuỗi Giá Trị (`Value Chain`):** `DO/CJ` $\rightarrow$ `JS-xx` $\rightarrow$ `F-xx.y` (`ACTIVE`) $\rightarrow$ `Entry` $\rightarrow$ *Hành vi quan sát được* $\rightarrow$ `Test / data-testid`. Bắt tính năng "hoàn thành hình thức" (gắn `ACTIVE` nhưng lệch `DO`, sai ngữ cảnh sử dụng hoặc đứt khâu trung gian).
2. **Chuỗi Thực Thi Chính (`Primary Execution Chain`):** *Đầu vào* $\rightarrow$ *Điều phối / Xử lý* $\rightarrow$ *Trạng thái / Lưu trữ* $\rightarrow$ *Đầu ra* (Web/API/CLI/Desktop/AI/Data). Bắt lệch hợp đồng dữ liệu chéo tệp (`Producer` ghi 1 khuôn nhưng `Consumer` đọc khuôn khác), đường gọi chết hoặc bỏ qua validation biên.
3. **Chuỗi Luật Nghiệp Vụ & Bảo Vệ (`Business Rule / Safety Chain`):** Từng `BR-xx` (nếu khai báo ở Mục 4 `feature-map.md`, tối đa `<= 12` luật) và `GUARD:*` (`KA-xx`, `NG-xx`, `CM`) $\rightarrow$ *Điểm thực thi thật trong code* $\rightarrow$ *Test tình huống âm (negative / boundary)*. Bắt luật nằm trên giấy hoặc test chỉ thử happy-path.
4. **Chuỗi Lỗi & Khôi Phục (`Fault & Recovery Chain`):** *Phụ thuộc ngoài lỗi / timeout / input hỏng / xung đột đồng thời* $\rightarrow$ `Fail-closed` (không mở cửa khi lỗi), giữ nguyên vẹn dữ liệu/khoá, không nuốt lỗi hay rò chi tiết nhạy cảm, có đường hồi phục rõ ràng.

## 2. Quy Trình 3 Tầng Độ Sâu & Quy Tắc Dừng Lấy Mẫu
- **Tầng L1 (Cơ học `100%`):** Đọc `intentChainSummary` từ kết quả `audit --exec --write-state`, `projectReadiness` (`MISSING_BR_TESTS`), và các cảnh báo liên kết dọc `traceVerticalLinks` (`BLUEPRINT_SYNC_RISK`, `BR_GUARD_TOUCHED`, `UNMAPPED_P1_CODE`) khi có `impact`.
- **Tầng L2 (Truy vết chéo tệp có chọn lọc):** Chỉ bốc tối đa **Top `3–5` chuỗi** theo thứ tự ưu tiên từ `sampleForL2`:
  1. `DIFF_TOUCHED`: Chuỗi có tệp nguồn mới sửa gần đây (hoặc gắn cờ `BLUEPRINT_SYNC_RISK` / `BR_GUARD_TOUCHED`).
  2. `GUARD_OR_GAP`: Chuỗi `GUARD:*`, `BR-xx`, hoặc chuỗi có cảnh báo ở `L1`.
  3. `CORE_PS`: Chuỗi thuộc `DO-xx` có `quadrant === 'CORE_OPPORTUNITY'`.
  Đọc trực tiếp chuỗi tệp từ `Entry` tới đích cuối và bài test; đối chiếu *Observable Result* thật sự chứ không chỉ xem sự tồn tại của tên tệp (kết hợp phép nhiễu `REA Perturbation` để loại `Deceptive Tests` chỉ assert hằng số hay mock rỗng), và đối chiếu logic mã nguồn với `.brain/docs/blueprints/F-xx.md` (nếu có) để bắt lỗi lệch bản vẽ `BLUEPRINT_CODE_DRIFT`.
- **Tầng L3 (Thực chứng Runtime / Surface):** Đối chiếu `verify.checks`, `depAudit` và kết quả `browser` / test đa ngôn ngữ (`JS/TS/Python/Go/Rust`).

## 3. Ràng Buộc Chống Loãng & Khuôn Đầu Ra Cho Subagent
- **Anti-Scope-Creep:** Dừng ở tối đa `5` chuỗi `L2` mỗi phiên; mọi chuỗi hoặc `F-xx.y` chưa đọc mã nguồn bắt buộc liệt kê vào mục `unverified`, tuyệt đối không gán `PASS` theo suy đoán.
- **Tách ranh giới với Lăng kính 01/03:** Không lặp lại kiểm toán OWASP/Secret/SQLi (thuộc `01`) hay mâu thuẫn `design-system.md` / `CoT Leakage` (thuộc `03`); chỉ tập trung vào tính thông suốt từ Mục đích $\rightarrow$ Mã nguồn $\rightarrow$ Kiểm chứng thật.
- **Khuôn JSON trả về từ `research` subagent:**
  - `findings`: `[{ "sev": "P0|P1|P2", "pillar": "IntentChain", "chainId": "F-xx.y|BR-xx", "fileLine": "path#Lx-Ly", "impact": "...", "fix": "...", "guard": "..." }]`
  - `checkedScope`: Danh sách chuỗi `L2` đã đọc mã thật + tệp đã xác minh.
  - `unverified`: Danh sách chuỗi chưa truy vết `L2` hoặc cần công cụ/môi trường ngoài.
