---
name: audit
description: Kiểm toán chỉ đọc 5 trụ cột, chuỗi vận hành mục đích & lăng kính lazy-load.
---

# Chế Độ 10: Kiểm Toán Chỉ Đọc Toàn Diện (`/audit`)

> **Kỷ luật `100% Read-Only` & `EVIDENCE_BOUNDARY`:** Không sửa Phân vùng 1/2; không bảo User gõ CLI; chỉ kết luận từ tệp/lệnh đã đọc, phần chưa kiểm ghi rõ `UNVERIFIED`.

## Quy Trình Kiểm Toán Phân Tầng (`<= 25 Dòng`)
1. **Lớp 1 Cơ học (`--exec --write-state`):** Chạy `node .agents/scripts/ai-native-cli.mjs audit --exec --write-state` (`[SCHEDULED_AUDIT]` dùng `--preflight`, `--mark-deep`, `WEEKLY_FULL` thêm `--mark-full`).
   - Đọc `buckets` (`hardErrors`, `contradictions`, `coverageAndBlindSpots`), `findings`, `projectReadiness`, `intentChainSummary`, `verify`, `depAudit`, `docAudit`, `recommendedLenses`, `hardLimits`; đối chiếu 4 chiều (`Code<->Docs<->Audit<->UI`).
2. **Nạp Lười Lăng Kính (`01..04`, 3 trục):** Đọc `.agents/skills/audit/references/` theo `recommendedLenses`:
   - Trục 1 (`hardErrors`): `01-appsec-backend-data.md` | Trục 2 (`UI/Surface`): `02-ui-ai-surfaces.md` | Trục 3 (`contradictions`/`coverageAndBlindSpots`): `03-doc-contradiction-matrix.md` + `04-intent-chain-audit.md`.
   - **Scoped Focus:** Hỏi hẹp dồn 1 lăng kính; rà vùng tác động (`/audit vùng tác động`) chỉ đọc `.brain/telemetry/audit-state.json#impactHighlight` + `git diff` (`+ ✓/✎` -> `⚡` -> `?` thật/dư -> `🔓/❖/điểm mờ`), không quét toàn repo.
   - **Lens Fan-Out:** `<= 6` tệp đọc trực tiếp; `7–19` tệp gọi song song 1 `research`/lăng kính; `>= 20` tệp hoặc `>= 3` module gọi `run_workflow`. Subagent trả `[{sev, pillar, chainId?, fileLine, impact, fix, guard}]`, `checkedScope`, `unverified`.
3. **Bề Mặt & Trải Nghiệm:** Nếu GUI Web/PWA, dùng `browser` (`Model: "flash"`, `1440x900` & `390x844`) kiểm `0 console.error`, `DOM Text Hygiene`, IME tiếng Việt và 4 trạng thái.
## Đầu Ra Báo Cáo Cho Vibe Coder
- **Tóm tắt 30 giây (trên cùng, tiếng Việt đời thường, `0` thuật ngữ nội bộ):** Hệ thống có hoạt động đúng mục đích không? Có nguy cơ mất an toàn hay hỏng luồng chính cần sửa ngay?
- **Bảng 5 Trụ Cột + Chuỗi Mục Đích & 3 Ngăn:** Trình bày nhãn tiếng Việt rõ nghĩa (*Đạt / Cảnh báo / Nghiêm trọng / Bị chặn / Chưa kiểm*), nêu rõ phạm vi đã kiểm và phần chưa kiểm (0 dán mảng JSON thô).
- **Ranh giới lỗi `P0/P1` (`Contract-Backed Bug Boundary`):** Chỉ xếp `P0/P1` khi lệch **hợp đồng hiển ngôn** (`docs`/type/`BR-xx`/`DO-JS`/schema) hoặc **bất biến phổ quát** (crash, mất dữ liệu, treo) kèm kịch bản kích hoạt (`Trigger Path`); gu thiết kế đẩy sang `P2`.
- **Chi tiết `P0/P1` (`<= 4` ý/mục):** Vấn đề theo vai trò & hành vi -> Tác động -> Hướng sửa & phòng ngừa -> `/debug` | `/refactor` | `/spec-plan` *(neo `file#L..` cuối mục khi hỏi sâu)*. Gom `P2` cho `/waitlist`; lọc `Hard Limits`.
- **Chốt 3–4 hành động (`0%` CLI lộ ngoài):** Sửa lỗi nghiêm trọng | Lập kế hoạch | Đưa vào `/waitlist` | Bỏ qua `#N` (AI chạy ngầm `audit --ignore <fp>`) | Bổ sung hồ sơ (`/audit-docs` Pha 2).
- **Phản hồi Khung:** Đẩy lỗi Khung ngầm qua `ai-native-cli.mjs feedback --tier FIX`; cấm sửa `.brain/active-context.md`.
