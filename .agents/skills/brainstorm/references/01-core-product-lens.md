# Mô-Đun Lăng Kính 01 (Pha 1): Problem-Space Thuần JTBD Jim Kalbach (`Hypothesis-First`)

> **Ranh giới Pha 1:** Đứng **100% ở Không gian Vấn đề (Problem-Space)** — độc lập hoàn toàn với công nghệ, kiến trúc phần mềm, giao diện, chi phí hay mô hình thu tiền. Chỉ khi vượt **Cổng Tự Kiểm 4 Câu** ở Mục 6 mới được chuyển sang Pha 2 (`01b` và các lăng kính mở rộng).

---

## 1. Cơ Chế Vận Hành `Hypothesis-First`
- Không yêu cầu phỏng vấn người dùng cuối trước khi xây dựng bản đầu tiên (`v1`).
- Agent chủ động đề xuất **giả thuyết JTBD có cấu trúc** (đầy đủ 8 ô, 8 giai đoạn và tập nhu cầu ODI giả thuyết) để Người dùng thẩm định và chốt lần 1, sau đó hiệu chỉnh dần bằng dữ liệu sử dụng thực tế sau phát hành.

## 2. Hệ Sinh Thái 5 Yếu Tố Gốc & 8 Ô `JTBD Canvas 2.0`
1. **`Job Performer` (`Who` — Ưu tiên #1):** Người trực tiếp thao tác hoàn thành công việc thực tế. Bắt buộc tách bạch khỏi **`Buyer` (người mua)** và 6 vai phụ: `Approver` (duyệt), `Reviewer` (kiểm tra tuân thủ), `Technician` (cài đặt), `Manager` (giám sát), `Audience` (thụ hưởng đầu ra), `Assistant` (trợ lý).
   - **Quy tắc tối thượng:** Luôn giải quyết luồng công việc của `Job Performer` trước, rồi mới xét nhu cầu của `Buyer` và các vai phụ.
2. **`Jobs` (`What` — 5 dạng công việc & 1 tầng khát vọng):**
   - **`Target / Main Job`:** Mục tiêu chức năng cốt lõi làm mốc neo trung tâm (có điểm dừng kết thúc rõ ràng).
   - **`Aspirations`:** Khát vọng lý tưởng dài hạn — dùng để định vị thông điệp tham chiếu, **tuyệt đối không** dùng làm `Main Job`.
   - **`Related Jobs`:** Công việc liền kề hoặc song hành có bản chất chức năng khác biệt — tách riêng để tránh phình phạm vi.
   - **`Emotional Jobs`:** Cảm xúc mong muốn khi thực thi — bắt đầu bằng **`"Cảm thấy..."`** hoặc **`"Tránh cảm giác..."`**.
   - **`Social Jobs`:** Hình ảnh mong muốn trước người khác — bắt đầu bằng **`"Được nhìn nhận là..."`** hoặc **`"Tránh bị đánh giá là..."`**.
   - **`Consumption Jobs`:** Tìm hiểu, mua, cài đặt, cấu hình, nâng cấp, hủy công cụ — cần tối thiểu hóa tối đa.
3. **`Process` (`How`):** Chuỗi tiến trình 8 giai đoạn từ lúc xác định mục tiêu đến khi kết thúc công việc (`Universal 8-Stage Job Map`).
4. **`Needs` (`Why`):** Các thước đo thành công mà `Job Performer` dùng để đánh giá công việc (`ODI Desired Outcomes`).
5. **`Circumstances / Job Differentiators` (`When / Where`):** Bối cảnh thời gian, địa điểm, áp lực, ràng buộc tạo nghĩa và quyết định cách làm thay đổi trong thực tế.

## 3. Phân Cấp 4 Tầng Mục Tiêu & Chiều `Laddering`
- **4 tầng trừu tượng:** `1. Aspirations` (khát vọng mơ hồ, không có điểm kết thúc) $\leftrightarrow$ `2. Big Job / Main Job` (tiêu điểm đổi mới tối ưu, có điểm dừng) $\leftrightarrow$ `3. Little Job` (bước công việc) $\leftrightarrow$ `4. Micro-Job` (tác vụ vi mô).
- **Quy tắc leo thang chuẩn (`Why?` vs. `How?`):**
  - Hỏi **`"Why?"`** để **đẩy trừu tượng LÊN** khi phát biểu đang quá hẹp ở mức tác vụ/nút bấm (`Micro/Little Job` $\rightarrow$ `Big/Main Job` $\rightarrow$ `Aspirations`).
  - Hỏi **`"How?"`** để **kéo trừu tượng XUỐNG** khi phát biểu đang quá rộng/mơ hồ ở tầng khát vọng (`Aspirations` $\rightarrow$ `Big/Main Job` $\rightarrow$ `Little/Micro-Job`).

## 4. Cú Pháp `Main Job Statement`, 5 Quy Tắc Cấm & Bảng Sửa Lỗi
- **Công thức chuẩn:** `Động từ hành động có điểm dừng hoàn thành (Verb) + Tân ngữ (Object) + [Thành phần làm rõ bối cảnh (Clarifier)]`.
- **5 Quy tắc DOs & DON'Ts bắt buộc:**
  1. Bắt đầu bằng động từ có trạng thái hoàn tất rõ ràng — **CẤM** động từ kéo dài vô tận (`manage`, `maintain`, `learn` / *quản lý*, *duy trì* chung chung).
  2. Vượt qua **Thử nghiệm 50 năm** — **CẤM 100%** tên công nghệ, giải pháp, giao diện và **phương pháp cụ thể** (*từ khóa, cơ sở dữ liệu, ứng dụng, trình duyệt, công cụ tìm kiếm, tên mô hình*).
  3. **CẤM** từ đệm (*"Giúp tôi..."*) và **CẤM** dùng khuôn `Job Story` (*"Khi [bối cảnh], tôi muốn..., để..."*) hay *User Story* (*"Là một..."*) làm `Main Job` (`Job Story` chỉ dùng ở giai đoạn thiết kế tương tác).
  4. Giữ tính **đơn trị** — **CẤM** liên từ `VÀ / HOẶC` gộp nhiều công việc hoặc nhiều tân ngữ.
  5. **CẤM** nhồi tính từ nhu cầu hoặc chỉ số kết quả (*nhanh chóng, dễ dàng, rẻ, hiệu quả, chính xác*) vào câu `Main Job`.

| Câu phát biểu lỗi | Lỗi vi phạm | Câu sửa đúng chuẩn Kalbach |
| :--- | :--- | :--- |
| *Tìm kiếm tài liệu bằng từ khóa trong cơ sở dữ liệu.* | Chứa phương pháp cụ thể (*từ khóa*) và công nghệ (*cơ sở dữ liệu*). | **Truy xuất nội dung** *(Retrieve content)* |
| *Giúp tôi lên kế hoạch một kỳ nghỉ mà cả nhà đều vui vẻ.* | Chứa từ đệm (*Giúp tôi*) và nhu cầu cảm xúc (*vui vẻ*). | **Lên kế hoạch kỳ nghỉ gia đình** *(Plan family vacation)* |
| *Quản lý danh mục đầu tư tài chính cá nhân.* | Động từ kéo dài vô tận (*Quản lý*), thiếu điểm dừng kết thúc. | **Tăng trưởng danh mục đầu tư tài chính** *(Grow financial portfolio)* |

## 5. Bản Đồ Công Việc (`Job Map`) & Đánh Giá Cơ Hội 2 Tầng (`Two-Tier I × F`)
- **`Job Map ≠ Workflow ≠ Customer Journey Map`:** `Customer Journey Map` mô tả điểm chạm tiêu dùng; `Workflow` gắn với tên công cụ/quy trình có sẵn (*Jira, họp Sprint, Git...*).
  - **`Job Map`** bám theo **quy trình thực tế của `Job Performer`** từ lúc bắt đầu đến khi kết thúc, nhưng được **dịch sang ngôn ngữ chức năng độc lập giải pháp (`Verb + Object`)** vượt Thử nghiệm 50 năm.
- **Cách xác định & viết đúng `Job Step` (`5–12` bước linh hoạt, có thể có vòng lặp):**
  1. **Lấy thực tế của User làm chất liệu:** Quan sát/phác thảo chuỗi việc thật người dùng trải qua theo thời gian, cho phép tách/gộp bước, rẽ nhánh hoặc lặp lại (không ép cứng khuôn 8 bước).
  2. **Dùng 8 giai đoạn phổ quát chỉ làm *Checklist* đối chiếu (`Trước / Trong / Sau`):** *1. Define (Xác định) • 2. Locate (Định vị) • 3. Prepare (Chuẩn bị) • 4. Confirm (Xác nhận) • 5. Execute (Thực thi) • 6. Monitor (Giám sát) • 7. Modify (Điều chỉnh) • 8. Conclude (Kết thúc)*.
     - Chỉ rà xem có sót chặng nào, không dùng làm tên bước máy móc.
  3. **Lọc qua ngữ pháp JTBD:** Bắt đầu bằng động từ hành động có điểm dừng (`Verb + Object`), **0%** tên công cụ, lệnh, API hay bước *Consumption Job* (cài đặt/đồng bộ/nâng cấp tách thành mục `Consumption Jobs`). Không gọi `Aspirations` là *"Aspiration Job"*.
- **Đánh giá Cơ hội 2 Tầng (`Two-Tier Opportunity Evaluation` — $PS = I_{step} \times F_{outcome}$):**
  - Công thức Outcome 4 phần: `Minimize / Maximize + Đơn vị đo (thời gian / công sức / xác suất / rủi ro / lãng phí) + Đối tượng kiểm soát + Thành phần làm rõ (bối cảnh)`. Gắn `2–4` câu ODI mỗi bước (`<= 140` ký tự/câu, `0%` thuật ngữ kỹ thuật; ràng buộc kỹ thuật chuyển sang `Counter-Metric`).
  - **Tầng 1 — Tầm quan trọng của Job Step ($I_{step} \in [1..10]$):** Bước này sống còn thế nào khi thực hiện `Main Job`?
  - **Tầng 2 — Mức độ thất vọng về Outcome ($F_{outcome} \in [1..10]$):** Khi thực hiện bước này bằng *các giải pháp hiện tại mà User đang dùng*, người dùng thất vọng/khó khăn đến mức nào? *(Khi làm giả thuyết Lean trước phỏng vấn, gắn nhãn giả thuyết để kiểm chứng lại sau ra mắt)*.
  - **Điểm cơ hội hội tụ (`Priority Score`):** $PS = I_{step} \times F_{outcome}$ (`1..100`) và **Ma trận 4 Góc Phần Tư:**
    - **🚀 Cơ hội đột phá ($I_{step} \ge 7$ & $F_{outcome} \ge 7$, $PS \ge 49$):** Tọa độ vàng — dồn lực tạo tính năng giải quyết triệt để.
    - **🛡️ Bảo vệ chất lượng ($I_{step} \ge 7$ & $F_{outcome} \le 4$):** Quan trọng nhưng User đã hài lòng — duy trì ổn định, **cấm *over-engineering***.
    - **⚠️ Cái bẫy phàn nàn ($I_{step} \le 4$ & $F_{outcome} \ge 7$):** User kêu ca nhưng bước không quan trọng — bỏ qua/ưu tiên thấp nhất, tránh tiếng ồn.
    - **🗑️ Loại bỏ ($I_{step} \le 4$ & $F_{outcome} \le 4$):** Gạt khỏi backlog. *(Các cặp có điểm $5–6$ ở vùng giữa xếp **🔎 Theo dõi**)*.

## 6. Cổng Tự Kiểm 4 Câu (`JTBD Sanity Check` — Trước Khi Sang Pha 2)
1. `Main Job` có đứng vững trong **Thử nghiệm 50 năm** và sạch **100% tên công nghệ, phương pháp, giải pháp** chưa?
2. `Main Job` có sạch các cụm cấm (`Khi/When/Là một/Giúp tôi/Quản lý/Duy trì/Manage/Maintain/Learn`), sạch `VÀ/HOẶC`, và sạch tính từ nhu cầu/outcome chưa?
3. Độ cao mục tiêu đã khớp đúng tầng **`Big / Main Job`** (không trượt lên `Aspirations` hay tụt xuống `Micro-Job`), và đã tách riêng `Consumption Jobs`, `Related Jobs`, `Emotional` (*"Cảm thấy..."*), `Social` (*"Được nhìn nhận là..."*) chưa?
4. Các `Job Steps` viết theo quy trình thực tế bằng ngữ pháp `Verb + Object` (`0%` tên công cụ/cài đặt), đã đối chiếu *Checklist* 8 giai đoạn và gắn `2–4` ODI/bước chấm đủ `I_step` & `F_outcome` (`PS = I × F`) chưa?
