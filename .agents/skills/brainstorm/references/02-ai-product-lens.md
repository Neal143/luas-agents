# Mô-Đun Lăng Kính 02: Thiết Kế Sản Phẩm Tích Hợp AI, Độ Tự Chủ & Niềm Tin (`AI-Native Product Discovery Lens`)

---

## 1. Thanh Trượt Độ Tự Chủ Con Người – AI (`Human-AI Autonomy & HITL Slider`)
Tuyệt đối không dùng LLM cho những việc thuật toán tất định giải quyết tốt hơn. Ở Pha 2, đối chiếu từng giai đoạn `Job Map` đã chốt ở Pha 1 để phân loại giải pháp vào 1 trong 3 mức (**ghi phân tầng `L0/L1/L2`, `Trust UX` & `Golden Evals` vào Mục 4 `Hợp đồng AI` của `.brain/docs/product-vision.md`; cấm ghi vào `Main Job` hay bảng `8-Stage Job Map` ở Mục 2**):
1. **Mức `L0 — 100% Deterministic Code / Script`:** Mọi thao tác tính toán chính xác, kiểm tra định dạng, lọc dữ liệu có quy tắc, chuyển đổi file, kiểm tra bảo mật/quyền hạn $\rightarrow$ **Bắt buộc xử lý bằng Code/Script tất định (`0` Token, `0%` ảo giác)**.
2. **Mức `L1 — HITL Copilot (AI Đề xuất — Người dùng Quyết định)`:** Áp dụng cho tác vụ sáng tạo, tổng hợp, phân tích hoặc hành động có hệ quả vừa/cao $\rightarrow$ AI sinh bản nháp có cấu trúc hoặc gợi ý lựa chọn, người dùng duyệt/chỉnh sửa trong 1 chạm trước khi ghi nhận chính thức.
3. **Mức `L2 — Bounded Autopilot (Tự hành Có Hàng rào & Cổng [GATE])`:** Áp dụng cho chuỗi tác vụ lặp lại nhiều bước đã có quy tắc kiểm chứng rõ ràng $\rightarrow$ AI tự chạy ngầm qua các bước trung gian (kèm `Circuit Breaker <= 3`), chỉ dừng lại xin phê duyệt tại cổng `[GATE]` trước các thao tác không thể đảo ngược (xóa dữ liệu, xuất bản công khai, thanh toán, ghi đè diện rộng).

## 2. Quản Trị Xác Suất Sai Số, Ảo Giác & Trải Nghiệm Niềm Tin (`Probabilistic Failure & Trust UX`)
Vì mô hình AI luôn có xác suất trả lời lệch hoặc quá tự tin sai (`Hallucination`), phương án sản phẩm tại `/brainstorm` phải trả lời rõ 3 cơ chế bảo vệ người dùng:
1. **Khả năng Kiểm chứng Tức thời (`Inline Grounding & Explainability`):** Làm sao để người dùng tin được kết quả trong 3 giây mà không phải kiểm tra lại từ đầu? *(Ví dụ: đính kèm trích dẫn dòng/trang nguồn gốc, hiển thị phần trăm độ tin cậy hoặc so sánh trực quan `Trước / Sau`)*.
2. **Sửa Sai & Hoàn Tác Chi Phí Thấp (`Zero-Penalty Correction & Undo`):** Khi AI hiểu chưa đúng ý, người dùng có thể sửa trực tiếp trên kết quả từng phần (không bắt chạy lại toàn bộ từ đầu) hoặc bấm `Hoàn tác (Undo)` 1 chạm về trạng thái sạch trước đó.
3. **Nhánh Hạ Cánh An Toàn (`Graceful Deterministic Fallback`):** Khi API mô hình đứt kết nối, quá hạn ngạch (`429 Quota`) hoặc trả về JSON sai định dạng sau số lần thử lại cho phép, sản phẩm chuyển về chế độ thủ công/tất định hoặc lưu nháp an toàn như thế nào để người dùng không mất trắng công sức đang làm?

## 3. Ngân Sách Độ Trễ, Kinh Tế Đơn Vị Token & Kịch Bản Kiểm Chuẩn (`Latency, Unit Economics & Golden Evals`)
1. **Trải nghiệm Chờ Theo Ngưỡng Độ Trễ (`Perceived Latency Design`):**
   - Tác vụ tức thời (`< 2s`): Phản hồi trực tiếp tại chỗ.
   - Tác vụ suy luận vừa (`2–10s`): Bắt buộc thiết kế luồng `Streaming` từng phần hoặc hiển thị tiến độ bước thực chất.
   - Tác vụ nghiên cứu/tác nhân dài (`> 10s`): Chuyển sang tiến trình chạy nền bất đồng bộ, thông báo khi hoàn tất để không khóa cứng màn hình thao tác.
2. **Kinh tế Đơn vị (`Token & API Unit Economics`):** Ước lượng chi phí mô hình trên mỗi đơn vị công việc hoàn thành (`Cost per Completed Job`); ưu tiên phân tầng mô hình nhẹ/nhanh cho bước phân loại và chỉ gọi mô hình lớn ở bước suy luận cốt lõi, kết hợp bộ nhớ đệm (`Cache`).
3. **Bộ Tình Huống Kiểm Chuẩn Đầu Tiên (`3–5 Golden Eval Scenarios`):** Xác định ngay từ đầu `3–5` đầu vào thực tế khó chịu nhất (dữ liệu thiếu, câu lệnh mơ hồ, tiếng Việt pha thuật ngữ chuyên ngành, biên cực đoan) để làm tiêu chuẩn nghiệm thu xuyên suốt `/design` (`in-app-ai-node.md`) $\rightarrow$ `/build` $\rightarrow$ `/audit`.
