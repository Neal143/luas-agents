// AI-Native Lean Core - PreToolUse Gate (< 20ms in-process, 0 deps)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normSlash, readJsonSafe, writeAtomic, withFileLock, globToRegex, sha256Hex } from './core-utils.mjs';

const EMPTY_SHA = sha256Hex('');
const normNl = (s) => String(s || '').replace(/\r\n?/g, '\n');
const stripProse = (s) => String(s || '').replace(/(`{3,}|~{3,})[\s\S]*?(?:\1|$)/g, '').replace(/^[ \t]*>[^\r\n]*/gm, '').replace(/`[^`\r\n]*`/g, '');
const CHAT_PLAN_RE = /^[ \t]{0,3}#{1,3}[ \t]+[^\p{L}\p{N}\[\r\n]{0,6}(?:\[[^\]\r\n]{1,24}\][ \t]*)?[^\p{L}\p{N}\r\n]{0,4}(?:Kế\s+Hoạch\s+1-Gate|1-Gate(?:\s+(?:Implementation\s+)?Plan\b|\s*[:—–-])|Implementation\s+Plan\b|Kế\s+Hoạch\s+Thực\s+Thi\b)/imu;

function unquotePath(v) {
  let s = String(v ?? '').trim();
  if (s.startsWith('"') && s.endsWith('"')) { try { s = String(JSON.parse(s)); } catch { s = s.slice(1, -1); } }
  return s ? s.replace(/^"+|"+$/g, '').replace(/\\\\/g, '\\') : '';
}

export function getTcTarget(tc) {
  let a = tc?.args ?? tc?.arguments ?? {};
  if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = {}; } }
  if (!a || typeof a !== 'object') return '';
  return Object.entries(a)
    .filter(([k]) => /^(?:target_?file|absolute_?path|file_?path|path|file)$/i.test(k))
    .map(([, v]) => normSlash(unquotePath(v)))
    .join(' ');
}

function readStdin(idleMs = 200, maxMs = 4000) {
  if (process.stdin.isTTY) return Promise.resolve('');
  return new Promise((resolve) => {
    const chunks = [];
    let done = false, idleTimer = null;
    const finish = () => {
      if (done) return;
      done = true; clearTimeout(idleTimer); clearTimeout(maxTimer);
      try { process.stdin.pause(); } catch {}
      resolve(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, ''));
    };
    const bumpIdle = (ms = idleMs) => { clearTimeout(idleTimer); idleTimer = setTimeout(finish, ms); };
    const maxTimer = setTimeout(finish, maxMs);
    bumpIdle(Math.max(idleMs, 800));
    process.stdin.on('data', (c) => {
      chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
      if (chunks.reduce((acc, b) => acc + b.length, 0) < 65536 && c.toString('utf8').trimEnd().endsWith('}')) {
        try { const full = Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '').trim(); if (full.startsWith('{') && full.endsWith('}')) { JSON.parse(full); finish(); return; } } catch {}
      }
      bumpIdle(idleMs);
    });
    process.stdin.on('end', finish); process.stdin.on('error', finish); process.stdin.resume();
  });
}

function resolveBrainRoot(convId, artDir, trIn) {
  const normTr = (trIn || '').replace(/transcript_full\.jsonl$/i, 'transcript.jsonl');
  const trConvDir = normTr ? path.dirname(path.dirname(path.dirname(normTr))) : '';
  if (artDir) { const b = path.dirname(artDir); if (fs.existsSync(b)) return b; }
  if (trConvDir) { const b = path.dirname(trConvDir); if (fs.existsSync(b)) return b; }
  const home = os.homedir();
  const roots = ['antigravity', 'antigravity-ide', 'antigravity-cli'].map((a) => path.join(home, '.gemini', a, 'brain'));
  if (convId) { for (const r of roots) { if (fs.existsSync(path.join(r, convId))) return r; } }
  for (const r of roots) { if (fs.existsSync(r)) return r; }
  return roots[0];
}

export function resolveRootConv(convId, artDir, trIn) {
  const normTr = (trIn || '').replace(/transcript_full\.jsonl$/i, 'transcript.jsonl');
  const trConvDir = normTr ? path.dirname(path.dirname(path.dirname(normTr))) : '';
  const brainRoot = resolveBrainRoot(convId, artDir, trIn);
  let currId = convId || (artDir ? path.basename(artDir) : (trConvDir ? path.basename(trConvDir) : '')) || '';
  let currArt = artDir || (currId ? path.join(brainRoot, currId) : '');
  let currTr = normTr || (currArt ? path.join(currArt, '.system_generated', 'logs', 'transcript.jsonl') : '');
  let isSwarmWorker = false;
  const visited = new Set(currId ? [currId] : []);
  for (let hop = 0; hop < 12 && currTr && fs.existsSync(currTr); hop++) {
    try {
      const fd = fs.openSync(currTr, 'r'), buf = Buffer.alloc(16384);
      const n = fs.readSync(fd, buf, 0, buf.length, 0);
      fs.closeSync(fd);
      let nonBoardParent = '', firstParent = '';
      for (const hl of buf.toString('utf8', 0, n).split(/\r?\n/).slice(0, 35)) {
        if (/"source"\s*:\s*"USER_EXPLICIT"/.test(hl) || /"source"\s*:\s*"MODEL"/.test(hl)) break;
        const isBoardMsg = /\[swarm\]\s+new\s+board\s+message/i.test(hl);
        if (hop === 0 && !isSwarmWorker && (isBoardMsg || /\brecorded\s+on\s+the\s+board\s+as\s+#\d+/i.test(hl))) isSwarmWorker = true;
        const needFirst = !firstParent, needNonBoard = !nonBoardParent && !isBoardMsg;
        if (needFirst || needNonBoard) {
          const m = /"type"\s*:\s*"(?:USER_INPUT|SYSTEM_MESSAGE)"/.test(hl) &&
            hl.match(/\[Message\]\s+timestamp=\S+\s+sender=([0-9a-fA-F-]{36})\b/);
          if (m && m[1] !== currId && !visited.has(m[1]) && fs.existsSync(path.join(brainRoot, m[1]))) {
            if (needFirst) firstParent = m[1];
            if (needNonBoard) nonBoardParent = m[1];
          }
        }
        if (nonBoardParent && (hop > 0 || isSwarmWorker)) break;
      }
      const parentId = nonBoardParent || firstParent;
      if (!parentId) break;
      visited.add(parentId);
      currId = parentId;
      currArt = path.join(brainRoot, currId);
      currTr = path.join(currArt, '.system_generated', 'logs', 'transcript.jsonl');
    } catch { break; }
  }
  return { rootConvId: currId || 'default', planFile: currArt ? path.join(currArt, 'implementation_plan.md') : '', trFile: currTr, isSwarmWorker };
}

function scanSignals(trFile, planFile = '', hasPlan = true, onlyUser = false) {
  const out = {
    latestUserTs: null, latestUserStep: null, latestUserText: '',
    latestExecTs: null, latestExecStep: null, latestExecHasPlanTag: false,
    latestPlanModeTs: null, latestPlanModeStep: null, latestPlanWriteStep: null,
    latestChatPlanStep: null, latestChatPlanTs: null, latestSelfCpTs: null
  };
  if (!trFile || !fs.existsSync(trFile)) return out;
  const normPlanFile = planFile ? normSlash(path.resolve(planFile)).toLowerCase() : '';
  try {
    const stat = fs.statSync(trFile), maxScan = 2097152;
    let chunkSize = 65536;
    const fd = fs.openSync(trFile, 'r');
    try {
      let endPos = stat.size, scanned = 0;
      while (endPos > 0 && scanned < maxScan && (out.latestUserTs === null || (!onlyUser && (out.latestExecTs === null || (hasPlan ? out.latestPlanWriteStep === null : out.latestChatPlanStep === null))))) {
        const readLen = Math.min(endPos, chunkSize), startPos = endPos - readLen;
        const buf = Buffer.alloc(readLen);
        fs.readSync(fd, buf, 0, readLen, startPos);
        const firstNl = startPos > 0 ? buf.indexOf(0x0a) : -1;
        if (startPos > 0 && firstNl < 0 && chunkSize < maxScan) { chunkSize = Math.min(chunkSize * 2, maxScan); continue; }
        scanned += readLen;
        let txt = '';
        if (startPos > 0) {
          if (firstNl < 0) { endPos = startPos; continue; }
          txt = buf.toString('utf8', firstNl + 1);
          endPos = startPos + firstNl;
        } else {
          txt = buf.toString('utf8');
          endPos = 0;
        }
        const lines = txt.split(/\r?\n/).filter(Boolean);
        for (let i = lines.length - 1; i >= 0; i--) {
          const ln = lines[i];
          if (!/"type"\s*:\s*"(?:USER_INPUT|SYSTEM_MESSAGE|PLANNER_RESPONSE)"/.test(ln)) continue;
          let obj = null;
          try { obj = JSON.parse(ln); } catch { continue; }
          const ts = Date.parse(String(obj?.created_at || ''));
          const step = typeof obj?.step_index === 'number' ? obj.step_index : null;
          const content = String(obj?.content || '');
          if (obj?.source === 'SYSTEM' && obj?.type === 'SYSTEM_MESSAGE' && !Number.isNaN(ts)) {
            const sysBody = content.replace(/^(?:The following is a <SYSTEM_MESSAGE>[^\n]*\r?\n\s*)?<SYSTEM_MESSAGE>\s*/i, '').trimStart();
            const sysLine = sysBody.split(/\r?\n/, 1)[0];
            if (!/^\[Message\]\s+timestamp=/i.test(sysLine)) {
              if (out.latestPlanModeTs === null && /(?:\[plan review(?:\s+due)?\]|\bPlan mode is on\b)/i.test(sysLine) && !/Plan mode is off/i.test(sysLine)) {
                out.latestPlanModeTs = ts;
                out.latestPlanModeStep = step;
              }
              if (out.latestExecTs === null && /Plan mode is off:\s*this turn runs on the execution model/i.test(sysLine)) {
                out.latestExecTs = ts;
                out.latestExecStep = step;
                out.latestExecHasPlanTag = /<plan>[\s\S]*<\/plan>/i.test(content);
              }
            }
          }
          if (hasPlan && out.latestPlanWriteStep === null && obj?.type === 'PLANNER_RESPONSE' && step !== null &&
              Array.isArray(obj?.tool_calls) && obj.tool_calls.some((tc) => {
                if (!/^(?:write_file|edit_file|write_to_file|replace_file_content|multi_replace_file_content)$/i.test(String(tc?.name || ''))) return false;
                const tgt = getTcTarget(tc);
                if (!/implementation_plan\.md/i.test(tgt)) return false;
                return (normPlanFile && /\/brain\//i.test(tgt)) ? tgt.toLowerCase().includes(normPlanFile) : true;
              })) {
            out.latestPlanWriteStep = step;
          }
          if (out.latestSelfCpTs === null && obj?.type === 'PLANNER_RESPONSE' && Array.isArray(obj?.tool_calls) && !Number.isNaN(ts) && obj.tool_calls.some((tc) => {
            if (!/^run_command$/i.test(String(tc?.name || ''))) return false;
            let a = tc?.args ?? tc?.arguments ?? {};
            if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = {}; } }
            return /ai-native-cli\.mjs\s+checkpoint\b/i.test(String(a?.CommandLine || a?.commandLine || ''));
          })) { out.latestSelfCpTs = ts; }
          if (out.latestChatPlanStep === null && obj?.source === 'MODEL' && obj?.type === 'PLANNER_RESPONSE' && step !== null && !Number.isNaN(ts)) {
            const hasExitPlan = Array.isArray(obj?.tool_calls) && obj.tool_calls.some((tc) => /^exit_plan_mode$/i.test(String(tc?.name || '')));
            if (!hasExitPlan && content) {
              const prose = stripProse(content);
              if (CHAT_PLAN_RE.test(prose) || (/(?:Done\s+Check|Kiểm\s+chứng)/i.test(prose) && /Re-plan\s+if\s*:/i.test(prose))) {
                out.latestChatPlanStep = step; out.latestChatPlanTs = ts;
              }
            }
          }
          if ((out.latestUserTs === null || out.latestSelfCpTs === null) && obj?.source === 'USER_EXPLICIT' && obj?.type === 'USER_INPUT') {
            const raw = content.trim();
            if (!/^\[Message\]\s+timestamp=/.test(raw) && !raw.startsWith('<SYSTEM_MESSAGE>')) {
              const m = raw.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/);
              const uTxt = (m ? m[1] : raw).trim() || (/The user has approved this document\./i.test(raw) ? 'Proceed' : '');
              if (uTxt && !Number.isNaN(ts)) {
                if (out.latestUserTs === null) { out.latestUserTs = ts; out.latestUserStep = step; out.latestUserText = uTxt; }
                if (out.latestSelfCpTs === null && /^\/checkpoint\b/i.test(uTxt)) out.latestSelfCpTs = ts;
              }
            }
          }
          if (out.latestUserTs !== null && (onlyUser || (out.latestExecTs !== null && (hasPlan ? out.latestPlanWriteStep !== null : out.latestChatPlanStep !== null)))) break;
        }
        if (chunkSize < 262144) chunkSize = Math.min(chunkSize * 2, 262144);
      }
    } finally { fs.closeSync(fd); }
  } catch {}
  return out;
}

const EXPLICIT_REJECT_RE = /^(?:không|khong|chưa|chua)[.!]*$|(?:^|[\s,.;:!()])(?:khoan|dừng|dung|hủy|huy|chưa\s+đồng\s+ý|chua\s+dong\s+y|không\s+đồng\s+ý|khong\s+dong\s+y|chưa\s+duyệt|chua\s+duyet|sửa\s+lại|sua\s+lai|viết\s+lại|viet\s+lai|đợi|doi|tạm\s+dừng|tam\s+dung|đừng\s+(?:làm|sửa|chạy|vội)|stop|wait|cancel|hold\s+on)(?:$|[\s,.;:!()])/i;
const isExplicitReject = (t) => { const s = String(t || '').trim(); return Boolean(s && EXPLICIT_REJECT_RE.test(s)); };
const isRejectOrQuestion = (t) => { const s = String(t || '').trim(); return !s || s.includes('?') || EXPLICIT_REJECT_RE.test(s); };
const isSchedPrompt = (t) => /^\[SCHEDULED_AUDIT\]/i.test(String(t || '').trim());
const isProtectedEval = (rel) => /(?:^|\/)(?:tests?|__tests__|evals)\/.*\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(rel) || /\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(rel) || /(?:^|\/)(?:tests\/test-helpers\.mjs|evals\/[^/]+\.eval\.[cm]?[jt]s)$/i.test(rel) || /(?:^|\/)(?:test_[^/]+\.py|[^/]+_test\.(?:py|go|rs|dart)|[^/]+Tests?\.(?:java|kt|cs|swift|php))$/i.test(rel);
const badEvalAppend = (s) => /\b(?:test|it|describe)\.(?:skip|todo|only)\b|\b(?:xit|xtest|xdescribe|fit|fdescribe)\s*\(|\b(?:skip|todo|only)\s*:|@pytest\.mark\.skip|pytest\.skip\s*\(|@?unittest\.skip|\bt\.Skip(?:Now|f)?\s*\(|#\[ignore(?:\s*=|\])|\b(?:process\.exit|os\._exit|sys\.exit)\s*\(|assert\.\w+\s*=|assert\s*\[|Object\.(?:assign|definePropert\w*)\s*\(\s*assert\b/i.test(s);

function hasUnbalancedBlockComment(s) {
  let q = '', inBlock = false;
  const txt = String(s || '');
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i], nx = txt[i + 1];
    if (inBlock) { if (c === '*' && nx === '/') { inBlock = false; i++; } continue; }
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '/' && nx === '/') { while (i < txt.length && txt[i] !== '\n') i++; continue; }
    if (c === '/' && nx === '*') { inBlock = true; i++; continue; }
    if (c === '*' && nx === '/') return true;
    if (c === "'" || c === '"' || c === '`') q = c;
  }
  return inBlock;
}

function verifyEvalMutation(toolName, args, absTarget, prevBase = null) {
  if (args?.AllowMultiple === true) return { err: 'Cấm sửa hàng loạt (AllowMultiple) trên file kiểm thử khi chưa duyệt 1-Gate Plan.', nextBase: null };
  const isJsLike = /\.[cm]?[jt]sx?$/i.test(absTarget), isWriteTool = /^(?:write_file|write_to_file)$/i.test(toolName) || (!toolName && ('Content' in (args || {}) || 'CodeContent' in (args || {})));
  const badHead = (chunk) => {
    if (!String(chunk || '').trim()) return '';
    if (isJsLike && !/^\s*(?:\/\/[^\n]*\n\s*)*(?:test|it|describe)\s*\(/.test(chunk)) return 'Nối vào file kiểm thử khi chưa duyệt Plan chỉ cho phép thêm block test/it/describe mới.';
    if (/\.py$/i.test(absTarget) && !/^\s*(?:#[^\n]*\n\s*)*(?:@(?:pytest\.mark\.|unittest\.)[^\n]*\n\s*)*(?:async\s+)?(?:def\s+test_|class\s+Test)/i.test(chunk)) return 'Nối vào file test Python khi chưa duyệt Plan chỉ cho phép thêm hàm/lớp test mới.';
    if (/\.go$/i.test(absTarget) && !/^\s*(?:\/\/[^\n]*\n\s*)*func\s+(?:Test|Benchmark)[A-Z0-9_]/.test(chunk)) return 'Nối vào file test Go khi chưa duyệt Plan chỉ cho phép thêm hàm Test/Benchmark mới.';
    if (/\.rs$/i.test(absTarget) && !/^\s*(?:\/\/[^\n]*\n\s*)*(?:#\[(?:test|tokio::test|cfg\(test\))\]\s*)+(?:pub\s+)?(?:async\s+)?fn\s+/.test(chunk)) return 'Nối vào file test Rust khi chưa duyệt Plan chỉ cho phép thêm hàm #[test] mới.';
    return '';
  };
  const checkClean = (s) => hasUnbalancedBlockComment(s) ? 'Cấm để hở block comment (/* hoặc */) khi nối vào file kiểm thử.' : (badEvalAppend(s) ? 'Cấm thêm .skip/.todo/.only hoặc vô hiệu hóa assert khi chưa duyệt 1-Gate Plan.' : '');
  if (!fs.existsSync(absTarget)) {
    if (prevBase && !prevBase.created) return { err: 'File kiểm thử gốc đã bị xóa ngoài luồng khi chưa duyệt 1-Gate Plan.', nextBase: null };
    const newTxt = args?.Content ?? args?.CodeContent ?? '';
    if (badEvalAppend(newTxt) || hasUnbalancedBlockComment(newTxt)) return { err: 'Cấm tạo file kiểm thử mới có .skip/.todo/.only hoặc vô hiệu hóa assert khi chưa duyệt 1-Gate Plan.', nextBase: null };
    return { err: '', nextBase: { created: true, prefixLen: 0, prefixSha256: EMPTY_SHA, suffixLen: 0, suffixSha256: EMPTY_SHA } };
  }
  const curNorm = normNl(fs.readFileSync(absTarget, 'utf8'));
  const pairs = [];
  if (Array.isArray(args?.ReplacementChunks)) for (const ch of args.ReplacementChunks) pairs.push({ tgt: ch?.TargetContent ?? ch?.Target ?? '', rep: ch?.ReplacementContent ?? ch?.Replacement ?? '' });
  else if ('Target' in (args || {}) || 'Replacement' in (args || {})) pairs.push({ tgt: args?.Target ?? '', rep: args?.Replacement ?? '' });
  else if ('TargetContent' in (args || {}) || 'ReplacementContent' in (args || {})) pairs.push({ tgt: args?.TargetContent ?? '', rep: args?.ReplacementContent ?? '' });
  if (!prevBase) {
    if (isWriteTool) {
      if (args?.Overwrite === true || args?.Append !== true) return { err: 'Chỉ cho phép nối thêm test mới cuối file (Append: true, cấm Overwrite) khi chưa duyệt 1-Gate Plan.', nextBase: null };
      const content = args?.Content ?? args?.CodeContent ?? '', err = checkClean(content) || badHead(content);
      return err ? { err, nextBase: null } : { err: '', nextBase: { prefixLen: curNorm.length, prefixSha256: sha256Hex(curNorm), suffixLen: 0, suffixSha256: EMPTY_SHA } };
    }
    if (pairs.length !== 1) return { err: 'Chỉ cho phép nối 1 vùng cuối file kiểm thử (cấm multi-chunk/không rõ vùng) khi chưa duyệt 1-Gate Plan.', nextBase: null };
    const tN = normNl(pairs[0].tgt), rN = normNl(pairs[0].rep), tTrim = tN.trimEnd();
    if (!tTrim || !curNorm.trimEnd().endsWith(tTrim) || curNorm.indexOf(tTrim) !== curNorm.lastIndexOf(tTrim)) return { err: 'Cấm sửa/xóa test cũ khi chưa duyệt 1-Gate Plan (neo nối cuối file phải tồn tại và là duy nhất).', nextBase: null };
    const matchIdx = curNorm.indexOf(tN);
    if (rN.startsWith(tN)) {
      const added = rN.slice(tN.length), err = badHead(added) || checkClean(added);
      if (err) return { err, nextBase: null };
      const origPref = curNorm.slice(0, matchIdx >= 0 ? matchIdx + tN.length : curNorm.length);
      return { err: '', nextBase: { prefixLen: origPref.length, prefixSha256: sha256Hex(origPref), suffixLen: 0, suffixSha256: EMPTY_SHA } };
    }
    const cm = isJsLike ? tN.match(/(\n[ \t]*\}\s*\)\s*;?\s*)$/) : null, pref = cm ? tN.slice(0, cm.index) : '', suff = cm ? cm[1] : '';
    if (!cm || !pref.trim() || !rN.startsWith(pref) || !rN.endsWith(suff)) return { err: 'Cấm sửa/xóa test cũ khi chưa duyệt 1-Gate Plan (chỉ cho nối test mới cuối file/khối describe).', nextBase: null };
    const added = rN.slice(pref.length, rN.length - suff.length);
    if (!/^\s*(?:\/\/[^\n]*\n\s*)*(?:test|it|describe)\s*\(/.test(added)) return { err: 'Chèn vào cuối khối describe khi chưa duyệt Plan chỉ cho phép thêm block test/it/describe mới.', nextBase: null };
    const cerr = checkClean(added);
    if (cerr) return { err: cerr, nextBase: null };
    const splitIdx = (matchIdx >= 0 ? matchIdx : curNorm.lastIndexOf(tTrim)) + pref.length, origPref = curNorm.slice(0, splitIdx), origSuff = curNorm.slice(splitIdx);
    return { err: '', nextBase: { prefixLen: origPref.length, prefixSha256: sha256Hex(origPref), suffixLen: origSuff.length, suffixSha256: sha256Hex(origSuff) } };
  }
  const intact = (t) => t.length >= prevBase.prefixLen + prevBase.suffixLen && sha256Hex(t.slice(0, prevBase.prefixLen)) === prevBase.prefixSha256 && (prevBase.suffixLen === 0 || sha256Hex(t.slice(t.length - prevBase.suffixLen)) === prevBase.suffixSha256);
  if (!prevBase.created && !intact(curNorm)) return { err: 'Cấm sửa/xóa test cũ khi chưa duyệt 1-Gate Plan (phần test gốc đã bị thay đổi ngoài luồng).', nextBase: null };
  if (isWriteTool) {
    const content = args?.Content ?? args?.CodeContent ?? '';
    if (args?.Overwrite === true) {
      if (!prevBase.created) return { err: 'Chỉ cho phép nối thêm test mới cuối file (Append: true, cấm Overwrite) khi chưa duyệt 1-Gate Plan.', nextBase: null };
      const err = !String(content).trim() ? 'Cấm xóa trắng file kiểm thử mới tạo khi chưa duyệt 1-Gate Plan.' : checkClean(content);
      return { err, nextBase: null };
    }
    if (args?.Append !== true) return { err: 'Chỉ cho phép nối thêm test mới cuối file (Append: true, cấm Overwrite) khi chưa duyệt 1-Gate Plan.', nextBase: null };
    const err = checkClean(content) || (!prevBase.created ? badHead(content) : '');
    if (err) return { err, nextBase: null };
    return (!prevBase.created && prevBase.suffixLen > 0) ? { err: '', nextBase: { prefixLen: curNorm.length, prefixSha256: sha256Hex(curNorm), suffixLen: 0, suffixSha256: EMPTY_SHA } } : { err: '', nextBase: null };
  }
  if (pairs.length < 1) return { err: 'Không xác định được vùng sửa trong file kiểm thử khi chưa duyệt 1-Gate Plan.', nextBase: null };
  const strictSingle = /^(?:replace_file_content|multi_replace_file_content)$/i.test(toolName);
  let nextNorm = curNorm;
  for (const { tgt, rep } of pairs) {
    const tN = normNl(tgt), rN = normNl(rep);
    if (!tN || !nextNorm.includes(tN)) return { err: 'Cấm sửa/xóa test cũ khi chưa duyệt 1-Gate Plan (neo chỉnh sửa không khớp nội dung hiện tại).', nextBase: null };
    if (strictSingle && nextNorm.indexOf(tN) !== nextNorm.lastIndexOf(tN)) return { err: 'Cấm sửa hàng loạt khi Target không duy nhất trong file kiểm thử.', nextBase: null };
    nextNorm = nextNorm.split(tN).join(rN);
  }
  if (prevBase.created) return { err: !nextNorm.trim() ? 'Cấm xóa trắng file kiểm thử mới tạo khi chưa duyệt 1-Gate Plan.' : checkClean(nextNorm), nextBase: null };
  if (!intact(nextNorm)) return { err: 'Cấm sửa/xóa test cũ khi chưa duyệt 1-Gate Plan (thao tác làm thay đổi phần test gốc trước mốc nối).', nextBase: null };
  const added = nextNorm.slice(prevBase.prefixLen, nextNorm.length - prevBase.suffixLen);
  if (added.trim() !== '') {
    if (prevBase.prefixLen > 0 && !curNorm.slice(0, prevBase.prefixLen).endsWith('\n') && !added.startsWith('\n')) return { err: 'Cấm sửa/xóa test cũ khi chưa duyệt 1-Gate Plan (vi phạm ranh giới dòng đầu vùng nối).', nextBase: null };
    const err = badHead(added) || checkClean(added);
    if (err) return { err, nextBase: null };
  }
  return { err: '', nextBase: null };
}

const isHighRisk = (rel, prof = null) =>
  /(?:^|\/)(?:migrations?|alembic|drizzle|\.github\/workflows)(?:\/|$)|\.(?:sql|prisma)$|(?:^|\/)(?:(?:firestore|storage)\.rules|tauri\.conf\.json)$/i.test(rel) ||
  /(?:^|\/|[-_.])(auth|jwt|oauth|rbac|billing|payment|payments|stripe|checkout)(?:[\/\-_.]|$)/i.test(rel) ||
  /(?:^|\/)(?:\.agents\/rules\/core-kernel\.md|resources\/rules-store\/core-kernel\.md|\.agents\/hooks\.json|resources\/hooks-store\/hooks\.json|(?:resources\/agents-store|\.agents\/agents)\/critic-agent\/agent\.md|(?:resources\/hooks-store\/scripts|\.agents\/scripts)\/[^/]+\.mjs)$/i.test(rel) ||
  (Array.isArray(prof?.highRiskGlobs) && prof.highRiskGlobs.some((g) => { try { return globToRegex(g).test(rel); } catch { return false; } }));

function registerPlanIndexRow(wsRoot, planFile, convId6) {
  try {
    const idxFile = path.join(wsRoot, '.brain', 'plans', 'INDEX.md');
    if (!fs.existsSync(idxFile)) return;
    const rawIdx = fs.readFileSync(idxFile, 'utf8'), rawPlan = fs.readFileSync(planFile, 'utf8');
    const h1 = (rawPlan.match(/^#\s+([^\r\n]+)/m)?.[1] || 'Plan Update').replace(/\|/g, '\\|').trim();
    const d = new Date(fs.statSync(planFile).mtimeMs), p2 = (n) => String(n).padStart(2, '0');
    const stamp = `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`, keyTag = `conv:${convId6}@${stamp}`;
    if (rawIdx.includes(keyTag) || rawIdx.includes(h1)) return;
    const m = rawIdx.match(/##\s*2\.[^\r\n]*(?:\r?\n)+[^\r\n]*\r?\n\|[\s:\-|]+\|\r?\n/);
    if (!m || m.index === undefined) return;
    const pos = m.index + m[0].length, row = `| \`${stamp}\` | Milestone | \`1-Gate\` | Core | ${h1} | Artifact (\`${keyTag}\`) | \`PENDING\` |`;
    let updated = rawIdx.slice(0, pos) + row + '\n' + rawIdx.slice(pos);
    const lines = updated.split(/\r?\n/), tblStart = lines.findIndex((l) => /^\|\s*`\d{2}\/\d{2}\/\d{4}/.test(l));
    if (tblStart >= 0) {
      let tblEnd = tblStart;
      while (tblEnd < lines.length && lines[tblEnd].startsWith('|')) tblEnd++;
      const rows = lines.slice(tblStart, tblEnd);
      if (rows.length > 50) {
        const archFile = path.join(wsRoot, '.brain', 'archive', 'plans-index-history.md');
        fs.mkdirSync(path.dirname(archFile), { recursive: true });
        const prefix = fs.existsSync(archFile) ? fs.readFileSync(archFile, 'utf8') : '# Archived Plans Index History\n\n';
        writeAtomic(archFile, prefix.trimEnd() + '\n' + rows.slice(45).join('\n') + '\n');
        updated = [...lines.slice(0, tblStart), ...rows.slice(0, 45), ...lines.slice(tblEnd)].join('\n');
      }
    }
    writeAtomic(idxFile, updated);
  } catch {}
}

function canonicalizeTarget(absPath) {
  const raw = String(absPath || ''), rest = raw.replace(/^[a-zA-Z]:/, '');
  if (rest.includes(':')) return { ads: true, abs: raw, cleaned: raw };
  const parsed = path.parse(raw);
  const parts = raw.slice(parsed.root.length).split(/[\\/]+/).filter(Boolean)
    .map((seg) => ((seg === '.' || seg === '..') ? seg : (seg.replace(/[. ]+$/, '') || seg)));
  const cleaned = path.resolve(parsed.root, ...parts), walkUp = [];
  let cur = cleaned;
  while (cur && !fs.existsSync(cur)) { const parent = path.dirname(cur); if (!parent || parent === cur) break; walkUp.unshift(path.basename(cur)); cur = parent; }
  let realBase = cur;
  try { if (cur && fs.existsSync(cur)) realBase = fs.realpathSync(cur); } catch {}
  return { ads: false, abs: walkUp.length ? path.join(realBase, ...walkUp) : realBase, cleaned };
}

function extractTargetPath(args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return '';
  const entries = Object.entries(args);
  for (const rx of [/^target_?file$/i, /^absolute_?path$/i, /^file_?path$/i, /^path$/i, /^file$/i]) {
    const hit = entries.find(([k]) => rx.test(k));
    const val = hit ? unquotePath(hit[1]) : '';
    if (val) return val;
  }
  return '';
}

let _homeRaw = '', _homeNorm = '';

export function evaluateGate(payload) {
  const allow = (reason) => (reason ? { decision: 'allow', reason } : { decision: 'allow' });
  const deny = (reason) => ({ decision: 'deny', reason });
  let args = payload?.toolCall?.args ?? payload?.tool_input ?? null, argsParseErr = false;
  if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = null; argsParseErr = true; } }
  const toolName = String(payload?.toolCall?.name || payload?.tool_name || '');
  const isMutatingTool = /^(?:write_file|write_to_file|edit_file|replace_file_content|multi_replace_file_content)$/i.test(toolName);
  const targetPath = extractTargetPath(args);
  if (argsParseErr || (!targetPath && isMutatingTool)) {
    return { decision: 'ask', reason: 'PreToolUse gate không xác định được đường dẫn tệp đích — cần xác nhận thủ công.' };
  }
  if (!targetPath) return allow();
  const isOverwrite = args?.Overwrite === true;
  const firstWs = Array.isArray(payload?.workspacePaths) ? payload.workspacePaths.find((w) => w && String(w).trim()) : '';
  const absRaw = path.isAbsolute(targetPath) ? path.resolve(targetPath) : path.resolve(firstWs ? String(firstWs) : process.cwd(), targetPath);
  const canon = canonicalizeTarget(absRaw);
  if (canon.ads) return deny('Chặn bởi Path Security Guard: Đường dẫn chứa Alternate Data Stream (:) không hợp lệ.');
  const absTarget = canon.abs;
  const normTarget = normSlash(absTarget).toLowerCase();
  const convId = String(payload?.conversationId || ''), artDir = String(payload?.artifactDirectoryPath || ''), trIn = String(payload?.transcriptPath || '');
  const SCHED_MSG = 'Chặn bởi Scheduled Audit Read-Only Guard: Phiên [SCHEDULED_AUDIT] không được phép ghi/sửa tệp.';
  if (isSchedPrompt(payload?.lastUserInput)) return deny(SCHED_MSG);
  const artRaw = payload?.artifactDirectoryPath ? String(payload.artifactDirectoryPath) : '';
  const artNorm = artRaw ? normSlash(canonicalizeTarget(path.resolve(artRaw)).abs).replace(/\/+$/, '').toLowerCase() : '';
  const rawHome = os.homedir();
  const homeNorm = (rawHome === _homeRaw && _homeNorm) ? _homeNorm : (_homeRaw = rawHome, _homeNorm = normSlash(canonicalizeTarget(rawHome).abs).replace(/\/+$/, '').toLowerCase());
  const homeBrainRe = new RegExp('^' + homeNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/\\.gemini/antigravity(?:-(?:cli|ide))?/brain/');
  if ((artNorm && (normTarget === artNorm || normTarget.startsWith(artNorm + '/'))) || homeBrainRe.test(normTarget)) return allow();

  let wsRoot = '';
  for (const startAbs of [canon.cleaned, absTarget]) {
    for (let cur = path.dirname(startAbs); cur; ) {
      if (fs.existsSync(path.join(cur, '.brain', 'project-profile.json'))) { wsRoot = cur; break; }
      const p = path.dirname(cur);
      if (!p || p === cur) break;
      cur = p;
    }
    if (wsRoot) break;
  }
  if (!wsRoot && Array.isArray(payload?.workspacePaths)) {
    for (const wp of payload.workspacePaths) {
      if (wp && fs.existsSync(path.join(wp, '.brain', 'project-profile.json'))) { wsRoot = String(wp); break; }
    }
  }
  if (!wsRoot) return allow();

  const normWs = normSlash(canonicalizeTarget(path.resolve(wsRoot)).abs).replace(/\/+$/, '').toLowerCase();
  const rawNormWs = normSlash(path.resolve(wsRoot)).replace(/\/+$/, '').toLowerCase();
  if (canon.cleaned && (normSlash(canon.cleaned).toLowerCase().startsWith(normWs + '/') || normSlash(canon.cleaned).toLowerCase().startsWith(rawNormWs + '/')) && !normTarget.startsWith(normWs + '/')) {
    return deny('Chặn bởi Path Security Guard: Symlink vượt ra ngoài phạm vi workspace.');
  }
  const relTarget = normTarget.startsWith(normWs + '/') ? normTarget.slice(normWs.length + 1) : normTarget;
  if (relTarget === '.brain/telemetry/locks.json') {
    return deny('Chặn bởi Lock Integrity Guard: Không được sửa trực tiếp .brain/telemetry/locks.json.');
  }
  let _conv = null;
  const getConv = () => _conv || (_conv = resolveRootConv(convId, artDir, trIn));
  const isSchedSession = () => Boolean((artDir || trIn || convId) && getConv().trFile && isSchedPrompt(scanSignals(getConv().trFile, '', false, true).latestUserText));
  const isSharedDoc = /(?:^|\/)\.brain\/(?:docs\/[^/]+\.md|plans\/INDEX\.md)$/i.test(normTarget);
  if (isSharedDoc && isOverwrite && fs.existsSync(absTarget)) {
    return deny(`Chặn bởi Shared-Doc Overwrite Guard: Không dùng write_file Overwrite=true trên '${relTarget}'. Hãy dùng edit_file/replace_file_content.`);
  }
  const isProfileTarget = relTarget === '.brain/project-profile.json';
  if (isProfileTarget && isOverwrite && fs.existsSync(absTarget)) {
    return deny(`Chặn bởi Shared-Doc Overwrite Guard: Không dùng write_file Overwrite=true trên '${relTarget}'.`);
  }
  if (!isProfileTarget && (relTarget.startsWith('.brain/') || relTarget === 'agents.md' || /^(?:sandbox-data|scratch|\.save-data)(?:\/|$)/i.test(relTarget))) return isSchedSession() ? deny(SCHED_MSG) : allow();

  const prof = readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {};
  const p1List = Array.isArray(prof.partition1Paths) ? prof.partition1Paths.map((x) => normSlash(x).replace(/^\/+|\/+$/g, '').toLowerCase()).filter(Boolean) : [];
  const inP1 = p1List.some((p1) => relTarget === p1 || relTarget.startsWith(p1 + '/'));
  const highRisk = isHighRisk(relTarget, prof);
  const protectedEval = isProtectedEval(relTarget);
  if (!isProfileTarget && !inP1 && !highRisk && !protectedEval) return isSchedSession() ? deny(SCHED_MSG) : allow();
  if (relTarget.startsWith('.agents/') && !highRisk && !protectedEval) return isSchedSession() ? deny(SCHED_MSG) : allow();

  const locksPath = path.join(wsRoot, '.brain', 'telemetry', 'locks.json'), lockFile = locksPath + '.lock';
  const runWithLocks = (locksRaw, readonly) => {
    const nowMs = Date.now(), staleCut = nowMs - 86400000, T1_WINDOW_MS = 14 * 86400000;
    let locksDirty = false, t1Events;
    const flush = () => { if (!locksDirty) return false; if (readonly) return true; writeAtomic(locksPath, JSON.stringify(locksObj, null, 2)); return false; };
    if (Array.isArray(locksRaw.tier1OverflowEvents)) {
      t1Events = locksRaw.tier1OverflowEvents.filter((t) => typeof t === 'number' && Number.isFinite(t) && t >= nowMs - T1_WINDOW_MS).slice(-50);
      if (t1Events.length !== locksRaw.tier1OverflowEvents.length || Number(locksRaw.tier1OverflowCount || 0) !== t1Events.length) locksDirty = true;
    } else {
      const legCnt = Math.min(50, Math.max(0, Math.floor(Number(locksRaw.tier1OverflowCount || 0))));
      const legTs = Number(locksRaw.updatedAtMs || 0) || nowMs;
      t1Events = (legCnt > 0 && legTs >= nowMs - T1_WINDOW_MS) ? Array(legCnt).fill(legTs) : [];
      if (legCnt > 0 && t1Events.length !== legCnt) locksDirty = true;
    }
    const locksObj = {
      ...locksRaw, schemaVersion: 2, updatedAtMs: nowMs,
      tier1OverflowEvents: t1Events, tier1OverflowCount: t1Events.length,
      activeBuildLocks: { ...(locksRaw.activeBuildLocks || {}) },
      fastTrackSessions: { ...(locksRaw.fastTrackSessions || {}) },
      approvedPlans: { ...(locksRaw.approvedPlans || {}) }, churnSessions: { ...(locksRaw.churnSessions || {}) }
    };

    const { rootConvId, planFile, trFile, isSwarmWorker } = getConv();
    const convId6 = rootConvId.length >= 6 && rootConvId !== 'default' ? rootConvId.slice(0, 6).toLowerCase() : 'global';
    const isSubConv = Boolean(convId && rootConvId !== 'default' && convId !== rootConvId);
    const lockKey = (isSwarmWorker || isSubConv) ? convId : rootConvId;

    for (const [k, lk] of Object.entries(locksObj.activeBuildLocks)) {
      if (!lk || Number(lk.expiresAtEpochMs || 0) <= nowMs) { delete locksObj.activeBuildLocks[k]; locksDirty = true; continue; }
      const diffRoot = String(lk.rootConvId || k) !== rootConvId;
      const diffWorker = Boolean(convId && (isSwarmWorker || isSubConv || lk.isSwarmWorker || lk.isSubConv) && String(lk.convId || k) !== convId);
      if ((diffRoot || diffWorker) && Array.isArray(lk.targetFiles) && lk.targetFiles.map((f) => String(f).toLowerCase()).includes(relTarget)) {
        if (flush()) return null;
        return deny(`Chặn bởi Concurrency Gate [LIVE_BUILD_COLLISION]: '${relTarget}' đang bị phiên ${lk.convId6} khóa sửa. Dùng Subagent Workspace: 'share' hoặc đợi phiên kia xong.`);
      }
    }
    for (const [k, v] of Object.entries(locksObj.fastTrackSessions)) {
      if (!v || Number(v.updatedAtMs || 0) < staleCut) { delete locksObj.fastTrackSessions[k]; locksDirty = true; }
    }
    for (const [k, v] of Object.entries(locksObj.approvedPlans)) {
      if (!v || Number(v.approvedAtMs || 0) < staleCut) { delete locksObj.approvedPlans[k]; locksDirty = true; }
    }
    for (const [k, v] of Object.entries(locksObj.churnSessions)) { if (!v || Number(v.updatedAtMs || 0) < staleCut) { delete locksObj.churnSessions[k]; locksDirty = true; } }

    const archFile = path.join(wsRoot, '.brain', 'docs', 'system-architecture.md');
    if (!fs.existsSync(archFile)) return deny('Chặn bởi Architecture Gate: Chưa có .brain/docs/system-architecture.md.');

    const cpPath = path.join(wsRoot, '.brain', 'checkpoints.md');
    const cpMtime = fs.existsSync(cpPath) ? fs.statSync(cpPath).mtimeMs : 0;
    const hasPlan = Boolean(planFile && fs.existsSync(planFile));
    const sig = scanSignals(trFile, planFile, hasPlan);
    if (isSchedPrompt(sig.latestUserText)) {
      return deny('Chặn bởi Scheduled Audit Read-Only Guard: Phiên [SCHEDULED_AUDIT] không được phép ghi/sửa tệp.');
    }
    const planStat = hasPlan ? fs.statSync(planFile) : null;
    const planMtime = planStat ? planStat.mtimeMs : 0, planSize = planStat ? planStat.size : 0;
    const planSecMs = hasPlan ? Math.floor(planMtime / 1000) * 1000 : 0;
    const cachedApp = locksObj.approvedPlans[rootConvId];
    const shaHit = Boolean(hasPlan && cachedApp && cachedApp.approvedPlanMtime === planMtime &&
      typeof cachedApp.approvedPlanSize === 'number' && cachedApp.approvedPlanSize === planSize && cachedApp.planSha256);
    const planSha256 = hasPlan ? (shaHit ? cachedApp.planSha256 : sha256Hex(fs.readFileSync(planFile))) : '';

    const planModeAfterExec = sig.latestPlanModeTs !== null && sig.latestExecTs !== null && (
      (sig.latestPlanModeStep !== null && sig.latestExecStep !== null)
        ? sig.latestPlanModeStep > sig.latestExecStep : sig.latestPlanModeTs >= sig.latestExecTs
    );
    const userAfterPlanMode = sig.latestUserTs !== null && sig.latestPlanModeTs !== null && (
      (sig.latestUserStep !== null && sig.latestPlanModeStep !== null)
        ? sig.latestUserStep > sig.latestPlanModeStep : sig.latestUserTs > sig.latestPlanModeTs
    );
    const inPlanReviewHold = planModeAfterExec && !(userAfterPlanMode && !isRejectOrQuestion(sig.latestUserText));
    const activeExecTurn = !planModeAfterExec && sig.latestExecTs !== null && (
      (sig.latestExecStep !== null && sig.latestUserStep !== null) ? sig.latestExecStep > sig.latestUserStep
        : (sig.latestUserTs === null || sig.latestExecTs >= sig.latestUserTs)
    );
    const otherConvInLocks = Object.keys(locksObj.approvedPlans).some((k) => k !== rootConvId) ||
      Object.keys(locksObj.fastTrackSessions).some((k) => k !== rootConvId) ||
      Object.keys(locksObj.activeBuildLocks).some((k) => String(locksObj.activeBuildLocks[k]?.rootConvId || k) !== rootConvId);
    const selfCpAfter = (refTs) => sig.latestSelfCpTs !== null && sig.latestSelfCpTs > refTs + 1000;
    const isCpRetired = (refTs, fbTs = refTs) => selfCpAfter(refTs) || (!otherConvInLocks && cpMtime > fbTs + 1000);
    const isStaleCompleted = !activeExecTurn && hasPlan && cpMtime > planMtime + 1000 && sig.latestUserTs !== null && sig.latestUserTs > planMtime + 1000;
    const isExpiredIdle = !activeExecTurn && hasPlan && (nowMs - planMtime > 86400000) && sig.latestUserTs !== null && sig.latestUserTs > planMtime + 1000 && !isExplicitReject(sig.latestUserText);
    const isStalePlan = isStaleCompleted || isExpiredIdle;

    let isPlanApproved = false;
    if (hasPlan && !isStalePlan) {
      if (inPlanReviewHold) {
        return deny('Chặn bởi 1-Gate Plan Guard: Phiên đang ở chế độ [plan review] — cần hoàn tất rà soát kế hoạch và bàn giao lại trước khi sửa mã nguồn.');
      }
      const notRetired = cachedApp && !(isCpRetired(cachedApp.approvedAtMs) && sig.latestUserTs !== null && sig.latestUserTs > cachedApp.approvedAtMs + 1000);
      const cachedValid = Boolean(cachedApp && notRetired && cachedApp.planSha256 && cachedApp.planSha256 === planSha256);
      const execAfterPlan = activeExecTurn && (
        (sig.latestExecStep !== null && sig.latestPlanWriteStep !== null) ? sig.latestExecStep > sig.latestPlanWriteStep : sig.latestExecTs >= planSecMs
      );
      const firstTurnFromExitPlan = (!cachedApp || !cachedApp.planSha256) && activeExecTurn && sig.latestExecHasPlanTag &&
        (sig.latestPlanWriteStep === null || sig.latestExecStep === null || sig.latestExecStep > sig.latestPlanWriteStep);
      const naturalUserAck = sig.latestUserTs !== null && !isSchedPrompt(sig.latestUserText) && !isRejectOrQuestion(sig.latestUserText) && (
        (sig.latestUserStep !== null && sig.latestPlanWriteStep !== null) ? sig.latestUserStep > sig.latestPlanWriteStep : sig.latestUserTs >= planSecMs
      );
      if (cachedValid || execAfterPlan || firstTurnFromExitPlan || naturalUserAck) {
        isPlanApproved = true;
        if (!cachedValid || typeof cachedApp.approvedPlanSize !== 'number') {
          locksObj.approvedPlans[rootConvId] = {
            approvedAtMs: cachedValid ? cachedApp.approvedAtMs : nowMs,
            approvedPlanMtime: planMtime, approvedPlanSize: planSize, planSha256,
            indexRegistered: cachedApp?.indexRegistered || ''
          };
          locksDirty = true;
        }
      } else {
        return deny('Chặn bởi 1-Gate Plan Guard: Đã lập/cập nhật implementation_plan.md mới, hãy chờ Người dùng xác nhận (hoặc bấm Proceed) trước khi sửa mã nguồn.');
      }
    } else if ((!hasPlan || isStalePlan) && activeExecTurn && sig.latestExecHasPlanTag && !inPlanReviewHold) {
      const notRetiredChat = cachedApp && !(isCpRetired(cachedApp.approvedAtMs) && sig.latestUserTs !== null && sig.latestUserTs > cachedApp.approvedAtMs + 1000);
      const cachedChatValid = Boolean(notRetiredChat && cachedApp.chatPlanTs === sig.latestChatPlanTs && !isRejectOrQuestion(sig.latestUserText) && (nowMs - sig.latestChatPlanTs <= 86400000));
      const chatPlanValid = cachedChatValid || (sig.latestChatPlanStep !== null && sig.latestChatPlanTs !== null &&
        sig.latestUserTs !== null && !isSchedPrompt(sig.latestUserText) && !isRejectOrQuestion(sig.latestUserText) &&
        ((sig.latestUserStep !== null) ? sig.latestUserStep > sig.latestChatPlanStep : sig.latestUserTs >= sig.latestChatPlanTs) &&
        (nowMs - sig.latestChatPlanTs <= 86400000) && !(selfCpAfter(sig.latestChatPlanTs) || (!otherConvInLocks && cpMtime > sig.latestChatPlanTs + 1000 && cpMtime > sig.latestExecTs + 1000)));
      if (chatPlanValid) {
        isPlanApproved = true;
        if (!cachedChatValid) {
          locksObj.approvedPlans[rootConvId] = { approvedAtMs: nowMs, chatPlanTs: sig.latestChatPlanTs, chatPlanStep: sig.latestChatPlanStep, indexRegistered: cachedApp?.indexRegistered || '' };
          locksDirty = true;
        }
      }
    }

    if (isProfileTarget) {
      if (flush()) return null;
      if (!isPlanApproved) return { decision: 'ask', reason: 'Xác nhận cập nhật cấu hình kiểm tra/lệnh chạy thử (.brain/project-profile.json) để tránh vô tình tắt chốt chặn an toàn ngoài kế hoạch.' };
      return allow();
    }

    const upsertLock = (newFiles, pType) => {
      if (lockKey === 'default') return;
      const prevLk = locksObj.activeBuildLocks[lockKey];
      const prevSet = new Set(Array.isArray(prevLk?.targetFiles) ? prevLk.targetFiles : []);
      const allIn = newFiles.every((f) => prevSet.has(f));
      if (prevLk && allIn && prevLk.planFile === pType && Number(prevLk.expiresAtEpochMs || 0) >= nowMs + 300000) return;
      locksObj.activeBuildLocks[lockKey] = {
        rootConvId, convId: convId || rootConvId, isSwarmWorker, isSubConv, convId6, planFile: pType,
        targetFiles: [...new Set([...prevSet, ...newFiles])], expiresAtEpochMs: nowMs + 600000
      };
      locksDirty = true;
    };

    const trackChurn = () => {
      if (!inP1 || lockKey === 'default') return '';
      const tSig = payload?.stepIdx != null ? `s${payload.stepIdx}` : (sig.latestUserTs != null ? `u${sig.latestUserTs}` : `t${Math.floor(nowMs / 2000)}`);
      const cs = locksObj.churnSessions[lockKey] || { files: {}, warned: {}, updatedAtMs: nowMs }, fr = cs.files?.[relTarget], cnt = !fr ? 1 : (fr.t === tSig ? fr.n : Number(fr.n || 0) + 1);
      if (!fr || fr.t !== tSig) { cs.files = { ...(cs.files || {}), [relTarget]: { n: cnt, t: tSig } }; cs.updatedAtMs = nowMs; locksObj.churnSessions[lockKey] = cs; locksDirty = true; }
      const gfs = (nowMs - Number(locksObj.gateFailAtMs || 0) <= 1800000) ? Number(locksObj.gateFailStreak || 0) : 0, m = cnt >= 6 ? 6 : (cnt >= 3 ? 3 : 0), gm = gfs >= 4 ? 4 : (gfs >= 2 ? 2 : 0), hints = [];
      if (m && !cs.warned?.[`f:${relTarget}:${m}`]) { cs.warned = { ...(cs.warned || {}), [`f:${relTarget}:${m}`]: nowMs }; locksObj.churnSessions[lockKey] = cs; locksDirty = true; hints.push(`${relTarget} sửa lặp ${cnt} lượt`); }
      if (gm && !cs.warned?.[`g:${gm}`]) { cs.warned = { ...(cs.warned || {}), [`g:${gm}`]: nowMs }; locksObj.churnSessions[lockKey] = cs; locksDirty = true; hints.push(`gate lỗi ${gfs} lần liên tiếp`); }
      return hints.length ? `RECOVERY_HINT:THRASHING (${hints.join('; ')}) — dừng vá mò, hỏi User chuyển /debug, draft/* hoặc /rollback.` : '';
    };
    const prevFt = !isPlanApproved ? locksObj.fastTrackSessions[rootConvId] : null;
    const turnKey = !isPlanApproved ? (sig.latestUserTs !== null ? String(sig.latestUserTs)
      : (prevFt?.turnKey?.startsWith('b_') && nowMs - Number(prevFt.updatedAtMs || 0) < 300000 ? prevFt.turnKey : `b_${rootConvId}_${nowMs}`)) : '';
    const sameTurn = !isPlanApproved && Boolean(prevFt && prevFt.turnKey === turnKey && !isCpRetired(Number(prevFt.updatedAtMs || 0)));
    const ftFiles = (sameTurn && Array.isArray(prevFt.files)) ? [...prevFt.files] : [];
    const evalBaselines = (sameTurn && prevFt.evalBaselines && typeof prevFt.evalBaselines === 'object') ? { ...prevFt.evalBaselines } : {};
    if (protectedEval) {
      if (!isPlanApproved) {
        const { err: errReason, nextBase } = verifyEvalMutation(toolName, args, absTarget, evalBaselines[relTarget] || null);
        if (errReason) { if (flush()) return null; return deny(`Chặn bởi Evaluator-Tampering Guard: ${errReason}`); }
        if (nextBase && (relTarget in evalBaselines || Object.keys(evalBaselines).length < 8)) {
          evalBaselines[relTarget] = nextBase;
          locksObj.fastTrackSessions[rootConvId] = { turnKey, files: ftFiles, evalBaselines, updatedAtMs: nowMs };
          locksDirty = true;
        }
      }
      if (!inP1 && !highRisk) { upsertLock([relTarget], isPlanApproved ? (hasPlan && !isStalePlan ? 'Artifact' : 'ChatPlan') : 'Tier1-FastTrack'); if (flush()) return null; return allow(); }
    }

    if (!isPlanApproved) {
      if (highRisk) { if (flush()) return null; return deny(`Chặn bởi High-Risk Gate: '${relTarget}' chạm Schema/Auth/Billing/Core Rules — cần lập 1-Gate implementation_plan.md gọn (<= 120 dòng) và chờ xác nhận.`); }
      const isBootstrap = /(?:^|\/)(?:tests?|__tests__|spec)\/|\.(?:test|spec)\.[a-z0-9]+$|(?:^|\/)(?:test_[^/]+\.py|[^/]+_test\.(?:py|go|rs))$|(?:^|\/)(?:package\.json|package-lock\.json|pyproject\.toml|ruff\.toml|biome\.json|tsconfig\.json|pytest\.ini|vitest\.config\.[^/]+|jest\.config\.[^/]+|eslint\.config\.[^/]+|\.eslintrc[^/]*)$/i.test(relTarget);
      const rd = readJsonSafe(path.join(wsRoot, '.brain', 'telemetry', 'readiness.json'));
      if (rd?.status === 'NEEDS_UPGRADE' && !isBootstrap) {
        if (flush()) return null;
        return deny(`Chặn bởi Readiness Gate [PROJECT_NOT_READY]: Dự án chưa hoàn thiện chuẩn khung v${rd.targetVersion || ''} (${(rd.missing || []).slice(0, 3).map((m) => m.label).join(', ')}). Trả lời "Đồng ý" để hoàn thiện bản đồ + test nền trước, hoặc duyệt 1-Gate Plan nếu cần vá khẩn cấp.`);
      }
      if (!ftFiles.includes(relTarget)) {
        if (ftFiles.length >= 4) {
          locksObj.tier1OverflowEvents = [...locksObj.tier1OverflowEvents, nowMs].slice(-50); locksObj.tier1OverflowCount = locksObj.tier1OverflowEvents.length; locksDirty = true;
          if (flush()) return null;
          return deny(`Chặn bởi Smart Tier-1 Gate: Đã chạm tối đa 4 file (${ftFiles.join(', ')}). File thứ 5 ('${relTarget}') cần nâng lên 1-Gate Plan.`);
        }
        ftFiles.push(relTarget);
        locksObj.fastTrackSessions[rootConvId] = { turnKey, files: ftFiles, ...(Object.keys(evalBaselines).length ? { evalBaselines } : {}), updatedAtMs: nowMs };
        locksDirty = true;
      }
      const churnHint = trackChurn(); upsertLock(ftFiles, 'Tier1-FastTrack');
      if (flush()) return null;
      return allow(churnHint);
    }

    if (hasPlan && locksObj.approvedPlans[rootConvId]?.indexRegistered !== planSha256) {
      if (readonly) return null;
      registerPlanIndexRow(wsRoot, planFile, convId6);
      if (locksObj.approvedPlans[rootConvId]) { locksObj.approvedPlans[rootConvId].indexRegistered = planSha256; locksDirty = true; }
    }
    const churnHint = trackChurn(); upsertLock([relTarget], hasPlan && !isStalePlan ? 'Artifact' : 'ChatPlan');
    if (flush()) return null;
    return allow(churnHint);
  };
  try {
    if (!fs.existsSync(lockFile)) {
      const preLocks = readJsonSafe(locksPath);
      if (preLocks) { const fast = runWithLocks(preLocks, true); if (fast) return fast; }
    }
    return withFileLock(lockFile, () => runWithLocks(readJsonSafe(locksPath) || {}, false), 5000, 1500, { failClosed: true });
  } catch (e) {
    if (e?.message === 'LOCK_TIMEOUT') return { decision: 'ask', reason: 'Khóa locks.json đang bận quá hạn — cần xác nhận thủ công trước khi sửa tệp.' };
    throw e;
  }
}

async function runGateMain() {
  try {
    const cleanIn = (await readStdin()).trim();
    const res = cleanIn ? evaluateGate(JSON.parse(cleanIn)) : (process.stdin.isTTY ? { decision: 'allow' } : { decision: 'ask', reason: 'PreToolUse gate nhận đầu vào stdin rỗng — cần xác nhận thủ công.' });
    process.stdout.write(JSON.stringify(res) + '\n');
  } catch (err) {
    process.stderr.write(`[plan-approval-gate] ${err?.message || err}\n`);
    process.stdout.write('{"decision":"ask","reason":"PreToolUse gate gặp lỗi xử lý đầu vào — cần xác nhận thủ công."}\n');
  }
  process.exit(0);
}
if (/(?:^|[\\/])plan-approval-gate\.mjs$/i.test(process.argv[1] || '')) await runGateMain();
