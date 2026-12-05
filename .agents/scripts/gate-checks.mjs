// AI-Native Lean Core - Lazy Gate & Quality Checks Engine (< 55ms, 0 deps)
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normSlash, readJsonSafe, writeAtomic, globToRegex, splitMdRow, verifySubFeatureContracts, checkMermaidNodeParity, collectFleetSignals, parseProductVision, parseJobStories, parseSubFeatureContracts, MANAGED_RULE_NAMES, FW_SSOT, isSelfFwRoot } from './core-utils.mjs';
let _auditIntent = null; try { _auditIntent = await import('./audit-intent.mjs'); } catch {}

const RX_PREV = /(?:^|[=([,:;!&|?{}\n+\-*%^~]|\b(?:return|case|throw|typeof|void|delete|in|of|else|await|yield))$/;
const COND_KW_RE = /\b(?:if|while|for|with)$/;
const stripComments = (src, isPy = false) => {
  const s = String(src || ''), n = s.length;
  let out = '', q = '', cls = false, prev = '', condStack = [], afterCond = false;
  for (let i = 0; i < n; i++) {
    const c = s[i], nx = s[i + 1];
    if (q) {
      out += c;
      if (q.length === 3) {
        if (c === '\\' && i + 1 < n) { out += s[++i]; continue; }
        if (s.startsWith(q, i)) { out += q.slice(1); i += 2; q = ''; prev = c; }
        continue;
      }
      if (q === '/' && c === '\n') { q = ''; cls = false; prev = '\n'; afterCond = false; continue; }
      if (c === '\\' && i + 1 < n) { out += s[++i]; continue; }
      if (q === '/' && c === '[') cls = true; else if (q === '/' && c === ']') cls = false;
      else if (c === q && (q !== '/' || !cls)) { q = ''; prev = c; afterCond = false; }
      continue;
    }
    if (!isPy && c === '/' && nx === '*') { const e = s.indexOf('*/', i + 2); const end = e < 0 ? n : e + 2; for (let k = i; k < end; k++) if (s[k] === '\n') out += '\n'; out += ' '; i = end - 1; afterCond = false; continue; }
    if ((!isPy && c === '/' && nx === '/') || (isPy && c === '#')) { while (i < n && s[i] !== '\n') i++; out += '\n'; prev = '\n'; afterCond = false; continue; }
    if (isPy && (c === "'" || c === '"') && nx === c && s[i + 2] === c) { q = c.repeat(3); out += q; i += 2; afterCond = false; continue; }
    if (c === "'" || c === '"' || c === '`' || (!isPy && c === '/' && nx !== '/' && nx !== '*' && (afterCond || RX_PREV.test(prev)))) { q = c; cls = false; out += c; afterCond = false; continue; }
    if (!isPy && c === '(') condStack.push(COND_KW_RE.test(prev));
    else if (!isPy && c === ')') { afterCond = Boolean(condStack.pop()); out += c; prev = (prev + c).slice(-12); continue; }
    out += c;
    if (c !== ' ' && c !== '\t' && c !== '\r') { afterCond = false; prev = c === '\n' ? '\n' : (prev + c).slice(-12); }
  }
  return out;
};

export function autoRollover(wsRoot) {
  const stats = { indexRolled: 0, inboxRolled: 0 };
  const roll = (file, testRow, archFile, hdr, isEvo = false) => {
    let st; try { st = fs.statSync(file); } catch { return 0; }
    if (st.size < 4096) return 0;
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    const after = isEvo ? lines.findIndex((l) => /^##\s*2\./.test(l)) : -1;
    if (isEvo && after < 0) return 0;
    const t0 = lines.findIndex((l, idx) => idx > after && testRow(l));
    if (t0 < 0) return 0;
    let t1 = t0;
    while (t1 < lines.length && lines[t1].startsWith('|')) t1++;
    const rows = lines.slice(t0, t1);
    if (rows.length <= 50) return 0;
    const keep = rows.slice(0, 45), overflow = rows.slice(45);
    const pre = fs.existsSync(archFile) ? fs.readFileSync(archFile, 'utf8') : hdr;
    writeAtomic(archFile, pre.trimEnd() + '\n' + overflow.join('\n') + '\n');
    writeAtomic(file, [...lines.slice(0, t0), ...keep, ...lines.slice(t1)].join('\n'));
    return overflow.length;
  };
  stats.indexRolled = roll(path.join(wsRoot, '.brain', 'plans', 'INDEX.md'), (l) => /^\|\s*`\d{2}\/\d{2}\/\d{4}/.test(l), path.join(wsRoot, '.brain', 'archive', 'plans-index-history.md'), '# Archived Plans Index History\n\n');
  stats.inboxRolled = roll(path.join(wsRoot, '.brain', 'evolution-inbox.md'), (l) => /^\|/.test(l) && !/^\|[\s:\-|]+\|$/.test(l) && !/ProposalID/i.test(l), path.join(wsRoot, '.brain', 'archive', 'evolution-inbox-history.md'), '# Archived Evolution History\n\n', true);
  return stats;
}

export function compileInvariants(profile = {}) {
  const inv = profile?.invariants || {}, maxLines = inv.maxLines === 0 ? 0 : Number(inv.maxLines || 800), pathAliases = {};
  for (const [k, v] of Object.entries(inv.pathAliases || {})) pathAliases[String(k)] = normSlash(v);
  const pathAliasEntries = Object.entries(pathAliases).sort((a, b) => b[0].length - a[0].length);
  const boundaries = [], compileWarnings = [];
  for (const b of (Array.isArray(inv.boundaries) ? inv.boundaries : [])) {
    const f = b?.fromGlob || b?.from, fr = b?.forbidImportFromGlobs || b?.forbid || [];
    if (f && Array.isArray(fr)) {
      try { boundaries.push({ fromRe: globToRegex(f), forbidRes: fr.map(globToRegex), reason: String(b.reason || 'Architecture boundary violation') }); }
      catch (e) { compileWarnings.push(`INVALID_BOUNDARY_GLOB:${f}:${e.message}`); }
    }
  }
  const forbidPatterns = [];
  for (const fp of (Array.isArray(inv.forbidPatterns) ? inv.forbidPatterns : [])) {
    if (!fp?.pattern) continue;
    try { forbidPatterns.push({ id: String(fp.id || 'FORBID_PATTERN'), globRe: globToRegex(fp.glob || '**/*'), re: new RegExp(fp.pattern, String(fp.flags || '').replace(/[gy]/g, '')), reason: String(fp.reason || 'Forbidden pattern') }); }
    catch (e) { compileWarnings.push(`INVALID_INVARIANT_REGEX:${fp.id || fp.pattern}:${e.message}`); }
  }
  return { maxLines, pathAliases, pathAliasEntries, boundaries, forbidPatterns, compileWarnings };
}

export function checkFileInvariants(relPath, content, lineCount, compiled) {
  const rel = normSlash(relPath), violations = [];
  if (!rel || /\.min\.|node_modules/i.test(rel)) return violations;
  if (compiled.maxLines > 0 && lineCount > compiled.maxLines && /\.(?:js|mjs|cjs|ts|tsx|jsx|py|go|rs|vue|svelte|css|scss)$/i.test(rel)) {
    violations.push({ rule: 'MAX_LINES', file: rel, detail: `${lineCount} > ${compiled.maxLines}` });
  }
  const activeBounds = compiled.boundaries.filter((b) => b.fromRe.test(rel));
  const activeForbid = compiled.forbidPatterns.filter((fp) => fp.globRe.test(rel));
  const isJs = /\.(?:js|mjs|cjs|ts|tsx|jsx|vue|svelte)$/i.test(rel);
  const cleanCode = ((activeBounds.length > 0 && isJs) || activeForbid.length > 0) ? stripComments(content, /\.py$/i.test(rel)) : '';
  if (activeBounds.length > 0) {
    if (isJs) {
      const specs = [];
      for (const m of cleanCode.matchAll(/(?:import|export)\s+(?:[^'"]*\s+from\s+)?['"]([^'"]+)['"]/g)) specs.push(m[1]);
      for (const m of cleanCode.matchAll(/\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) specs.push(m[1]);
      const aliases = compiled.pathAliasEntries || Object.entries(compiled.pathAliases).sort((a, b) => b[0].length - a[0].length);
      for (const sp of specs) {
        let resolved = normSlash(sp), aliased = false;
        for (const [ak, av] of aliases) { if (resolved.startsWith(ak)) { resolved = av.replace(/^\.\//, '') + resolved.slice(ak.length); aliased = true; break; } }
        if (!aliased && resolved.startsWith('.')) resolved = path.posix.normalize(path.posix.join(path.posix.dirname(rel), resolved));
        for (const b of activeBounds) { if (b.forbidRes.some((fr) => fr.test(resolved))) violations.push({ rule: 'BOUNDARY', file: rel, target: resolved, reason: b.reason }); }
      }
    } else if (/\.(?:py|go|rs|java|kt|cs|swift|dart|rb|php)$/i.test(rel)) {
      violations.push({ rule: 'BOUNDARY_LANG_UNSUPPORTED', file: rel, ext: path.extname(rel).toLowerCase() });
    }
  }
  for (const fp of activeForbid) {
    fp.re.lastIndex = 0;
    if (fp.re.test(cleanCode)) violations.push({ rule: fp.id, file: rel, reason: fp.reason });
  }
  return violations;
}

export function hasAgentsBootstrap(wsRoot) {
  try {
    const txt = fs.readFileSync(path.join(wsRoot, 'AGENTS.md'), 'utf8');
    return /core-kernel\.md/i.test(txt) && /ai-native-cli\.mjs/i.test(txt);
  } catch { return false; }
}

const LOCAL_PATH_RE = /(?:file:\/\/\/[A-Za-z]:[\\/]|(?<![A-Za-z0-9_])[A-Za-z]:[\\/]|(?:^|[\s(`"'])\/(?:Users|home)\/)[A-Za-z0-9._\-\/\\ ]{2,}/;
const SKIP_MOD_DIRS = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', '.git', '__pycache__', 'vendor', 'target', '__tests__', 'tests', 'test', 'utils', 'helpers', 'shared', 'types', 'assets', 'styles']);
const TEST_FILE_SKIP_RE = /(?:^|\/)(?:tests?|__tests__|evals|fixtures?|mocks?)(?:\/|$)|\.(?:test|spec)\./i;
const ENV_ALLOW_RE = /^(?:NODE_ENV|CI|HOME|USERPROFILE|PATH|PORT|HOST|TMP|TEMP|TMPDIR|PWD|TZ|DEBUG|SHELL|LANG|LC_ALL|TERM|COLORTERM|NO_COLOR|FORCE_COLOR|VITEST|JEST_WORKER_ID|MODE|DEV|PROD|SSR|BASE_URL|npm_.*|GITHUB_.*|VERCEL.*)$/;

export function verifyFeatureMap(wsRoot, p1BufferMap = new Map()) {
  let fmTxt = '';
  try { fmTxt = fs.readFileSync(path.join(wsRoot, '.brain', 'docs', 'feature-map.md'), 'utf8'); } catch { return []; }
  const errors = [], tidCache = new Map(), parentMetaMap = new Map(), tidRe = /(?:data-testid|testID)\s*=\s*(?:"([^"]+)"|'([^']+)'|`([^`]+)`|\{\s*(?:"([^"]+)"|'([^']+)'|`([^`]+)`)\s*\})|\bKey\(\s*['"]([^'"]+)['"]\s*\)/g;
  const tidsOf = (k, txt) => { if (!tidCache.has(k)) { const s = new Set(); for (const m of txt.matchAll(tidRe)) s.add(m[1] || m[2] || m[3] || m[4] || m[5] || m[6] || m[7]); tidCache.set(k, s); } return tidCache.get(k); };
  for (const raw of fmTxt.split(/^##\s*3\./m)[0].split(/\r?\n/)) {
    const ln = raw.trim();
    if (!ln.startsWith('|') || /^\|[\s:\-|]+\|$/.test(ln)) continue;
    const cols = splitMdRow(ln).map((c) => c.replace(/^`|`$/g, ''));
    if (cols.length < 6 || /^ID$/i.test(cols[0])) continue;
    const [id, , route, entryFile, testIdsRaw, statusRaw] = cols, pKey = id.toUpperCase();
    if (cols.length !== 6 || !/^(?:ACTIVE|LIVE|DONE|DESIGNED|PLANNED)$/i.test(statusRaw)) { errors.push(`FEATURE_INVALID_ROW:${id}:${statusRaw || cols.length}`); continue; }
    if (!/^(?:ACTIVE|LIVE|DONE)$/i.test(statusRaw)) { parentMetaMap.set(pKey, { entryNorm: '', fileTxt: '', dirPrefix: '.' }); continue; }
    if (!route || /^TBD$/i.test(route)) errors.push(`FEATURE_TBD_ROUTE:${id}`);
    if (!entryFile || /^TBD$/i.test(entryFile)) { errors.push(`FEATURE_TBD_ENTRY:${id}`); parentMetaMap.set(pKey, { entryNorm: '', fileTxt: '', dirPrefix: '.' }); continue; }
    const entryNorm = normSlash(entryFile).replace(/^\/+/, '');
    let fileTxt = p1BufferMap.get(entryNorm);
    if (fileTxt === undefined) {
      const abs = path.join(wsRoot, entryNorm);
      try { fileTxt = fs.readFileSync(abs, 'utf8'); p1BufferMap.set(entryNorm, fileTxt); } catch {}
    }
    if (fileTxt === undefined) { errors.push(`FEATURE_MISSING_FILE:${id}:${entryNorm}`); parentMetaMap.set(pKey, { entryNorm, fileTxt: '', dirPrefix: '.' }); continue; }
    const tidSet = tidsOf(entryNorm, fileTxt), dirPrefix = path.posix.dirname(entryNorm);
    parentMetaMap.set(pKey, { entryNorm, fileTxt, dirPrefix });
    if (/^(?:N\/A|CLI|NONE|-)$/i.test(testIdsRaw)) continue;
    if (!testIdsRaw || /\bTBD\b/i.test(testIdsRaw)) { errors.push(`FEATURE_TBD_TESTID:${id}`); continue; }
    for (const tid of testIdsRaw.split(',').map((s) => s.trim().replace(/^`|`$/g, '')).filter(Boolean)) {
      let found = tidSet.has(tid);
      if (!found && dirPrefix !== '.') {
        for (const [k, buf] of p1BufferMap) { if (k.startsWith(dirPrefix + '/') && tidsOf(k, buf).has(tid)) { found = true; break; } }
      }
      if (!found) errors.push(`FEATURE_MISSING_TESTID:${id}:${tid}:${entryNorm}`);
    }
  }
  errors.push(...verifySubFeatureContracts(wsRoot, fmTxt, parentMetaMap, p1BufferMap, tidsOf));
  return errors;
}

export function verifyPlanFile(planPath) {
  let planTxt = '';
  try { if (!planPath) throw 0; planTxt = fs.readFileSync(planPath, 'utf8'); } catch { return { errors: ['PLAN_NOT_FOUND'], lineCount: 0 }; }
  const lines = planTxt.split(/\r?\n/), errors = [];
  if (lines.length > 120) errors.push(`PLAN_TOO_LONG:${lines.length}>120`);
  let inFence = false, fenceLang = '', hasDoneCheck = false, hasReplan = false, hasCmd = false;
  const shellLangRe = /^(?:bash|sh|shell|powershell|ps1|zsh|cmd|bat)$/i;
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i], t = ln.trim();
    if (t.startsWith('```')) {
      if (!inFence && t.slice(3).includes('```')) {
        if (/^```(?:bash|sh|shell|powershell|ps1|zsh|cmd|bat)?\s*(?:node|npm|pnpm|npx|pytest|go\s+test|cargo\s+test)\b/i.test(t)) hasCmd = true;
        continue;
      }
      inFence = !inFence;
      fenceLang = inFence ? t.slice(3).trim().split(/\s+/)[0].toLowerCase() : '';
      continue;
    }
    if (!inFence) {
      if (/(?<![\p{L}\p{N}])(?:Done\s*Check|Verification|Kiểm\s*chứng)(?![\p{L}\p{N}])/iu.test(ln)) hasDoneCheck = true;
      if (/\bRe-?plan\s+if\b/i.test(ln)) hasReplan = true;
      if (/\{\{[^}]+\}\}|\bTBD\b/.test(ln.replace(/`[^`]*`/g, ''))) errors.push(`PLAN_PLACEHOLDER:L${i + 1}`);
      if (/\bcontains_command\b/i.test(ln) || /`(?:node|npm|pnpm|npx|pytest|go test|cargo test)\s+[^`]+`/.test(ln)) hasCmd = true;
    } else if (shellLangRe.test(fenceLang) && t && !t.startsWith('#')) hasCmd = true;
  }
  if (!hasDoneCheck) errors.push('PLAN_MISSING_DONE_CHECK');
  if (!hasReplan) errors.push('PLAN_MISSING_REPLAN_IF');
  if (!hasCmd) errors.push('PLAN_MISSING_COMMAND');
  return { errors, lineCount: lines.length };
}

export function verifyImageMagicBytes(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return { ok: false, format: '' };
    const fd = fs.openSync(filePath, 'r'), buf = Buffer.alloc(12);
    let n = 0;
    try { n = fs.readSync(fd, buf, 0, 12, 0); } finally { fs.closeSync(fd); }
    if (n >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47 && buf[4] === 0x0D && buf[5] === 0x0A && buf[6] === 0x1A && buf[7] === 0x0A) return { ok: true, format: 'png' };
    if (n >= 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return { ok: true, format: 'jpeg' };
    if (n >= 4 && buf.subarray(0, 4).toString('ascii') === 'GIF8') return { ok: true, format: 'gif' };
    if (n >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return { ok: true, format: 'webp' };
  } catch {}
  return { ok: false, format: '' };
}

export function runGateSync(wsRoot, full = false, planPath = '', opts = {}) {
  const t0 = Date.now(), rollover = (opts.skipRollover || opts.readonly) ? { indexRolled: 0, inboxRolled: 0 } : autoRollover(wsRoot), prof = readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {}, compiled = compileInvariants(prof);
  const p1BufferMap = new Map(), godFiles = [], invariantViolations = [], warnings = [...compiled.compileWarnings], warnSet = new Set(warnings);
  const codeExts = /\.(?:js|mjs|cjs|ts|tsx|jsx|py|go|rs|dart|kt|kts|swift|java|cs|php|rb|vue|svelte|css|scss)$/i, scanExts = /\.(?:js|mjs|cjs|ts|tsx|jsx|py|go|rs|dart|kt|kts|swift|java|cs|php|rb|vue|svelte|css|scss|html|md)$/i;
  const visitedDirs = new Set(), visitedFiles = new Set();
  const inspectFile = (abs, relRaw) => {
    const rel = normSlash(relRaw), fileKey = path.resolve(abs).toLowerCase();
    if (visitedFiles.has(fileKey) || !scanExts.test(abs) || /\.min\.|node_modules|\/dist\/|\/build\/|\/\.git\//i.test(rel)) return;
    visitedFiles.add(fileKey);
    const hasForbid = compiled.forbidPatterns.some((fp) => fp.globRe.test(rel));
    if (rel === 'resources/rules-store/core-kernel.md') {
      const isLabK = /(?:^|[-/\\])lab\b/i.test(`${prof?.frameworkVersion || ''} ${wsRoot}`), maxK = isLabK ? 30720 : 4608, rawK = fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n'), sz = Buffer.byteLength(rawK, 'utf8');
      if (sz > maxK) invariantViolations.push({ rule: 'CORE_KERNEL_SIZE', file: rel, reason: `${sz} > ${maxK} bytes` });
      if (!isLabK && sz >= 3840 && sz <= maxK) warnings.push(`CORE_KERNEL_SOFT_CAP:${rel}:${sz}/4608`);
      const lens = isLabK ? [] : rawK.split('\n').map((l) => Buffer.byteLength(l, 'utf8')), maxB = lens.length ? Math.max(...lens) : 0;
      if (maxB > 420) invariantViolations.push({ rule: 'CORE_KERNEL_LINE_DENSE', file: rel, reason: `L${lens.indexOf(maxB) + 1}: ${maxB} > 420 bytes` });
      if (!hasForbid) return;
    }
    if (/^resources\/skills-store\/[^/]+\/SKILL\.md$/i.test(rel)) {
      const fd = fs.openSync(abs, 'r'), buf = Buffer.alloc(512);
      let n = 0;
      try { n = fs.readSync(fd, buf, 0, 512, 0); } finally { fs.closeSync(fd); }
      const fm = buf.toString('utf8', 0, n).match(/^---\r?\n([\s\S]*?)\r?\n---/);
      const dm = fm ? fm[1].match(/^description:\s*(.+)$/m) : null;
      if (dm && dm[1].trim().length > 90) warnings.push(`YAML_DESC_LONG:${rel}:${dm[1].trim().length}`);
      if (!hasForbid) return;
    }
    const isUiHtml = full && /\.html$/i.test(abs);
    if (!codeExts.test(abs) && !hasForbid && !isUiHtml) return;
    let raw = '';
    try { raw = fs.readFileSync(abs, 'utf8'); } catch { return; }
    p1BufferMap.set(rel, raw);
    const lines = raw.split(/\r?\n/);
    for (const v of checkFileInvariants(rel, raw, lines.length, compiled)) {
      if (v.rule === 'MAX_LINES') godFiles.push({ file: v.file, lines: lines.length });
      else if (v.rule === 'BOUNDARY_LANG_UNSUPPORTED') { const w = `BOUNDARY_LANG_UNSUPPORTED:${v.ext}`; if (!warnSet.has(w)) { warnSet.add(w); warnings.push(w); } }
      else invariantViolations.push(v);
    }
    if (full && /\.(?:tsx|jsx|vue|svelte|html)$/i.test(rel) && !/isComposing|compositionstart/i.test(raw) &&
        (/<textarea\b/i.test(raw) || [...raw.matchAll(/<input\b([^>]*)>/gi)].some((m) => !/\btype\s*=\s*['"]?(?:checkbox|radio|hidden|file|submit|button|range|date|color)\b/i.test(m[1])))) warnings.push(`IME_COMPOSING_WARN:${rel}`);
  };
  for (const p1 of (Array.isArray(prof.partition1Paths) ? prof.partition1Paths : [])) {
    const abs = path.join(wsRoot, p1);
    let st; try { st = fs.statSync(abs); } catch { continue; }
    if (st.isFile()) { inspectFile(abs, p1); continue; }
    const walk = (dir) => {
      const dk = path.resolve(dir).toLowerCase();
      if (visitedDirs.has(dk)) return;
      visitedDirs.add(dk);
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (FW_SSOT.SKIP_DIRS.has(ent.name) || ent.isSymbolicLink()) continue;
        const fp = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(fp); else if (ent.isFile()) inspectFile(fp, path.relative(wsRoot, fp));
      }
    };
    walk(abs);
  }
  const brokenArchPaths = [], seenArch = new Set(), coveredNodePaths = new Set();
  const archPath = path.join(wsRoot, '.brain', 'docs', 'system-architecture.md');
  const p1List = (Array.isArray(prof.partition1Paths) ? prof.partition1Paths : []).map((x) => normSlash(x).replace(/^\/+|\/+$/g, '')).filter(Boolean);
  const p2Low = (Array.isArray(prof.partition2Paths) ? prof.partition2Paths : ['sandbox-data']).map((x) => normSlash(x).replace(/^\/+|\/+$/g, '').toLowerCase()).filter(Boolean);
  const validPrefixes = new Set(['resources', 'src', 'app', 'lib', 'packages', 'server', 'extension', 'tests', 'evals', '.agents', '.brain']);
  for (const p1 of p1List) { validPrefixes.add(p1); validPrefixes.add(p1.split('/')[0]); }
  if (prof.productDir) validPrefixes.add(normSlash(prof.productDir).replace(/^\/+|\/+$/g, ''));
  try {
    const txt = fs.readFileSync(archPath, 'utf8').replace(/```[\s\S]*?```/g, '');
    let inNodeTable = false, pathColIdx = 2, partColIdx = 1;
    const archLines = txt.split(/\r?\n/);
    for (let i = 0; i < archLines.length; i++) {
      const t = archLines[i].trim();
      if (!t.startsWith('|')) { inNodeTable = false; continue; }
      if (/^\|[\s:\-|]+\|$/.test(t)) continue;
      const cols = splitMdRow(t);
      if (cols.length < 3) { inNodeTable = false; continue; }
      const c0 = cols[0].replace(/[*`]/g, '').trim();
      const isHdr = /Node\s*ID/i.test(c0) || (i + 1 < archLines.length && /^\|[\s:\-|]+\|$/.test(archLines[i + 1].trim()));
      if (isHdr) {
        inNodeTable = /Node\s*ID/i.test(c0);
        if (inNodeTable) {
          const pIdx = cols.findIndex((c) => /Đường\s*dẫn|Path|File/i.test(c));
          const ptIdx = cols.findIndex((c) => /Phân\s*vùng|Partition|Tầng/i.test(c));
          pathColIdx = pIdx >= 0 ? pIdx : 2;
          partColIdx = ptIdx >= 0 ? ptIdx : 1;
        }
        continue;
      }
      if (!inNodeTable || /Phân\s*vùng\s*2|Tầng\s*2/i.test(cols[partColIdx] || '')) continue;
      for (const m of (cols[pathColIdx] || '').matchAll(/`([^`]+)`/g)) {
        const rel = normSlash(m[1]).trim().replace(/^\.\//, '').replace(/\/+$/, '');
        if (!rel || /[*<>{}]/.test(rel) || FW_SSOT.OPTIONAL_DOCS.has(path.basename(rel))) continue;
        const relLow = rel.toLowerCase();
        if (p2Low.some((p2) => relLow === p2 || relLow.startsWith(p2 + '/'))) continue;
        if (![...validPrefixes].some((px) => rel === px || rel.startsWith(px + '/'))) continue;
        coveredNodePaths.add(rel);
        if (seenArch.has(rel)) continue;
        seenArch.add(rel);
        const absArch = path.join(wsRoot, rel);
        if (!visitedFiles.has(path.resolve(absArch).toLowerCase()) && !fs.existsSync(absArch)) brokenArchPaths.push(rel);
      }
    }
  } catch {}
  const iaFiles = ['AGENTS.md'];
  try { for (const e of fs.readdirSync(path.join(wsRoot, '.brain', 'docs'), { withFileTypes: true })) if (e.isFile() && /\.md$/i.test(e.name)) iaFiles.push(`.brain/docs/${e.name}`); } catch {}
  for (const relDoc of iaFiles) {
    try {
      const rawDoc = fs.readFileSync(path.join(wsRoot, relDoc), 'utf8'), sz = relDoc === 'AGENTS.md' ? Buffer.byteLength(rawDoc, 'utf8') : 0;
      if (sz > 6144) warnings.push(`AGENTS_MD_LARGE:AGENTS.md:${sz}`);
      const m = rawDoc.replace(/```[\s\S]*?```/g, '').match(LOCAL_PATH_RE);
      if (m) warnings.push(`LOCAL_PATH_WARN:${relDoc}:${m[0].replace(/^[\s(`"']+/, '').trim().slice(0, 48)}`);
    } catch {}
  }
  try { for (const ent of fs.readdirSync(path.join(wsRoot, '.agents', 'rules'), { withFileTypes: true })) {
    if (!ent.isFile() || !/\.md$/i.test(ent.name) || MANAGED_RULE_NAMES.has(ent.name)) continue;
    const n = fs.readFileSync(path.join(wsRoot, '.agents', 'rules', ent.name), 'utf8').replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '').split(/\r?\n/).filter((l) => { const t = l.trim(); return t && !t.startsWith('#'); }).length;
    if (n > 5) warnings.push(`CUSTOM_RULE_LONG:.agents/rules/${ent.name}:${n}`);
  } } catch {}
  if (coveredNodePaths.size > 0) {
    for (const p1 of p1List) {
      const absP1 = path.join(wsRoot, p1);
      try { if (!fs.statSync(absP1).isDirectory()) continue; } catch { continue; }
      const subDirs = fs.readdirSync(absP1, { withFileTypes: true })
        .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !SKIP_MOD_DIRS.has(e.name.toLowerCase()))
        .map((e) => `${p1}/${e.name}`);
      if (coveredNodePaths.has(p1) && subDirs.length < 2) continue;
      for (const sd of subDirs) {
        const covered = [...coveredNodePaths].some((cp) => cp === sd || cp.startsWith(sd + '/') || (sd.startsWith(cp + '/') && cp !== p1));
        if (!covered) warnings.push(`DRIFT_UNCOVERED_MODULE:${sd}`);
      }
    }
  }
  const envExPath = path.join(wsRoot, '.env.example');
  if (fs.existsSync(envExPath)) {
    const exKeys = new Set();
    for (const ln of fs.readFileSync(envExPath, 'utf8').split(/\r?\n/)) {
      const m = ln.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
      if (m) exKeys.add(m[1]);
    }
    const missKeys = new Set();
    for (const [rel, raw] of p1BufferMap) {
      if (TEST_FILE_SKIP_RE.test(rel)) continue;
      const clean = stripComments(raw, /\.py$/i.test(rel));
      for (const m of clean.matchAll(/(?:\bprocess\.env\.|\bimport\.meta\.env\.)([A-Z][A-Z0-9_]{2,})\b|\b(?:os\.getenv|os\.environ\.get|os\.Getenv)\s*\(\s*['"]([A-Z][A-Z0-9_]{2,})['"]|\bos\.environ\s*\[\s*['"]([A-Z][A-Z0-9_]{2,})['"]\s*\]/g)) {
        const k = m[1] || m[2] || m[3];
        if (k && !ENV_ALLOW_RE.test(k) && !exKeys.has(k)) missKeys.add(k);
      }
    }
    for (const k of [...missKeys].slice(0, 15)) warnings.push(`DRIFT_ENV_MISSING:${k}`);
  }
  const featureMapErrors = verifyFeatureMap(wsRoot, p1BufferMap), planErrors = planPath ? verifyPlanFile(planPath).errors : [];
  const archParityErrors = checkMermaidNodeParity(wsRoot).map((f) => `${f.ruleId}:${f.severity}:${f.detail}`);
  const locksObj = readJsonSafe(path.join(wsRoot, '.brain', 'telemetry', 'locks.json')), nowMs = Date.now();
  const activeLocks = Object.values(locksObj?.activeBuildLocks || {}).filter((l) => Number(l?.expiresAtEpochMs || 0) > nowMs);
  const uniqueBroken = [...new Set(brokenArchPaths)];
  const ok = uniqueBroken.length === 0 && godFiles.length === 0 && invariantViolations.length === 0 && featureMapErrors.length === 0 && archParityErrors.length === 0 && planErrors.length === 0;
  return Object.defineProperty({ ok, status: ok ? 'PASS' : 'FAIL', elapsedMs: Date.now() - t0, rollover, brokenArchPaths: uniqueBroken, godFiles, invariantViolations, featureMapErrors, archParityErrors, planErrors, activeLocksCount: activeLocks.length, warnings }, '_p1BufferMap', { value: p1BufferMap, enumerable: false });
}

const BUILTIN_EXT_RE = /\.(?:md|json)$/i;
const emptyDriftResult = (available, extra = {}) => ({ ok: true, available, hasBaseline: false, fileCount: 0, currentHash: '', baselineHash: '', driftDetected: false, addedFiles: [], removedFiles: [], changedFiles: [], lastAuditAt: null, daysSinceAudit: null, auditOverdue: false, ...extra });
const driftAge = (iso, nowMs, overdue) => { const ms = iso ? Date.parse(String(iso)) : NaN, d = Number.isFinite(ms) ? Math.floor((nowMs - ms) / 86400000) : null; return { lastAuditAt: iso || null, daysSinceAudit: d, auditOverdue: d !== null && d > overdue }; };
const mkRadarState = (scan, at, prev = {}, m = '') => JSON.stringify({ schemaVersion: 1, builtinHash: scan.hash, builtinFiles: scan.files, lastPlatformAuditAt: at, ...(m ? { lastModelName: m } : {}), lastNotifiedConvId: prev.lastNotifiedConvId || '', lastNotifiedHash: scan.hash, lastCheckedConvId: prev.lastCheckedConvId || '' }, null, 2);

function scanBuiltinFiles(builtinDir, prevFiles = {}, maxDepth = 8) {
  if (!builtinDir || !fs.existsSync(builtinDir)) return { available: false, files: {}, hash: '' };
  try { if (!fs.statSync(builtinDir).isDirectory()) return { available: false, files: {}, hash: '' }; } catch { return { available: false, files: {}, hash: '' }; }
  const files = {}, visitedDirs = new Set();
  const walk = (dir, depth) => {
    let realDir;
    try { realDir = fs.realpathSync(dir); } catch { realDir = path.resolve(dir); }
    if (visitedDirs.has(realDir)) return;
    visitedDirs.add(realDir);
    let ents;
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of ents) {
      if (ent.isSymbolicLink()) continue;
      const fp = path.join(dir, ent.name);
      if (ent.isDirectory()) { if (depth < maxDepth) walk(fp, depth + 1); continue; }
      if (!ent.isFile() || !BUILTIN_EXT_RE.test(ent.name)) continue;
      let st;
      try { st = fs.lstatSync(fp); } catch { continue; }
      if (st.isSymbolicLink()) continue;
      const rel = normSlash(path.relative(builtinDir, fp)), prev = prevFiles?.[rel];
      // Hybrid stat fast-path: only read/hash file bytes when size or mtimeMs changed
      const sha256 = (prev && prev.size === st.size && prev.mtimeMs === st.mtimeMs && prev.sha256)
        ? prev.sha256
        : crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex').slice(0, 16);
      files[rel] = { size: st.size, mtimeMs: st.mtimeMs, sha256 };
    }
  };
  walk(builtinDir, 0);
  const keys = Object.keys(files).sort();
  const hash = crypto.createHash('sha256').update(keys.map((k) => `${k}:${files[k].sha256}`).join('\n')).digest('hex').slice(0, 12);
  return { available: true, files, hash };
}

/** Detect content/file drift in Antigravity builtin docs & skills relative to platform-radar-state.json & platformBaseline. */
export function detectPlatformDrift(wsRoot, opts = {}) {
  const builtinDir = opts.builtinDir || path.join(os.homedir(), '.gemini', 'antigravity', 'builtin');
  const statePath = path.join(wsRoot, '.brain', 'telemetry', 'platform-radar-state.json');
  const prev = readJsonSafe(statePath), prof = readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json'));
  const pb = prof?.platformBaseline, shared = (pb && typeof pb === 'object' && typeof pb.builtinHash === 'string' && pb.builtinHash.trim()) ? pb : null;
  const nowMs = Number(opts.nowMs ?? Date.now()), overdueDays = Number(opts.overdueDays ?? 30);
  const scan = scanBuiltinFiles(builtinDir, prev?.builtinFiles || {}, Number(opts.maxDepth ?? 8));
  if (!scan.available) return emptyDriftResult(false, { hasBaseline: Boolean(prev?.builtinHash), baselineHash: prev?.builtinHash || '', lastAuditAt: prev?.lastPlatformAuditAt || null });
  const fileCount = Object.keys(scan.files).length, hasBaseline = Boolean(prev?.builtinHash && prev?.builtinFiles && typeof prev.builtinFiles === 'object');
  const prevMs = prev?.lastPlatformAuditAt ? Date.parse(String(prev.lastPlatformAuditAt)) : NaN;
  const sharedMs = shared?.auditedAt ? Date.parse(String(shared.auditedAt)) : NaN;
  if (shared && (!Number.isFinite(prevMs) || !Number.isFinite(sharedMs) || sharedMs >= prevMs) && scan.hash === shared.builtinHash) {
    const auditAt = (Number.isFinite(sharedMs) ? shared.auditedAt : null) || prev?.lastPlatformAuditAt || new Date(nowMs).toISOString();
    if (opts.syncShared !== false && (!hasBaseline || prev.builtinHash !== scan.hash || prev.lastPlatformAuditAt !== auditAt)) {
      writeAtomic(statePath, mkRadarState(scan, auditAt, prev || {}, prev?.lastModelName || ''));
    }
    return emptyDriftResult(true, { hasBaseline: true, fileCount, currentHash: scan.hash, baselineHash: scan.hash, ...driftAge(auditAt, nowMs, overdueDays), syncedFromShared: true });
  }
  if (!hasBaseline) {
    if (shared) return emptyDriftResult(true, { hasBaseline: true, fileCount, currentHash: scan.hash, baselineHash: shared.builtinHash, driftDetected: true, ...driftAge(shared.auditedAt, nowMs, overdueDays) });
    if (opts.autoSeedIfMissing !== true) return emptyDriftResult(true, { fileCount, currentHash: scan.hash });
    const auditAt = new Date(nowMs).toISOString();
    writeAtomic(statePath, mkRadarState(scan, auditAt));
    return emptyDriftResult(true, { hasBaseline: true, seeded: true, fileCount, currentHash: scan.hash, baselineHash: scan.hash, lastAuditAt: auditAt, daysSinceAudit: 0 });
  }
  const curKeys = Object.keys(scan.files), prevKeys = Object.keys(prev.builtinFiles), prevSet = new Set(prevKeys), curSet = new Set(curKeys);
  const addedFiles = curKeys.filter((k) => !prevSet.has(k)).sort(), removedFiles = prevKeys.filter((k) => !curSet.has(k)).sort();
  const changedFiles = curKeys.filter((k) => prevSet.has(k) && scan.files[k].sha256 !== prev.builtinFiles[k]?.sha256).sort();
  const driftDetected = scan.hash !== prev.builtinHash || addedFiles.length > 0 || removedFiles.length > 0 || changedFiles.length > 0;
  return { ok: true, available: true, hasBaseline: true, fileCount, currentHash: scan.hash, baselineHash: prev.builtinHash, driftDetected, addedFiles, removedFiles, changedFiles, ...driftAge(prev.lastPlatformAuditAt, nowMs, overdueDays) };
}

/** Acknowledge current Antigravity builtin baseline into gitignored platform-radar-state.json & shared framework profile. */
export function ackPlatformAudit(wsRoot, opts = {}) {
  const builtinDir = opts.builtinDir || path.join(os.homedir(), '.gemini', 'antigravity', 'builtin'), statePath = path.join(wsRoot, '.brain', 'telemetry', 'platform-radar-state.json');
  const prev = readJsonSafe(statePath) || {}, nowMs = Number(opts.nowMs ?? Date.now()), scan = scanBuiltinFiles(builtinDir, prev.builtinFiles || {}, Number(opts.maxDepth ?? 8));
  if (!scan.available) return { ok: false, error: 'BUILTIN_DIR_NOT_FOUND', builtinDir: normSlash(builtinDir) };
  const rawModel = typeof opts.modelName === 'string' ? opts.modelName.trim() : '', prevModel = typeof prev.lastModelName === 'string' && !/^auto$/i.test(prev.lastModelName) ? prev.lastModelName : '';
  const model = rawModel && !/^auto$/i.test(rawModel) ? rawModel : prevModel, auditAt = new Date(nowMs).toISOString();
  writeAtomic(statePath, mkRadarState(scan, auditAt, prev, model));
  const profPath = path.join(wsRoot, '.brain', 'project-profile.json'), prof = readJsonSafe(profPath);
  const isSelfFw = Boolean(prof && (prof.frameworkRoot === '.' || fs.existsSync(path.join(wsRoot, 'resources', 'hooks-store', 'scripts', 'ai-native-cli.mjs'))));
  if (isSelfFw && opts.syncProfile !== false) writeAtomic(profPath, JSON.stringify({ ...prof, platformBaseline: { builtinHash: scan.hash, auditedAt: auditAt } }, null, 2));
  return { ok: true, statePath: normSlash(statePath), fileCount: Object.keys(scan.files).length, builtinHash: scan.hash, lastPlatformAuditAt: auditAt, ...(model ? { lastModelName: model } : {}), ...(isSelfFw && opts.syncProfile !== false ? { sharedBaselineUpdated: true } : {}) };
}

function unquoteVal(v) {
  let s = String(v ?? '').trim();
  if (s.startsWith('"') && s.endsWith('"')) { try { s = String(JSON.parse(s)); } catch { s = s.slice(1, -1); } }
  return normSlash(s.replace(/^"+|"+$/g, '').replace(/\\\\/g, '\\'));
}

function getToolSig(tc) {
  let a = tc?.args ?? tc?.arguments ?? {};
  if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = {}; } }
  let target = '';
  if (a && typeof a === 'object') {
    for (const k of ['TargetFile', 'AbsolutePath', 'Path', 'FilePath', 'File', 'CommandLine', 'Query', 'query']) {
      if (a[k]) { target = unquoteVal(a[k]).slice(0, 120); break; }
    }
  }
  return `${String(tc?.name || '')}:${target}`;
}

function scanTranscriptFacts(tp, size, wsNorm, normLow) {
  const fd = fs.openSync(tp, 'r'), hLen = Math.min(size, 8192), tStart = Math.max(0, size - 262144), tLen = size - tStart;
  const hBuf = Buffer.alloc(hLen);
  let tBuf = null;
  try {
    fs.readSync(fd, hBuf, 0, hLen, 0);
    const firstLine = hBuf.toString('utf8').split(/\r?\n/, 2)[0] || '';
    if (/\[swarm\]\s+new\s+board\s+message|\brecorded\s+on\s+the\s+board\s+as\s+#\d+/i.test(firstLine)) return false;
    if (tLen > hLen || tStart > 0) { tBuf = Buffer.alloc(tLen); fs.readSync(fd, tBuf, 0, tLen, tStart); }
  } finally { fs.closeSync(fd); }
  const hRaw = hBuf.toString('utf8');
  let tRaw = tBuf ? tBuf.toString('utf8') : hRaw;
  if (tStart > 0) { const nl = tRaw.indexOf('\n'); tRaw = nl >= 0 ? tRaw.slice(nl + 1) : ''; }
  if (!normLow(hRaw).includes(wsNorm) && !normLow(tRaw).includes(wsNorm)) return null;
  let gateBlocksCount = (tRaw.match(/Chặn bởi [^"\\]+Gate/g) || []).length, toolRepeatCount = 0, pingPongCount = 0, toolErrorCount = 0, lastModelName = '';
  const seq = [];
  for (const ln of tRaw.split(/\r?\n/)) {
    if (!ln.trim()) continue;
    let o; try { o = JSON.parse(ln); } catch { continue; }
    if (typeof o.model === 'string' && o.model.trim() && !/^auto$/i.test(o.model.trim())) lastModelName = o.model.trim();
    if (o.status === 'ERROR' || o.type === 'ERROR_MESSAGE' || Boolean(o.error) || (typeof o.exit_code === 'number' && o.exit_code !== 0)) toolErrorCount++;
    if (o.type === 'PLANNER_RESPONSE' && Array.isArray(o.tool_calls)) {
      for (const tc of o.tool_calls) seq.push(getToolSig(tc));
    }
  }
  let runLen = 1, lastPpEnd = -1;
  for (let i = 1; i < seq.length; i++) {
    runLen = seq[i] === seq[i - 1] ? runLen + 1 : 1;
    if (runLen === 3) toolRepeatCount++;
    if (i >= 3 && i - 3 >= lastPpEnd && seq[i] !== seq[i - 1] && seq[i - 3] === seq[i - 1] && seq[i - 2] === seq[i]) {
      pingPongCount++;
      lastPpEnd = i;
    }
  }
  return { gateBlocksCount, toolRepeatCount, pingPongCount, toolErrorCount, lastModelName };
}

export function extractRunEvalFacts(wsRoot, opts = {}) {
  const telemDir = path.join(wsRoot, '.brain', 'telemetry'), locksObj = readJsonSafe(path.join(telemDir, 'locks.json')) || {}, liveState = readJsonSafe(path.join(telemDir, 'live-state.json')) || {}, hist = readJsonSafe(path.join(telemDir, 'session-history.json')), radar = readJsonSafe(path.join(telemDir, 'platform-radar-state.json'));
  const recentTerminationReasons = liveState.lastTerminationReason ? [String(liveState.lastTerminationReason)] : [];
  let gateBlocksCount = 0, toolRepeatCount = 0, pingPongCount = 0, toolErrorCount = 0, hitPath = '', lastModelName = (typeof radar?.lastModelName === 'string' && !/^auto$/i.test(radar.lastModelName)) ? radar.lastModelName : '';
  const totalLoops = Number(liveState.microLoopCount || 0) + (Array.isArray(hist?.sessions) ? hist.sessions.length : 0);
  const wsRes = path.resolve(wsRoot).toLowerCase(), tmpRes = path.resolve(os.tmpdir()).toLowerCase();
  const normLow = (s) => String(s || '').replace(/[\\/]+/g, '/').toLowerCase();
  const isTmpWs = wsRes === tmpRes || wsRes.startsWith(tmpRes + path.sep), wsNorm = normLow(wsRes);
  if (!opts.skipTranscriptScan && (!isTmpWs || Array.isArray(opts.brainRoots))) try {
    const home = os.homedir();
    const rawRoots = Array.isArray(opts.brainRoots) ? opts.brainRoots : ['antigravity', 'antigravity-ide', 'antigravity-cli'].map((a) => path.join(home, '.gemini', a, 'brain'));
    const roots = rawRoots.map((r) => { try { return { r, mt: fs.statSync(r).mtimeMs }; } catch { return null; } }).filter(Boolean).sort((a, b) => b.mt - a.mt);
    const knownIds = [...new Set([
      ...Object.keys(locksObj.activeBuildLocks || {}), ...Object.values(locksObj.activeBuildLocks || {}).map((l) => l?.rootConvId),
      ...Object.keys(locksObj.approvedPlans || {}), ...Object.keys(locksObj.fastTrackSessions || {})
    ].filter((id) => id && id !== 'default'))];
    const knownCands = [];
    for (const id of knownIds) {
      for (const { r } of roots) {
        const tp = path.join(r, id, '.system_generated', 'logs', 'transcript.jsonl');
        try { const st = fs.statSync(tp); knownCands.push({ tp, mt: st.mtimeMs, size: st.size }); break; } catch {}
      }
    }
    knownCands.sort((a, b) => b.mt - a.mt);
    let hit = null;
    for (const c of knownCands) {
      const res = scanTranscriptFacts(c.tp, c.size, wsNorm, normLow);
      if (res && typeof res === 'object') { hit = res; hitPath = c.tp; break; }
    }
    if (!hit) {
      for (const { r } of roots) {
        const cands = [];
        for (const d of fs.readdirSync(r)) {
          const tp = path.join(r, d, '.system_generated', 'logs', 'transcript.jsonl');
          try { const st = fs.statSync(tp); cands.push({ tp, mt: st.mtimeMs, size: st.size }); } catch {}
        }
        cands.sort((a, b) => b.mt - a.mt);
        let nonSwarm = 0;
        for (const c of cands.slice(0, 25)) {
          const res = scanTranscriptFacts(c.tp, c.size, wsNorm, normLow);
          if (res && typeof res === 'object') { hit = res; hitPath = c.tp; break; }
          if (res !== false && ++nonSwarm >= 5) break;
        }
        if (hit) break;
      }
    }
    if (hit) { gateBlocksCount += hit.gateBlocksCount; toolRepeatCount = hit.toolRepeatCount; pingPongCount = hit.pingPongCount; toolErrorCount = hit.toolErrorCount; if (hit.lastModelName) lastModelName = hit.lastModelName; }
  } catch {}
  const platformDrift = (isTmpWs && !opts.builtinDir) ? emptyDriftResult(false) : detectPlatformDrift(wsRoot, opts);
  const fleetSignals = (!isTmpWs || opts.includeFleet) && fs.existsSync(path.join(wsRoot, '.brain', 'telemetry', 'shards')) ? collectFleetSignals(wsRoot) : null;
  return Object.defineProperty({
    ok: true, tier1OverflowCount: Number(locksObj.tier1OverflowCount || 0), totalLoops, gateBlocksCount,
    toolRepeatCount, pingPongCount, toolErrorCount, ...(lastModelName ? { lastModelName } : {}),
    recentTerminationReasons: [...new Set(recentTerminationReasons)], platformDrift, ...(fleetSignals ? { fleetSignals } : {})
  }, '_transcriptPath', { value: hitPath, enumerable: false });
}

export function auditProjectDocs(wsRoot, profIn = null) {
  const prof = profIn || readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {};
  const docsDir = path.join(wsRoot, '.brain', 'docs'), gaps = [], advisory = [];
  const archPath = path.join(docsDir, 'system-architecture.md'), mods = Array.isArray(prof.modules) ? prof.modules : [];
  if (!fs.existsSync(archPath)) {
    gaps.push({ doc: '.brain/docs/system-architecture.md', status: 'MISSING', command: '/design', reason: 'Chưa có bản vẽ kiến trúc' });
  } else {
    const archRaw = fs.readFileSync(archPath, 'utf8');
    if (!/```mermaid\b/i.test(archRaw)) gaps.push({ doc: '.brain/docs/system-architecture.md', status: 'INCOMPLETE', command: '/design', reason: 'Thiếu sơ đồ Mermaid' });
    else if (mods.includes('mod-software') && !/Nền\s+Tảng\s+Kỹ\s+Thuật|Tech\s+Stack|Buy\s+vs\.?\s+Build|Ngưỡng\s+Nâng\s+Cấp|Scale\s+Triggers/i.test(archRaw)) advisory.push({ doc: '.brain/docs/system-architecture.md', status: 'UPGRADE_HINT', command: '/design', reason: 'Chưa có mục Nền tảng Kỹ thuật & Ngưỡng mở rộng (Stack, DB, Sao lưu, Scale Triggers)' });
  }
  const fmPath = path.join(docsDir, 'feature-map.md'), fmExists = fs.existsSync(fmPath), fmRaw = fmExists ? fs.readFileSync(fmPath, 'utf8') : '';
  let fmRows = 0, fmActiveOrDesigned = 0, hasTestIdOrUrlRoute = false;
  if (fmExists) for (const ln of fmRaw.split(/^##\s*3\./m)[0].split(/\r?\n/)) {
    const t = ln.trim(); if (!t.startsWith('|') || /^\|[\s:\-|]+\|$/.test(t)) continue;
    const cols = splitMdRow(t).map((c) => c.replace(/^`|`$/g, ''));
    if (/^(?:Mã\s*con|Sub-?ID)$/i.test(cols[0])) break;
    if (cols.length >= 6 && !/^ID$/i.test(cols[0])) {
      fmRows++; if (!/^PLANNED$/i.test(cols[5] || '')) fmActiveOrDesigned++;
      if ((/^(?:\/|https?:|chrome-extension:\/\/|[a-z0-9_.-]+\.html)/i.test(cols[2]) && !/^\/(?:api|v\d+|graphql|webhook)(?:\/|$)/i.test(cols[2])) || !/^(?:N\/A\b|CLI\b|NONE\b|-$|TBD$|$)/i.test(cols[4])) hasTestIdOrUrlRoute = true;
    }
  }
  const visPath = path.join(docsDir, 'product-vision.md'), visExists = fs.existsSync(visPath), visRaw = visExists ? fs.readFileSync(visPath, 'utf8') : '';
  const pv = visExists && visRaw.trim() ? parseProductVision(visPath, prof) : null, jc = pv?.jtbdCanvas;
  const hasTwoTierDo = Boolean(jc && jc.jobSteps.length > 0 && jc.jobSteps.some((s) => s.iStep != null && (s.outcomes || []).some((o) => o.id)));
  const hasCanvasCtx = Boolean(jc && (jc.aspirations || jc.circumstances || jc.fourForces?.raw || jc.emotionalSocialJobs));
  if (!visExists || !visRaw.trim()) gaps.push({ doc: '.brain/docs/product-vision.md', status: visExists ? 'EMPTY' : 'MISSING', command: '/brainstorm', reason: 'Chưa có tầm nhìn sản phẩm' });
  else if (!hasTwoTierDo || !hasCanvasCtx) advisory.push({ doc: '.brain/docs/product-vision.md', status: 'UPGRADE_HINT', command: '/audit-docs', reason: 'Chưa đủ khung JTBD Canvas 2.0 / Điểm Cơ Hội 2 Tầng (I_step × F_outcome, DO-xx)' });
  if (!fmExists || fmRows === 0) {
    gaps.push({ doc: '.brain/docs/feature-map.md', status: fmExists ? 'EMPTY' : 'MISSING', command: '/design', reason: fmExists ? 'Bảng tính năng đang rỗng (0 dòng)' : 'Chưa có Bản đồ Tính năng' });
  } else {
    if ((fmRows >= 3 || hasTestIdOrUrlRoute) && !/```mermaid\b/i.test(fmRaw)) advisory.push({ doc: '.brain/docs/feature-map.md', status: 'UPGRADE_HINT', command: '/design', reason: 'Chưa có sơ đồ Luồng UX (Mermaid)' });
    if (!/^\|\s*`?F-\d+\.\d+`?\s*\|/m.test(fmRaw)) advisory.push({ doc: '.brain/docs/feature-map.md', status: 'UPGRADE_HINT', command: '/audit-docs', reason: 'Chưa có Mục 3 Hợp đồng Tính năng Con (Sub-Feature Contracts)' });
    if (fmActiveOrDesigned > 0) {
      const subC = Object.values(parseSubFeatureContracts(fmRaw)), jsList = parseJobStories(fmRaw);
      if (subC.length > 0 && !subC.some((s) => (s.purposes || []).length > 0)) advisory.push({ doc: '.brain/docs/feature-map.md', status: 'UPGRADE_HINT', command: '/audit-docs', reason: 'Mục 3 Hợp đồng Tính năng Con còn dạng 5 cột cũ (thiếu cột Mục đích JS-xx/CJ-xx/GUARD)' });
      if (jsList.length === 0 || !jsList.some((j) => (j.outcomeIds || []).length > 0)) advisory.push({ doc: '.brain/docs/feature-map.md', status: 'UPGRADE_HINT', command: '/audit-docs', reason: 'Thiếu Job Stories (JS-xx) hoặc chưa gắn liên kết DO-xx/CJ-xx' });
      const actDesSubs = subC.filter((s) => s.status === 'ACTIVE' || s.status === 'DESIGNED');
      const bpCov = (_auditIntent && actDesSubs.length > 0) ? (() => { const bp = _auditIntent.parseSubFeatureBlueprints(wsRoot); return actDesSubs.filter((s) => bp.items[s.id]?.nodeCount >= 2).length; })() : actDesSubs.length;
      if (bpCov < actDesSubs.length) advisory.push({ doc: '.brain/docs/blueprints/', status: 'UPGRADE_HINT', command: bpCov === 0 ? '/design' : '/audit-docs', reason: bpCov === 0 ? 'Chưa có bản vẽ logic vận hành cho tính năng con (.brain/docs/blueprints/)' : `Đã phủ ${bpCov}/${actDesSubs.length} bản vẽ logic tính năng con (.brain/docs/blueprints/)` });
    }
  }
  if (hasTestIdOrUrlRoute && !fs.existsSync(path.join(docsDir, 'design-system.md'))) advisory.push({ doc: '.brain/docs/design-system.md', status: 'UPGRADE_HINT', command: '/design', reason: 'Dự án có giao diện nhưng chưa có hệ thống thiết kế (design-system.md)' });
  if (prof.productScope === 'commercial') {
    const canvasPath = path.join(docsDir, 'business-gtm-canvas.md'), canvasRaw = fs.existsSync(canvasPath) ? fs.readFileSync(canvasPath, 'utf8') : '';
    if (!canvasRaw.trim()) gaps.push({ doc: '.brain/docs/business-gtm-canvas.md', status: fs.existsSync(canvasPath) ? 'EMPTY' : 'MISSING', command: '/brainstorm', reason: 'Dự án commercial chưa có BMC & Chi phí' });
    else if (!/^\|\s*[*`]*1[*`]*\s*\|/m.test(canvasRaw) || !/^\|\s*[*`]*L1\b/im.test(canvasRaw) || !/Simulator\s*Baseline:/i.test(canvasRaw)) advisory.push({ doc: '.brain/docs/business-gtm-canvas.md', status: 'UPGRADE_HINT', command: '/audit-docs', reason: 'Thiếu đủ 4 mục kinh tế (BMC, Chi phí L1..L4, Doanh thu hoặc Simulator Baseline)' });
    const gtmPath = path.join(docsDir, 'gtm-strategy.md'), gtmExists = fs.existsSync(gtmPath);
    if (!gtmExists || !fs.readFileSync(gtmPath, 'utf8').trim()) gaps.push({ doc: '.brain/docs/gtm-strategy.md', status: gtmExists ? 'EMPTY' : 'MISSING', command: '/gtm', reason: 'Dự án commercial chưa có chiến lược GTM' });
  }
  if (!hasAgentsBootstrap(wsRoot)) advisory.push({ doc: 'AGENTS.md', status: 'UPGRADE_HINT', command: '/audit-docs', reason: 'AGENTS.md thiếu dòng khởi động khung chuẩn (Bootstrap)' });
  const recommendedCommands = ['/brainstorm', '/design', '/gtm'].filter((c) => gaps.some((g) => g.command === c));
  return { ok: gaps.length === 0, gaps, advisory, recommendedCommands };
}

function checkTelemetryParity(wsRoot) {
  const lsP = path.join(wsRoot, '.brain', 'telemetry', 'live-state.json'), ls = readJsonSafe(lsP);
  if (!ls) return { checked: false, ok: true, stale: false, staleDocs: [], mismatches: [] };
  const lsMt = fs.statSync(lsP).mtimeMs, mismatches = [], staleDocs = [], cmp = (k, e, a) => { if (e !== a) mismatches.push({ key: k, expected: e, actual: a }); };
  const rowsOf = (rel, sliceRe) => {
    const fp = path.join(wsRoot, rel);
    try { if (!fs.existsSync(fp)) return null; if (lsMt + 50 < fs.statSync(fp).mtimeMs) { staleDocs.push(rel); return null; } } catch { return null; }
    let t = fs.readFileSync(fp, 'utf8');
    if (sliceRe) { const i = t.search(sliceRe); if (i >= 0) t = t.slice(i); }
    return t.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('|') && !/^\|[\s:\-|]+\|$/.test(l))
      .map((l) => { const c = splitMdRow(l); return [c.length, (c[0] || '').replace(/[*`]/g, '').trim(), (c[5] || '').replace(/[*`]/g, '').trim()]; });
  };
  const wl = rowsOf('.brain/plans/INDEX.md', /^##\s+(?:3\.|[^\r\n]*Waitlist)/im);
  if (wl) cmp('waitlist', wl.filter(([n, id]) => n >= 4 && /^WL-\d+/i.test(id)).length, (ls.productRoadmap?.waitlistItems || []).length);
  const fm = rowsOf('.brain/docs/feature-map.md');
  if (fm) {
    const fmValid = fm.filter(([n, id]) => n >= 6 && id && !/^(?:ID|Mã\s*con|Sub-?ID)$/i.test(id) && !/\.\d+$/.test(id));
    cmp('featureMap', Math.min(40, fmValid.length), (ls.productObservatory?.featureMap?.items || []).length);
    cmp('featureMapActive', fmValid.slice(0, 40).filter(([, , st]) => /^(?:ACTIVE|LIVE|DONE)$/i.test(st)).length, Number(ls.productObservatory?.featureMap?.active || 0));
  }
  const vis = rowsOf('.brain/docs/product-vision.md');
  if (vis) {
    cmp('milestones', vis.filter(([n, id]) => n >= 5 && /^M\d+/i.test(id)).length, (ls.productObservatory?.productVision?.milestones || []).length);
    cmp('killAssumptions', vis.filter(([n, id]) => n >= 5 && /^KA-\d+/i.test(id)).length, (ls.productObservatory?.productVision?.killAssumptions || []).length);
  }
  return { checked: true, ok: mismatches.length === 0, stale: staleDocs.length > 0, staleDocs, mismatches };
}

export function runDoctor(wsRoot, fwRoot = '', opts = {}) {
  const p = (rel) => path.join(wsRoot, rel), agK = p('.agents/rules/core-kernel.md'), rsK = p('resources/rules-store/core-kernel.md');
  const kPath = fs.existsSync(agK) ? agK : (fs.existsSync(rsK) ? rsK : ''), kRaw = kPath ? fs.readFileSync(kPath, 'utf8').replace(/\r\n/g, '\n') : '', kSize = kPath ? Buffer.byteLength(kRaw, 'utf8') : -1, kMaxLineBytes = kPath ? Math.max(0, ...kRaw.split('\n').map((l) => Buffer.byteLength(l, 'utf8'))) : 0;
  const coreScripts = FW_SSOT.PORTABLE_CORE.slice(0, 4), adapterScripts = FW_SSOT.ADAPTER_SCRIPTS;
  const prof = readJsonSafe(p('.brain/project-profile.json')), isValidFw = (d) => Boolean(d && d !== '.' && fs.existsSync(path.join(d, 'resources', 'hooks-store', 'scripts', 'ai-native-cli.mjs')));
  const hostLinkFw = String(readJsonSafe(p('.brain/telemetry/host-link.json'))?.frameworkRoot || '').trim();
  const fw = [fwRoot, hostLinkFw, prof?.frameworkRoot].find((c) => isValidFw(c)) || '', hasValidFw = Boolean(fw);
  const isSelfFw = isSelfFwRoot(wsRoot, prof) || (hasValidFw && path.resolve(String(fw)).toLowerCase() === path.resolve(wsRoot).toLowerCase()) || Boolean(opts.builtinDir);
  const isStandalone = !isSelfFw && !hasValidFw, isLab = /(?:^|[-/\\])lab\b/i.test(`${prof?.frameworkVersion || ''} ${fw || prof?.frameworkRoot || ''} ${wsRoot}`), maxKernel = isLab ? 30720 : 4608, kSoftWarn = !isLab && kSize >= 3840 && kSize <= maxKernel, kDenseBad = !isLab && kMaxLineBytes > 420;
  const hasCockpit = fs.existsSync(p('.brain/telemetry/cockpit.html')) || fs.existsSync(p('resources/telemetry-store/cockpit.html')) ||
    Boolean(hasValidFw && (fs.existsSync(path.join(fw, 'resources/telemetry-store/cockpit.html')) || fs.existsSync(path.join(fw, '.brain/telemetry/cockpit.html'))));
  const hasManifest = Boolean(readJsonSafe(p('.brain/telemetry/install-manifest.json')));
  const hasHooksJson = Boolean(readJsonSafe(p('.agents/hooks.json')) || readJsonSafe(p('resources/hooks-store/hooks.json')));
  const hasAnyAdapter = fs.existsSync(p('.agents/hooks.json')) || fs.existsSync(p('resources/hooks-store/hooks.json')) || adapterScripts.some((s) => fs.existsSync(p(`.agents/scripts/${s}`)) || fs.existsSync(p(`resources/hooks-store/scripts/${s}`)));
  const requireAdapters = isSelfFw || hasAnyAdapter;
  const items = [
    { name: 'hooks.json', ok: requireAdapters ? hasHooksJson : true, ...(requireAdapters ? {} : { optional: true, portable: true }) },
    { name: 'core_scripts', ok: (isStandalone ? coreScripts : FW_SSOT.PORTABLE_CORE).every((s) => fs.existsSync(p(`.agents/scripts/${s}`)) || fs.existsSync(p(`resources/hooks-store/scripts/${s}`))) },
    { name: 'adapter_scripts', ok: requireAdapters ? adapterScripts.every((s) => fs.existsSync(p(`.agents/scripts/${s}`)) || fs.existsSync(p(`resources/hooks-store/scripts/${s}`))) : true, ...(requireAdapters ? {} : { optional: true, portable: true }) },
    { name: 'project-profile.json', ok: Boolean(prof) },
    { name: 'system-architecture.md', ok: fs.existsSync(p('.brain/docs/system-architecture.md')) },
    { name: 'core-kernel<=4.5KB', ok: kSize > 0 && kSize <= maxKernel && !kDenseBad, bytes: kSize, maxLineBytes: kMaxLineBytes, ...(kSoftWarn ? { softWarn: true } : {}) },
    { name: 'install-manifest.json', ok: isStandalone ? true : hasManifest, ...(isStandalone ? { optional: true, standalone: true } : {}) },
    { name: 'cockpit.html', ok: isStandalone ? true : hasCockpit, ...(isStandalone ? { optional: true, standalone: true } : {}) }
  ];
  const issues = items.filter((i) => !i.ok).map((i) => i.name), docAudit = auditProjectDocs(wsRoot, prof), telemetryParity = checkTelemetryParity(wsRoot);
  if (kSoftWarn) docAudit.advisory.push({ doc: '.agents/rules/core-kernel.md', status: 'CORE_KERNEL_SOFT_CAP', command: '/evolve', reason: `core-kernel.md chạm ngưỡng cảnh báo sớm (${kSize}/4608 B >= 3840 B) — rà soát Retire/Demote trước khi thêm luật mới.` });
  if (kDenseBad) docAudit.advisory.push({ doc: '.agents/rules/core-kernel.md', status: 'CORE_KERNEL_LINE_DENSE', command: '/evolve', reason: `core-kernel.md có dòng dài ${kMaxLineBytes} > 420 B — cần tách dòng tránh nén chữ.` });
  if (!telemetryParity.ok) docAudit.advisory.push({ doc: '.brain/telemetry/live-state.json', status: 'PARITY_MISMATCH', command: 'telemetry', reason: 'Lệch dữ liệu SSoT <-> Telemetry: ' + telemetryParity.mismatches.map((m) => `${m.key}(${m.actual}/${m.expected})`).join(', ') });
  if (telemetryParity.stale) docAudit.advisory.push({ doc: '.brain/telemetry/live-state.json', status: 'STALE_TELEMETRY', command: 'telemetry', reason: 'Telemetry cũ hơn tài liệu SSoT: ' + telemetryParity.staleDocs.join(', ') });
  const nearCapFiles = [], maxCap = prof?.invariants?.maxLines === 0 ? 0 : Number(prof?.invariants?.maxLines || 800), seenCap = new Set();
  const scanCap = (abs) => {
    let st, real; try { st = fs.lstatSync(abs); if (st.isSymbolicLink()) return; real = fs.realpathSync(abs).toLowerCase(); } catch { return; }
    if (seenCap.has(real)) return; seenCap.add(real);
    if (st.isFile()) {
      const rel = normSlash(path.relative(wsRoot, abs));
      if (/\.(?:js|mjs|cjs|ts|tsx|jsx|py|go|rs|vue|svelte|css|scss)$/i.test(rel)) { const n = fs.readFileSync(abs, 'utf8').split(/\r?\n/).length; if (n >= 700 && n <= maxCap) nearCapFiles.push({ file: rel, lines: n, maxLines: maxCap }); }
    } else if (st.isDirectory()) for (const e of fs.readdirSync(abs, { withFileTypes: true })) if (!e.isSymbolicLink() && !FW_SSOT.SKIP_DIRS.has(e.name)) scanCap(path.join(abs, e.name));
  };
  if (maxCap >= 700) for (const p1 of (Array.isArray(prof?.partition1Paths) ? prof.partition1Paths : [])) scanCap(p(p1));
  return { ok: issues.length === 0, standalone: isStandalone, checked: items.length, issues, fwRoot: fw || (isSelfFw ? '.' : ''), items, docAudit, telemetryParity, nearCapFiles, platformDrift: isSelfFw ? detectPlatformDrift(wsRoot, opts) : null, agentReadiness: _auditIntent?.computeAgentReadiness?.(wsRoot, prof, isSelfFw) || null };
}
