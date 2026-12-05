# Playbook Chiến Lược Kinh Doanh, Chi Phí & Doanh Thu Phần Mềm

> **Nguyên tắc Thực thi (`Module Select, Visual-First & SSoT Inheritance`):**
> 1. **Kế thừa 1:1 từ `.brain/docs/product-vision.md`:** Dùng nguyên vẹn `Main Job Statement`, phân tách `Job Performer` vs. `Buyer`, `ODI Desired Outcomes` và ranh giới cấm **`No-Gos`** (tuyệt đối không tự thêm tính năng ngoài `MLP`).
> 2. **Module Select (Chống quá tải Token & Chống bịa số):** Nếu Người dùng chỉ hỏi 1 mảng (vd: *"tính chi phí"* hoặc *"chọn mô hình doanh thu"*), chỉ chạy sâu Phần tương ứng trong `Phần 1 -> 3` và **chỉ cập nhật đúng các mục đó vào `business-gtm-canvas.md`** (`cockpit.html` tự nhận qua cờ `sections.*`).
>    Chỉ chạy đủ `Phần 1 -> 3` khi thương mại hóa dự án mới; nếu yêu cầu lập/cập nhật tài liệu truyền thông, chuyển **`/gtm`**.
> 3. **Visual-First & Anti-Wall-of-Numbers (`LOCKED` sau chốt):** Ghi kết quả vào `.brain/docs/business-gtm-canvas.md` **1 lần** sau khi User chốt tại `[GATE]` với `Canvas Status: LOCKED` và dòng `Simulator Baseline` hỗ trợ `USD/VND`, để `stop-telemetry-trigger.mjs` đẩy lên tab `Kinh doanh & Chi phí` của `cockpit.html#<slug>:economics`.

---

## Phần 1: Business Model Canvas 9 Khối & Guardrail Unit Economics
*(Áp dụng cho Phần mềm SaaS / Compound AI)*

| Khối BMC | Câu hỏi Chốt cho Dự án Phần mềm / AI-Native | Ràng buộc Kế thừa & Kiểm chứng |
| :--- | :--- | :--- |
| **1. Customer Segments** | Ai là **ICP** (quy mô, ngành, ngân sách)? Tách rõ **Job Performer** (người dùng) & **Buyer / Approver** (người ký tiền). | Khớp 100% Hệ sinh thái JTBD tại `product-vision.md`. |
| **2. Value Propositions** | Kết quả đo được (`Metric / Tiết kiệm thời gian / Giảm lỗi`) so với giải pháp hiện tại (*Excel, thủ công, đối thủ*). | Ánh xạ thẳng vào Top 3 `ODI Desired Outcomes` & `MLP`. |
| **3. Channels** | Kênh tiếp cận đầu phễu (*SEO/Content, Product Hunt, Outbound B2B, Marketplace Plugin, Viral Loop*) & kênh phân phối (*Web, CLI, Desktop, Mobile*). | Xác định rõ *Kênh 0đ/hữu cơ* vs. *Kênh trả phí*. |
| **4. Customer Relationships** | Tự phục vụ (*Self-Serve PLG + In-App Onboarding*), Hỗ trợ Cộng đồng, hay *High-Touch Sales / CSM*. | Gắn trực tiếp vào `Main Job` & biên lợi nhuận từng gói. |
| **5. Revenue Streams** | Chọn `1` mô hình chính + `1` mô hình bổ trợ từ **10 Luồng Doanh thu (`REV-01..REV-10`)** ở Phần 3. | Tránh xung đột giữa *Value Metric* và tâm lý khách hàng. |
| **6. Key Resources** | Mã nguồn lõi, Dữ liệu độc quyền (*Proprietary Dataset/Knowledge Graph*), Weights/Prompts, Thương hiệu, Quyền phân phối. | Đánh dấu tài sản tạo **Moat** khó sao chép sau 6–12 tháng. |
| **7. Key Activities** | R&D lõi, Vận hành hạ tầng/Evals AI (`LLMOps`), Thu thập phản hồi & Tiếp thị chuyển đổi. | Không dàn trải sang hoạt động thuộc `No-Gos`. |
| **8. Key Partnerships** | Nhà cung cấp LLM/GPU, Cloud (*AWS/GCP/Netlify/Supabase*), Payment/MoR (*Stripe/Paddle/PayOS*), Đối tác tích hợp (*API/ERP*). | Luôn có phương án dự phòng *Vendor Lock-in* cho thành phần lõi. |
| **9. Cost Structure** | Tổng hợp **4 Tầng Chi phí** ở Phần 2 (Biến phí theo user/token vs. Định phí R&D/SaaS). | Khóa cứng dưới ngưỡng **Unit Economics Guardrail** bên dưới. |

- **Cổng Kiểm Soát Đơn Vị Kinh Tế (`Unit Economics Guardrail`):**
  - `ARPA / ARPU & CAC`: Xác định rõ Doanh thu bình quân trên mỗi tài khoản/người dùng trả phí hằng tháng (`ARPA / ARPU`) và Chi phí thu hút một khách hàng mới (`CAC = Tổng chi phí Sales+Marketing / Số khách trả phí mới`).
  - `Gross Margin`: Phần mềm thuần **$\ge 75\%$** | Compound AI / Agentic Software **$\ge 60\%$** (sau khi trừ Cloud + Token + Payment Fee).
  - `LTV : CAC` **$\ge 3 : 1$** (Self-Serve SaaS nên đạt payback **$\le 6$ tháng**; B2B Mid-Market **$\le 12$ tháng**).

---

## Phần 2: Mô Hình Dự Toán Chi Phí Dự Án Phần Mềm 4 Tầng
*(Dự toán theo quy mô MAU thực tế)*

### Tầng 1 — Chi Phí Xây Dựng (`Build CapEx`) & Thuế Bảo Trì (`Maintenance Tax`)
- **Công thức Build CapEx:** $\sum (\text{Module Effort [Person-Days]} \times \text{Blended Day Rate}) \times (1 + \text{Buffer Rủi ro } [15\%\text{--}25\%])$ — định cỡ từng mô-đun theo độ phức tạp tích hợp (*Auth/RBAC, Billing, AI Eval, Migration*).
- **Thuế Bảo trì Hằng năm (`Mandatory Maintenance Tax`):** Bắt buộc cộng **15%–20% / năm** của `Build CapEx` vào ngân sách vận hành (cập nhật SDK/API, vá bảo mật, xử lý *Tech Debt* và tương thích trình duyệt/OS).

### Tầng 2 — Chi Phí Hạ Tầng Cloud (`Infra OpEx`) Theo 3 Kịch Bản Quy Mô (`1.4x Peak Buffer`)
Bắt buộc tính bảng tải cho **3 mốc: `1K MAU` (MLP) • `10K MAU` (Growth) • `100K MAU` (Scale)** nhân hệ số đỉnh `1.4x`:
1. **Compute / Serverless / Containers:** Số request/tháng $\times$ thời gian thực thi (cộng thêm chi phí *Background Workers / Cron*).
2. **Database & Storage / IOPS:** Managed Postgres/Vector DB, bản sao lưu (*Backup/PITR*), **bắt buộc cảnh báo kiến trúc về `Connection Pooling` & `Index Growth`**.
3. **Bandwidth & CDN Egress (`Cảnh báo Bẫy Chi phí Ẩn`):** Tải file PDF/Video/Asset nặng $\rightarrow$ ưu tiên Object Storage *Zero-Egress* (như Cloudflare R2) hoặc CDN Caching ngay từ thiết kế.
4. **Observability & Auth:** Logs, APM tracing, Error tracking (*Sentry*), Managed Auth (*Clerk/Supabase/Auth0* vượt *Free Tier*).

### Tầng 3 — Chi Phí Token AI & Inference (`AI COGS`) — Kích Hoạt Khi Có LLM/Agent
- **Công thức mỗi lượt chạy:** `Cost_Run = ((Input_Tokens * Rate_In) + (Output_Tokens * Rate_Out)) * Cache_Factor + Embedding_Tokens + External_Tool_API`
- **3 Đòn bẩy Bắt buộc để Cắt giảm 50%–80% AI COGS:**
  1. **Prompt / Context Caching:** Cố định phần *System Prompt + Rules + Schema* ở đầu payload để tận dụng giá đọc cache rẻ hơn 75%–90%.
  2. **Model Cascading (`85/15 Rule`):** Dùng model nhỏ/rẻ (*Flash/Lite/Haiku*) phân loại ý định & trích xuất ~85% tác vụ đơn giản; chỉ chuyển ~15% ca suy luận phức tạp lên model lớn (*Pro/Opus*).
  3. **Semantic Caching & Batch API:** Cache câu trả lời cho truy vấn trùng lặp cao và đẩy tác vụ không cần *real-time* (tóm tắt đêm, đánh chỉ mục) qua *Batch API* (giảm ~50% giá token).

### Tầng 4 — Chi Phí Bên Thứ 3, Cổng Thanh Toán & Tuân Thủ (`3rd-Party & Compliance`)
- **Payment Gateway / MoR:** Nội địa/Stripe (~`2.9% + $0.30`/giao dịch) hoặc Merchant of Record như Paddle/LemonSqueezy (~`5% + $0.50` gồm xử lý thuế quốc tế).
- **Kênh Giao dịch & Pháp lý:** SMS/ZNS OTP, Email Transactional (*Resend/SES*), Tên miền/SSL, kiểm thử xâm nhập (*Pentest*), chứng chỉ (*SOC2*) và tuân thủ bảo vệ dữ liệu (*GDPR / Nghị định PDPD 13/2023*).

---

## Phần 3: 10 Luồng Doanh Thu Phần Mềm (`REV-01..REV-10`) & Schema Handoff

| Mã | Tên Mô Hình Doanh Thu | Điều Kiện Phù Hợp Tốt Nhất | Rủi Ro Biên Lợi Nhuận & Cách Chặn |
| :--- | :--- | :--- | :--- |
| **`REV-01`** | **Flat Subscription** | Sản phẩm tiện ích đơn giản, chi phí biến đổi trên mỗi user cực thấp. | Dễ định giá quá thấp cho khách hàng dùng nặng $\rightarrow$ Gắn *Fair Use Policy*. |
| **`REV-02`** | **Tiered Feature SaaS** | Phân tầng nhu cầu rõ (*Starter / Pro / Business*) theo tính năng & quy mô. | Loãng giá trị giữa các gói $\rightarrow$ Giới hạn tối đa `3` gói chính + neo gói giữa. |
| **`REV-03`** | **Per-Seat / Workspace** | Phần mềm cộng tác đội nhóm B2B (*Project, CRM, Dev Tool*). | Khách dùng chung tài khoản (*Seat Sharing*) $\rightarrow$ Khóa theo vai trò & *Audit Log*. |
| **`REV-04`** | **Usage-Based (PAYG)** | API, hạ tầng xử lý dữ liệu, lượng sử dụng dao động mạnh theo tháng. | Doanh thu khó đoán $\rightarrow$ Dùng *Prepaid Minimum Commit* hằng tháng. |
| **`REV-05`** | **Hybrid Base + Credit Pack** | **Chuẩn tối ưu cho AI SaaS / Agentic App** có chi phí Token đáng kể. | *Whale User* làm âm `Gross Margin` $\rightarrow$ Định mức credit + gói *Top-up* tự động. |
| **`REV-06`** | **Outcome / Success-Fee** | Sản phẩm chứng minh trực tiếp tiền kiếm thêm / tiết kiệm cho khách (*Lead, Thu hồi công nợ*). | Tranh cãi đo lường quy kết $\rightarrow$ Cần *Tracking ID* minh bạch trên Database. |
| **`REV-07`** | **Freemium + Pro Upgrade** | Sản phẩm có hiệu ứng mạng (*Viral Loop*) hoặc *SEO/Share* tự nhiên. | Tỷ lệ chuyển đổi `< 2%` nhưng gánh Server $\rightarrow$ Cấm cấp tài nguyên AI đắt cho gói Free. |
| **`REV-08`** | **Marketplace Take-Rate** | Sàn giao dịch phần mềm, template, plugin hoặc dịch vụ hai mặt. | Rò rỉ giao dịch ngoài sàn (*Disintermediation*) $\rightarrow$ Gắn bảo hành/thanh toán trong sàn. |
| **`REV-09`** | **One-Time License / BYOK** | Desktop/Local App hoặc công cụ cho Dev tự gắn API Key (*Bring Your Own Key*). | Thiếu dòng tiền định kỳ $\rightarrow$ Thu phí *Annual Updates & Cloud Sync / Support*. |
| **`REV-10`** | **Enterprise Custom / SLA / On-Prem** | Tổ chức lớn yêu cầu *SSO/SAML, Dedicated VPC, On-Premises, SLA 99.9%*. | Sa lầy tùy biến riêng (*Custom Dev*) $\rightarrow$ Chỉ bán cấu hình qua cờ *Feature Flags*. |

- **Thẩm Định Giá Nhanh (`Van Westendorp Simplified — 4 Câu Hỏi Phỏng Vấn`):** (1) Mức giá nào quá rẻ khiến bạn nghi ngờ chất lượng? (2) Mức giá nào là món hời đáng mua ngay? (3) Mức giá nào bắt đầu đắt nhưng vẫn cân nhắc vì ROI cao? (4) Mức giá nào quá đắt chắc chắn không mua?
- **Chốt Liên Thông Database (`-> 02-data-architecture.md` ở `/design`):** Mọi luồng doanh thu dùng `REV-02..05` hoặc có giới hạn hạn ngạch bắt buộc truyền xuống Schema 3 thực thể chuẩn:
  - `subscriptions (plan_tier, status, period_end)`, `credit_ledger (balance, delta, reason)`, `usage_events (tenant_id, action_type, units_consumed, token_cost_usd)` kèm cảnh báo **`Soft-Cap (80%)`** và ngắt an toàn **`Hard-Cap (100%)`**.

---

## Phần 4: Bàn Giao Đầu Vào Thương Mại Sang Kênh Phụ `/gtm`
- Khi hoàn tất `Phần 1 -> 3` tại `.brain/docs/business-gtm-canvas.md`, `/brainstorm` **không tự sinh** tài liệu truyền thông/copy cuối phễu. Chỉ trích xuất 4 đầu vào (*ICP tách `Job Performer` vs `Buyer`*, *Định vị gắn `ODI`*, *`REV-xx` & `Value Metric`*, *Biên an toàn `CAC / Free Cap`*) chuyển sang **`/gtm`** (`.agents/skills/gtm/references/gtm-strategy-spec.md`).
- **Cấm tuyệt đối rò rỉ sang `/gtm`:** Giá vốn `Cloud / AI Token COGS`, `Build CapEx`, chi tiết Database Schema (`subscriptions / credit_ledger / usage_events`) và FAQ vận hành nội bộ.

---

## Phần 5: Khuôn Mẫu `<WorkspaceRoot>/.brain/docs/business-gtm-canvas.md` & Liên Thông `/gtm`
- Ghi file bằng `edit_file` (không dùng `write_file Overwrite=true`, ghi trạng thái `Canvas Status: LOCKED` ngay khi chốt `[GATE]`), kèm 3 dòng siêu dữ liệu phẳng đầu file:
  - `Canvas Status: DRAFT` *(hoặc `LOCKED`)*
  - `Currency: USD` *(hoặc `VND`)*
  - `Billing Cycle: monthly` *(hoặc `annual`)*
- **5 Mục Chuẩn (chỉ bắt buộc viết đủ các mục liên quan khi chạy `Module Select`):**
  1. `## 1. Tóm tắt Kế thừa & Business Model Canvas (9 Khối)` — Dùng bảng 4 cột chuẩn (`| Mã | Khối BMC | Nội dung Cốt lõi | Ràng buộc Kế thừa |`) với mã cố định `1..9` (`1. Customer Segments` .. `9. Cost Structure`).
  2. `## 2. Dự toán Chi phí 4 Tầng (1K • 10K • 100K MAU) & Unit Economics` — Dùng bảng 5 cột (`| Tầng Chi phí | Mốc 1K MAU | Mốc 10K MAU | Mốc 100K MAU | Ghi chú |`) cho `L1..L4`, kèm dòng khóa: `- ARPA / ARPU`, `- CAC`, `- Gross Margin % (>= 60% | 75%)`, `- LTV:CAC`, `- CAC Payback`, `- Billing Schema Guard: subscriptions / credit_ledger / usage_events | Soft-Cap 80% / Hard-Cap 100%`.
  3. `## 3. Kiến trúc Doanh thu (REV-xx) & Bậc Giá` — Ghi `- Mô hình chính: REV-xx — <Tên mô hình>`, `- Mô hình bổ trợ: REV-yy — <Tên mô hình>`, `- Value Metric: ...`, kèm bảng gói giá (`| Gói giá | Giá công khai | Hạn mức & Quyền lợi | Guardrail Margin |`, `<= 4` gói).
  4. `## 4. Định vị Thương mại Tóm tắt & Đầu vào /gtm` — 4 gạch đầu dòng súc tích làm đầu vào cho `/gtm` (tuyệt đối không chèn bảng giá vốn L1..L4 hay tên bảng SQL).
  5. `## 5. Rủi ro Tài chính & Simulator Baseline` — Tối đa `5` gạch đầu dòng rủi ro và **1 dòng đơn chuẩn máy đọc dùng 100% số thuần (tuyệt đối KHÔNG dùng dấu phẩy/chấm phân cách hàng nghìn hay đơn vị `tr`/`đ`/`K` bên trong dòng này)**:
     - Ví dụ USD: `Simulator Baseline: currency=USD; mau=1000; paidPct=8; arpu=29; fixedMonthly=500; varCostPerFree=0.05; aiCostPerPaidRaw=3.5; cacheSavingsPct=30; paymentFeePct=3.5; paymentFixedFee=0.3; guardrailMarginPct=60`
     - Ví dụ VND: `Simulator Baseline: currency=VND; mau=1000; paidPct=8; arpu=299000; fixedMonthly=12000000; varCostPerFree=1200; aiCostPerPaidRaw=45000; cacheSavingsPct=25; paymentFeePct=2.5; paymentFixedFee=3000; guardrailMarginPct=60`
- **Tách bạch Tài liệu Bàn giao cho Bộ phận Truyền thông (`/gtm`):** Vì `business-gtm-canvas.md` chứa cấu trúc giá vốn Cloud/AI Token COGS và Schema Billing nội bộ, khi cần lập/cập nhật gia tăng (`Release-Sync`) **Chiến lược Truyền thông Go-To-Market** cho đội Marketing, dùng **`/gtm`**.
  - Skill kênh phụ `/gtm` quản lý SSoT độc lập tại `<WorkspaceRoot>/.brain/docs/gtm-strategy.md` (`<= 200 dòng`, thuần chiến lược, 0 lộ giá vốn và 0 copy cuối phễu).
