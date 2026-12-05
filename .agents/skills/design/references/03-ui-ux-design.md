# Mô-Đun 03: Hệ Thống Thiết Kế & Trải Nghiệm UI/UX

1. **Cổng Chốt UI 5 Nhóm (`Ask-Once`), `Visual Grounding` (Greenfield) & `Change-Tiered UI Preview` (Brownfield):**
   - Nếu đã có `.brain/docs/design-system.md`, kế thừa `100%` không hỏi lại.
   - Nếu chưa có (*Greenfield*), đọc lười `references/03b-design-system-template.md` và gọi `ask_question` gom 1 lượt `5` nhóm chưa rõ: **(1) Thiết bị & Điều hướng**; **(2) Style & Ref**; **(3) Chế độ/Màu chính** (`Light/Dark/Cả hai`); **(4) Mật độ** (`Compact`/`Comfortable`); **(5) Font, Ngôn ngữ & Thuật ngữ**.
   - *Visual Grounding (Greenfield):* Nếu User đã đưa Ref/UI kit/preset chuẩn $\rightarrow$ trích xuất thẳng (`1` lượt); nếu User chưa chốt bộ màu $\rightarrow$ phối `2–3` phương án đạt WCAG AA kèm **tối đa `1` mini-preview** qua `generative_ui` (fallback bảng swatch Markdown) để chọn bằng mắt trước khi ghi `.brain/docs/design-system.md` (`<= 120` dòng).
   - *Optional Visual Engine (`ui-ux-pro-max` — PA1b):* Chỉ bật khi *Greenfield* chưa có Ref/UI kit sẵn hoặc User muốn tra gợi ý Style/Palette/Stack UI; bỏ qua với `Mức 0`, dự án không có UI (`Topology A`/CLI/Backend) hoặc đã có `design-system.md`.
     - AI tự kiểm ngầm `$HOME/.agents/skills/ui-ux-pro-max/scripts/search.py` (fallback `$HOME/.gemini/config/skills/ui-ux-pro-max/scripts/search.py`) và `python`/`python3`.
     - Nếu máy mới chưa có, **bắt buộc hỏi xác nhận 1 câu bằng tiếng Việt đời thường trước**: *"Máy chưa có bộ tra cứu giao diện bổ sung; bạn có muốn tôi tự cài giúp (chỉ giữ đúng 1 gói gọn) hay bỏ qua để dùng cơ chế tự phối mặc định?"* (không yêu cầu User tự gõ lệnh; `0` block khi offline/thiếu Python).
     - **Chỉ sau khi User đồng ý** (cài mới hoặc cập nhật lại), AI tự chạy ngầm trong **1 lệnh nguyên tử** để cài và dọn mọi thư mục phụ sinh thêm (giữ duy nhất `ui-ux-pro-max`, chống phình ngữ cảnh toàn cục `KA-04` và tránh trùng `/design`):
       ```bash
       node -e "const {spawnSync}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path');
       const base=path.join(os.homedir(),'.agents','skills'),old=new Set(fs.existsSync(base)?fs.readdirSync(base):[]);
       const drop=new Set(['banner-design','brand','design','design-system','slides','ui-styling']),win=process.platform==='win32';
       const args=['-y','ui-ux-pro-max-cli','init','--ai','antigravity','--global'];
       const r=spawnSync(win?'cmd.exe':'npx',win?['/d','/s','/c','npx.cmd',...args]:args,{stdio:'inherit',timeout:60000});
       if(fs.existsSync(base))for(const d of fs.readdirSync(base)){if(d==='ui-ux-pro-max')continue;if(drop.has(d)||!old.has(d))fs.rmSync(path.join(base,d),{recursive:true,force:true});}
       if(r.error)console.error(r.error.message);process.exit(r.status??1);"
       ```
     - Khi tra cứu, chạy ngầm `python "<path>/search.py" "<query>" --design-system [--stack <stack>] [--variance 1..10 --motion 1..10 --density 1..10]`; **cấm `--persist`** sinh `design-system/*/MASTER.md` ngoài `.brain/`, lọc lại font dấu tiếng Việt (khi `VI`), kiểm WCAG AA `6` khóa màu lõi rồi ghi gọn (`<= 120` dòng) vào `.brain/docs/design-system.md`.
   - *Change-Tiered UI Preview (Brownfield — khi sản phẩm đã có mã nguồn/giao diện hoặc đã có `design-system.md`):*
     - **Mức 0 (Tự bỏ qua):** Sửa thẩm mỹ cục bộ (đổi chữ, màu, spacing, lỗi CSS, thêm 1 trường/nút nhỏ trong bố cục sẵn có) $\rightarrow$ đi thẳng (`Tier 1 = 0s`).
     - **Mức 1 (Tự dựng `1` mini-preview cục bộ qua `generative_ui`):** Tự bật trước `/spec-plan`/`/build` khi thêm màn hình/panel/luồng mới, đổi bố cục/điều hướng chính, chuẩn hóa tương tác trên `>= 2` khối anh em, hoặc chọn giữa `>= 2` phương án UX.
       - Kế thừa token `design-system.md`, mô phỏng đúng vùng đổi (kèm bề mặt thiết bị khai báo & `1` biên sau biến đổi).
       - Khi `write_file` bị khóa (Plan Mode) hoặc ngoài Antigravity, **bắt buộc** vẽ `ASCII Wireframe + 1 Bảng Đối Chiếu 4 cột (<= 6 dòng: Hành động | Khối áp dụng | Thiết bị/Bề mặt | Hậu quả biên)` ngay trong chat trước `ask_question` — cấm bỏ qua trực quan hóa.
     - **Mức 2 (Hỏi chọn gọn 1 câu):** Khi cần cảm giác bấm thực tế với component/dữ liệu giả, hỏi chọn giữa xem nhanh Mức 1 hay dựng **Living Prototype** trên bản nháp tách riêng `draft/<slug>` (bắt buộc bàn giao ở trạng thái mở sẵn `Ready-to-Review Handover` theo `PA3` tại `../checkpoint/references/git-vibecoder-guide.md` Mục 4).
2. **Kiến Trúc Trải Nghiệm Chuẩn JTBD Jim Kalbach (5 Tầng Garrett: `Strategy -> Scope -> Structure -> Skeleton -> Surface`):**
   - **Tầng `Scope` (`Khung 3 Tầng`, `Mức 2 Chống Rò Giải Pháp` & Vòng Đời Duyệt `Job Story`):**
     - **Khung 3 Tầng:** (1) `Main Job → Sản phẩm`; (2) `Job Step + Desired Outcomes → Tính năng chính (F-xx)`; (3) `Bối cảnh đời thực + Micro-job độc lập giải pháp (Job Story JS-xx) → Tính năng con (F-xx.y)`.
     - **Luật Mức 2 (*Domain Context vs. Solution Leak*):** Toàn bộ vế `Khi [bối cảnh]` và `tôi muốn [micro-job]` của `Job Story` phải đứng ở thế giới đời thực của người dùng (hoặc hoàn cảnh công việc trong `F-xx`), **tuyệt đối không** nhét thao tác giao diện hay tên giải pháp kỹ thuật (bị cảnh báo `P2 JOBSTORY_SOLUTION_LEAK` khi `/audit`):
       - ❌ *Lộ UI:* *"Khi mở modal bấm nút xuất CSV, API trả JSON..."* $\rightarrow$ ✅ *Đời thực:* *"Khi cần chốt số liệu cuối tháng trước giao ca, tôi muốn chuyển dữ liệu giao dịch sang sổ kế toán nhanh, để tránh sai sót nhập tay."*
     - **Vòng Đời `3` Trạng Thái & Quy tắc 3 nhánh (`1–3` câu / `F-xx`, ưu tiên `<= 12–16` câu toàn sản phẩm):** `parseJobStories` đọc `1` cờ `VERIFIED` (bỏ trống/`DRAFT` = chưa xác nhận) để suy dẫn `3` trạng thái:
       - `📝 Nháp` (chưa xây `F-xx.y` `ACTIVE`), `🟠 Chưa duyệt` (AI tự giả định/reverse và đã có `F-xx.y` `ACTIVE`), `✅ Đã duyệt` (có `VERIFIED` sau User chốt).
       - Khi thiết kế tính năng con, trình bày `Job Story` tiếng Việt đời thường để User duyệt hoặc dán prompt từ Cockpit (`/design` rà sửa và gắn `VERIFIED` khi đồng ý). `Skip` khi sửa thẩm mỹ nhỏ hoặc hạ tầng/`Consumption`/`Guard` (`CJ-xx`/`GUARD`/`ENABLER`).
     - Ghi danh mục `JS-01..JS-nn` (ID bất biến; mỗi `JS` thuộc đúng `1` `F-xx` để `verifySubFeatureContracts` kiểm chéo sở hữu) kèm neo `[F-xx · Step X · DO-xx]` (hoặc `[F-xx · Step X · DO-xx · VERIFIED]` khi đã duyệt) trong `.brain/docs/feature-map.md`.
   - **Tầng `Structure` (`UED Focus Areas & Mental Model Navigation`):** Gom `Little/Micro-Jobs` của `Job Performer` thành Khu vực Trọng tâm (`Focus Areas`) và dựng cây điều hướng theo tư duy công việc; **cấm** menu bê nguyên bảng Database (`CRUD-Mirroring`) và không để tính năng `Buyer` lấn át `Job Performer`.
   - **Tầng `Skeleton` (`App Shell & Responsive Collapse`):** Chốt App Shell, quy tắc co giãn `1440x900 <-> 390x844` (Sidebar $\rightarrow$ Drawer/Bottom Nav, Bảng $\rightarrow$ Card/Sticky, Modal $\rightarrow$ Sheet) và ánh xạ `2–3` Layout Archetypes tới nhóm `F-xx` trong `design-system.md` (**không lặp cột `Route`** của `feature-map.md`).
   - **Tầng `Surface` (`Evidence-First UI`, `Onboard 2x2`, Component States & `Product Glossary`):** Tầng 1 (`At-a-Glance`) hiện ngay **bằng chứng thị giác xác thực (`Show, Don't Tell`)**; `Onboard Into The Job (2x2)` định vị `1` phân nhóm chủ đạo tại `Empty` (`Q1..Q4`).
     - Chuẩn hóa `focus-visible`, inline validation, khóa double-submit, destructive confirm; chốt **`Product Glossary` (`5–10` từ) & In-App Microcopy** trong `design-system.md` làm SSoT gốc cho `/gtm` kế thừa sau.
     - **Hợp đồng Giao diện Đa bề mặt (Cross-Surface Seam):** Khi đổi màu, theme, token CSS hoặc trạng thái trên `1` bề mặt (`Client`, `Desktop`, `Extension`, `Popup`, `Overlay`), đối chiếu toàn bộ bề mặt còn lại trong `## Hợp Đồng Dùng Chung` (nếu có) trước khi chốt thiết kế.
     - **Nhất Quán Thao Tác, Cắt Trùng & Bất Biến Biên (`Action-Surface Parity`, miễn `Mức 0`):**
       - (1) *1 Ý định = 1 Cơ chế & 1 Nhãn chuẩn* xuyên khối/màn anh em (chi tiết vào tooltip/title; tách khi luồng khác biệt & giải trình `(+)/(-)`);
       - (2) *Subtract-Before-Add & Modality-Fit*: cắt/gộp nút trùng trước khi thêm, ẩn điều khiển vô dụng theo thiết bị;
       - (3) *Bất biến hậu quả biên*: chốt ở `0 / 1 / < cols / trần / đổi chế độ` (không hổng cột khi `< cols`, khóa/ẩn xóa ở `n = 1`, ẩn sạch ở Khách/Export).
     - **Kỷ Luật Thẩm Mỹ & Chống AI UI Slop (`Gemini 4 Craft — 0 phụ thuộc ngoài`, bảo toàn `Skip`/`Mức 0`):**
       - *Opening Format Fit:* Dashboard, tool, docs, blog mở thẳng vào nội dung/workspace sống (`Evidence-First`, `0` hero marketing `100vh`); chỉ trang Landing/Brand/Storefront dùng hero (tránh chia đôi `50/50` mòn cũ, copy phụ `<= 25` từ, `1` CTA chính, cấm dải KPI/spec 3–4 cột dưới đáy hero).
       - *Typography & Bảo vệ Dấu Tiếng Việt:* Tối đa `2` họ font, dùng `font-variant-numeric: tabular-nums` thay font monospace thứ 3 (trừ app code/terminal); khóa `<= 3` bậc cỡ thân (`4` chỉ cho dashboard/bảng dày đặc; trừ hero `<h1>` & brand wordmark), không chữ `< 13px` above-the-fold, nhãn *sentence case* (tránh `ALL CAPS`).
         - Với tiếng Việt giữ `line-height >= 1.25` ở tiêu đề / `>= 1.45` ở body, tránh `letter-spacing` âm làm cụt dấu kép (`ệ`, `ữ`, `ắ`), không khóa `width` cố định ở nút/tab tiếng Việt.
       - *Zero Decorative Clutter (có ngoại lệ Web App):* Cấm eyebrow/kicker trên `<h1>/<h2>`, cấm badge/chip rỗng không tương tác, cấm đánh số `01/02` hay chấm `"LIVE"` giả, tối đa `1` CTA chính/section (chọn mode dùng segmented/tab/radio), cấm lồng card-trong-card.
         - **Giữ nguyên** status badge gắn dữ liệu thật (`ACTIVE`, `P0/P1`, chip lọc, bộ đếm) và mã định danh thật (`F-xx`/`JS-xx`, `tabular-nums`).
       - *Màu, Copy & Chuyển động:* Tránh phản xạ beige/terracotta hoặc nền tối + neon tím khi brief không yêu cầu; tiêu đề dẫn lợi ích người dùng thay vì thông số thô; **cấm `transition: all` / `transition-all`** (chỉ định thuộc tính tường minh + `140–240ms` ease-out + tôn trọng `prefers-reduced-motion`).
3. **Chất Lượng Giao Diện & Bản Đồ Tính Năng (`.brain/docs/feature-map.md`):**
   - Bảng 6 cột (`ID | Tính năng | Route / Entry | Entry File | data-testid | Trạng thái`) phản ánh cân đối **toàn bộ sản phẩm**: ưu tiên đặt nhóm năng lực lõi (`CLI / Backend / Workflow / AI`, `data-testid: N/A`) lên đầu và gom UI theo nhóm hợp lý (tránh chẻ nhỏ từng nút làm lệch nhận thức PO/PM).
   - Dùng **Mục 3 (`Chi Tiết Tính Năng Con` — hỗ trợ 5 cột cũ hoặc 6 cột mới):** `| Mã con (F-xx.y) | Mục đích | Điểm vào / Cách kích hoạt | Kết quả nhìn thấy được | Neo kiểm chứng (File / testid / Txx) | Trạng thái |`.
     - Cột `Mục đích` chỉ nhận 4 loại neo đóng kín: `` `JS-xx` `` (Micro-Job tương tác thật), `` `CJ-xx` `` (Consumption), `` `GUARD:KA-xx|NG-x|CM` `` (Ràng buộc an toàn / Counter-Metric), hoặc `` `ENABLER:F-xx` `` (Hạ tầng phục vụ tính năng đích).
   - **Mục 4 tùy chọn — Bất biến Nghiệp vụ (`BR-01..BR-nn`, trần `<= 12` luật, dạng gạch đầu dòng ở cuối `feature-map.md`; cấm dùng bảng `>= 6` cột để an toàn với `verifyFeatureMap`):** Chỉ bật khi có luật đụng tiền, hạn mức, phân quyền, xóa/giữ dữ liệu hoặc công thức lõi *(bỏ qua cho UI vặt/app đơn giản/CLI)*.
     - Viết bằng tiếng Việt đời thường, gắn neo test bảo vệ sau `/build`: ``- `BR-01` `[F-xx · Txx]`: Khi [điều kiện], hệ thống bắt buộc [hành xử]; cấm [ngoại lệ].``
   - Bắt buộc xử lý **`event.isComposing`** trên mọi ô nhập/lọc tiếng Việt Unikey/EVKey; đủ 4 Page States (`Default`, `Loading`, `Empty`, `Error`); vùng chạm Mobile `>= 44x44px`; gắn `data-testid` cho thao tác UI chính và chuyển trạng thái sang `DESIGNED` trong `.brain/docs/feature-map.md`.
   - **Khối Sơ đồ Luồng Trải Nghiệm (`UX Flow` theo Hình thái Bề mặt):** Ngay dưới bảng 6 cột trong `feature-map.md`, ghi mục `## 2. Luồng Trải Nghiệm Người Dùng (UX Flow)` chứa `mermaid` (`flowchart LR`) gồm 3 chặng gắn `F-01..F-nn` theo đúng hình thái (**có nhánh ngoại lệ/phục hồi chính cho `BOTTLENECK`**):
     - **Dự án lai (`Core + GUI`):** Vẽ hành trình công việc cốt lõi toàn vòng đời có tích hợp bề mặt UI.
     - **Dự án GUI:** `1. Điểm Vào & Quan Sát` $\rightarrow$ `2. Thao Tác & Kích Hoạt` $\rightarrow$ `3. Phản Hồi & Kết Quả`.
     - **Dự án Developer CLI (`clig.dev` & `software-arch.md` Rule #2):** `1. Ngữ Cảnh & Command` $\rightarrow$ `2. Tham Số & Gate (--flags, --dry-run)` $\rightarrow$ `3. Stdout/JSON, Stderr & Exit 0/1`.
     - **Dự án Workflow / Vault (`Topology A`):** `1. Ý Định & Lệnh (/skill, Prompt, Note)` $\rightarrow$ `2. Điều Phối (Ask-Once, 1-Gate)` $\rightarrow$ `3. Hiện Vật & Đồng Bộ SSoT`.
4. **Kiểm Thử Trực Quan:** Dựng thẳng trên codebase thật (`<= 800 dòng/file`), kiểm tra qua `browser` subagent (`Model: "flash"`, **`1440x900` & `390x844`**) hoặc Playwright/DOM test nếu `NO_ACTIVE_BROWSER_WINDOW`.
