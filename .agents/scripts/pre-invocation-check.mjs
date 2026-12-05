// AI-Native Lean Core - PreInvocation Hook (< 15ms warm, Lazy Pull-on-Open, 0 PowerShell)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { normSlash, readJsonSafe, writeAtomic, withFileLock, findWorkspaceRoot, isLabPath, resolveGitContext, redactSecrets, sanitizeLocalPaths } from './core-utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const allowEmpty = () => { process.stdout.write('{}\n'); process.exit(0); };
const mkMd = (user_markdown) => ({ systemMessage: { systemMessage: '', metadata: { user_markdown } } });
const mkSys = (systemMessage) => ({ systemMessage: { systemMessage } });
const isValidFwDir = (d) => Boolean(d && fs.existsSync(path.join(d, 'resources', 'hooks-store', 'scripts', 'ai-native-cli.mjs')));

function resolveHostFwFast(hints = [], hostObj = {}) {
  const list = Array.isArray(hints) ? hints : [hints];
  const cands = [...list, hostObj?.frameworkRoot || '', path.resolve(__dirname, '..', '..', '..'), path.resolve(__dirname, '..', '..')];
  for (const c of cands) { if (c && c !== '.' && isValidFwDir(path.resolve(String(c)))) return path.resolve(String(c)); }
  return '';
}

function readStdin(idleMs = 120, maxMs = 2000) {
  if (process.stdin.isTTY) return Promise.resolve('');
  return new Promise((resolve) => {
    const chunks = [];
    let done = false;
    let idleTimer = null;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(idleTimer);
      clearTimeout(maxTimer);
      try { process.stdin.pause(); } catch {}
      resolve(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, ''));
    };
    const bump = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(finish, idleMs);
    };
    const maxTimer = setTimeout(finish, maxMs);
    bump();
    process.stdin.on('data', (c) => {
      chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
      const totalBytes = chunks.reduce((acc, b) => acc + b.length, 0);
      if (totalBytes < 65536 && c.toString('utf8').trimEnd().endsWith('}')) {
        try {
          const full = Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '').trim();
          if (full.startsWith('{') && full.endsWith('}')) { JSON.parse(full); finish(); return; }
        } catch {}
      }
      bump();
    });
    process.stdin.on('end', finish);
    process.stdin.on('error', finish);
    process.stdin.resume();
  });
}

function isSubagent(trPath) {
  try {
    if (!trPath || !fs.existsSync(trPath)) return false;
    const fd = fs.openSync(trPath, 'r');
    const buf = Buffer.alloc(8192);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    for (const ln of buf.toString('utf8', 0, n).split(/\r?\n/).slice(0, 25)) {
      if (/"source"\s*:\s*"USER_EXPLICIT"/.test(ln)) return false;
      if (/"type"\s*:\s*"(?:USER_INPUT|SYSTEM_MESSAGE)"/.test(ln) && /\[Message\]\s+timestamp=\S+\s+sender=[0-9a-fA-F-]{36}\b/.test(ln)) return true;
      if (/"source"\s*:\s*"MODEL"/.test(ln)) break;
    }
  } catch {}
  return false;
}

export function evaluateContextGuard(wsRoot, payload = {}, prof = {}, opts = {}) {
  const cfg = prof?.contextGuard || {};
  if (cfg.enabled === false) return {};
  const geminiWarn = Number(cfg.geminiWarnTokens) || 400000, claudeWarn = Number(cfg.claudeWarnTokens) || 155000;
  const maxCk = Number(cfg.maxCheckpoints) || 2, strictDownshift = Boolean(cfg.strictDownshiftGuard);
  const now = Number(opts.nowMs ?? Date.now()), convId = String(payload?.conversationId || '').trim();
  const trPath = String(payload?.transcriptPath || '').trim(), lastIn = String(payload?.lastUserInput || '').trim();
  const isSnooze = /^(?:hoãn\s+nhắc|hoan\s+nhac|bỏ\s+qua\s+nhắc|bo\s+qua\s+nhac|tắt\s+nhắc\s+ngữ\s+cảnh|snooze\s+context)/i.test(lastIn);
  const isFallbackA = /(?:xuất\s+bản\s+tự\s+chứa|xuat\s+ban\s+tu\s+chua|handoff\s+tự\s+chứa|prompt\s+chuyển\s+hội\s+thoại\s+tự\s+chứa)/i.test(lastIn);
  const isHybridB = !isFallbackA && /(?:tạo\s+prompt\s+chuyển\s+hội\s+thoại|chuyển\s+hội\s+thoại|tạo\s+handoff\b)/i.test(lastIn);
  const trExists = Boolean(trPath && fs.existsSync(trPath));
  if (!isSnooze && !isFallbackA && !isHybridB && !trExists) return {};

  const statePath = path.join(wsRoot, '.brain', 'telemetry', 'context-guard-state.json');
  const state = readJsonSafe(statePath) || { schemaVersion: 1, sessions: {} };
  const sessions = (state.sessions && typeof state.sessions === 'object') ? { ...state.sessions } : {};
  const stateKey = convId || (trExists ? path.basename(path.dirname(path.dirname(path.dirname(trPath)))) : 'default');
  const prev = (sessions[stateKey] && typeof sessions[stateKey] === 'object') ? sessions[stateKey] : {};
  const saveState = (nextSess) => {
    if (!convId && stateKey === 'default') return;
    sessions[stateKey] = nextSess;
    const cutoff = now - 14 * 86400000;
    const kept = Object.entries(sessions).filter(([, v]) => v && Number(v.updatedAtMs || 0) >= cutoff)
      .sort((a, b) => Number(b[1].updatedAtMs || 0) - Number(a[1].updatedAtMs || 0)).slice(0, 30);
    try { writeAtomic(statePath, JSON.stringify({ schemaVersion: 1, sessions: Object.fromEntries(kept) }, null, 2)); } catch {}
  };

  let fileSize = Number(prev.lastFileSize || 0), ckCount = Number(prev.checkpointCount || 0);
  let usedTokens = Number(prev.lastCtxTokens || 0), lastModel = String(prev.lastModel || ''), isEstimated = false;
  if (trExists) {
    try {
      const stat = fs.statSync(trPath);
      fileSize = stat.size;
      let prevSize = Number(prev.lastFileSize || 0);
      if (fileSize < prevSize) { prevSize = 0; ckCount = 0; }
      const fd = fs.openSync(trPath, 'r');
      try {
        const tailLen = Math.min(fileSize, 65536);
        if (tailLen > 0) {
          const tailBuf = Buffer.alloc(tailLen);
          fs.readSync(fd, tailBuf, 0, tailLen, fileSize - tailLen);
          const lines = tailBuf.toString('utf8').split(/\r?\n/);
          let found = false;
          for (let i = lines.length - 1; i >= (fileSize > tailLen ? 1 : 0); i--) {
            const ln = lines[i].trim();
            if (!ln || !ln.includes('"PLANNER_RESPONSE"')) continue;
            try {
              const obj = JSON.parse(ln);
              if (obj?.type !== 'PLANNER_RESPONSE') continue;
              found = true;
              if (obj.model) lastModel = String(obj.model);
              const hasTok = typeof obj.input_tokens === 'number' || typeof obj.cache_read_tokens === 'number';
              if (hasTok) {
                usedTokens = Number(obj.input_tokens || 0) + Number(obj.cache_read_tokens || 0) + Number(obj.output_tokens || 0);
                isEstimated = false;
              } else { usedTokens = Math.round(fileSize / 4); isEstimated = true; }
              break;
            } catch {}
          }
          if (!found && usedTokens === 0 && fileSize > 0) { usedTokens = Math.round(fileSize / 4); isEstimated = true; }
        }
        if (fileSize > prevSize) {
          const MAX_DELTA = 262144;
          const overlap = prevSize > 0 ? Math.min(prevSize, 32) : 0;
          const rawStart = prevSize - overlap;
          const readStart = (fileSize - rawStart > MAX_DELTA) ? Math.max(0, fileSize - MAX_DELTA) : rawStart;
          const effOverlap = readStart === rawStart ? overlap : 0;
          const deltaLen = fileSize - readStart;
          const deltaBuf = Buffer.alloc(deltaLen);
          fs.readSync(fd, deltaBuf, 0, deltaLen, readStart);
          const deltaStr = deltaBuf.toString('utf8');
          for (const m of deltaStr.matchAll(/"type"\s*:\s*"CHECKPOINT"/g)) {
            if (effOverlap === 0 || Buffer.byteLength(deltaStr.slice(0, m.index + m[0].length), 'utf8') > effOverlap) ckCount++;
          }
        }
      } finally { fs.closeSync(fd); }
    } catch {}
  }

  const isSmallWin = (m) => /claude/i.test(String(m || '')) && !/\b1m\b/i.test(String(m || ''));
  const rawModel = String(payload?.modelName || '');
  const effModel = (rawModel && !/^auto$/i.test(rawModel)) ? rawModel : lastModel;
  const warnLimit = isSmallWin(effModel) ? claudeWarn : geminiWarn;
  const isDownshift = Boolean(rawModel && !/^auto$/i.test(rawModel) && isSmallWin(rawModel) && lastModel && !isSmallWin(lastModel) && usedTokens >= claudeWarn);
  const nextSess = { ...prev, lastFileSize: fileSize, checkpointCount: ckCount, lastCtxTokens: usedTokens, lastModel: effModel || lastModel, updatedAtMs: now };

  if (isSnooze) {
    nextSess.snoozed = true;
    saveState(nextSess);
    return { injectSteps: [mkMd('Đã hoãn cảnh báo ngữ cảnh cho phần còn lại của phiên này. Bạn vẫn có thể nhắn **"Tạo prompt chuyển hội thoại"** bất cứ lúc nào khi muốn chuyển phiên.')] };
  }
  if (isHybridB) {
    const handoffsDir = path.join(wsRoot, '.brain', 'telemetry', 'handoffs');
    fs.mkdirSync(handoffsDir, { recursive: true });
    const oldMd = fs.readdirSync(handoffsDir).filter((f) => f.endsWith('.md')).map((f) => {
      const fp = path.join(handoffsDir, f);
      try { return { fp, mt: fs.statSync(fp).mtimeMs }; } catch { return { fp, mt: 0 }; }
    }).sort((a, b) => b.mt - a.mt);
    for (const item of oldMd.slice(9)) { try { fs.rmSync(item.fp, { force: true }); } catch {} }
    const d = new Date(now), p2 = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}`;
    const conv6 = (convId || 'local').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toLowerCase() || 'local';
    const handoffRel = `.brain/telemetry/handoffs/${stamp}-${conv6}.md`;
    saveState(nextSess);
    const tpl = [
      'Người dùng muốn chuyển sang cuộc hội thoại mới (Hybrid Handoff). Hãy thực hiện đúng 3 bước sau:',
      '1. Chạy `git status --short` để lấy hiện trạng đĩa thật. Tuyệt đối KHÔNG ghi API key, token hay mật khẩu vào tệp bàn giao.',
      `2. Dùng \`write_file\` ghi tệp \`${handoffRel}\` gồm đủ 6 mục: (1) Mục tiêu & Hiện trạng phiên; (2) Các quyết định đã chốt & Lý do; (3) Hướng/Phương án đã bác bỏ & Lý do; (4) Bản đồ tệp thật, trạng thái Git & con trỏ \`.brain/docs/*\` (không chép lặp SSoT); (5) Bước kế tiếp ngay lập tức; (6) Câu hỏi mở & nguồn \`conversationId: ${convId || 'N/A'}\`, \`transcriptPath: ${sanitizeLocalPaths(trPath || 'N/A')}\`.`,
      `3. Trả lời người dùng đúng 2 phần gọn: (a) Tóm tắt duyệt nhanh 5 gạch đầu dòng kèm link tới \`${handoffRel}\`; (b) Khối code \`6–8\` dòng Prompt Mồi để người dùng copy dán sang cuộc hội thoại mới (nhắc phiên mới đọc \`${handoffRel}\` và nạp ngữ cảnh dự án).`
    ].join('\n');
    return { injectSteps: [mkSys(tpl)] };
  }
  if (isFallbackA) {
    saveState(nextSess);
    const tplA = `Người dùng yêu cầu xuất bản bàn giao tự chứa (không ghi tệp). Hãy chạy \`git status --short\` lấy trạng thái đĩa thật, tuyệt đối KHÔNG chép API key/token/mật khẩu, và xuất 1 khối code Markdown tự chứa gồm đủ 6 mục: (1) Mục tiêu & Hiện trạng phiên; (2) Quyết định đã chốt & Lý do; (3) Hướng/Phương án đã bác bỏ & Lý do; (4) Bản đồ tệp thật, trạng thái Git & con trỏ \`.brain/docs/*\`; (5) Bước kế tiếp ngay lập tức; (6) Câu hỏi mở & nguồn \`conversationId: ${convId || 'N/A'}\`.`;
    return { injectSteps: [mkSys(tplA)] };
  }

  if (!nextSess.snoozed && trExists) {
    const kLabel = `~${Math.round(usedTokens / 1000)}K tokens${isEstimated ? ' (ước lượng)' : ''}`;
    const choices = 'Nhắn **"Tạo prompt chuyển hội thoại"** (bản gọn kèm tệp bàn giao), **"Xuất bản tự chứa"** (copy-paste thuần), gõ `/compact` để nén tại chỗ, hoặc **"Hoãn nhắc phiên này"**.';
    const lastDr = Number(nextSess.lastDriftCheckpointNotified || 0);
    if (isDownshift && !nextSess.downshiftNotified) {
      nextSess.downshiftNotified = true;
      saveState(nextSess);
      if (strictDownshift) {
        return { terminationBehavior: 'terminate', injectSteps: [{ errorMessage: { userMessage: `Ngữ cảnh hiện tại (${kLabel}) đã vượt ngưỡng model cửa sổ nhỏ (${effModel}). Hãy đổi tạm về model cửa sổ lớn 1 lượt để tạo Handoff nguyên vẹn rồi mở phiên mới, hoặc gửi lại tin nhắn để tiếp tục cho nền tảng tự nén.` } }] };
      }
      return { injectSteps: [mkMd(`Cảnh báo chuyển model (${effModel}): Ngữ cảnh phiên đã đạt ${kLabel}, vượt trần cửa sổ nhỏ và dễ bị ép tự nén hộp đen. Nên đổi tạm về model cũ 1 lượt để xuất Handoff giữ nguyên chi tiết. ${choices}`)] };
    }
    if (ckCount >= maxCk && ckCount >= (lastDr ? lastDr + 2 : maxCk)) {
      nextSess.lastDriftCheckpointNotified = ckCount;
      saveState(nextSess);
      return { injectSteps: [mkMd(`Cảnh báo nén ngữ cảnh chồng lớp: Phiên chat này đã trải qua ${ckCount} lần tự nén (hiện tại ${kLabel}), dễ rơi chi tiết đầu phiên. ${choices}`)] };
    }
    if (usedTokens >= warnLimit && !nextSess.warnM1Shown) {
      nextSess.warnM1Shown = true;
      saveState(nextSess);
      return { injectSteps: [mkMd(`Cảnh báo ngữ cảnh phiên chat: Phiên này đã đạt ${kLabel} (gần ngưỡng tự nén • ${ckCount} lần tự nén). ${choices}`)] };
    }
    if (fileSize !== Number(prev.lastFileSize || 0) || ckCount !== Number(prev.checkpointCount || 0) || usedTokens !== Number(prev.lastCtxTokens || 0)) {
      saveState(nextSess);
    }
  }
  return {};
}

function isVerifiedSystemInput(lastIn, trPath) {
  if (!trPath || !fs.existsSync(trPath)) return true;
  try {
    const st = fs.statSync(trPath), len = Math.min(st.size, 16384);
    if (st.size === 0) return true;
    const fd = fs.openSync(trPath, 'r'), buf = Buffer.alloc(len);
    try { fs.readSync(fd, buf, 0, len, st.size - len); } finally { fs.closeSync(fd); }
    const lines = buf.toString('utf8').split(/\r?\n/).filter(Boolean);
    let parsedAny = false;
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!/"type"\s*:\s*"(?:USER_INPUT|SYSTEM_MESSAGE)"/.test(lines[i])) continue;
      try {
        const o = JSON.parse(lines[i]);
        parsedAny = true;
        if (o?.type === 'SYSTEM_MESSAGE' && o?.source === 'SYSTEM') return true;
        if (o?.type === 'USER_INPUT' && o?.source === 'USER_EXPLICIT') {
          const c = String(o.content || '').trim();
          if (c.includes(lastIn.slice(0, 64))) return false;
        }
      } catch { if (/"type"\s*:\s*"USER_INPUT"/.test(lines[i])) return false; }
    }
    if (st.size > len && !parsedAny) return false;
  } catch {}
  return true;
}

function readGitHeadFast(wsRoot, prof = {}) {
  const empty = { branch: '', rawBranch: '', headSha: '', gitDir: '' };
  try {
    const { gitCwd } = resolveGitContext(wsRoot, prof), dotGit = path.join(gitCwd, '.git');
    if (!fs.existsSync(dotGit)) return empty;
    const st = fs.statSync(dotGit);
    let gitDir = st.isDirectory() ? dotGit : '';
    if (!gitDir && st.isFile()) {
      const ptr = fs.readFileSync(dotGit, 'utf8').replace(/^\uFEFF/, '').match(/^gitdir:\s*(.+)$/im)?.[1]?.trim();
      if (ptr) gitDir = path.resolve(gitCwd, ptr);
    }
    const headPath = gitDir ? path.join(gitDir, 'HEAD') : '';
    if (!headPath || !fs.existsSync(headPath)) return { branch: '', rawBranch: '', headSha: '', gitDir };
    const rawHead = fs.readFileSync(headPath, 'utf8').replace(/^\uFEFF/, '').trim();
    const m = rawHead.match(/^ref:\s*(refs\/heads\/(.+))$/);
    let headSha = '', branch = '', rawBranch = '';
    if (m) {
      const refRel = m[1].trim(), br = m[2].trim();
      rawBranch = br;
      if (br && br !== 'main' && br !== 'master' && br !== 'HEAD') branch = br;
      const cdP = path.join(gitDir, 'commondir'), refDir = fs.existsSync(cdP) ? path.resolve(gitDir, fs.readFileSync(cdP, 'utf8').trim()) : gitDir;
      const loose = [path.join(gitDir, refRel), path.join(refDir, refRel)].find((p) => fs.existsSync(p));
      if (loose) headSha = fs.readFileSync(loose, 'utf8').trim();
      else {
        const packed = [path.join(gitDir, 'packed-refs'), path.join(refDir, 'packed-refs')].find((p) => fs.existsSync(p));
        if (packed) for (const ln of fs.readFileSync(packed, 'utf8').split(/\r?\n/)) {
          if (ln.startsWith('#') || ln.startsWith('^')) continue;
          const sp = ln.trim().split(/\s+/); if (sp[1] === refRel) { headSha = sp[0]; break; }
        }
      }
    } else if (/^[0-9a-f]{40,}$/i.test(rawHead)) { headSha = rawHead; rawBranch = 'HEAD'; }
    return { branch, rawBranch, headSha, gitDir };
  } catch { return empty; }
}

const DRAFT_INTENT_RE = /(?:^|[\s,.;:!()])(?:áp\s+dụng(?:\s+bản\s+nháp)?\s+vào\s+bản\s+chính|ap\s+dung(?:\s+ban\s+nhap)?\s+vao\s+ban\s+chinh|gộp\s+bản\s+nháp|gop\s+ban\s+nhap|hủy\s+bản\s+nháp|huy\s+ban\s+nhap|quay\s+về\s+bản\s+chính|quay\s+ve\s+ban\s+chinh)(?:$|[\s,.;:!()?])/i;
const PREVIEW_INTENT_RE = /(?:^|[\s,.;:!()])(?:xem\s+thử\s+bản\s+nháp|xem\s+thu\s+ban\s+nhap|mở\s+bản\s+xem\s+thử|mo\s+ban\s+xem\s+thu|mở\s+bản\s+nháp|mo\s+ban\s+nhap|xem\s+lại\s+bản\s+nháp|xem\s+lai\s+ban\s+nhap|bản\s+nháp\s+này\s+có\s+gì|ban\s+nhap\s+nay\s+co\s+gi)(?:$|[\s,.;:!()?])/i;

export function evaluateDraftBranchGuard(wsRoot, payload = {}, prof = {}, opts = {}) {
  if (opts.skipDraftCheck || isLabPath(wsRoot)) return [];
  const { branch } = readGitHeadFast(wsRoot, prof);
  if (!branch) return [];
  const steps = [], lastIn = String(payload?.lastUserInput || '').trim();
  if (DRAFT_INTENT_RE.test(lastIn)) {
    steps.push(mkSys(`Người dùng muốn xử lý bản nháp tách riêng (\`${branch}\`). Hãy nạp \`.agents/skills/checkpoint/references/git-vibecoder-guide.md\` (Mục 4 PA3), dừng toàn bộ preview daemon (manage_task list -> kill) trước khi chuyển/gộp nhánh để tránh khóa tệp trên Windows (nếu gặp FILE_LOCK_BLOCKED, cấm git checkout -f), kiểm tra sạch working tree, bảo vệ \`.brain/*\`, và thực hiện gộp vào bản chính hoặc hỏi xác nhận lần cuối trước khi hủy bản nháp.`));
  } else if (PREVIEW_INTENT_RE.test(lastIn)) {
    steps.push(mkSys(`Người dùng muốn xem thử bản nháp tách riêng (\`${branch}\`). Hãy chạy \`node .agents/scripts/ai-native-cli.mjs git-check --fast\` để đọc \`reviewHandover\`, tóm tắt < 15 dòng thay đổi (git log/diff --stat/status) bằng tiếng Việt đời thường, và mở sẵn đúng bề mặt kiểm chứng theo \`.agents/skills/checkpoint/references/git-vibecoder-guide.md\` (Mục 4 PA3).`));
  }
  const guidePath = path.join(wsRoot, '.brain', 'telemetry', 'git-guide-state.json');
  const prev = readJsonSafe(guidePath) || {}, convId = String(payload?.conversationId || '').trim();
  if (steps.length === 0 && (!convId || prev.lastDraftNotifiedConvId !== convId || prev.lastDraftNotifiedBranch !== branch)) {
    steps.push(mkMd(`Lưu ý: Dự án đang đứng trên bản nháp tách riêng (\`${branch}\`), chưa gộp vào bản chính. Bạn có thể tiếp tục làm trên bản nháp này, nhắn **"Xem thử bản nháp"**, **"Áp dụng vào bản chính"**, hoặc **"Hủy bản nháp"** để quay về bản gốc.`));
    if (convId) {
      try {
        withFileLock(guidePath + '.lock', () => {
          const cur = readJsonSafe(guidePath) || { schemaVersion: 1 };
          writeAtomic(guidePath, JSON.stringify({ ...cur, schemaVersion: cur.schemaVersion || 1, lastDraftNotifiedConvId: convId, lastDraftNotifiedBranch: branch }, null, 2));
        });
      } catch {}
    }
  }
  return steps;
}

const HANDOFF_PACK_INTENT_RE = /(?:đóng\s+gói|dong\s+goi|chuyển|chuyen|bàn\s+giao|ban\s+giao)\s+(?:toàn\s+bộ\s+|toan\s+bo\s+)?(?:dự\s+án|du\s+an|project).*(?:máy\s+khác|may\s+khac|sang\s+máy|sang\s+may|github)|(?:đẩy|day|push)\s+(?:dự\s+án|du\s+an).*(?:máy\s+khác|may\s+khac)/i;

function readPresentEnvKeysFast(wsRoot, prof = {}) {
  const roots = [wsRoot, ...(prof?.topology === 'A' && prof?.productDir ? [path.resolve(wsRoot, String(prof.productDir))] : [])];
  const keys = new Set();
  for (const r of roots) for (const fn of ['.env', '.env.local']) {
    const p = path.join(r, fn);
    if (!fs.existsSync(p)) continue;
    try {
      for (const ln of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
        const m = ln.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
        if (m) keys.add(m[1]);
      }
    } catch {}
  }
  return keys;
}

export function evaluateHandoffResume(wsRoot, payload = {}, prof = {}, opts = {}) {
  if (opts.skipHandoffCheck || isLabPath(wsRoot)) return [];
  const lastIn = String(payload?.lastUserInput || '').trim();
  if (HANDOFF_PACK_INTENT_RE.test(lastIn)) {
    return [mkSys('Người dùng muốn đóng gói dự án để chuyển sang máy khác (PA1). Hãy đọc `.agents/skills/checkpoint/references/git-vibecoder-guide.md` (Mục 5), dừng tiến trình xem thử nền (`manage_task`), soạn `.brain/handoff/session.md` (6 mục sạch bí mật), chạy `node .agents/scripts/ai-native-cli.mjs git-check --handoff-pack`, hỏi xác nhận 1 câu trước `git push` (`No-Go 5`; nếu đang code dở/bẩn P1 thì đẩy lên nhánh `draft/handoff-*`), và sau khi đẩy xong nhắc User tự chép `.env` ngoài Git + đóng cửa sổ dự án này trên máy cũ để giải phóng CPU.')];
  }
  const latest = readJsonSafe(path.join(wsRoot, '.brain', 'handoff', 'latest.json'));
  if (!latest || latest.status !== 'READY_TO_RESUME' || !latest.handoffId) return [];
  const ackPath = path.join(wsRoot, '.brain', 'telemetry', 'handoff-ack.json');
  const ack = readJsonSafe(ackPath) || {};
  if (ack.acked?.[latest.handoffId]) return [];
  const convId = String(payload?.conversationId || '').trim();
  if (convId && ack.lastNotified?.[latest.handoffId] === convId) return [];

  const { rawBranch } = readGitHeadFast(wsRoot, prof);
  const staleBranch = Boolean(rawBranch && latest.branch && rawBranch !== latest.branch);
  const presentKeys = readPresentEnvKeysFast(wsRoot, prof);
  const missingEnv = (Array.isArray(latest.envKeys) ? latest.envKeys : []).filter((k) => !presentKeys.has(k));
  if (convId) {
    try {
      withFileLock(ackPath + '.lock', () => {
        const cur = readJsonSafe(ackPath) || { schemaVersion: 1, acked: {}, lastNotified: {} };
        const ln = { ...(cur.lastNotified || {}), [latest.handoffId]: convId };
        writeAtomic(ackPath, JSON.stringify({ schemaVersion: 1, acked: cur.acked || {}, lastNotified: ln }, null, 2));
      });
    } catch {}
  }
  const warnParts = [
    staleBranch ? `CẢNH BÁO LỆCH NHÁNH (STALE_HANDOFF): máy đang ở nhánh \`${rawBranch}\` nhưng gói bàn giao ở nhánh \`${latest.branch}\`.` : '',
    missingEnv.length ? `Thiếu biến \`.env\`: ${missingEnv.join(', ')}.` : '',
    latest.hasPartition2Data ? 'Dự án có dữ liệu cục bộ `sandbox-data/` không đi qua Git (cần seed lại nếu chạy app).' : ''
  ].filter(Boolean).join(' ');
  return [mkSys(`Phát hiện gói bàn giao chuyển máy \`${latest.handoffId}\` (READY_TO_RESUME, nhánh \`${latest.branch || 'main'}\`). Hãy đọc \`.brain/handoff/session.md\` và \`.brain/docs/*\`, tóm tắt 5 gạch đầu dòng điểm dừng từ máy cũ cho Người dùng, nêu rõ: ${warnParts || 'môi trường sẵn sàng'}, hỏi User xác nhận tiếp tục công việc, và ngay khi tiếp nhận xong chạy \`node .agents/scripts/ai-native-cli.mjs git-check --handoff-ack ${latest.handoffId}\`.`)];
}

export async function evaluatePreInvocation(payload = {}, opts = {}) {
  const lastIn = String(payload?.lastUserInput ?? '').trim();
  const sysPrefix = lastIn.startsWith('<SYSTEM_MESSAGE>') || lastIn.startsWith('The following is a <SYSTEM_MESSAGE>') || /^\[Message\]\s+timestamp=/.test(lastIn);
  if (!lastIn || /^\/btw\b/i.test(lastIn) || /^\[SCHEDULED_AUDIT\]/i.test(lastIn) || (sysPrefix && isVerifiedSystemInput(lastIn, payload?.transcriptPath)) || isSubagent(payload?.transcriptPath)) {
    return {};
  }

  let wsRoot = '';
  if (Array.isArray(payload?.workspacePaths)) {
    for (const wp of payload.workspacePaths) { wsRoot = findWorkspaceRoot(wp); if (wsRoot) break; }
  }
  if (!wsRoot) wsRoot = findWorkspaceRoot(process.cwd()) || findWorkspaceRoot(__dirname);
  if (!wsRoot) return {};

  const profPath = path.join(wsRoot, '.brain', 'project-profile.json');
  const prof = readJsonSafe(profPath);
  if (!prof) return {};
  const hostLinkPath = path.join(wsRoot, '.brain', 'telemetry', 'host-link.json');
  const hostLink = readJsonSafe(hostLinkPath) || {};
  const hostFile = opts.hostFile || path.join(os.homedir(), '.gemini', 'config', 'skills', 'ai-framework-provisioner', 'framework-host.json');
  const hostObj = readJsonSafe(hostFile) || {};
  let fwRoot = resolveHostFwFast([prof.frameworkRoot === '.' ? wsRoot : '', hostLink.frameworkRoot, prof.frameworkRoot], hostObj);
  if ((!fwRoot || !isValidFwDir(fwRoot)) && isValidFwDir(wsRoot)) fwRoot = wsRoot;
  const hasValidFw = Boolean(fwRoot && isValidFwDir(fwRoot));

  const now = Number(opts.nowMs ?? Date.now());
  const injectSteps = [];
  let relocatedSelf = false;
  if (hasValidFw) {
    relocatedSelf = path.resolve(fwRoot).toLowerCase() === path.resolve(wsRoot).toLowerCase();
    if (relocatedSelf) {
      if (prof.frameworkRoot !== '.') {
        prof.frameworkRoot = '.';
        try { writeAtomic(profPath, JSON.stringify(prof, null, 2) + '\n'); } catch {}
      }
    } else {
      const curLinkValid = Boolean(hostLink.frameworkRoot && isValidFwDir(hostLink.frameworkRoot));
      if (!curLinkValid || path.resolve(String(hostLink.frameworkRoot)).toLowerCase() !== path.resolve(fwRoot).toLowerCase()) {
        try { writeAtomic(hostLinkPath, JSON.stringify({ ...hostLink, schemaVersion: 1, frameworkRoot: normSlash(fwRoot), updatedAtMs: now }, null, 2)); } catch {}
      }
    }
  }

  const rsPath = hasValidFw ? path.join(fwRoot, '.brain', 'telemetry', 'remote-sync-state.json') : '';
  const rs = rsPath ? (readJsonSafe(rsPath) || {}) : {};
  let rsDirty = false;

  if (hasValidFw && !relocatedSelf && !isLabPath(wsRoot)) {
    const convIdR = String(payload?.conversationId || ''), rPath = path.join(wsRoot, '.brain', 'telemetry', 'readiness.json');
    let didBumpBanner = false;
    const fwProf = readJsonSafe(path.join(fwRoot, '.brain', 'project-profile.json')) || {};
    const targetVer = String(fwProf.frameworkVersion || hostObj.frameworkVersion || '');
    const locks = readJsonSafe(path.join(wsRoot, '.brain', 'telemetry', 'locks.json')) || {};
    const hasActiveLock = Object.values(locks.activeBuildLocks || {}).some((l) => Number(l?.expiresAtEpochMs || 0) > now);
    const fwMf = readJsonSafe(path.join(fwRoot, '.brain', 'telemetry', 'install-manifest.json')) || {};
    const manifestChanged = Boolean(fwMf.updatedAt && hostLink.fwManifestUpdatedAt && hostLink.fwManifestUpdatedAt !== fwMf.updatedAt);
    if (targetVer && (prof.frameworkVersion !== targetVer || manifestChanged) && !hasActiveLock) {
      let syncWorkspaceIncremental;
      try { ({ syncWorkspaceIncremental } = await import(pathToFileURL(path.join(fwRoot, 'resources', 'hooks-store', 'scripts', 'ai-native-cli.mjs')).href)); } catch {}
      if (typeof syncWorkspaceIncremental !== 'function') ({ syncWorkspaceIncremental } = await import('./ai-native-cli.mjs'));
      const syncRes = syncWorkspaceIncremental(fwRoot, wsRoot, { force: false });
      if (syncRes?.skippedConflicts?.length > 0) {
        injectSteps.push(mkMd(`Lazy Pull-on-Open giữ nguyên ${syncRes.skippedConflicts.length} file đã sửa cục bộ (${syncRes.skippedConflicts.join(', ')}). Nhắn **"Ghi đè tệp khung"** nếu muốn đồng bộ đè bằng bản mới.`));
      }
      const updatedVer = syncRes?.frameworkVersion || targetVer;
      const updatedProf = readJsonSafe(profPath) || { ...prof, frameworkVersion: updatedVer };
      let auditProjectDocs;
      try { ({ auditProjectDocs } = await import(pathToFileURL(path.join(fwRoot, 'resources', 'hooks-store', 'scripts', 'gate-checks.mjs')).href)); } catch {}
      if (typeof auditProjectDocs !== 'function') ({ auditProjectDocs } = await import('./gate-checks.mjs'));
      const docAudit = auditProjectDocs(wsRoot, updatedProf), rdPost = readJsonSafe(rPath);
      const upHints = (docAudit?.advisory || []).filter((a) => a.status === 'UPGRADE_HINT' && (rdPost?.isBrownfield || a.doc !== '.brain/docs/blueprints/'));
      const extraMissing = (rdPost?.status === 'NEEDS_UPGRADE' ? (rdPost.missing || []).filter((m) => /^MISSING_/.test(m.code)) : []);
      if (docAudit?.gaps?.length > 0 || upHints.length > 0 || extraMissing.length > 0) {
        const gapDesc = (docAudit.gaps || []).map((g) => `\`${path.basename(g.doc)}\` (${g.reason})`).join(', ');
        const upDesc = upHints.map((u) => `\`${path.basename(u.doc) || u.doc}\` (${u.reason})`).join(', ');
        const exDesc = extraMissing.map((m) => m.label).join(', ');
        const cmdDesc = (docAudit.recommendedCommands || []).map((c) => `\`${c}\``).join(' / ');
        const parts = [gapDesc ? `Tài liệu còn thiếu/trống: ${gapDesc}.` : '', upDesc ? `Gợi ý nâng cấp chuẩn mới: ${upDesc}.` : '', exDesc ? `Bổ sung thêm: ${exDesc}.` : ''].filter(Boolean).join(' ');
        injectSteps.push(mkMd(`Khung AI-Native vừa tự động cập nhật lên \`v${updatedVer}\`. ${parts} Trả lời **"Đồng ý"** hoặc gọi \`/audit-docs\` để bổ sung trọn gói trong 1 lượt${cmdDesc ? ` (hoặc chạy riêng ${cmdDesc})` : ''}.`));
        didBumpBanner = true;
        if (convIdR && rdPost) try { writeAtomic(rPath, JSON.stringify({ ...rdPost, lastNotifiedConvId: convIdR, updatedAtMs: now }, null, 2)); } catch {}
      }
    }
    const rdCur = !didBumpBanner ? readJsonSafe(rPath) : null;
    if (rdCur?.status === 'NEEDS_UPGRADE' && convIdR && rdCur.lastNotifiedConvId !== convIdR) {
      const mText = (rdCur.missing || []).slice(0, 4).map((m) => m.label).join(', ') || 'hồ sơ & test nền';
      injectSteps.push(mkMd(`Dự án chưa đạt chuẩn sẵn sàng (\`v${rdCur.targetVersion || targetVer}\`): còn thiếu ${mText}. Trả lời **"Đồng ý"** để tôi tự chuẩn hóa trọn bộ hồ sơ, hợp đồng dùng chung và lưới test nền trước khi phát triển tiếp.`));
      try { writeAtomic(rPath, JSON.stringify({ ...rdCur, lastNotifiedConvId: convIdR, updatedAtMs: now }, null, 2)); } catch {}
    }
  } else if (hasValidFw && relocatedSelf && !isLabPath(wsRoot) && !opts.skipGlobalSkillCheck &&
      fs.existsSync(path.join(wsRoot, 'resources', 'skills-store', 'ai-framework-provisioner', 'SKILL.md'))) {
    const convIdG = String(payload?.conversationId || '');
    const gSkillMd = opts.hostFile
      ? path.join(path.dirname(hostFile), 'SKILL.md')
      : path.join(os.homedir(), '.gemini', 'config', 'skills', 'ai-framework-provisioner', 'SKILL.md');
    const hostFwValid = Boolean(hostObj?.frameworkRoot && isValidFwDir(path.resolve(String(hostObj.frameworkRoot))));
    const sameHost = Boolean(hostFwValid && path.resolve(String(hostObj.frameworkRoot)).toLowerCase() === path.resolve(wsRoot).toLowerCase());
    const fwMfSelf = readJsonSafe(path.join(wsRoot, '.brain', 'telemetry', 'install-manifest.json')) || {};
    const mfStale = Boolean(sameHost && fwMfSelf.updatedAt && hostObj.fwManifestUpdatedAt && hostObj.fwManifestUpdatedAt !== fwMfSelf.updatedAt);
    const needsGlobalSync = !hostFwValid || !fs.existsSync(gSkillMd) ||
      (sameHost && ((prof.frameworkVersion && hostObj.frameworkVersion !== prof.frameworkVersion) || mfStale));
    if (needsGlobalSync && (!convIdG || rs.lastGlobalPromptConvId !== convIdG)) {
      injectSteps.push(mkMd(`Skill \`ai-framework-provisioner\` trên Global chưa được cài hoặc đang cũ hơn Kho Khung Gốc (\`v${prof.frameworkVersion || 'mới nhất'}\`). Nhắn **"Đồng ý"** (hoặc **"Cập nhật Global"**) để cài/cập nhật bản mới nhất lên Global.`));
      rs.lastGlobalPromptConvId = convIdG;
      rsDirty = true;
    }
  }

  if (hasValidFw && rs.status === 'UPDATE_AVAILABLE' && Number(rs.snoozedUntilMs || 0) <= now && rs.dismissedRemoteSha !== rs.remoteSha) {
    const convId = String(payload?.conversationId || '');
    if (!convId || rs.lastNotifiedConvId !== convId) {
      injectSteps.push(mkMd(`Khung AI-Native trên GitHub có bản mới (\`+${rs.behindCount || 1}\` commits). Nhắn **"Cập nhật khung"** để áp dụng, **"Hoãn 4 giờ"** để nhắc lại sau, hoặc **"Bỏ qua bản này"**.`));
      rs.lastNotifiedConvId = convId;
      rsDirty = true;
    }
  }

  if (hasValidFw && !opts.skipRemoteSpawn && now - Number(rs.lastCheckedMs || 0) > 900000 && now - Number(rs.lastAttemptMs || 0) > 120000) {
    rs.lastAttemptMs = now;
    rsDirty = true;
    const { spawn } = await import('node:child_process');
    const cliPath = path.join(fwRoot, 'resources', 'hooks-store', 'scripts', 'ai-native-cli.mjs');
    const child = spawn(process.execPath, [cliPath, 'remote-check', '--fw', fwRoot], { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
  }
  if (hasValidFw && rsDirty) {
    try {
      withFileLock(rsPath + '.lock', () => {
        const cur = readJsonSafe(rsPath) || {};
        writeAtomic(rsPath, JSON.stringify({ ...cur, ...rs }, null, 2));
      });
    } catch {}
  }

  if (relocatedSelf && !opts.skipPlatformDrift) {
    const radarPath = path.join(wsRoot, '.brain', 'telemetry', 'platform-radar-state.json');
    const radarPrev = readJsonSafe(radarPath);
    const convId = String(payload?.conversationId || '');
    if (!(convId && radarPrev?.lastCheckedConvId === convId)) {
      const radarLocks = readJsonSafe(path.join(wsRoot, '.brain', 'telemetry', 'locks.json')) || {};
      const hasBuildLock = Object.values(radarLocks.activeBuildLocks || {}).some((l) => Number(l?.expiresAtEpochMs || 0) > now);
      if (!hasBuildLock) {
        const { detectPlatformDrift } = await import('./gate-checks.mjs');
        const drift = detectPlatformDrift(wsRoot, { builtinDir: opts.builtinDir, nowMs: now, autoSeedIfMissing: true });
        if (drift.available) {
          const latestState = readJsonSafe(radarPath) || {};
          const shouldNotify = (drift.driftDetected || drift.auditOverdue) &&
            (!convId || latestState.lastNotifiedConvId !== convId || latestState.lastNotifiedHash !== drift.currentHash);
          if (shouldNotify) {
            const changed = [...drift.addedFiles, ...drift.changedFiles, ...drift.removedFiles].slice(0, 3).join(', ');
            const diffCount = drift.addedFiles.length + drift.changedFiles.length + drift.removedFiles.length;
            const detail = drift.driftDetected
              ? (diffCount > 0
                ? `(+${drift.addedFiles.length} / ~${drift.changedFiles.length} / -${drift.removedFiles.length}${changed ? `: ${changed}` : ''})`
                : `(khác mốc kiểm toán chung ${drift.baselineHash} -> ${drift.currentHash})`)
              : `(quá ${drift.daysSinceAudit} ngày chưa rà soát nền tảng)`;
            injectSteps.push(mkMd(`Phát hiện thay đổi nền tảng Antigravity ${detail}. Gõ \`/evolve\` để rà soát Platform Parity, hoặc nhắn **"Xác nhận đã rà soát nền tảng"** nếu bạn đã kiểm tra xong.`));
          }
          if (convId || shouldNotify) {
            try {
              writeAtomic(radarPath, JSON.stringify({
                ...latestState,
                ...(convId ? { lastCheckedConvId: convId } : {}),
                ...(shouldNotify ? { lastNotifiedConvId: convId, lastNotifiedHash: drift.currentHash } : {})
              }, null, 2));
            } catch {}
          }
        }
      }
    }
  }

  const auditStatePath = path.join(wsRoot, '.brain', 'telemetry', 'audit-state.json');
  const auditSt = readJsonSafe(auditStatePath);
  const convIdAudit = String(payload?.conversationId || '');
  const nextAudit = auditSt ? { ...auditSt } : { schemaVersion: 1 };
  let auditDirty = false;
  if (auditSt) {
    if (Number(auditSt.openP0P1Count || 0) > 0 && auditSt.openP0P1Hash &&
        (!convIdAudit || auditSt.lastNotifiedConvId !== convIdAudit || auditSt.lastNotifiedHash !== auditSt.openP0P1Hash)) {
      injectSteps.push(mkMd(`Audit tự động phát hiện ${auditSt.openP0P1Count} vấn đề P0/P1 mới. Nhắn **"Xem chi tiết audit"** hoặc gõ \`/audit\` để xem hướng xử lý.`));
      nextAudit.lastNotifiedConvId = convIdAudit;
      nextAudit.lastNotifiedHash = auditSt.openP0P1Hash;
      auditDirty = true;
    }
    const deepMs = Number(auditSt.lastDeepMs || 0), firstPendMs = Number(auditSt.firstPendingAtMs || 0);
    const deadManDue = (auditSt.status === 'ERROR') ||
      (Boolean(auditSt.hasPendingChanges) && ((deepMs > 0 && now - deepMs > 3 * 86400000) || (deepMs === 0 && firstPendMs > 0 && now - firstPendMs > 3 * 86400000)));
    if (deadManDue && (!convIdAudit || auditSt.lastDeadManConvId !== convIdAudit)) {
      injectSteps.push(mkMd(`Audit định kỳ 22:00 chưa hoàn tất hơn 3 ngày dù có thay đổi mới (hoặc gặp lỗi). Mở **Automations Dashboard** để kiểm tra công tắc lịch, hoặc gõ \`/audit\`.`));
      nextAudit.lastDeadManConvId = convIdAudit;
      auditDirty = true;
    }
  }
  const skipAudit = opts.skipAuditSpawn ?? opts.skipRemoteSpawn;
  const { headSha, gitDir } = !skipAudit && !isLabPath(wsRoot) ? readGitHeadFast(wsRoot, prof) : { headSha: '', gitDir: '' };
  let spawnAuditCli = '', shouldSpawnAudit = false;
  if (!skipAudit && !isLabPath(wsRoot)) {
    const aLocks = readJsonSafe(path.join(wsRoot, '.brain', 'telemetry', 'locks.json')) || {};
    const hasALock = Object.values(aLocks.activeBuildLocks || {}).some((l) => Number(l?.expiresAtEpochMs || 0) > now);
    const hasGitLock = Boolean(gitDir && fs.existsSync(path.join(gitDir, 'index.lock')));
    const lastTier0 = Number(auditSt?.lastTier0Ms || 0), lastAttempt = Number(auditSt?.lastTier0AttemptMs || 0);
    const staleOrHead = (now - lastTier0 > 86400000) || Boolean(headSha && headSha !== auditSt?.lastTier0HeadSha);
    const localCli = path.join(wsRoot, '.agents', 'scripts', 'ai-native-cli.mjs');
    const fwCli = hasValidFw ? path.join(fwRoot, 'resources', 'hooks-store', 'scripts', 'ai-native-cli.mjs') : '';
    const runCli = fs.existsSync(localCli) ? localCli : fwCli;
    if (!hasALock && !hasGitLock && staleOrHead && now - lastAttempt > 300000 && fs.existsSync(runCli) && fs.existsSync(path.join(path.dirname(runCli), 'audit-checks.mjs'))) {
      spawnAuditCli = runCli;
    }
  }
  if (auditDirty || spawnAuditCli) {
    try {
      withFileLock(auditStatePath + '.lock', () => {
        const cur = readJsonSafe(auditStatePath) || { schemaVersion: 1 }, merged = { ...cur };
        let writeCur = auditDirty;
        if (nextAudit.lastNotifiedConvId !== undefined) merged.lastNotifiedConvId = nextAudit.lastNotifiedConvId;
        if (nextAudit.lastNotifiedHash !== undefined) merged.lastNotifiedHash = nextAudit.lastNotifiedHash;
        if (nextAudit.lastDeadManConvId !== undefined) merged.lastDeadManConvId = nextAudit.lastDeadManConvId;
        if (spawnAuditCli) {
          const curTier0 = Number(cur.lastTier0Ms || 0), curAttempt = Number(cur.lastTier0AttemptMs || 0);
          const curStaleOrHead = (now - curTier0 > 86400000) || Boolean(headSha && headSha !== cur.lastTier0HeadSha);
          if (curStaleOrHead && now - curAttempt > 300000) { merged.lastTier0AttemptMs = now; shouldSpawnAudit = true; writeCur = true; }
        }
        if (writeCur) writeAtomic(auditStatePath, JSON.stringify(merged, null, 2));
      });
    } catch {}
  }
  if (shouldSpawnAudit && !opts.dryRunAuditSpawn) {
    const { spawn } = await import('node:child_process');
    const ac = spawn(process.execPath, [spawnAuditCli, 'audit', '--write-state', '--target', wsRoot], { detached: true, stdio: 'ignore', windowsHide: true });
    ac.unref();
  }

  const _artPlan = !opts.dryRunAuditSpawn && !isLabPath(wsRoot) && payload?.artifactDirectoryPath ? path.join(String(payload.artifactDirectoryPath), 'implementation_plan.md') : '';
  if (_artPlan && fs.existsSync(_artPlan)) await handlePlanAutoImpact(payload);
  const handoffSteps = evaluateHandoffResume(wsRoot, payload, prof, opts);
  if (handoffSteps.length) injectSteps.push(...handoffSteps);
  const draftSteps = evaluateDraftBranchGuard(wsRoot, payload, prof, opts);
  if (draftSteps.length) injectSteps.push(...draftSteps);
  if (!opts.skipContextGuard) {
    const cg = evaluateContextGuard(wsRoot, payload, prof, opts);
    if (Array.isArray(cg?.injectSteps) && cg.injectSteps.length) injectSteps.push(...cg.injectSteps);
    if (cg?.terminationBehavior) return { ...(injectSteps.length ? { injectSteps } : {}), terminationBehavior: cg.terminationBehavior };
  }
  return injectSteps.length ? { injectSteps } : {};
}

export function extractPlanMeta(wsRoot, planText = '') {
  const raw = String(planText || '').replace(/\r/g, '');
  if (!raw.trim() || !wsRoot) return { planLabel: '', files: [] };
  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
  const skipHeadingRx = /^#{1,3}\s+(?:\d+\.|bước\s+\d|step\s+\d)/i;
  const skipMetaRx = /^(?:#{1,3}\s+)?(?:bước\s+\d|step\s+\d|ràng\s+buộc|lưu\s+ý|pitfalls?|re-?plan(?:\s+if)?|verif(?:y|ication)?|kiểm\s+chứng|carry\s+out\b|next\s+steps?)\b/i;
  const isSkipLine = (l) => skipHeadingRx.test(l) || skipMetaRx.test(l);
  const tailIdx = lines.findIndex((l) => /^(?:#{1,3}\s+)?(?:re-?plan(?:\s+if)?|pitfalls?|verif(?:y|ication)?|kiểm\s+chứng)\b/i.test(l));
  const stepLines = tailIdx >= 0 ? lines.slice(0, tailIdx) : lines;
  const firstStep = stepLines.find((l) => /^(?:[-*]|\d+\.)\s+/.test(l) && !isSkipLine(l.replace(/^(?:[-*]|\d+\.)\s+/, '')));
  const hLine = stepLines.find((l) => /^#{1,2}\s+/.test(l) && !isSkipLine(l))
    || stepLines.find((l) => /^#{1,3}\s+/.test(l) && !isSkipLine(l))
    || stepLines.find((l) => !isSkipLine(l) && !/^(?:[-*]|\d+\.|```)/.test(l))
    || firstStep || '';
  const planLabel = redactSecrets(hLine.replace(/^#{1,6}\s+/, '').replace(/^(?:[-*]|\d+\.)\s+/, '').replace(/[*`]/g, '').replace(/^(?:plan|kế hoạch|implementation plan)\s*[:\-–—]\s*/i, '').trim()).slice(0, 48);
  const rootNorm = normSlash(path.resolve(wsRoot)).toLowerCase(), files = [], seen = new Set();
  const prof = readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {};
  const toRoots = (arr) => (Array.isArray(arr) ? arr : []).map((x) => normSlash(String(x || '')).replace(/^\/+|\/+$/g, '').toLowerCase()).filter(Boolean);
  const p1Roots = toRoots(prof.partition1Paths), p2Roots = toRoots(prof.partition2Paths), inRoots = (pLo, rs) => rs.some((r) => pLo === r || pLo.startsWith(r + '/'));
  const execCtxRx = /(?:^|[\s`"'(&|;])(?:node|python3?|py|uv\s+run(?:\s+python3?)?|npx|tsx|ts-node|bun|deno|bash|sh|pwsh|powershell)\s+(?:-[a-zA-Z0-9-]+\s+)*["'`]?$/i;
  const rx = /(?:file:\/\/\/)?([A-Za-z0-9_.\-\/\\:]+\.(?:js|mjs|cjs|ts|tsx|jsx|py|go|rs|dart|kt|java|cs|php|rb|vue|svelte|html|css|scss|sql|prisma|md|json))/gi;
  for (const m of raw.matchAll(rx)) {
    const pre = raw.slice(raw.lastIndexOf('\n', m.index - 1) + 1, m.index);
    if (execCtxRx.test(pre)) continue;
    let p = normSlash(m[1]).replace(/^\/+(?=[A-Za-z]:\/)/, '');
    if (p.toLowerCase().startsWith(rootNorm + '/')) p = p.slice(rootNorm.length + 1);
    p = p.replace(/^\.\//, '');
    const pLo = p.toLowerCase();
    if (!p || p.startsWith('..') || /^[A-Za-z]:\//.test(p) || /^(?:\.brain\/telemetry|tests?|__tests__|node_modules)\//i.test(p) || inRoots(pLo, p2Roots) || (p1Roots.length > 0 && !inRoots(pLo, p1Roots))) continue;
    if (!seen.has(p) && fs.existsSync(path.join(wsRoot, p))) { seen.add(p); files.push(p); if (files.length >= 15) break; }
  }
  return { planLabel: planLabel || 'Kế hoạch mới', files };
}

export async function handlePlanAutoImpact(payload, opts = {}) {
  try {
    const wsRoot = Array.isArray(payload?.workspacePaths) && payload.workspacePaths[0]
      ? findWorkspaceRoot(payload.workspacePaths[0]) : findWorkspaceRoot(payload?.cwd || process.cwd());
    if (!wsRoot || isLabPath(wsRoot)) return { captured: false };
    const tName = String(payload?.toolCall?.name || ''), artDir = String(payload?.artifactDirectoryPath || '').trim();
    const artPlan = artDir ? path.join(artDir, 'implementation_plan.md') : '', stPath = path.join(wsRoot, '.brain', 'telemetry', 'audit-state.json');
    const conv6 = String(payload?.conversationId ?? (opts.dryRunSpawn ? '' : (process.env.ANTIGRAVITY_CONVERSATION_ID || ''))).replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toLowerCase();
    const stCur = readJsonSafe(stPath);
    if (conv6) {
      const ih = stCur?.impactHighlight, curPlans = Array.isArray(ih?.plans) ? ih.plans : (ih?.touchedNodes ? [ih] : []);
      if (curPlans.some((x) => x && x.convId === conv6 && x.planKey !== 'thay-doi-cuc-bo' && x.planKey !== 'prev' && (!x.updatedAtMs || Date.now() - Number(x.updatedAtMs) <= 86400000))) return { captured: false, skipped: 'CONV_PLAN_ACTIVE' };
    }
    let planText = '', dedupKey = '';
    if (tName === 'exit_plan_mode') planText = String(payload?.toolCall?.args?.plan || '');
    else if (artPlan && fs.existsSync(artPlan)) {
      const mtime = Math.floor(fs.statSync(artPlan).mtimeMs);
      dedupKey = `${conv6 || 'local'}:${mtime}`;
      if (stCur?.lastPlanCaptureKey === dedupKey) return { captured: false, skipped: 'DEDUP' };
      const convCpMs = conv6 ? Number(stCur?.checkpointAtByConv?.[conv6] || 0) : 0;
      if (convCpMs > 0 && mtime <= convCpMs) return { captured: false, skipped: 'STALE_BEFORE_CHECKPOINT' };
      planText = fs.readFileSync(artPlan, 'utf8');
    }
    const meta = extractPlanMeta(wsRoot, planText);
    if (!meta.files.length) return { captured: false };
    if (dedupKey && fs.existsSync(path.dirname(stPath))) {
      try { withFileLock(stPath + '.lock', () => { writeAtomic(stPath, JSON.stringify({ ...(readJsonSafe(stPath) || { schemaVersion: 1 }), lastPlanCaptureKey: dedupKey }, null, 2)); }); } catch {}
    }
    const fwRoot = resolveHostFwFast([payload?.fwRoot, wsRoot]), localCli = path.join(wsRoot, '.agents', 'scripts', 'ai-native-cli.mjs');
    const runCli = fs.existsSync(localCli) ? localCli : (fwRoot ? path.join(fwRoot, 'resources', 'hooks-store', 'scripts', 'ai-native-cli.mjs') : '');
    if (!runCli || !fs.existsSync(runCli)) return { captured: false };
    if (!opts.dryRunSpawn) {
      const { spawn } = await import('node:child_process');
      const ac = spawn(process.execPath, [runCli, 'impact', '--mode', 'pre', '--label', meta.planLabel, '--files', meta.files.join(','), '--refresh-telemetry', '--target', wsRoot], { detached: true, stdio: 'ignore', windowsHide: true });
      ac.unref();
    }
    return { captured: true, planLabel: meta.planLabel, files: meta.files, dedupKey };
  } catch { return { captured: false }; }
}

if (/(?:^|[\\/])pre-invocation-check\.mjs$/i.test(process.argv[1] || '')) {
  try {
    const rawIn = (await readStdin()).trim();
    const payload = rawIn ? JSON.parse(rawIn) : {};
    if (payload?.hookEventName === 'PostToolUse' || payload?.toolCall?.name === 'exit_plan_mode') { await handlePlanAutoImpact(payload); allowEmpty(); }
    const out = await evaluatePreInvocation(payload);
    process.stdout.write(JSON.stringify(out) + '\n');
    process.exit(0);
  } catch {
    allowEmpty();
  }
}
