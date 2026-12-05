// AI-Native Lean Core - Release Technical Scorecard & Trend Engine (0 npm deps, lazy portable)
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { normSlash, readJsonSafe, writeAtomic, withFileLock, redactSecrets, resolveGitContext, checkMermaidNodeParity, isLabProject, isEphemeralWorkspace, FW_SSOT } from './core-utils.mjs';
import { parseSafeCommand } from './audit-checks.mjs';

const CODE_EXT_RE = /\.(?:js|mjs|cjs|ts|tsx|jsx|py|go|rs|vue|svelte|css|scss)$/i;
const TEXT_EXT_RE = /\.(?:js|mjs|cjs|ts|tsx|jsx|py|go|rs|vue|svelte|css|scss|html|md|json)$/i;
const WIN_BINS = /^(?:npm|npx|pnpm|yarn|tsc|vitest|jest|playwright|biome|eslint|oxlint|ruff|pytest)$/i;
const LOOPBACK_URL_RE = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/[^?#]*)?/i;
const ANSI_RE = /\x1b\[[0-9;]*m/g;

function redactDeep(val) {
  if (typeof val === 'string') return redactSecrets(val);
  if (Array.isArray(val)) return val.map(redactDeep);
  if (!val || typeof val !== 'object') return val;
  const out = {};
  for (const [k, v] of Object.entries(val)) out[k] = redactDeep(v);
  return out;
}

function runCmdSafe(wsRoot, cmd, timeoutMs = 120000) {
  const parsed = parseSafeCommand(cmd);
  if (parsed?.blocked) return { ok: false, status: 1, ms: 0, stdout: '', stderr: parsed.blocked };
  const opts = { cwd: wsRoot, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024, windowsHide: true };
  const t0 = performance.now(), bin = parsed.bin === 'node' ? process.execPath : parsed.bin;
  let r = spawnSync(bin, parsed.argv, { ...opts, shell: false });
  if (process.platform === 'win32' && r.error?.code === 'ENOENT' && WIN_BINS.test(parsed.bin) && parsed.argv.every((a) => !/[%^&|<>"()!\r\n]/.test(a))) {
    r = spawnSync([parsed.bin, ...parsed.argv].map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' '), { ...opts, shell: true });
  }
  const timedOut = r.error?.code === 'ETIMEDOUT', missing = !timedOut && (r.error?.code === 'ENOENT' || r.status === 127 || r.status === 9009);
  return { ok: r.status === 0, missing, timedOut, status: r.status ?? 1, ms: Math.round(performance.now() - t0), stdout: String(r.stdout || '').replace(ANSI_RE, ''), stderr: String(r.stderr || '').replace(ANSI_RE, '') };
}

function walkLimited(wsRoot, relRoots, onFile, maxFiles = 2000) {
  let count = 0; const visited = new Set();
  const walk = (abs, rel) => {
    if (count >= maxFiles) return;
    let st; try { st = fs.lstatSync(abs); } catch { return; }
    if (st.isSymbolicLink()) return;
    if (st.isFile()) { count++; onFile(abs, normSlash(rel), st); return; }
    if (!st.isDirectory()) return;
    let realDir = abs; try { realDir = fs.realpathSync(abs); } catch {}
    if (visited.has(realDir)) return;
    visited.add(realDir);
    let ents = []; try { ents = fs.readdirSync(abs, { withFileTypes: true }); } catch { return; }
    for (const ent of ents) {
      if (count >= maxFiles) break;
      if (FW_SSOT.SKIP_DIRS.has(ent.name) || ent.isSymbolicLink() || (ent.name === 'cache' && normSlash(rel).endsWith('.next'))) continue;
      walk(path.join(abs, ent.name), rel ? `${rel}/${ent.name}` : ent.name);
    }
  };
  for (const r of relRoots) { const clean = normSlash(r).replace(/^\/+|\/+$/g, ''); if (clean) walk(path.join(wsRoot, clean), clean); }
}

export function computeTreeSignature(wsRoot, prof = {}) {
  const { gitCwd } = resolveGitContext(wsRoot, prof), p1 = Array.isArray(prof?.partition1Paths) ? prof.partition1Paths : [];
  const scopes = [...p1, 'tests', 'evals'].map((r) => {
    const abs = path.resolve(wsRoot, r);
    return fs.existsSync(abs) ? normSlash(path.relative(gitCwd, abs)) || '.' : '';
  }).filter((r) => r && !r.startsWith('..'));
  const h = crypto.createHash('sha256');
  if (fs.existsSync(path.join(gitCwd, '.git')) && scopes.length > 0) {
    const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: gitCwd, encoding: 'utf8', windowsHide: true });
    if (head.status === 0) {
      h.update(head.stdout.trim() + '\n');
      h.update(spawnSync('git', ['diff', 'HEAD', '--', ...scopes], { cwd: gitCwd, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, windowsHide: true }).stdout || '');
      const untr = spawnSync('git', ['ls-files', '--others', '--exclude-standard', '--', ...scopes], { cwd: gitCwd, encoding: 'utf8', windowsHide: true }).stdout || '';
      for (const rel of untr.split(/\r?\n/).filter(Boolean).sort()) {
        try { const st = fs.statSync(path.join(gitCwd, rel)); h.update(`${rel}:${st.size}:${Math.floor(st.mtimeMs)}\n`); } catch {}
      }
      return h.digest('hex').slice(0, 16);
    }
  }
  walkLimited(wsRoot, scopes.length ? p1 : ['src'], (_abs, rel, st) => h.update(`${rel}:${st.size}:${Math.floor(st.mtimeMs)}\n`));
  return h.digest('hex').slice(0, 16);
}

function measureContextBudgetKB(wsRoot, isSelfFw) {
  let bytes = 0;
  const addFull = (p) => { try { if (p && fs.existsSync(p)) bytes += fs.statSync(p).size; } catch {} };
  const addFm = (p) => { try { if (fs.existsSync(p)) { const fm = fs.readFileSync(p, 'utf8').match(/^---\r?\n[\s\S]*?\r?\n---/); bytes += Buffer.byteLength(fm ? fm[0] : '', 'utf8'); } } catch {} };
  addFull(path.join(wsRoot, 'AGENTS.md'));
  const ckA = path.join(wsRoot, '.agents/rules/core-kernel.md'), ckR = path.join(wsRoot, 'resources/rules-store/core-kernel.md');
  addFull(fs.existsSync(ckA) ? ckA : (isSelfFw ? ckR : ''));
  const rRel = fs.existsSync(path.join(wsRoot, '.agents/rules')) ? '.agents/rules' : (isSelfFw ? 'resources/rules-store' : '');
  if (rRel) for (const e of fs.readdirSync(path.join(wsRoot, rRel), { withFileTypes: true })) if (e.isFile() && e.name.endsWith('.md') && e.name !== 'core-kernel.md') addFm(path.join(wsRoot, rRel, e.name));
  const sRel = fs.existsSync(path.join(wsRoot, '.agents/skills')) ? '.agents/skills' : (isSelfFw ? 'resources/skills-store' : '');
  if (sRel) for (const e of fs.readdirSync(path.join(wsRoot, sRel), { withFileTypes: true })) if (e.isDirectory()) addFm(path.join(wsRoot, sRel, e.name, 'SKILL.md'));
  return +(bytes / 1024).toFixed(1);
}

export function collectStaticAndResourceMetrics(wsRoot, prof = {}, isSelfFw = false, preGate = null) {
  const auditSt = readJsonSafe(path.join(wsRoot, '.brain', 'telemetry', 'audit-state.json'));
  const openF = Array.isArray(auditSt?.findings) ? auditSt.findings.filter((f) => f && f.state === 'OPEN') : null;
  const cnt = (fn) => (openF ? openF.filter(fn).length : null);
  const p1Roots = Array.isArray(prof?.partition1Paths) ? prof.partition1Paths : [];
  let p1Files = 0, p1Lines = 0, maxFileLines = 0, maxFilePath = '', nearLimitFiles = 0;
  walkLimited(wsRoot, p1Roots, (abs, rel) => {
    p1Files++;
    if (!TEXT_EXT_RE.test(rel)) return;
    let lines = 0; try { lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/).length; } catch { return; }
    p1Lines += lines;
    if (CODE_EXT_RE.test(rel)) { if (lines > maxFileLines) { maxFileLines = lines; maxFilePath = rel; } if (lines >= 700) nearLimitFiles++; }
  });
  const docParityOk = preGate ? (Array.isArray(preGate.archParityErrors) && preGate.archParityErrors.length === 0) : (checkMermaidNodeParity(wsRoot).length === 0);
  const cfgArt = Array.isArray(prof?.metrics?.artifactPaths) ? prof.metrics.artifactPaths.filter(Boolean) : [];
  const pDir = prof?.productDir ? normSlash(prof.productDir).replace(/^\/+|\/+$/g, '') : '';
  const defArt = isSelfFw ? ['resources/telemetry-store/cockpit.html'] : ['dist', 'build', '.next/static', ...(pDir ? [`${pDir}/dist`, `${pDir}/build`, `${pDir}/.next/static`] : [])];
  const artRoots = (cfgArt.length ? cfgArt : defArt).filter((r) => fs.existsSync(path.join(wsRoot, r)));
  let artBytes = 0, artHit = false;
  if (artRoots.length > 0) walkLimited(wsRoot, artRoots, (_a, _r, st) => { artHit = true; artBytes += st.size; });
  const lsPath = path.join(wsRoot, '.brain', 'telemetry', 'live-state.json');
  let shardKB = null; try { if (fs.existsSync(lsPath)) shardKB = +(fs.statSync(lsPath).size / 1024).toFixed(1); } catch {}
  return {
    quality: { p0: cnt((f) => f.severity === 'P0'), p1: cnt((f) => f.severity === 'P1'), p2: cnt((f) => f.severity === 'P2'), depVulns: cnt((f) => /^DEP_VULN_(?:CRITICAL|HIGH)$/i.test(String(f.ruleId || ''))), auditStatus: auditSt?.status || null, maxFileLines, maxFilePath, nearLimitFiles, docParityOk },
    resources: { p1Files, p1Lines, contextBudgetKB: measureContextBudgetKB(wsRoot, isSelfFw), artifactKB: artHit ? +(artBytes / 1024).toFixed(1) : null, shardKB }
  };
}

const median = (nums) => {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return +(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2).toFixed(2);
};

export async function measureHookMicroBench() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ainf-bench-'));
  try {
    for (const d of ['.brain/docs', '.brain/telemetry', '.brain/plans', 'src', 'resources/hooks-store/scripts']) fs.mkdirSync(path.join(tmp, d), { recursive: true });
    fs.writeFileSync(path.join(tmp, '.brain', 'project-profile.json'), JSON.stringify({ schemaVersion: 1, frameworkRoot: '.', topology: 'B', modules: ['core', 'mod-software'], partition1Paths: ['src'] }));
    fs.writeFileSync(path.join(tmp, '.brain', 'docs', 'system-architecture.md'), '# Arch\n'); fs.writeFileSync(path.join(tmp, 'resources/hooks-store/scripts/ai-native-cli.mjs'), '// mb\n');
    const [{ evaluateGate }, { evaluatePreInvocation }, { updateTelemetrySync }] = await Promise.all([
      import('./plan-approval-gate.mjs'), import('./pre-invocation-check.mjs'), import('./stop-telemetry-trigger.mjs')
    ]);
    updateTelemetrySync(tmp, { lastUserInput: 'idle' }, { force: true });
    const gS = [], pS = [], sS = [];
    for (let i = 0; i < 7; i++) {
      let t = performance.now();
      evaluateGate({ conversationId: 'ainf-mb', workspacePaths: [tmp], artifactDirectoryPath: tmp, toolCall: { name: 'edit_file', args: { Path: path.join(tmp, 'src', 'a.js') } } });
      if (i >= 2) gS.push(performance.now() - t);
      t = performance.now();
      await evaluatePreInvocation({ conversationId: 'ainf-mb', workspacePaths: [tmp], lastUserInput: 'kiem tra nhanh trang thai du an' }, { skipRemoteSpawn: true, skipPlatformDrift: true, skipAuditSpawn: true, skipGlobalSkillCheck: true, hostFile: path.join(tmp, 'no-host.json') });
      if (i >= 2) pS.push(performance.now() - t);
      t = performance.now();
      updateTelemetrySync(tmp, { lastUserInput: 'idle' });
      if (i >= 2) sS.push(performance.now() - t);
    }
    return { hookGateMs: median(gS), hookPreMs: median(pS), hookStopMs: median(sS) };
  } catch { return {}; }
  finally { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3, retryDelay: 30 }); } catch {} }
}

function parseUnitSummary(out, ok) {
  const txt = String(out || '');
  const nPass = txt.match(/^(?:[#ℹ]\s*)pass\s+(\d+)/im), nFail = txt.match(/^(?:[#ℹ]\s*)fail\s+(\d+)/im);
  if (nPass && nFail) { const p = +nPass[1], f = +nFail[1]; return { unitPassed: p, unitTotal: p + f, unitStatus: f === 0 && ok ? 'PASS' : 'FAIL' }; }
  const rsMs = [...txt.matchAll(/test result:\s*(?:ok|FAILED)\.\s*(\d+)\s+passed;\s*(\d+)\s+failed/gi)];
  if (rsMs.length) { let p = 0, f = 0; for (const m of rsMs) { p += +m[1]; f += +m[2]; } return { unitPassed: p, unitTotal: p + f, unitStatus: f === 0 && ok ? 'PASS' : 'FAIL' }; }
  const goP = (txt.match(/^---\s+PASS:/gm) || []).length, goF = (txt.match(/^---\s+FAIL:/gm) || []).length;
  if (goP + goF > 0) return { unitPassed: goP, unitTotal: goP + goF, unitStatus: goF === 0 && ok ? 'PASS' : 'FAIL' };
  const goPkOk = (txt.match(/^ok\s+\S+/gm) || []).length, goPkF = (txt.match(/^FAIL\s+\S+/gm) || []).length;
  if (goPkOk + goPkF > 0) return { unitPassed: goPkOk, unitTotal: goPkOk + goPkF, unitStatus: goPkF === 0 && ok ? 'PASS' : 'FAIL' };
  const jLine = txt.match(/Tests:\s+(?:(\d+)\s+failed,\s*)?(?:(\d+)\s+skipped,\s*)?(\d+)\s+passed,\s*(\d+)\s+total/i) || txt.match(/Tests\s+(\d+)\s+passed\s*\((\d+)\)/i);
  if (jLine) { const p = jLine.length === 3 ? +jLine[1] : +jLine[3], tot = jLine.length === 3 ? +jLine[2] : +jLine[4]; return { unitPassed: p, unitTotal: tot, unitStatus: ok ? 'PASS' : 'FAIL' }; }
  const pyP = txt.match(/(\d+)\s+passed/i), pyF = txt.match(/(\d+)\s+failed/i);
  if (pyP) { const p = +pyP[1], f = +(pyF?.[1] || 0); return { unitPassed: p, unitTotal: p + f, unitStatus: f === 0 && ok ? 'PASS' : 'FAIL' }; }
  return { unitPassed: null, unitTotal: null, unitStatus: ok ? 'PASS' : 'FAIL' };
}

async function runDeepMeasurements(wsRoot, prof, isSelfFw, args = {}) {
  const cmds = prof?.verifyCommands && typeof prof.verifyCommands === 'object' ? prof.verifyCommands : {};
  const q = {}, sp = {};
  const unitCmd = cmds.unit || cmds.test;
  if (unitCmd) {
    const r = runCmdSafe(wsRoot, unitCmd, Number(prof?.verifyTimeoutMs || 120000));
    Object.assign(q, r.missing ? { unitStatus: 'NOT_AVAILABLE' } : parseUnitSummary(`${r.stdout}\n${r.stderr}`, r.ok));
    sp.unitMs = r.ms;
    sp.msPerTest = q.unitTotal > 0 ? +(r.ms / q.unitTotal).toFixed(2) : null;
  }
  if (cmds.typecheck) { const tr = runCmdSafe(wsRoot, cmds.typecheck, 60000); sp.typecheckMs = tr.ms; if (tr.missing) q.typecheckInfraError = true; else if (!tr.ok) q.typecheckFailed = true; }
  if (cmds.build) { const r = runCmdSafe(wsRoot, cmds.build, 120000); sp.buildMs = r.ms; if (r.missing) q.buildInfraError = true; else if (!r.ok) q.buildFailed = true; }
  const evalFile = path.join(wsRoot, 'evals', 'behavioral.eval.mjs');
  if (fs.existsSync(evalFile)) {
    try { const ev = await (await import(pathToFileURL(evalFile).href)).runBehavioralEvals({ wsRoot }); q.evalPassed = Number(ev.passed ?? 0); q.evalTotal = Number(ev.total ?? 0); sp.evalMs = Number(ev.elapsedMs ?? 0); }
    catch { q.evalInfraError = true; }
  }
  if (isSelfFw) Object.assign(sp, await measureHookMicroBench());
  let custom = null;
  if (prof?.metrics?.benchCommand) {
    const br = runCmdSafe(wsRoot, prof.metrics.benchCommand, 30000);
    for (const ln of br.stdout.trim().split(/\r?\n/).reverse()) { try { const j = JSON.parse(ln); if (j && typeof j === 'object') { custom = j; break; } } catch {} }
    custom ||= { ok: br.ok, durationMs: br.ms };
  }
  const web = { available: false }, qaObj = readJsonSafe(path.join(wsRoot, '.brain', 'telemetry', 'last-web-qa.json'));
  if (qaObj && Number(qaObj.capturedAtMs || 0) >= Date.now() - 3600000) {
    Object.assign(web, { available: true, consoleErrors: Number(qaObj.consoleErrors || 0), pageErrors: Number(qaObj.pageErrors || 0), lcpMs: qaObj.lcpMs ?? null, dclMs: qaObj.dclMs ?? null, cls: qaObj.cls ?? null, desktopOk: qaObj.desktopOk ?? null, mobileOk: qaObj.mobileOk ?? null });
  }
  const cleanUrl = String(args.webUrl || prof?.metrics?.webUrl || '').trim().match(LOOPBACK_URL_RE)?.[0] || '';
  if (cleanUrl) {
    try { const t0 = performance.now(), res = await fetch(cleanUrl, { signal: AbortSignal.timeout(8000) }); Object.assign(web, { ttfbMs: Math.round(performance.now() - t0), httpStatus: res.status, url: cleanUrl, available: true }); }
    catch { web.httpStatus = 0; }
  }
  return { quality: q, speed: sp, custom, web };
}

function cmpNum(cur, prev, invertBetter = false, deadMs = 0) {
  if (cur == null || prev == null) return null;
  const diff = +(cur - prev).toFixed(2), pct = prev !== 0 ? +(((cur - prev) / Math.abs(prev)) * 100).toFixed(1) : (cur === 0 ? 0 : 100);
  const flat = Math.abs(pct) <= 10 || (deadMs > 0 && Math.abs(diff) <= deadMs);
  const state = flat ? 'FLAT' : (invertBetter ? (pct <= -15 ? 'IMPROVED' : (pct > 35 ? 'HIGH_SLOW' : (pct > 20 ? 'WATCH' : 'FLAT'))) : (diff < 0 ? 'IMPROVED' : 'WATCH'));
  return { prev, cur, diff, pct, state };
}

export function computeMetricDeltas(cur, prev, budgets = {}) {
  const q = cur.quality || {}, s = cur.speed || {}, r = cur.resources || {}, w = cur.web || {};
  const hasSpeed = [s.hookGateMs, s.hookPreMs, s.hookStopMs, s.unitMs, s.msPerTest, s.buildMs, s.typecheckMs, s.evalMs, cur.custom?.p95Ms, cur.custom?.latencyMs, cur.custom?.durationMs, cur.custom?.ms].some((v) => v != null);
  const bMaxL = Number(budgets.maxFileLines || 800), bHook = Number(budgets.hookMedianMs || 50), bUnit = Number(budgets.unitDurationMs || 0), bCtx = Number(budgets.contextBudgetKB || 25), bLcp = Number(budgets.lcpMs || 2500), bArt = Number(budgets.artifactKB || 0), bShard = Number(budgets.shardKB || 100);
  const qInfra = q.unitStatus === 'NOT_AVAILABLE' || Boolean(q.evalInfraError || q.typecheckInfraError || q.buildInfraError);
  const qFail = (q.p0 > 0) || q.buildFailed || q.typecheckFailed || q.unitStatus === 'FAIL' || (q.unitTotal > 0 && q.unitPassed < q.unitTotal) || (q.evalTotal > 0 && q.evalPassed < q.evalTotal) || (w.available && ((w.consoleErrors || 0) > 0 || (w.pageErrors || 0) > 0));
  const qWarn = !qFail && (qInfra || (q.p1 > 0) || (q.depVulns > 0) || (q.maxFileLines >= bMaxL) || (q.nearLimitFiles > 0) || q.docParityOk === false);
  const qSt = qFail ? 'BAD' : (qWarn ? 'WARN' : 'GOOD'), qLbl = qFail ? 'Có rủi ro' : (qWarn ? 'Cần lưu ý' : 'Ổn định cao');
  const leanRatio = Math.max((r.contextBudgetKB != null && bCtx > 0) ? r.contextBudgetKB / bCtx : 0, (q.maxFileLines != null && bMaxL > 0) ? q.maxFileLines / bMaxL : 0);
  const rBad = (leanRatio >= 0.95) || (q.maxFileLines >= bMaxL) || (r.contextBudgetKB > bCtx) || (bArt > 0 && r.artifactKB > bArt), rWarn = !rBad && ((leanRatio >= 0.80) || (bShard > 0 && r.shardKB > bShard) || (q.nearLimitFiles > 0));
  const lean = { status: rBad ? 'BAD' : (rWarn ? 'WARN' : 'GOOD'), trend: rBad ? 'DOWN' : (rWarn ? 'WATCH' : 'FLAT'), label: rBad ? 'Vượt ngưỡng' : (rWarn ? 'Sát giới hạn' : 'Gọn nhẹ') };
  const wBad = w.available && ((w.consoleErrors || 0) > 0 || (w.pageErrors || 0) > 0 || w.httpStatus === 0);
  const wWarn = w.available && !wBad && ((w.lcpMs != null && w.lcpMs > bLcp) || (w.ttfbMs != null && w.ttfbMs > 800));
  const webUx = !w.available ? { status: 'N_A', trend: 'N_A', label: 'Chưa áp dụng' } : { status: wBad ? 'BAD' : (wWarn ? 'WARN' : 'GOOD'), trend: wBad ? 'DOWN' : (wWarn ? 'WATCH' : 'FLAT'), label: wBad ? 'Có lỗi trang' : (wWarn ? 'Hơi chậm' : 'Tải mượt') };
  if (!prev) return {
    deltas: null,
    poSummary: {
      overallVerdict: qFail ? 'REGRESSED' : (qWarn || rWarn || wWarn ? 'WATCH' : 'BASELINE'),
      quality: { status: qSt, trend: qFail ? 'DOWN' : (qWarn ? 'WATCH' : 'FLAT'), label: qLbl },
      speed: hasSpeed ? { status: 'GOOD', trend: 'FLAT', label: 'Mốc nền' } : { status: 'N_A', trend: 'N_A', label: 'Chưa đo' }, lean, webUx,
      highlights: [qInfra && !qFail ? 'Thiếu công cụ đo hoặc lỗi môi trường kiểm thử cục bộ (không tính là lỗi hồi quy mã nguồn).' : 'Đã ghi nhận mốc nền kỹ thuật đầu tiên; biến thiên sẽ hiện từ bản nâng cấp tiếp theo.']
    }
  };
  const pq = prev.quality || {}, ps = prev.speed || {}, pr = prev.resources || {}, pw = prev.web || {};
  const d = {
    unitMs: cmpNum(s.unitMs, ps.unitMs, true), msPerTest: cmpNum(s.msPerTest, ps.msPerTest, true),
    hookGateMs: cmpNum(s.hookGateMs, ps.hookGateMs, true, ps.hookGateMs < 20 ? 3 : 0),
    hookPreMs: cmpNum(s.hookPreMs, ps.hookPreMs, true, ps.hookPreMs < 20 ? 3 : 0),
    hookStopMs: cmpNum(s.hookStopMs, ps.hookStopMs, true, ps.hookStopMs < 20 ? 3 : 0),
    buildMs: cmpNum(s.buildMs, ps.buildMs, true), evalMs: cmpNum(s.evalMs, ps.evalMs, true),
    p0: cmpNum(q.p0, pq.p0, true), p1: cmpNum(q.p1, pq.p1, true), p2: cmpNum(q.p2, pq.p2, true),
    maxFileLines: cmpNum(q.maxFileLines, pq.maxFileLines, false), contextBudgetKB: cmpNum(r.contextBudgetKB, pr.contextBudgetKB, false),
    artifactKB: cmpNum(r.artifactKB, pr.artifactKB, false), shardKB: cmpNum(r.shardKB, pr.shardKB, false),
    lcpMs: cmpNum(w.lcpMs, pw.lcpMs, true), ttfbMs: cmpNum(w.ttfbMs, pw.ttfbMs, true)
  };
  const unitSlow = d.unitMs && (d.unitMs.state === 'WATCH' || d.unitMs.state === 'HIGH_SLOW') && (!d.msPerTest || d.msPerTest.pct > 15 || (q.unitTotal ?? 0) <= (pq.unitTotal ?? 0));
  const hookBreach = [s.hookGateMs, s.hookPreMs, s.hookStopMs].some((v) => v != null && v > bHook);
  const hookSlow = [d.hookGateMs, d.hookPreMs, d.hookStopMs].some((x) => x && (x.state === 'WATCH' || x.state === 'HIGH_SLOW'));
  const spFast = [d.hookGateMs, d.hookPreMs, d.hookStopMs, d.msPerTest || d.unitMs, d.buildMs].some((x) => x && x.state === 'IMPROVED');
  const spBad = hookBreach || (bUnit > 0 && s.unitMs != null && s.unitMs > bUnit);
  const spWarn = !spBad && (unitSlow || hookSlow || d.buildMs?.state === 'WATCH' || d.buildMs?.state === 'HIGH_SLOW');
  const spTrend = !hasSpeed ? 'N_A' : (spBad ? 'DOWN' : (spWarn ? 'WATCH' : (spFast ? 'UP' : 'FLAT')));
  const speed = !hasSpeed ? { status: 'N_A', trend: 'N_A', label: 'Chưa đo' } : { status: spBad ? 'BAD' : (spWarn ? 'WARN' : 'GOOD'), trend: spTrend, label: spBad ? 'Vượt ngưỡng chậm' : (spWarn ? 'Hơi chậm đi' : (spFast ? 'Nhanh hơn' : 'Ổn định')) };
  const qTrend = qFail ? 'DOWN' : (qWarn ? 'WATCH' : ((pq.p0 > 0 || pq.p1 > 0) && q.p0 === 0 && q.p1 === 0 ? 'UP' : 'FLAT'));
  const overallVerdict = (qFail || spBad || rBad || wBad) ? 'REGRESSED' : ((qWarn || spWarn || rWarn || wWarn) ? 'WATCH' : ((qTrend === 'UP' || spTrend === 'UP') ? 'IMPROVED' : 'STABLE'));
  const hl = [];
  if (qFail) hl.push('Phát hiện kiểm tra chưa đạt hoặc lỗi nghiêm trọng cần rà lại trước khi phát hành.');
  else if (qInfra) hl.push('Thiếu công cụ đo hoặc lỗi môi trường kiểm thử cục bộ (không tính là lỗi hồi quy mã nguồn).');
  else if (q.unitTotal > 0) hl.push(`Toàn bộ ${q.unitPassed}/${q.unitTotal} bài kiểm tra đều đạt an toàn.`);
  if (spBad || spWarn) hl.push('Tốc độ xử lý chậm hơn so với bản trước, nên mở chi tiết kỹ thuật để kiểm tra.');
  else if (spFast) hl.push('Tốc độ phản hồi cải thiện rõ rệt so với bản trước.');
  else if (rWarn || rBad) hl.push('Dung lượng tài liệu hoặc mã nguồn đã chạm sát giới hạn an toàn.');
  if (hl.length === 0) hl.push('Các chỉ số chất lượng, tốc độ và độ gọn nhẹ đều giữ ổn định.');
  return { deltas: d, poSummary: { overallVerdict, quality: { status: qSt, trend: qTrend, label: qLbl }, speed, lean, webUx, highlights: hl.slice(0, 2) } };
}

export function detectGardenerDue(cur, prevClean = []) {
  const curLines = Number(cur?.resources?.p1Lines || 0), nearFiles = Number(cur?.quality?.nearLimitFiles || 0);
  if (curLines < 2000) return { gardenerDue: false, gardenerTrigger: null, gardenerReason: '' };
  const nearCap = nearFiles >= 2, oldSnap = prevClean.length >= 2 ? prevClean[1] : null;
  const oldLines = Number(oldSnap?.metrics?.resources?.p1Lines || 0);
  const curUnit = cur?.quality?.unitTotal, oldUnit = oldSnap?.metrics?.quality?.unitTotal;
  const hasUnits = Number.isFinite(curUnit) && curUnit > 0 && Number.isFinite(oldUnit) && oldUnit > 0;
  const locPct = oldLines >= 1000 ? (curLines - oldLines) / oldLines : 0;
  const bloat = oldLines >= 1000 && locPct > 0.25 && hasUnits && ((curUnit - oldUnit) / oldUnit) < 0.10;
  if (!nearCap && !bloat) return { gardenerDue: false, gardenerTrigger: null, gardenerReason: '' };
  const gardenerTrigger = nearCap && bloat ? 'both' : (nearCap ? 'near_cap' : 'bloat');
  const reasons = [];
  if (nearCap) reasons.push(`${nearFiles} tệp >= 700 dòng`);
  if (bloat) reasons.push(`mã nguồn tăng ${Math.round(locPct * 100)}% qua 3 mốc trong khi unit test tăng < 10%`);
  return { gardenerDue: true, gardenerTrigger, gardenerReason: reasons.join('; ') };
}

export async function captureReleaseSnapshot(wsRoot, opts = {}) {
  if (opts.skip) return { ok: true, skipped: true };
  const prof = opts.prof || readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {};
  const isSelfFw = Boolean(opts.isSelfFw ?? (prof.frameworkRoot === '.' || fs.existsSync(path.join(wsRoot, 'resources', 'hooks-store', 'scripts', 'ai-native-cli.mjs'))));
  const rmPath = path.join(wsRoot, '.brain', 'release-metrics.json'), cachePath = path.join(wsRoot, '.brain', 'telemetry', 'last-bench.json');
  const treeSig = opts.preMutateTreeSig || computeTreeSignature(wsRoot, prof), st = collectStaticAndResourceMetrics(wsRoot, prof, isSelfFw, opts.preGate);
  const cache = readJsonSafe(cachePath);
  const cacheValid = Boolean(!opts.fullBench && cache && (Date.now() - Number(cache.capturedAtMs || 0) <= 1800000) && cache.treeSig === treeSig);
  let deep = cacheValid ? cache.deep : null;
  if (!deep && opts.fullBench) deep = await runDeepMeasurements(wsRoot, prof, isSelfFw, opts);
  else if (!deep && isSelfFw) deep = { quality: {}, speed: await measureHookMicroBench(), custom: null, web: { available: false } };
  deep ||= { quality: {}, speed: {}, custom: null, web: { available: false } };

  const curVer = String(opts.version || `v${prof.frameworkVersion || '0.0.0'}`), curTag = String(opts.tag || curVer);
  const rawMetrics = { quality: { ...st.quality, ...(deep.quality || {}) }, speed: { ...(deep.speed || {}) }, resources: { ...st.resources }, web: { ...(deep.web || { available: false }) }, ...(deep.custom ? { custom: deep.custom } : {}) };
  const budgets = prof?.metrics?.budgets && typeof prof.metrics.budgets === 'object' ? prof.metrics.budgets : {};
  return withFileLock(rmPath + '.lock', () => {
    const store = readJsonSafe(rmPath) || { schemaVersion: 1, projectType: isSelfFw ? 'framework' : String(prof.topology || 'B'), budgets, snapshots: [] };
    const list = Array.isArray(store.snapshots) ? store.snapshots.filter((s) => s && s.version) : [];
    const prevClean = list.filter((s) => !s.rolledBack && s.version !== curVer && (!curTag || s.tag !== curTag));
    const base = prevClean[0] || null;
    const { deltas, poSummary } = computeMetricDeltas(rawMetrics, base?.metrics || null, budgets);
    const gard = detectGardenerDue(rawMetrics, prevClean);
    if (gard.gardenerDue) {
      poSummary.gardenerDue = true;
      poSummary.gardenerTrigger = gard.gardenerTrigger;
      poSummary.gardenerReason = gard.gardenerReason;
      poSummary.highlights = [poSummary.highlights?.[0], `Nên chạy /refactor dọn mã: ${gard.gardenerReason}.`, ...(poSummary.highlights || []).slice(1)].filter(Boolean).slice(0, 2);
    }
    const snap = redactDeep({
      version: curVer, tag: curTag, commit: String(opts.commit || ''), title: String(opts.title || curVer).slice(0, 120),
      capturedAtUtc: new Date().toISOString(), source: opts.source || (cacheValid ? 'checkpoint+cache' : (opts.fullBench ? 'checkpoint+full' : 'checkpoint+fast')),
      treeSig, ...(opts.scoped ? { scoped: true } : {}), baselineVersion: base?.version || null, poSummary, metrics: rawMetrics, deltas
    });
    const idx = list.findIndex((s) => s.version === curVer || (curTag && s.tag === curTag));
    if (idx >= 0) list.splice(idx, 1);
    list.unshift(snap);
    if (list.length > 30) {
      const archPath = path.join(wsRoot, '.brain', 'archive', 'release-metrics-history.json'), prevArch = readJsonSafe(archPath) || { schemaVersion: 1, archived: [] };
      writeAtomic(archPath, JSON.stringify({ schemaVersion: 1, archived: [...list.slice(30), ...(prevArch.archived || [])].slice(0, 200) }, null, 2) + '\n');
    }
    writeAtomic(rmPath, JSON.stringify({ schemaVersion: 1, projectType: isSelfFw ? 'framework' : String(prof.topology || 'B'), budgets, snapshots: list.slice(0, 30) }, null, 2) + '\n');
    return { ok: true, version: curVer, tag: curTag, source: snap.source, verdict: poSummary.overallVerdict, cacheHit: cacheValid, file: normSlash(rmPath) };
  });
}

export async function runBenchCommand(wsRoot, fwRoot, args = {}) {
  const prof = readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {};
  const isSelfFw = Boolean((fwRoot && path.resolve(fwRoot).toLowerCase() === path.resolve(wsRoot).toLowerCase()) || fs.existsSync(path.join(wsRoot, 'resources', 'hooks-store', 'scripts', 'ai-native-cli.mjs')));
  const treeSig = computeTreeSignature(wsRoot, prof), deep = await runDeepMeasurements(wsRoot, prof, isSelfFw, { webUrl: args.webUrl });
  const cachePath = path.join(wsRoot, '.brain', 'telemetry', 'last-bench.json');
  writeAtomic(cachePath, JSON.stringify(redactDeep({ schemaVersion: 1, treeSig, capturedAtMs: Date.now(), deep }), null, 2) + '\n');
  const dq = deep.quality || {}, ok = dq.unitStatus !== 'FAIL' && !dq.typecheckFailed && !dq.buildFailed && !(dq.evalTotal > 0 && dq.evalPassed < dq.evalTotal);
  const infraError = Boolean(dq.unitStatus === 'NOT_AVAILABLE' || dq.evalInfraError || dq.typecheckInfraError || dq.buildInfraError);
  if (args.record) {
    const ver = args.version ? `v${String(args.version).replace(/^v/i, '')}` : `v${prof.frameworkVersion || '0.0.0'}`;
    const rec = await captureReleaseSnapshot(wsRoot, { prof, isSelfFw, preMutateTreeSig: treeSig, version: ver, tag: args.tag || ver, title: args.title || `Bench ${ver}`, source: 'bench', fullBench: false });
    return { ok, infraError, recorded: true, treeSig, cachePath: normSlash(cachePath), snapshot: rec, deep };
  }
  return { ok, infraError, recorded: false, treeSig, cachePath: normSlash(cachePath), deep };
}

const normRel = (p) => normSlash(p).trim().replace(/^\/+/, '').replace(/^\.\//, '');

/** Classify a framework file path into one of 5 runtime/context impact surfaces. */
export function classifyImpactSurface(relPath) {
  const n = normRel(relPath);
  if (/^(?:resources\/skills-store|\.agents\/skills)\/(?:evolve|upgrade-sandbox|new-project|ai-framework-provisioner)(?:\/|$)/i.test(n) ||
      /^(?:tests|evals|sandbox-data)(?:\/|$)/i.test(n) || /^(?:\.brain\/evolution-inbox\.md|README\.md)$/i.test(n)) return 'ROOT_ONLY';
  if (/^(?:resources\/hooks-store|\.agents)\/(?:hooks\.json|scripts\/(?:plan-approval-gate|pre-invocation-check|stop-telemetry-trigger|core-utils)\.mjs)$/i.test(n)) return 'HOT_PATH_HOOK';
  if (/^(?:resources\/rules-store|\.agents\/rules)\//i.test(n) || /^AGENTS\.md$/i.test(n)) return 'ALWAYS_ON_CONTEXT';
  if (/^(?:resources\/telemetry-store|\.brain\/telemetry)\/cockpit\.html$/i.test(n)) return 'OBSERVATORY_UI';
  return 'LAZY_SKILL_OR_CLI';
}

function readFleetRoster(wsRoot) {
  const shardsDir = path.join(wsRoot, '.brain', 'telemetry', 'shards');
  if (!fs.existsSync(shardsDir)) return [];
  const wsRes = path.resolve(wsRoot).toLowerCase(), roster = [];
  for (const ent of fs.readdirSync(shardsDir, { withFileTypes: true })) {
    if (!ent.isFile() || !ent.name.endsWith('.js') || ent.name === 'manifest.js') continue;
    let sh;
    try { const raw = fs.readFileSync(path.join(shardsDir, ent.name), 'utf8'), eq = raw.indexOf('] = '); if (eq < 0) continue; sh = JSON.parse(raw.slice(eq + 4).replace(/;\s*$/, '')); } catch { continue; }
    if (!sh || isLabProject(sh) || isEphemeralWorkspace(sh.workspaceRoot, sh.projectSlug)) continue;
    const shWs = sh.workspaceRoot ? path.resolve(String(sh.workspaceRoot)).toLowerCase() : '';
    if ((shWs && shWs === wsRes) || String(sh.projectSlug || '').toLowerCase() === 'ai-native-framework') continue;
    const cProf = sh.workspaceRoot ? readJsonSafe(path.join(String(sh.workspaceRoot), '.brain', 'project-profile.json')) : null;
    const topology = String(cProf?.topology || sh.topology || 'B').toUpperCase();
    const productScope = String(cProf?.productScope || sh.productObservatory?.productVision?.axes?.productScope || 'internal').toLowerCase();
    const modules = Array.isArray(cProf?.modules) ? cProf.modules : (topology === 'A' ? ['core', 'mod-workflow', 'mod-software'] : ['core', 'mod-software']);
    const hasCockpit = cProf ? fs.existsSync(path.join(String(sh.workspaceRoot), '.brain', 'telemetry', 'cockpit.html')) : true;
    const ctxKB = sh.productObservatory?.releaseMetrics?.snapshots?.[0]?.metrics?.resources?.contextBudgetKB;
    roster.push({ slug: String(sh.projectSlug || ent.name.replace(/\.js$/, '')), name: String(sh.projectName || sh.projectSlug || ent.name.replace(/\.js$/, '')), topology, productDir: String(cProf?.productDir || ''), productScope, modules, hasCockpit, contextBudgetKB: Number.isFinite(Number(ctxKB)) ? Number(ctxKB) : null });
  }
  return roster;
}

function doesFilePropagateToChild(relNorm, child) {
  const mods = Array.isArray(child.modules) ? child.modules : [];
  if (/^resources\/hooks-store\/(?:hooks\.json|scripts\/[^/]+\.mjs)$/i.test(relNorm) || /^resources\/agents-store\//i.test(relNorm)) return true;
  if (/^resources\/telemetry-store\/cockpit\.html$/i.test(relNorm)) return Boolean(child.hasCockpit);
  const rm = relNorm.match(/^resources\/rules-store\/([^/]+)$/i);
  if (rm) {
    if (rm[1] === 'core-kernel.md') return true;
    if (rm[1] === 'workflow-arch.md') return mods.includes('mod-workflow');
    if (rm[1] === 'software-arch.md' || rm[1] === 'ui-semantic-hooks.md') return mods.includes('mod-software') || child.topology === 'B';
    return rm[1] === 'in-app-ai-node.md' && mods.includes('mod-ai-node');
  }
  const sm = relNorm.match(/^resources\/skills-store\/([^/]+)\//i);
  if (!sm || ['evolve', 'upgrade-sandbox', 'new-project', 'ai-framework-provisioner'].includes(sm[1])) return false;
  if (sm[1] === 'gtm') return child.productScope === 'commercial';
  return sm[1] === 'deploy' ? (mods.includes('mod-software') || child.topology === 'B' || Boolean(child.productDir) || child.productScope === 'commercial') : true;
}

/** Collect deterministic framework & fleet baseline metrics for /evolve impact previews. */
export function collectEvolveImpactBaseline(wsRoot) {
  const prof = readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {}, budgets = prof?.metrics?.budgets && typeof prof.metrics.budgets === 'object' ? prof.metrics.budgets : {};
  const rmStore = readJsonSafe(path.join(wsRoot, '.brain', 'release-metrics.json')), latest = Array.isArray(rmStore?.snapshots) ? (rmStore.snapshots.find((s) => s && !s.rolledBack) || null) : null;
  const ckR = path.join(wsRoot, 'resources', 'rules-store', 'core-kernel.md'), ckA = path.join(wsRoot, '.agents', 'rules', 'core-kernel.md');
  const ckPath = fs.existsSync(ckR) ? ckR : (fs.existsSync(ckA) ? ckA : ''), ckRaw = ckPath ? fs.readFileSync(ckPath, 'utf8').replace(/\r\n/g, '\n') : '', coreKernelBytes = ckPath ? Buffer.byteLength(ckRaw, 'utf8') : 0;
  const coreKernelMaxLineBytes = ckPath ? Math.max(0, ...ckRaw.split('\n').map((l) => Buffer.byteLength(l, 'utf8'))) : 0;
  const isSelfFw = prof.frameworkRoot === '.' || fs.existsSync(path.join(wsRoot, 'resources', 'hooks-store', 'scripts', 'ai-native-cli.mjs'));
  const snapCtx = latest?.metrics?.resources?.contextBudgetKB, contextBudgetKB = Number.isFinite(Number(snapCtx)) ? Number(snapCtx) : measureContextBudgetKB(wsRoot, isSelfFw);
  const roster = readFleetRoster(wsRoot), byTopology = { A: 0, B: 0 }, byScope = { commercial: 0, internal: 0 }, ctxNums = [];
  for (const c of roster) {
    if (c.topology === 'A') byTopology.A++; else byTopology.B++;
    if (c.productScope === 'commercial') byScope.commercial++; else byScope.internal++;
    if (c.contextBudgetKB != null) ctxNums.push(c.contextBudgetKB);
  }
  return {
    baselineVersion: latest?.version || null, coreKernelBytes, coreKernelLimitBytes: 4608, coreKernelSoftCapBytes: 3840, coreKernelHeadroomBytes: Math.max(0, 4608 - coreKernelBytes),
    coreKernelMaxLineBytes, coreKernelMaxLineLimitBytes: 420,
    contextBudgetKB, contextLimitKB: Number(budgets.contextBudgetKB || 25),
    hooks: { gateMs: latest?.metrics?.speed?.hookGateMs ?? null, preMs: latest?.metrics?.speed?.hookPreMs ?? null, stopMs: latest?.metrics?.speed?.hookStopMs ?? null, budgetMs: Number(budgets.hookMedianMs || 50) },
    maxFileLines: latest?.metrics?.quality?.maxFileLines ?? null, maxFilePath: latest?.metrics?.quality?.maxFilePath || '', nearLimitFiles: latest?.metrics?.quality?.nearLimitFiles ?? 0,
    fleet: { totalChildProjects: roster.length, byTopology, byScope, medianContextKB: median(ctxNums) }
  };
}

/** Estimate exact mechanical surface, line headroom, and Fleet blast radius for a planned file list. */
export function computeEvolveImpact(wsRoot, filesArg = '') {
  const uniquePaths = [...new Set((Array.isArray(filesArg) ? filesArg : String(filesArg || '').split(/[\r\n,]+/)).map(normRel).filter(Boolean))];
  const baseline = collectEvolveImpactBaseline(wsRoot), roster = readFleetRoster(wsRoot);
  const surfaces = { ROOT_ONLY: 0, HOT_PATH_HOOK: 0, ALWAYS_ON_CONTEXT: 0, LAZY_SKILL_OR_CLI: 0, OBSERVATORY_UI: 0 };
  const files = uniquePaths.map((rel) => {
    const abs = path.join(wsRoot, rel), surface = classifyImpactSurface(rel);
    surfaces[surface] = (surfaces[surface] || 0) + 1;
    let exists = false, currentBytes = 0, currentLines = 0;
    try { const st = fs.statSync(abs); if (st.isFile()) { exists = true; currentBytes = st.size; currentLines = fs.readFileSync(abs, 'utf8').split(/\r?\n/).length; } } catch {}
    const isCode = CODE_EXT_RE.test(rel), nearCapWarning = Boolean(isCode && exists && currentLines >= 680);
    return { path: rel, surface, exists, currentLines, currentBytes, headroomTo700: isCode && exists ? 700 - currentLines : null, headroomTo800: isCode && exists ? 800 - currentLines : null, nearCapWarning, frontmatterAffectsContext: /^(?:resources\/skills-store|\.agents\/skills)\/[^/]+\/SKILL\.md$/i.test(rel) && surface !== 'ROOT_ONLY' };
  });
  const affectedProjects = roster.filter((c) => files.some((f) => doesFilePropagateToChild(f.path, c))).map((c) => c.slug);
  const affectedCount = affectedProjects.length, totalChildProjects = roster.length;
  const scopeLabel = affectedCount === 0 ? 'ROOT_ONLY' : (totalChildProjects > 0 && affectedCount === totalChildProjects ? 'ALL_FLEET' : 'PARTIAL_FLEET');
  const riskFlags = [];
  if (surfaces.HOT_PATH_HOOK > 0) riskFlags.push('TOUCHES_HOT_PATH_HOOK');
  if (files.some((f) => /(?:^|\/)core-kernel\.md$/i.test(f.path))) {
    riskFlags.push('TOUCHES_CORE_KERNEL');
    if (baseline.coreKernelBytes >= 3840) riskFlags.push('CORE_KERNEL_SOFT_CAP');
    if (baseline.coreKernelMaxLineBytes > 420) riskFlags.push('CORE_KERNEL_LINE_DENSE');
  }
  if (surfaces.ALWAYS_ON_CONTEXT > 0) riskFlags.push('TOUCHES_ALWAYS_ON_CONTEXT');
  for (const f of files) if (f.nearCapWarning) riskFlags.push(`NEAR_700_LINE_CAP:${f.path}`);
  if (totalChildProjects > 0 && affectedCount === totalChildProjects) riskFlags.push('FULL_FLEET_PROPAGATION');
  return { ok: true, files, surfaces, fleetBlastRadius: { scopeLabel, affectedCount, totalChildProjects, affectedProjects, unaffectedCount: Math.max(0, totalChildProjects - affectedCount) }, riskFlags, baseline };
}

/** Extract <= 5 redacted failure slices (<= 240 chars) from locks.json & transcript tail for /evolve. */
export function extractFailureSlices(wsRoot, opts = {}) {
  const byKind = new Map(), seen = new Set();
  const push = (kind, raw) => {
    const detail = redactSecrets(String(raw || '').replace(/\s+/g, ' ').trim()).slice(0, 240);
    if (!detail || seen.has(`${kind}\0${detail}`)) return;
    seen.add(`${kind}\0${detail}`);
    if (!byKind.has(kind)) byKind.set(kind, []);
    if (byKind.get(kind).length < 3) byKind.get(kind).push({ kind, detail });
  };
  const locks = readJsonSafe(path.join(wsRoot, '.brain', 'telemetry', 'locks.json')) || {};
  const ovEv = Array.isArray(locks.tier1OverflowEvents) ? locks.tier1OverflowEvents : [];
  const ovCnt = Number(locks.tier1OverflowCount || ovEv.length || 0);
  if (ovCnt > 0 || ovEv.length > 0) {
    const ft = Object.entries(locks.fastTrackSessions || {}).slice(-2).map(([id, s]) => `${id.slice(0, 6)}:[${(s?.files || []).slice(0, 4).join(',')}]`).join('; ');
    push('TIER1_OVERFLOW', `tier1Overflow=${ovCnt}${ft ? ` (${ft})` : ''}`);
  }
  const tp = typeof opts.transcriptPath === 'string' ? opts.transcriptPath : '';
  if (tp && fs.existsSync(tp)) {
    try {
      const sz = fs.statSync(tp).size, len = Math.min(sz, 262144), st = sz - len, fd = fs.openSync(tp, 'r'), buf = Buffer.alloc(len);
      try { fs.readSync(fd, buf, 0, len, st); } finally { fs.closeSync(fd); }
      let raw = buf.toString('utf8'); if (st > 0) { const nl = raw.indexOf('\n'); raw = nl >= 0 ? raw.slice(nl + 1) : ''; }
      for (const m of raw.matchAll(/Chặn bởi [^"\\\r\n]{1,60}Gate[^"\\\r\n]{0,160}/g)) push('GATE_DENY', m[0]);
      const seq = [];
      for (const ln of raw.split(/\r?\n/)) {
        if (!ln.trim()) continue;
        let o; try { o = JSON.parse(ln); } catch { continue; }
        if (o.status === 'ERROR' || o.type === 'ERROR_MESSAGE' || Boolean(o.error) || (typeof o.exit_code === 'number' && o.exit_code !== 0)) {
          const msg = o.error || o.message || o.content || `exit=${o.exit_code ?? 'ERR'}`;
          push('TOOL_ERROR', `${o.tool || o.name || o.type || 'tool'}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
        }
        if (o.type === 'PLANNER_RESPONSE' && Array.isArray(o.tool_calls)) {
          for (const tc of o.tool_calls) {
            let a = tc?.args ?? tc?.arguments ?? {}; if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = {}; } }
            const tgt = ['TargetFile', 'AbsolutePath', 'Path', 'FilePath', 'File', 'CommandLine', 'Query', 'query'].map((k) => a?.[k]).find(Boolean) || '';
            seq.push(`${String(tc?.name || '')}:${String(tgt).slice(0, 100)}`);
          }
        }
      }
      let runLen = 1, lastPp = -1;
      for (let i = 1; i < seq.length; i++) {
        runLen = seq[i] === seq[i - 1] ? runLen + 1 : 1;
        if (runLen === 3) push('TOOL_REPEAT', seq[i]);
        if (i >= 3 && i - 3 >= lastPp && seq[i] !== seq[i - 1] && seq[i - 3] === seq[i - 1] && seq[i - 2] === seq[i]) { push('PING_PONG', `${seq[i - 1]} <-> ${seq[i]}`); lastPp = i; }
      }
    } catch {}
  }
  const out = [];
  for (let pass = 0; pass < 3 && out.length < 5; pass++) for (const arr of byKind.values()) if (arr[pass] && out.length < 5) out.push(arr[pass]);
  return out;
}
