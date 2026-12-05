# Mẫu Khung Mở `.brain/docs/design-system.md` (Trần `<= 120` Dòng, Lõi `~70–85` Dòng)

> **Nguyên tắc Khung Mở:** Chỉ chuẩn hóa tên **6 khóa màu lõi** (`bg.canvas`, `bg.surface-1`, `text.primary`, `text.secondary`, `accent.primary`, `accent.on`) để bộ kiểm toán tính tương phản WCAG AA tự động; **8 role còn lại là gợi ý mặc định** và **mở rộng tự do (`+ custom roles`)**. Stack, Mật độ, Lưới, Motion và Light/Dark (`N/A`) tùy biến tự do theo sản phẩm.

## 1. Identity & Grounding
- **Device Strategy:** `<1440x900 Desktop <-> 390x844 Mobile | Mobile-only | Extension | N/A>`
- **Aesthetic Direction & Ref:** `<1 dòng mô tả style>` | Ref/Preview: `<URL / UI kit / Preview OK>`
- **Density (gợi ý):** `<Compact | Comfortable | Spacious | tùy biến>` | **UI Stack:** `<Tailwind / CSS Vars / shadcn / MUI / RN / Flutter / ...>`
- **Design Dials *(tùy chọn, 1–10)*:** `Variance <1–10> | Motion <1–10> | Density <1–10>` *(hoặc `N/A`)*
- **Domain Anti-Patterns *(cấm dùng)*:** `<2–4 mẫu UI/màu/hiệu ứng kỵ ngành cần tránh — gợi ý anti-slop chung: hero 100vh trên dashboard/tool, eyebrow/badge trang trí giả, card lồng card, beige hoặc dark-neon mặc định>`

## 2. Semantic Color Tokens (`Light / Dark` — WCAG AA `>= 4.5:1` chữ, `>= 3:1` UI)
> Ghi mã `#RRGGBB` (hoặc `#RGB`) gốc ở đầu ô để parser kiểm tự động; alias Tailwind/UI kit đặt trong ngoặc; chế độ không dùng ghi `N/A`.

| Role | Light | Dark | Vai trò / Ghi chú |
| :--- | :--- | :--- | :--- |
| `bg.canvas` | `#FFFFFF` | `#0B0F17` | **[Lõi]** Nền trang chính |
| `bg.surface-1` | `#F8FAFC` | `#111827` | **[Lõi]** Bề mặt thẻ / panel cấp 1 |
| `text.primary` | `#0F172A` | `#F8FAFC` | **[Lõi]** Chữ chính (đạt `>= 4.5:1` trên canvas & surface-1) |
| `text.secondary` | `#475569` | `#CBD5E1` | **[Lõi]** Chữ phụ / mô tả (đạt `>= 4.5:1` trên canvas & surface-1) |
| `accent.primary` | `#2563EB` | `#3B82F6` | **[Lõi]** Màu nhấn chính / CTA |
| `accent.on` | `#FFFFFF` | `#FFFFFF` | **[Lõi]** Chữ/icon trên nền `accent.primary` (`>= 4.5:1`) |
| `bg.surface-2` | `#F1F5F9` | `#1E293B` | *(Gợi ý)* Bề mặt nổi / dropdown / hover |
| `border.subtle` | `#E2E8F0` | `#334155` | *(Gợi ý)* Viền mảnh phân tách |
| `border.strong` | `#94A3B8` | `#64748B` | *(Gợi ý)* Viền input / focus ring |
| `text.muted` | `#64748B` | `#94A3B8` | *(Gợi ý)* Placeholder / chú thích phụ |
| `status.success` | `#15803D` | `#4ADE80` | *(Gợi ý)* Thành công (kèm icon/nhãn, không báo chỉ bằng màu) |
| `status.warning` | `#B45309` | `#FBBF24` | *(Gợi ý)* Cảnh báo |
| `status.danger` | `#B91C1C` | `#F87171` | *(Gợi ý)* Lỗi / thao tác nguy hiểm |
| `status.info` | `#0369A1` | `#38BDF8` | *(Gợi ý)* Thông tin trung tính |

*(Mở rộng tự do: thêm hàng `+ custom roles` như `accent.secondary`, `chart.1..n`, `surface.glass` nếu cần.)*

## 3. Visual Scale *(Gợi ý mặc định — tùy biến hoặc ghi `N/A` tự do)*
- **Typography:** `<<= 2 họ font hỗ trợ dấu tiếng Việt>` + `<tabular-nums thay font mono thứ 3 trừ app code/terminal>`; Type Scale (`<= 3 bậc thân, 4 nếu dashboard/bảng dày: Display / H1 / H2 / Body >= 14px, không < 13px above-the-fold; tiếng Việt line-height >= 1.25 heading / >= 1.45 body, tránh tracking âm cụt dấu, không khóa width cố định ở nút/tab; nhãn sentence case`).
- **Spacing, Radius, Elevation & Icon:** Lưới `<4px | 8px>`, Radius (`sm / md / lg / full`), Elevation & Z-index (`base / sticky / drawer / modal / toast`), `1` bộ Icon + stroke thống nhất *(cấm trộn emoji/nhiều lib)*.
- **Motion *(có điều kiện)*:** `<140–240ms ease-out tường minh thuộc tính transform/opacity; cấm transition: all / transition-all>` + bắt buộc tôn trọng `prefers-reduced-motion` *(hoặc `N/A`)*.

## 4. Skeleton *(Không lặp cột `Route` của `feature-map.md`)*
- **App Shell & Responsive Collapse:** `<Sidebar <-> Bottom Nav/Drawer; Data Table <-> Card Stack; Modal <-> Bottom Sheet | N/A nếu Desktop-only>`

| Layout Archetype | Nhóm tính năng (`F-xx`) | Co giãn Responsive (`1440 <-> 390`) | Khối `Evidence-First` (`At-a-Glance`) |
| :--- | :--- | :--- | :--- |
| `<vd: Workspace / Dashboard>` | `<F-01..F-03>` | `<2 cột -> 1 cột + drawer>` | `<Bằng chứng quyết định chính>` |

## 5. Page (`4`) & Component Interaction / Feedback States *(Bỏ dòng không áp dụng)*
- **4 Page States:** `Default` | `Loading` (Skeleton `0-CLS`) | `Empty` (`Onboard 2x2`) | `Error` (thông báo hướng hành động + Retry).
- **Component States:** `hover / active / focus-visible` *(không xóa outline)* / `disabled / selected`; Inline validation (`aria-describedby`, giữ dữ liệu đang nhập); Khóa double-submit khi mutate; Destructive Confirm (hành động xóa/thanh toán); Retry banner.

## 6. UX Writing, Product Glossary & Locale *(SSoT gốc cho `/gtm` kế thừa sau)*
- **UI Tone & Error Formula:** `<1 dòng giọng điệu sản phẩm>` | Lỗi = *Chuyện gì xảy ra + Làm gì tiếp* *(0% lộ mã biến/jargon Dev)*.
- **Locale Format:** `<DD/MM/YYYY | tiền tệ | quy ước đơn ngữ hoặc đa ngữ i18n>`.

| Khái niệm | Nhãn UI chuẩn | Cấm dùng |
| :--- | :--- | :--- |
| `<Thực thể / hành động lõi>` | `<Từ nhất quán trên toàn app>` | `<Từ đồng nghĩa gây nhiễu / jargon>` |

## 7. Token SSoT Path
- **File Token Nguồn Duy Nhất:** `<vd: src/styles/tokens.css | tailwind.config | src/theme.ts>` *(cấm hardcode hex rải rác trong component; tùy chọn bật `invariants.forbidPatterns` trong `project-profile.json`)*.
