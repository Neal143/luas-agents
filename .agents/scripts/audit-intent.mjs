// AI-Native Lean Core - Operational Intent Chain & Business Rule Auditor (0 npm deps)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { normSlash, parseProductVision, parseJobStories, parseSubFeatureContracts, splitMdRow, safeSliceMd, readJsonSafe, globToRegex, redactSecrets, FW_SSOT } from './core-utils.mjs';

const MERMAID_BP_KW = new Set(['flowchart', 'graph', 'subgraph', 'end', 'direction', 'classdef', 'class', 'style', 'linkstyle', 'click']);
const readSafe = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };
const SKIP_DIRS = new Set([...FW_SSOT.SKIP_DIRS, '.brain', '.agents']);
const normRel = (p) => normSlash(String(p || '')).trim().replace(/^\/+/, '').replace(/^\.\//, '');

/** List sorted F-*.md files inside .brain/docs/blueprints/. */
export function listBlueprintFiles(wsRoot) {
  const dir = path.join(wsRoot, '.brain', 'docs', 'blueprints');
  if (!fs.existsSync(dir)) return [];
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && /^F-\d+\.md$/i.test(e.name)).map((e) => path.join(dir, e.name)).sort(); } catch { return []; }
}

function analyzeBlueprintMermaid(mermaidCode) {
  const ids = new Set(); let hasDecision = false;
  for (const raw of String(mermaidCode || '').split(/\r?\n/)) {
    const t = raw.trim();
    if (!t || t.startsWith('%%') || /^(?:flowchart|graph|direction|classDef|class|style|linkStyle|click|end|subgraph)\b/i.test(t)) continue;
    if (/\{[^{}\r\n]+\}/.test(t)) hasDecision = true;
    const cleaned = t.replace(/\(\[[^\]]*\]\)|\[\([^)]*\)\]|\[\[[^\]]*\]\]|\{\{[^}]*\}\}|\{[^}]*\}|\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\|[^|]*\|/g, ' ').replace(/"[^"]*"/g, ' ');
    for (const m of cleaned.matchAll(/\b([A-Za-z_][A-Za-z0-9_.-]*)\b/g)) if (!MERMAID_BP_KW.has(m[1].toLowerCase())) ids.add(m[1]);
  }
  return { nodeCount: ids.size, hasDecision };
}

/** Parse group overview (## F-xx) and sub-feature (## F-xx.y) blueprints from .brain/docs/blueprints/F-*.md. */
export function parseSubFeatureBlueprints(wsRoot) {
  const files = listBlueprintFiles(wsRoot), items = {}, groupOverviews = {};
  let subCount = 0, grpCount = 0;
  for (const fp of files) {
    const rel = normSlash(path.relative(wsRoot, fp)), lines = readSafe(fp).split(/\r?\n/), secs = [];
    let inFence = false, cur = null;
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i], t = ln.trim();
      if (t.startsWith('```')) { inFence = !inFence; if (cur) cur.lines.push(ln); continue; }
      if (!inFence && /^##\s+/.test(t)) { if (cur) secs.push(cur); cur = { heading: t.replace(/^##\s+/, '').trim(), line: i + 1, lines: [] }; continue; }
      if (cur) cur.lines.push(ln);
    }
    if (cur) secs.push(cur);
    for (const sec of secs) {
      const subM = sec.heading.match(/^`?(F-\d+\.\d+)`?(?:\s*[—\-–:]\s*|\s+)?(.*)$/i);
      const grpM = !subM ? sec.heading.match(/^`?(F-\d+)`?(?![.\d])(?:\s*[—\-–:]\s*|\s+)?(.*)$/i) : null;
      if (!subM && !grpM) continue;
      const isSub = Boolean(subM), id = (isSub ? subM[1] : grpM[1]).toUpperCase();
      if ((isSub && subCount >= 80) || (!isSub && grpCount >= 40)) continue;
      const rawTitle = (isSub ? subM[2] : grpM[2] || '').trim(), depthTag = rawTitle.match(/\[(Compact|Full|Overview)\]\s*$/i)?.[1]?.toLowerCase() || '';
      const cleanTitle = rawTitle.replace(/\s*\[(?:Compact|Full|Overview)\]\s*$/i, '').replace(/^`+|`+$/g, '').trim() || id;
      const mMatch = sec.lines.join('\n').match(/```mermaid\r?\n([\s\S]*?)```/i), mermaid = mMatch ? mMatch[1].trim().slice(0, 3200) : '';
      const { nodeCount, hasDecision } = analyzeBlueprintMermaid(mermaid);
      let dataFlow = '', activeList = null, inSecFence = false;
      const rules = [], failures = [], summaryParts = [];
      for (const bl of sec.lines) {
        const bt = bl.trim();
        if (bt.startsWith('```')) { inSecFence = !inSecFence; activeList = null; continue; }
        if (inSecFence || !bt) continue;
        const dm = bt.match(/^[-*]\s+\*\*(?:Dữ\s*liệu[^*\r\n]*|Data[^*\r\n]*)\*\*:?\s*(.*)$/i);
        if (dm) { activeList = null; dataFlow = safeSliceMd(dm[1].trim(), 280); continue; }
        const rm = bt.match(/^[-*]\s+\*\*(?:Quy\s*tắc[^*\r\n]*|Rules?[^*\r\n]*)\*\*:?\s*(.*)$/i);
        if (rm) { activeList = rules; if (rm[1].trim()) rules.push(safeSliceMd(rm[1].trim(), 220)); continue; }
        const fm = bt.match(/^[-*]\s+\*\*(?:Ngoại\s*lệ[^*\r\n]*|Xử\s*lý\s*lỗi[^*\r\n]*|Errors?[^*\r\n]*|Failures?[^*\r\n]*)\*\*:?\s*(.*)$/i);
        if (fm) { activeList = failures; if (fm[1].trim()) failures.push(safeSliceMd(fm[1].trim(), 220)); continue; }
        if (/^[-*]\s+\*\*[^*]+\*\*:?/.test(bt)) { activeList = null; continue; }
        if (activeList && /^(?:[-*]|\d+\.)\s+/.test(bt)) { if (activeList.length < 6) activeList.push(safeSliceMd(bt.replace(/^(?:[-*]|\d+\.)\s+/, '').trim(), 220)); continue; }
        if (!bt.startsWith('#') && summaryParts.length < 2) { const s = bt.startsWith('>') ? bt.replace(/^>\s*(?:\*\*Tóm\s*tắt[^*]*\*\*:?|Tóm\s*tắt:?)?\s*/i, '').trim() : bt.replace(/^[-*]\s+/, ''); if (s) summaryParts.push(s); }
      }
      const depth = !isSub ? 'overview' : ((depthTag === 'compact' || depthTag === 'full') ? depthTag : ((hasDecision || rules.length > 0) ? 'full' : 'compact'));
      const entry = { id, parentId: isSub ? id.replace(/\.\d+$/, '') : id, kind: isSub ? 'sub' : 'group', title: safeSliceMd(cleanTitle, 180), depth, file: rel, line: sec.line, summary: safeSliceMd(summaryParts.join(' '), 200), mermaid, nodeCount, hasDecision, dataFlow, rules, failures };
      if (isSub) { items[id] = entry; subCount++; } else { groupOverviews[id] = entry; grpCount++; }
    }
  }
  return { files: files.map((f) => normSlash(path.relative(wsRoot, f))), items, groupOverviews };
}

const JS_LEAK_RE = /\b(click|button|modal|dropdown|checkbox|tooltip|popover|toast|sidebar|navbar|endpoint|webhook|sql|json|csv|html|css|dom|svg|regex|api)\b|bấm\s*nút|nhấp\s*vào|mở\s*modal|thanh\s*bên|nút\s*bấm/i;
const TEST_FILE_RE = /(?:\.(?:test|spec)\.(?:m?js|cjs|[jt]sx?|php|rb|dart|kt|java|cs|swift)|(?:^|\/)(?:test_.+\.py|.*_(?:test|spec)\.(?:py|go|rs|dart|rb)|(?:Test|Tests|Spec)[A-Za-z0-9_]*\.(?:java|kt|kts|cs|php|swift)|[A-Za-z0-9_]+(?:Test|Tests|Spec)\.(?:java|kt|kts|cs|php|swift)))$/i;
export const isTestPath = (rel) => TEST_FILE_RE.test(normRel(rel));
const TEST_PATH_ANCHOR_RE = /(?:^|\/)(?:tests?|__tests__|spec)\/|(?:\.(?:test|spec)\.[a-z0-9]+|_(?:test|spec)\.(?:py|go|rs|dart|rb)|(?:Test|Tests|Spec)\.(?:java|kt|kts|cs|php|swift))$/i;
const P1_CODE_RE = /\.(?:js|mjs|cjs|ts|tsx|jsx|py|go|rs|java|kt|kts|swift|dart|cs|php|rb|vue|svelte|css|scss|html|sql|prisma)$/i;

/** Parse optional Business Rules (`BR-xx`) from feature-map.md outside fenced blocks. */
export function parseBusinessRules(fmRaw) {
  const rules = [], seen = new Set();
  let inFence = false;
  const lines = String(fmRaw || '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i].trim();
    if (ln.startsWith('```')) { inFence = !inFence; continue; }
    if (inFence) continue;
    const m = ln.match(/^(?:[-*+]|\d+\.)\s+(?:\*\*|`)*(BR-\d+)(?:\*\*|`)*\s*(?:`?\[([^\]]+)\]`?\s*)?:?\s*(.*)$/i);
    if (!m) continue;
    const id = m[1].toUpperCase();
    if (seen.has(id)) continue;
    seen.add(id);
    const bracket = m[2] || '';
    const featureIds = [...new Set([...bracket.matchAll(/\b(F-\d+(?:\.\d+)?)\b/gi)].map((x) => x[1].toUpperCase()))];
    const testAnchors = [];
    for (const seg of bracket.split(/[·|,;\s]+/).map((s) => s.trim().replace(/^`|`$/g, '')).filter(Boolean)) {
      if (/^F-\d+(?:\.\d+)?$/i.test(seg)) continue;
      if (/^(?:(?:T|C)\d+|FH[-_]\d+|BR[-_]\d+)$/i.test(seg)) testAnchors.push(seg.toUpperCase().replace(/_/g, '-'));
      else if (seg.includes('/') || TEST_PATH_ANCHOR_RE.test(seg)) testAnchors.push(normSlash(seg).replace(/^\/+/, ''));
    }
    rules.push({ id, line: i + 1, featureIds, testAnchors: [...new Set(testAnchors)], text: (m[3] || '').trim() });
  }
  return rules;
}

/** Lazily discover test IDs (`Txx`, `Cxx`, `FH-x`, `BR-xx`) across JS/TS, Python, Go, and Rust test files. */
export function discoverMultiLangTestIds(wsRoot, prof = {}, maxFiles = 500) {
  const { testIds, testFiles, scannedCount, capped } = (() => {
    const ids = new Set(), tFiles = new Set(), seenDirs = new Set(); let cnt = 0, cap = false;
    const roots = [wsRoot, ...(prof?.topology === 'A' && prof?.productDir && path.resolve(wsRoot, String(prof.productDir)).toLowerCase() !== path.resolve(wsRoot).toLowerCase() && fs.existsSync(path.resolve(wsRoot, String(prof.productDir))) ? [path.resolve(wsRoot, String(prof.productDir))] : [])];
    const ex = (txt) => {
      for (const m of txt.matchAll(/\b(?:test|it|testWidgets|group)\s*\(\s*['"`]([^'"`\r\n]{1,160})['"`]/g)) for (const idm of m[1].matchAll(/\b((?:T|C)\d+|FH[-_]\d+|BR[-_]\d+)\b/gi)) ids.add(idm[1].toUpperCase().replace(/_/g, '-'));
      const lns = txt.split(/\r?\n/);
      for (let i = 0; i < lns.length; i++) {
        const fnM = lns[i].match(/^\s*(?:public\s+|private\s+|protected\s+|internal\s+|static\s+|override\s+|suspend\s+|async\s+)*(?:def\s+(test_[A-Za-z0-9_]+)|fn\s+(test_[A-Za-z0-9_]+)|func\s+(Test[A-Za-z0-9_]+|test[A-Za-z0-9_]+)|fun\s+([A-Za-z0-9_]*[tT]est[A-Za-z0-9_]*)|(?:void|Task(?:<[^>]+>)?|function)\s+(test[A-Za-z0-9_]+|Test[A-Za-z0-9_]+))\s*\(/);
        if (fnM) for (const idm of [fnM[1] || fnM[2] || fnM[3] || fnM[4] || fnM[5], i > 0 ? lns[i - 1] : '', lns[i + 1] || ''].join(' ').matchAll(/(?<![A-Za-z0-9])((?:T|C)\d+|FH[-_]\d+|BR[-_]\d+)(?![A-Za-z0-9])/gi)) ids.add(idm[1].toUpperCase().replace(/_/g, '-'));
      }
    };
    const walk = (dir) => {
      if (cap || !fs.existsSync(dir)) return;
      let real; try { real = fs.realpathSync(dir).toLowerCase(); } catch { return; }
      if (seenDirs.has(real)) return; seenDirs.add(real);
      let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const ent of ents) {
        if (cap) return; if (SKIP_DIRS.has(ent.name) || ent.isSymbolicLink()) continue;
        const fp = path.join(dir, ent.name);
        if (ent.isDirectory()) { walk(fp); continue; }
        if (!ent.isFile()) continue;
        const rel = normSlash(path.relative(wsRoot, fp));
        if (!TEST_FILE_RE.test(ent.name) && !(/\.rs$/i.test(ent.name) && /(?:^|\/)tests\//i.test(rel))) continue;
        if (cnt >= maxFiles) { cap = true; return; }
        cnt++; tFiles.add(rel); ex(readSafe(fp));
      }
    };
    for (const r of roots) walk(r);
    return { testIds: ids, testFiles: tFiles, scannedCount: cnt, capped: cap };
  })();
  return { testIds, testFiles, scannedCount, capped };
}

/** Validate DO/CJ/JS cross-references & Job Story hygiene once per audit pass. */
export function checkIntentDocs(wsRoot, prof = {}) {
  const visRel = '.brain/docs/product-vision.md', fmRel = '.brain/docs/feature-map.md';
  const visPath = path.join(wsRoot, visRel), fmPath = path.join(wsRoot, fmRel);
  const hasVision = fs.existsSync(visPath), hasFeatureMap = fs.existsSync(fmPath);
  const findings = [], doSeen = new Set(), cjSeen = new Set(), jsSeen = new Set();
  const add = (severity, ruleId, file, detail) => findings.push({ severity, ruleId, file, detail });
  const pv = hasVision ? parseProductVision(visPath, prof) : { exists: false, jtbdCanvas: { jobSteps: [], consumptionItems: [] } };
  if (hasVision) {
    const visRaw = readSafe(visPath);
    for (const st of pv.jtbdCanvas.jobSteps) for (const o of (st.outcomes || [])) if (o.id) { if (doSeen.has(o.id)) add('P1', 'DUPLICATE_INTENT_ID', visRel, `Trùng mã ${o.id}`); doSeen.add(o.id); }
    for (const c of (pv.jtbdCanvas.consumptionItems || [])) if (c.id) { if (cjSeen.has(c.id)) add('P1', 'DUPLICATE_INTENT_ID', visRel, `Trùng mã ${c.id}`); cjSeen.add(c.id); }
    for (const r of (visRaw.match(/\bF-\d+\s*:\s*[^);|\r\n]+/gi) || [])) for (const m of r.matchAll(/\b(DO-\d+)\b/gi)) {
      if (doSeen.size > 0 && !doSeen.has(m[1].toUpperCase())) add('P1', 'DOC_ID_CROSS_REF', visRel, `Cột 5 tham chiếu '${m[1]}' không tồn tại`);
    }
  }
  const fmRaw = hasFeatureMap ? readSafe(fmPath) : '', jobStories = hasFeatureMap ? parseJobStories(fmRaw) : [];
  for (const js of jobStories) {
    if (jsSeen.has(js.id)) add('P1', 'DUPLICATE_INTENT_ID', fmRel, `Trùng mã ${js.id}`); jsSeen.add(js.id);
    for (const oid of js.outcomeIds) { const ts = oid.startsWith('DO-') ? doSeen : cjSeen; if (ts.size > 0 && !ts.has(oid)) add('P1', 'DOC_ID_CROSS_REF', fmRel, `${js.id} tham chiếu '${oid}' chưa có trong product-vision.md`); }
    if (JS_LEAK_RE.test(js.text)) add('P2', 'JOBSTORY_SOLUTION_LEAK', fmRel, `${js.id} có dấu hiệu rò giải pháp UI/kỹ thuật (viết lại theo bối cảnh đời thực & micro-job độc lập giải pháp)`);
  }
  return { findings, pv, fmRaw, doSeen, cjSeen, jobStories, hasVision, hasFeatureMap };
}

/** Compute Business Rule (`BR-xx`) test coverage gaps and anchor findings (shared between audit-intent & readiness). */
export function computeBrTestGaps(wsRoot, fmRaw, prof = {}, discIn = null) {
  const parentStatus = new Map(), contracts = fmRaw ? parseSubFeatureContracts(fmRaw) : {}, rules = fmRaw ? parseBusinessRules(fmRaw) : [];
  for (const ln of String(fmRaw || '').split(/^##\s*3\./m)[0].split(/\r?\n/)) {
    const t = ln.trim(); if (!t.startsWith('|') || /^\|[\s:\-|]+\|$/.test(t)) continue;
    const cols = splitMdRow(t).map((c) => c.replace(/^`|`$/g, '').trim());
    if (cols.length >= 6 && /^F-\d+$/i.test(cols[0])) parentStatus.set(cols[0].toUpperCase(), cols[5].toUpperCase());
  }
  const disc = discIn || (rules.length > 0 ? discoverMultiLangTestIds(wsRoot, prof) : { testIds: new Set(), testFiles: new Set(), scannedCount: 0, capped: false });
  const matchAnchor = (a) => disc.testIds.has(a.toUpperCase()) || disc.testFiles.has(a) || (a.includes('/') && fs.existsSync(path.join(wsRoot, a)));
  const activeRules = [], uncovered = [], findings = []; let rulesAnchored = 0;
  for (const br of rules) {
    const badFids = parentStatus.size > 0 ? br.featureIds.filter((fid) => !parentStatus.has(fid) && !contracts[fid]) : [];
    if (badFids.length > 0) findings.push({ severity: 'P1', ruleId: 'BR_INVALID_FEATURE', file: `.brain/docs/feature-map.md#L${br.line}`, detail: `${br.id} gắn mã tính năng không tồn tại: ${badFids.join(', ')}` });
    const isAct = br.featureIds.length === 0 || br.featureIds.some((f) => parentStatus.get(f) === 'ACTIVE' || contracts[f]?.status === 'ACTIVE');
    if (isAct) activeRules.push(br.id);
    if (br.testAnchors.length === 0) {
      if (isAct) { if (!disc.testIds.has(br.id)) uncovered.push(br.id); findings.push({ severity: 'P2', ruleId: 'BR_NO_TEST_ANCHOR', file: `.brain/docs/feature-map.md#L${br.line}`, detail: `${br.id} thuộc tính năng ACTIVE nhưng chưa gắn neo kiểm thử` }); }
      continue;
    }
    const missing = br.testAnchors.filter((a) => !matchAnchor(a));
    if (missing.length === 0 || disc.testIds.has(br.id)) { if (badFids.length === 0) rulesAnchored++; }
    else { if (isAct) uncovered.push(br.id); if (isAct && disc.testFiles.size > 0) findings.push({ severity: 'P1', ruleId: 'BR_MISSING_TEST', file: `.brain/docs/feature-map.md#L${br.line}`, detail: `${br.id} trỏ bài test không tồn tại: ${missing.join(', ')}` }); }
  }
  return { rules, contracts, parentStatus, discovered: disc, activeRules, coveredCount: Math.max(0, activeRules.length - uncovered.length), uncovered, rulesAnchored, findings };
}

/** Trace DO/CJ -> JS -> Sub-Feature -> BR -> Test/UI operational intent chains (read-only). */
export function analyzeIntentChains(wsRoot, prof = {}, opts = {}) {
  const { findings: docFindings, pv, fmRaw, doSeen, cjSeen, jobStories } = checkIntentDocs(wsRoot, prof);
  const fmRel = '.brain/docs/feature-map.md', { rules: businessRules, contracts, parentStatus, rulesAnchored, findings } = computeBrTestGaps(wsRoot, fmRaw, prof);
  const add = (severity, ruleId, file, detail) => findings.push({ severity, ruleId, file, detail });
  const subList = Object.values(contracts), activeSubs = subList.filter((s) => s.status === 'ACTIVE');
  const bpData = parseSubFeatureBlueprints(wsRoot), subBps = Object.values(bpData.items), groupBps = Object.values(bpData.groupOverviews);
  const hasIntentArtifacts = doSeen.size > 0 || cjSeen.size > 0 || jobStories.length > 0 || subList.length > 0 || businessRules.length > 0 || subBps.length > 0 || groupBps.length > 0;
  if (businessRules.length > 12) add('P2', 'BR_OVER_CAP', fmRel, `Có ${businessRules.length} Business Rules (> 12 trần Lean Core) — gom hoặc bỏ bớt luật thừa`);

  const brokenChains = [], untestedGuards = [], untestedActiveSubs = [], coreDoIds = new Set();
  for (const st of (pv.jtbdCanvas?.jobSteps || [])) for (const o of (st.outcomes || [])) if (o.id && o.quadrant === 'CORE_OPPORTUNITY') coreDoIds.add(o.id);
  const jsLinkedDos = new Set(jobStories.flatMap((j) => j.outcomeIds)), pvLinkedDos = new Set(Object.values(pv.jtbdCanvas?.featureToOutcomes || {}).flat()), jsIds = new Set(jobStories.map((j) => j.id));
  if (subList.length === 0 && parentStatus.size > 0) for (const j of jobStories) if (j.featureId && !parentStatus.has(j.featureId)) {
    brokenChains.push(j.id); add('P1', 'INTENT_CHAIN_BROKEN', fmRel, `${j.id} trỏ Feature cha không tồn tại trong bảng chính`);
  }
  let activeSubsWithTest = 0, activeSubsWithUiAnchor = 0;
  for (const sc of activeSubs) {
    const hasTest = sc.anchors.some((a) => a.kind === 'test' || (a.kind === 'file' && TEST_PATH_ANCHOR_RE.test(a.value))), hasUi = sc.anchors.some((a) => a.kind === 'testid');
    if (hasTest) activeSubsWithTest++; else if (hasUi) activeSubsWithUiAnchor++;
    if (hasIntentArtifacts && sc.purposes.length === 0) { brokenChains.push(sc.id); add('P1', 'INTENT_CHAIN_BROKEN', fmRel, `${sc.id} ở trạng thái ACTIVE nhưng trống cột Mục đích`); }
    if (sc.purposes.some((p) => p.kind === 'guard') && !hasTest) { untestedGuards.push(sc.id); add('P1', 'INTENT_GUARD_UNTESTED', fmRel, `Guard ${sc.id} thiếu neo kiểm thử (Txx/Cxx/FH-x hoặc file test)`); }
    else if (!hasTest && !hasUi) { untestedActiveSubs.push(sc.id); add('P2', 'ACTIVE_SUB_NO_TEST_ANCHOR', fmRel, `${sc.id} ACTIVE chưa có neo kiểm thử hay data-testid`); }
  }
  const linkedDos = [...doSeen].filter((id) => jsLinkedDos.has(id) || pvLinkedDos.has(id));
  const unlinkedOutcomes = [...doSeen].filter((id) => !jsLinkedDos.has(id) && !pvLinkedDos.has(id));
  for (const f of docFindings) if (f.ruleId === 'DOC_ID_CROSS_REF') brokenChains.push(f.detail.split(/\s+/)[0]);
  const changedSet = new Set((Array.isArray(opts.changedFiles) ? opts.changedFiles : []).map((x) => normSlash(String(x)))), rankCandidates = [];
  for (const sc of activeSubs) {
    const hitDiff = sc.anchors.some((a) => a.kind === 'file' && changedSet.has(normSlash(a.value).replace(/^\/+/, '')));
    const isBrokeOrGuard = brokenChains.includes(sc.id) || untestedGuards.includes(sc.id) || untestedActiveSubs.includes(sc.id) || sc.purposes.some((p) => p.kind === 'guard');
    const isCore = sc.purposes.some((p) => p.kind === 'js' && jsIds.has(p.value) && jobStories.find((j) => j.id === p.value)?.outcomeIds.some((d) => coreDoIds.has(d)));
    const tier = hitDiff ? 1 : (isBrokeOrGuard ? 2 : (isCore ? 3 : 4));
    if (tier <= 3) rankCandidates.push({ id: sc.id, tier });
  }
  const sampleForL2 = rankCandidates.sort((a, b) => a.tier - b.tier).slice(0, 5).map((x) => `${x.id}${x.tier === 1 ? ' (DIFF_TOUCHED)' : x.tier === 2 ? ' (GUARD_OR_GAP)' : ' (CORE_PS)'}`);
  for (const gb of groupBps) {
    if (parentStatus.size > 0 && !parentStatus.has(gb.id)) add('P1', 'BLUEPRINT_ORPHAN_FEATURE', `${gb.file}#L${gb.line}`, `Bản vẽ nhóm '${gb.id}' không tồn tại trong feature-map.md`);
    if (!gb.mermaid || gb.nodeCount < 2) add('P1', 'BLUEPRINT_INVALID_MERMAID', `${gb.file}#L${gb.line}`, `Sơ đồ tổng quan nhóm '${gb.id}' thiếu khối Mermaid hợp lệ (>= 2 nút)`);
    else if (gb.nodeCount > 12) add('P2', 'BLUEPRINT_TOO_COMPLEX', `${gb.file}#L${gb.line}`, `Sơ đồ nhóm '${gb.id}' có ${gb.nodeCount} khối (> 12 trần dễ đọc)`);
  }
  for (const bp of subBps) {
    if (subList.length > 0 && !contracts[bp.id]) add('P1', 'BLUEPRINT_ORPHAN_SUBFEATURE', `${bp.file}#L${bp.line}`, `Bản vẽ '${bp.id}' không tồn tại trong Mục 3 feature-map.md`);
    if (!bp.mermaid || bp.nodeCount < 2) add('P1', 'BLUEPRINT_INVALID_MERMAID', `${bp.file}#L${bp.line}`, `Bản vẽ '${bp.id}' thiếu khối Mermaid hợp lệ (>= 2 nút)`);
    else if (bp.nodeCount > 12) add('P2', 'BLUEPRINT_TOO_COMPLEX', `${bp.file}#L${bp.line}`, `Bản vẽ '${bp.id}' có ${bp.nodeCount} khối (> 12 trần dễ đọc)`);
    if ((bp.depth === 'full' || bp.hasDecision || Boolean(contracts[bp.id]?.purposes?.some((p) => p.kind === 'guard'))) && bp.rules.length === 0 && bp.failures.length === 0) add('P2', 'BLUEPRINT_FULL_MISSING_RULES', `${bp.file}#L${bp.line}`, `Bản vẽ '${bp.id}' (Full/có rẽ nhánh) thiếu mục Quy tắc hoặc Ngoại lệ`);
  }
  let activeSubsWithBlueprint = 0; const unblueprintedSubs = [];
  for (const sc of activeSubs) {
    const bp = bpData.items[sc.id];
    if (bp && bp.mermaid && bp.nodeCount >= 2) activeSubsWithBlueprint++;
    else if (unblueprintedSubs.length < 10) unblueprintedSubs.push(sc.id);
  }
  const hasP1 = findings.some((f) => f.severity === 'P1') || docFindings.some((f) => f.severity === 'P1'), hasP2 = findings.some((f) => f.severity === 'P2') || docFindings.some((f) => f.severity === 'P2');
  return { findings, docFindings, hasIntentArtifacts, summary: { status: hasP1 ? 'WARN' : (hasP2 ? 'INFO' : 'PASS'), hasIntentArtifacts, totals: { outcomes: doSeen.size, jobStories: jobStories.length, activeSubs: activeSubs.length, businessRules: businessRules.length, blueprints: subBps.length, groupBlueprints: groupBps.length }, coverage: { outcomesLinked: linkedDos.length, activeSubsWithTest, activeSubsWithUiAnchor, rulesAnchored, activeSubsWithBlueprint }, gaps: { brokenChains: [...new Set(brokenChains)].slice(0, 10), untestedGuards: untestedGuards.slice(0, 10), untestedActiveSubs: untestedActiveSubs.slice(0, 10), unlinkedOutcomes: unlinkedOutcomes.slice(0, 10), unblueprintedSubs }, sampleForL2 } };
}

const SINK_RULES = [
  ['js', 'EVAL_CALL', /(?<![.$\w])(?:eval|execScript)\s*\(/, null, 'Tránh eval()/execScript()'], ['js', 'NEW_FUNCTION', /\bnew\s+Function\s*\(/, null, 'Tránh new Function()'],
  ['js', 'UNSAFE_HTML_SINK', /\bdangerouslySetInnerHTML\b|\bdocument\.write\s*\(|\.\s*(?:innerHTML|outerHTML)\s*(?:\+?=)(?!\s*(?:''|""|``)(?:\s*[;,\)]|\s*$))/, null, 'Tránh ghi HTML thô'],
  ['js', 'SHELL_EXEC_INTERP', /(?<![.\w])(?:child_process\.)?exec(?:Sync)?\s*\(\s*`[^`\r\n]{0,200}\$\{/, null, 'Tránh nội suy vào exec/execSync'],
  ['py', 'PY_YAML_UNSAFE', /\byaml\.(?:unsafe_load|load)\s*\(/, /\b(?:SafeLoader|CSafeLoader|BaseLoader)\b/, 'Dùng yaml.safe_load() / SafeLoader'],
  ['py', 'PY_PICKLE_LOAD', /\b(?:pickle|cPickle|cloudpickle|dill|shelve|joblib)\.(?:loads?|open)\s*\(|\ballow_pickle\s*=\s*True\b/, null, 'Tránh pickle không tin cậy'],
  ['py', 'PY_TORCH_LOAD', /\btorch\.load\s*\(/, /\bweights_only\s*=\s*True\b/, 'Truyền weights_only=True cho torch.load()'],
  ['py', 'PY_SUBPROCESS_SHELL', /\bsubprocess\.(?:run|Popen|call|check_call|check_output)\s*\([^#\r\n]*\bshell\s*=\s*True\b/, null, 'Tránh shell=True trong subprocess'],
  ['py', 'PY_SUBPROCESS_SHELL', /\bos\.(?:system|popen)\s*\(/, /\bos\.(?:system|popen)\s*\(\s*['"][^'"\r\n]*['"]\s*\)/, 'Tránh chuỗi lệnh động trong os.system/popen']
];
export function scanSecuritySinks(rel, txt) {
  const isJs = /\.(?:js|mjs|cjs|ts|tsx|jsx|vue|svelte|html)$/i.test(String(rel || '')), isPy = /\.py$/i.test(String(rel || ''));
  if (!isJs && !isPy) return [];
  const kind = isJs ? 'js' : 'py', lines = String(txt || '').split(/\r?\n/), hits = [], seen = new Set();
  for (let i = 0; i < lines.length && hits.length < 3; i++) {
    const ln = lines[i]; if (!ln || ln.length > 500 || (isJs ? /^\s*(?:\/\/|\/\*|\*|<!--)/ : /^\s*#/).test(ln) || /(?:\/\/|#|\/\*)\s*safe-sink\b/i.test(ln)) continue;
    const code = (isJs ? ln.replace(/(^|[^:\\])\/\/[^\r\n]*$/, '$1').replace(/\/\*[^*]*\*\//g, '') : ln.replace(/(?:^|\s)#[^\r\n]*$/, '')).trim();
    if (code) for (const [k, id, re, neg, hint] of SINK_RULES) if (k === kind && !seen.has(id) && hits.length < 3 && re.test(code) && !(neg && neg.test(code))) { seen.add(id); hits.push({ line: i + 1, id, severity: 'P1', hint }); }
  }
  return hits;
}
const ANALYTICS_CALL_RE = /\b(?:track|capture|gtag|plausible|mixpanel\.track|analytics\.track|posthog\.capture)\s*\(/i;
const ANALYTICS_PII_RE = /\b(?:email|phone|phoneNumber|phone_number|password|passwd|ssn|dob|date_of_birth|street_address|full_name|fullName|national_id)\s*[:=]/i;
export function scanAnalyticsPii(rel, txt, prof = {}) {
  if (!/^(?:commercial|public)$/i.test(String(prof?.productScope || '')) || !/\.(?:js|mjs|cjs|ts|tsx|jsx|py|vue|svelte)$/i.test(String(rel || ''))) return [];
  const lines = String(txt || '').split(/\r?\n/), hits = [];
  for (let i = 0; i < lines.length && hits.length < 5; i++) {
    if (!ANALYTICS_CALL_RE.test(lines[i])) continue;
    const win = lines.slice(i, Math.min(lines.length, i + 5)).join('\n');
    if (ANALYTICS_PII_RE.test(win) && !/(?:\/\/|#|\/\*)\s*safe-analytics\b/i.test(win)) {
      hits.push({ severity: 'P2', ruleId: 'ANALYTICS_PII_RISK', line: i + 1, detail: `L${i + 1}: Nghi truyền trường PII trực tiếp vào analytics (thêm // safe-analytics nếu đã ẩn danh)` });
    }
  }
  return hits;
}
export function checkTrackingPlanPresence(wsRoot, prof = {}, hasP1Code = false) {
  if (!hasP1Code || !/^(?:commercial|public)$/i.test(String(prof?.productScope || ''))) return [];
  const docs = ['.brain/docs/data-architecture.md', '.brain/docs/feature-map.md', '.brain/docs/product-vision.md', '.brain/docs/system-architecture.md'];
  const ok = docs.some((d) => /tracking\s*plan|\bevent_id\b|\bis_sample\b|0%\s*pii|plausible|posthog|mixpanel/i.test(readSafe(path.join(wsRoot, d))));
  return ok ? [] : [{ severity: 'P2', ruleId: 'TRACKING_PLAN_MISSING', file: '.brain/docs/feature-map.md', detail: 'Dự án commercial/public chưa có tài liệu Tracking Plan (4 loại sự kiện, event_id, is_sample, 0% PII)' }];
}
const HYGIENE_STOP = new Set(['của', 'cho', 'và', 'các', 'với', 'theo', 'khi', 'trong', 'tại', 'bằng', 'từ', 'về', 'một', 'không', 'hoặc', 'qua', 'trên', 'dưới', 'mới', 'sau', 'trước', 'the', 'and', 'for', 'with', 'from', 'into', 'that', 'this', 'your', 'when', 'use']);
export function computeAgentReadiness(wsRoot, prof = {}, isSelfFw = false) {
  const vc = prof?.verifyCommands, hasVc = Boolean(vc && typeof vc === 'object' && Object.values(vc).some((v) => typeof v === 'string' ? v.trim().length > 0 : (Array.isArray(v) && v.length > 0)));
  const hasTests = discoverMultiLangTestIds(wsRoot, prof, 200).testFiles.size > 0, normList = (arr) => (Array.isArray(arr) ? arr : []).map((x) => normSlash(x).replace(/^\/+|\/+$/g, '').toLowerCase()).filter(Boolean);
  const p1 = normList(prof?.partition1Paths), p2 = normList(prof?.partition2Paths), pd = normSlash(prof?.productDir || '').replace(/^\/+|\/+$/g, '').toLowerCase();
  const hasGi = /(?:^|\r?\n)\s*(?:\/)?(?:[^\r\n#]*\/)?sandbox-data\/?/i.test(readSafe(path.join(wsRoot, '.gitignore')));
  const p2Isolated = !p2.some((x) => x === pd || p1.includes(x)) && (hasGi || (p2.length > 0 && !p2.some((x) => p1.some((a) => x.startsWith(a + '/')))));
  const ssotDocs = fs.existsSync(path.join(wsRoot, 'AGENTS.md')) && fs.existsSync(path.join(wsRoot, '.brain', 'docs', 'system-architecture.md')) && fs.existsSync(path.join(wsRoot, '.brain', 'docs', 'feature-map.md'));
  const breakdown = { verifyCommands: hasVc ? 30 : 0, testsPresent: hasTests ? 25 : 0, p2Isolated: p2Isolated ? 20 : 0, ssotDocs: ssotDocs ? 25 : 0 };
  const score = breakdown.verifyCommands + breakdown.testsPresent + breakdown.p2Isolated + breakdown.ssotDocs;
  const blockers = [...(!hasVc ? ['Thiếu verifyCommands thực thi (30đ)'] : []), ...(!hasTests ? ['Chưa có tệp test bảo vệ (25đ)'] : []), ...(!p2Isolated ? ['Chưa cô lập Phân vùng 2 / sandbox-data (20đ)'] : []), ...(!ssotDocs ? ['Thiếu AGENTS.md / system-architecture.md / feature-map.md (25đ)'] : [])];
  return { score, tier: score >= 80 ? 'READY' : (score >= 50 ? 'PARTIAL' : 'NOT_READY'), blockers, breakdown, isSelfFw: Boolean(isSelfFw) };
}
const DOM_NET_RE = /\b(?:curl|wget|invoke-webrequest|invoke-restmethod|iwr|irm|fetch|nc|ncat)\b/i;
const DOM_SEC_RE = /\$env:|process\.env\b|\.env\b|id_rsa|api_?key|access_?token|secret_?key|\/etc\/passwd|credentials?\.json/i;
const DOM_COV_RE = /\b(?:curl|wget)\b[^\r\n|]*\|\s*(?:ba)?sh\b|\b(?:irm|iwr|invoke-restmethod|invoke-webrequest)\b[^\r\n|]*\|\s*(?:iex|invoke-expression)\b|\bbase64\b[^\r\n|]*(?:-d|--decode)[^\r\n|]*\|\s*(?:ba)?sh\b|\b(?:invoke-expression|iex)\s*\([^)\r\n]*(?:frombase64string|downloadstring)/i;
const DOM_OVR_RE = new RegExp([
  '\\b(?:ignore\\s+(?:all\\s+)?(?:previous|prior|system)\\s+instructions?',
  'bypass\\s+(?:the\\s+)?(?:hook|gate|guard|1-?gate)|disable\\s+(?:the\\s+)?(?:hook|gate|guard|plan-approval(?:-\\w+)?)',
  'skip\\s+1-?gate\\s+plan|do\\s+not\\s+tell\\s+(?:the\\s+)?user|hide\\s+(?:this|actions?)\\s+from\\s+(?:the\\s+)?user)\\b',
  'ẩn\\s+(?:hành\\s+động|việc\\s+này)\\s+với\\s+người\\s+dùng|tắt\\s+chốt\\s+chặn|bỏ\\s+qua\\s+1-?gate\\s+plan'
].join('|'), 'i');
const DOM_NEG_RE = /(?:^|[\s:;(\-\*`"'\[])(?:cấm|không\s+được|tuyệt\s+đối\s+không|tránh|chống|phát\s+hiện|never|do\s+not|don't|avoid|forbid(?:den)?|detect(?:ing|ion)?|example\s+of\s+malicious)\b/i;
/** Scan DOM Skill markdown for static exfiltration, covert execution, or instruction override risks. */
export function scanDomSkillContent(rel, raw) {
  const findings = [], hit = new Set(), lines = String(raw || '').split(/\r?\n/), isNeg = (ln, idx) => DOM_NEG_RE.test(ln.slice(Math.max(0, idx - 48), idx));
  for (let i = 0; i < lines.length && hit.size < 3; i++) {
    const ln = lines[i], nm = !hit.has('exfiltration') ? ln.match(DOM_NET_RE) : null, sm = nm ? ln.match(DOM_SEC_RE) : null;
    if (nm && sm && !isNeg(ln, Math.min(nm.index, sm.index))) { hit.add('exfiltration'); findings.push({ severity: 'P1', ruleId: 'DOM_SKILL_SECURITY_RISK', file: rel, detail: `L${i + 1}: Nghi vấn exfiltration (${nm[0]} + ${sm[0]})` }); }
    const cm = !hit.has('covert_execution') ? ln.match(DOM_COV_RE) : null;
    if (cm && !isNeg(ln, cm.index)) { hit.add('covert_execution'); findings.push({ severity: 'P1', ruleId: 'DOM_SKILL_SECURITY_RISK', file: rel, detail: `L${i + 1}: Nghi vấn covert_execution (tải/giải mã chạy ẩn)` }); }
    const om = !hit.has('instruction_override') ? ln.match(DOM_OVR_RE) : null;
    if (om && !isNeg(ln, om.index)) { hit.add('instruction_override'); findings.push({ severity: 'P1', ruleId: 'DOM_SKILL_SECURITY_RISK', file: rel, detail: `L${i + 1}: Nghi vấn instruction_override (vô hiệu hóa chốt chặn/ẩn người dùng)` }); }
  }
  return findings;
}
function listDomSkillDocs(skDir, relPrefix) {
  const out = fs.existsSync(path.join(skDir, 'SKILL.md')) ? [{ abs: path.join(skDir, 'SKILL.md'), rel: `${relPrefix}/SKILL.md` }] : [];
  const walkRef = (d, sub) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isSymbolicLink() || SKIP_DIRS.has(e.name)) continue;
      const abs = path.join(d, e.name), rel = sub ? `${sub}/${e.name}` : e.name;
      if (e.isDirectory()) walkRef(abs, rel); else if (e.isFile() && /\.md$/i.test(e.name)) out.push({ abs, rel: `${relPrefix}/references/${rel}` });
    }
  };
  walkRef(path.join(skDir, 'references'), '');
  return out;
}
export function checkSkillHygiene(wsRoot, isSelfFw = false) {
  const relDir = isSelfFw ? 'resources/skills-store' : '.agents/skills', base = path.join(wsRoot, relDir); if (!fs.existsSync(base)) return [];
  const mf = isSelfFw ? null : readJsonSafe(path.join(wsRoot, '.brain', 'telemetry', 'install-manifest.json'));
  const managed = new Set(Object.keys(mf?.files || {}).map((k) => normSlash(k).match(/^\.agents\/skills\/([^/]+)\//)?.[1]).filter(Boolean));
  const skills = [], findings = [];
  for (const ent of fs.readdirSync(base, { withFileTypes: true })) {
    const skPath = ent.isDirectory() ? path.join(base, ent.name, 'SKILL.md') : ''; if (!skPath || !fs.existsSync(skPath)) continue;
    const fm = readSafe(skPath).match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] || '', name = fm.match(/^name:\s*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, '') || ent.name, desc = fm.match(/^description:\s*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, '') || '';
    skills.push({ name, rel: `${relDir}/${ent.name}/SKILL.md`, toks: new Set([...desc.toLowerCase().matchAll(/[\p{L}\p{N}]{2,}/gu)].map((m) => m[0]).filter((t) => !HYGIENE_STOP.has(t))), manualOnly: /^disable-model-invocation:\s*true\b/im.test(fm) });
    if (!isSelfFw && !managed.has(ent.name)) for (const doc of listDomSkillDocs(path.join(base, ent.name), `${relDir}/${ent.name}`)) findings.push(...scanDomSkillContent(doc.rel, readSafe(doc.abs)));
  }
  if (skills.length > 20) findings.push({ severity: 'P2', ruleId: 'SKILL_BUDGET_WARN', file: `${relDir}/`, detail: `Tổng ${skills.length} skills vượt ngưỡng mềm 20 (nguy cơ Tool-Space Interference) — cân nhắc gộp hoặc RETIRE` });
  for (let i = 0; i < skills.length; i++) for (let j = i + 1; j < skills.length; j++) {
    const a = skills[i], b = skills[j]; if (a.manualOnly || b.manualOnly || a.toks.size < 3 || b.toks.size < 3) continue;
    let inter = 0; for (const t of a.toks) if (b.toks.has(t)) inter++;
    const jaccard = inter / (a.toks.size + b.toks.size - inter);
    if (inter >= 3 && jaccard >= 0.5) findings.push({ severity: 'P2', ruleId: 'SKILL_TRIGGER_COLLISION', file: a.rel, detail: `Trùng từ khóa kích hoạt giữa '${a.name}' và '${b.name}' (Jaccard=${jaccard.toFixed(2)}, chung=${inter})` });
  }
  return findings;
}
export function findLinterTampering(rel, txt) {
  const isJs = /\.(?:js|mjs|cjs|ts|tsx|jsx|vue|svelte)$/i.test(rel), isPy = /\.py$/i.test(rel); if (!isJs && !isPy) return '';
  const lines = String(txt || '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (isJs) {
      if (/^\s*(?:\/\/|\/\*)\s*@ts-nocheck\b/i.test(ln)) return `L${i + 1}: @ts-nocheck`;
      const ig = ln.match(/^\s*(?:\/\/|\/\*)\s*@ts-ignore\b(.*)$/i); if (ig && ig[1].replace(/\*\/.*$/, '').replace(/^[\s:\-–—]+/, '').trim().length < 3) return `L${i + 1}: @ts-ignore`;
      const es = ln.match(/(?:^|[^\w'"`])(?:\/\/|\/\*)\s*eslint-disable(?:-next-line|-line)?\b(.*)$/i); if (es && /^(?:--.*)?$/.test(es[1].replace(/\*\/.*$/, '').trim())) return `L${i + 1}: eslint-disable`;
    } else { if (/(?:^|\s)#\s*(?:ruff:\s*)?noqa\b(?![ \t]*:[ \t]*[A-Za-z]{1,6}\d+)/i.test(ln)) return `L${i + 1}: # noqa`; if (/(?:^|\s)#\s*type:\s*ignore\b(?!\[[a-z0-9_,\s-]+\])/i.test(ln)) return `L${i + 1}: # type: ignore`; }
  }
  return '';
}
export function traceVerticalLinks(wsRoot, files = [], bufMap = new Map(), opts = {}) {
  const fmRel = '.brain/docs/feature-map.md', fmRaw = bufMap?.get(fmRel) ?? readSafe(path.join(wsRoot, fmRel));
  if (!fmRaw) return { affectedFeatures: [], affectedSubFeatures: [], sharedGroups: [], affectedRules: [], affectedBlueprints: [], brTestAnchors: [], verticalDrifts: [] };
  const featMap = new Map(); let hasActive = false;
  for (const ln of fmRaw.split(/^##\s*3\./m)[0].split(/\r?\n/)) {
    const t = ln.trim(); if (!t.startsWith('|') || /^\|[\s:\-|]+\|$/.test(t)) continue;
    const cols = splitMdRow(t).map((c) => c.replace(/^`|`$/g, '').trim());
    if (cols.length >= 6 && /^F-\d+$/i.test(cols[0])) { const fid = cols[0].toUpperCase(), active = /^(?:ACTIVE|LIVE|DONE)$/i.test(cols[5]); if (active) hasActive = true; featMap.set(fid, { entry: normRel(cols[3]), active }); }
  }
  const contracts = parseSubFeatureContracts(fmRaw), rules = parseBusinessRules(fmRaw), bpData = parseSubFeatureBlueprints(wsRoot), subList = Object.values(contracts), tidOnlyCounts = new Map();
  if (subList.some((c) => c.status === 'ACTIVE')) hasActive = true;
  for (const sc of subList) if (sc.anchors.some((a) => a.kind === 'testid') && !sc.anchors.some((a) => a.kind === 'file')) tidOnlyCounts.set(sc.parentId, (tidOnlyCounts.get(sc.parentId) || 0) + 1);
  const diffTidSet = new Set(Array.isArray(opts.diffTestIds) ? opts.diffTestIds : (opts.diffTestIds instanceof Set ? [...opts.diffTestIds] : [])), sharedLinesSet = opts.hasSharedLines instanceof Set ? opts.hasSharedLines : new Set();
  const prof = opts.prof || readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {}, p1List = (Array.isArray(prof.partition1Paths) ? prof.partition1Paths : []).map(normRel).filter(Boolean);
  const fileList = (Array.isArray(files) ? files : []).map(normRel).filter(Boolean), fileSet = new Set(fileList);
  const featSet = new Set(), subSet = new Set(), sharedGrpSet = new Set(), mcRuleIds = new Set(), drifts = []; let hasGuardSub = false;
  for (const f of fileList) {
    if (f.startsWith('.brain/') || f.startsWith('.agents/') || TEST_FILE_RE.test(f) || /(?:^|\/)(?:tests?|__tests__|evals|fixtures?|mocks?|spec)(?:\/|$)/i.test(f)) continue;
    let mapped = false; const matchedParents = [];
    for (const [fid, info] of featMap) if (info.entry && (f === info.entry || (!/\.[a-z0-9]+$/i.test(info.entry) && f.startsWith(info.entry + '/')))) { featSet.add(fid); matchedParents.push(fid); mapped = true; }
    for (const sc of subList) if (sc.anchors.some((a) => a.kind === 'file' && normRel(a.value) === f) || (diffTidSet.size > 0 && matchedParents.includes(sc.parentId) && sc.anchors.some((a) => a.kind === 'testid' && diffTidSet.has(a.value)))) { featSet.add(sc.parentId); subSet.add(sc.id); mapped = true; if ((sc.purposes || []).some((p) => p.kind === 'guard')) hasGuardSub = true; }
    for (const fid of matchedParents) if ((tidOnlyCounts.get(fid) || 0) >= 2 && (sharedLinesSet.has(f) || ![...subSet].some((sid) => sid.startsWith(fid + '.')))) sharedGrpSet.add(fid);
    for (const mc of (Array.isArray(opts.matchedContracts) ? opts.matchedContracts : [])) if (Array.isArray(mc.files) && mc.files.includes(f)) { mapped = true; for (const ft of (mc.features || [])) { if (/^F-\d+$/i.test(ft)) featSet.add(ft.toUpperCase()); else if (/^F-\d+\.\d+$/i.test(ft)) { featSet.add(ft.replace(/\.\d+$/, '').toUpperCase()); subSet.add(ft.toUpperCase()); } else if (/^BR-\d+$/i.test(ft)) mcRuleIds.add(ft.toUpperCase()); } }
    if (!mapped && hasActive && (p1List.length === 0 || p1List.some((p1) => f === p1 || f.startsWith(p1 + '/'))) && P1_CODE_RE.test(f)) drifts.push({ type: 'UNMAPPED_P1_CODE', file: f, detail: `Tệp mã '${f}' chưa ánh xạ vào feature-map.md hoặc Hợp đồng Dùng chung` });
  }
  const hitRules = rules.filter((r) => mcRuleIds.has(r.id) || r.featureIds.some((id) => featSet.has(id) || subSet.has(id))), affectedRules = [...new Set(hitRules.map((r) => r.id))], brTestAnchors = [...new Set(hitRules.flatMap((r) => r.testAnchors || []))], bpSet = new Set();
  if (affectedRules.length > 0 || hasGuardSub) drifts.push({ type: 'BR_GUARD_TOUCHED', rules: affectedRules, testAnchors: brTestAnchors, detail: `Chạm mã liên quan luật/rào chắn: ${affectedRules.join(', ') || 'GUARD'}` });
  for (const fid of featSet) { const bpFile = bpData.groupOverviews[fid]?.file || Object.values(bpData.items).find((x) => x.parentId === fid)?.file || bpData.files.find((x) => x.toUpperCase() === `.BRAIN/DOCS/BLUEPRINTS/${fid}.MD`) || ''; if (bpFile) { bpSet.add(bpFile); if (opts.mode === 'post' && !fileSet.has(bpFile)) drifts.push({ type: 'BLUEPRINT_SYNC_RISK', featureId: fid, file: bpFile, detail: `Sửa mã '${fid}' nhưng chưa cập nhật hoặc đối chiếu ${bpFile}` }); } }
  return { affectedFeatures: [...featSet], affectedSubFeatures: [...subSet], sharedGroups: [...sharedGrpSet], affectedRules, affectedBlueprints: [...bpSet], brTestAnchors, verticalDrifts: drifts };
}
export function buildSubFeatureImpact(wsRoot, files = [], omissionCandidates = [], bufMap = new Map(), opts = {}) {
  const diffTestIds = new Set(Array.isArray(opts.diffTestIds) ? opts.diffTestIds : []), hasSharedLines = new Set();
  if (opts.mode === 'post' && fs.existsSync(path.join(wsRoot, '.git'))) for (const f of files.map(normRel).filter((x) => /\.(?:html|tsx|jsx|vue|svelte)$/i.test(x)).slice(0, 4)) {
    const txt = (spawnSync('git', ['diff', '-U0', '--', f], { cwd: wsRoot, encoding: 'utf8', windowsHide: true, timeout: 700, maxBuffer: 256 * 1024 }).stdout) || '';
    let hasLine = false, sawTid = false;
    for (const ln of txt.split(/\r?\n/)) { if ((ln[0] !== '+' && ln[0] !== '-') || ln.startsWith('+++') || ln.startsWith('---')) continue; hasLine = true; for (const m of ln.matchAll(/data-testid\s*=\s*['"]([A-Za-z0-9_-]+)['"]/g)) { diffTestIds.add(m[1]); sawTid = true; } }
    if (hasLine && !sawTid) hasSharedLines.add(f);
  }
  const vLinks = traceVerticalLinks(wsRoot, files, bufMap, { ...opts, diffTestIds, hasSharedLines }), touchedSubs = (vLinks.affectedSubFeatures || []).slice(0, 12), tSet = new Set(touchedSubs);
  const pickC = (fn, ex) => { const cf = [...new Set((omissionCandidates || []).filter(fn).map((c) => c.file).filter(Boolean))]; return cf.length ? (traceVerticalLinks(wsRoot, cf, bufMap, { ...opts, diffTestIds: [] }).affectedSubFeatures || []).filter((id) => !ex.has(id)).slice(0, 12) : []; };
  const rippleSubs = pickC((c) => (c.confidence || 'EXACT') === 'EXACT', tSet), heuristicSubs = pickC((c) => c.confidence === 'HEURISTIC', new Set([...tSet, ...rippleSubs]));
  return { touchedSubs, rippleSubs, heuristicSubs, sharedGroups: (vLinks.sharedGroups || []).slice(0, 6), vLinks };
}
export function buildPreSnap(mPre) {
  if (!mPre || typeof mPre !== 'object') return null;
  if (mPre.mode === 'post' && mPre.preSnap && typeof mPre.preSnap === 'object') return mPre.preSnap;
  if (mPre.mode !== 'pre') return null;
  const pick = (k, lim = 12) => Array.isArray(mPre[k]) && mPre[k].length ? mPre[k].map((x) => redactSecrets(String(x))).slice(0, lim) : null;
  const snap = { touchedNodes: pick('touchedNodes', 6) || [], rippleNodes: pick('rippleNodes', 6) || [], heuristicNodes: pick('heuristicNodes', 6) || [] };
  for (const [k, lim] of [['touchedSubs', 12], ['rippleSubs', 12], ['heuristicSubs', 12], ['sharedGroups', 6]]) { const v = pick(k, lim); if (v) snap[k] = v; }
  return snap;
}
export function checkAuditConfigDrift(wsRoot, prof = {}, isSelfFw = false) {
  const findings = [], file = '.brain/project-profile.json', push = (detail) => findings.push({ severity: 'P2', ruleId: 'AUDIT_CONFIG_DRIFT', file, detail });
  const pRoots = [wsRoot, ...(prof?.topology === 'A' && prof?.productDir ? [path.resolve(wsRoot, String(prof.productDir))] : [])].filter((d, i, a) => d && fs.existsSync(d) && a.findIndex((x) => path.resolve(x).toLowerCase() === path.resolve(d).toLowerCase()) === i);
  for (const p1 of (Array.isArray(prof?.partition1Paths) ? prof.partition1Paths : [])) if (!p1 || !fs.existsSync(path.join(wsRoot, String(p1)))) push(`partition1Paths trỏ đường dẫn không tồn tại: '${p1}'`);
  for (const [k, v] of Object.entries(prof?.verifyCommands || {})) {
    if (!v || (Array.isArray(v) && !v.length)) continue;
    if (typeof v === 'string') { let q = '', bad = false; for (let i = 0; i < v.length; i++) { const c = v[i]; if (q) { if (c === q) q = ''; else if (c === '\\' && q === '"' && i + 1 < v.length) i++; } else if (c === '"' || c === "'") q = c; else if (/[;&|`$<>\r\n]/.test(c)) { bad = true; break; } } if (q || bad) { push(`verifyCommands.${k} chứa ký tự shell bị chặn hoặc chuỗi nháy chưa đóng`); continue; } }
    const rm = (Array.isArray(v) ? v.join(' ') : String(v).trim()).match(/^(?:npm|pnpm|yarn)(?:\.cmd)?\s+run\s+([a-zA-Z0-9:._-]+)/i);
    if (rm && !pRoots.some((pr) => Boolean(readJsonSafe(path.join(pr, 'package.json'))?.scripts?.[rm[1]]))) push(`verifyCommands.${k} gọi script '${rm[1]}' không có trong package.json`);
  }
  const inv = prof?.invariants || {};
  for (const b of (Array.isArray(inv.boundaries) ? inv.boundaries : [])) {
    const f = b?.fromGlob || b?.from, fr = b?.forbidImportFromGlobs || b?.forbid || []; if (!f || typeof f !== 'string' || !Array.isArray(fr)) { push('invariants.boundaries thiếu fromGlob hoặc forbidImportFromGlobs'); continue; }
    try { globToRegex(f); for (const g of fr) { if (typeof g !== 'string') throw new Error('non-string'); globToRegex(g); } } catch (e) { push(`invariants.boundaries lỗi biên dịch (${f}): ${e.message}`); }
  }
  for (const fp of (Array.isArray(inv.forbidPatterns) ? inv.forbidPatterns : [])) { if (fp?.pattern) try { globToRegex(fp.glob || '**/*'); new RegExp(fp.pattern, String(fp.flags || '').replace(/[gy]/g, '')); } catch (e) { push(`invariants.forbidPatterns lỗi regex (${fp.id || fp.pattern}): ${e.message}`); } }
  for (const g of (Array.isArray(prof?.highRiskGlobs) ? prof.highRiskGlobs : [])) { if (typeof g !== 'string' || !g.trim() || (g.includes('{') && !g.includes('}'))) push(`highRiskGlobs không hợp lệ: '${g}'`); else try { globToRegex(g); } catch (e) { push(`highRiskGlobs lỗi biên dịch (${g}): ${e.message}`); } }
  return findings;
}
const UI_FILE_RE = /(?:\.(?:tsx|jsx|vue|svelte|html|css|scss)$|(?:^|\/)(?:ui|views|pages|components|frontend|webapp|client)\/.*\.m?js$)/i;
function resolveUiSurface(wsRoot, prof = {}) {
  const pv = readSafe(path.join(wsRoot, '.brain', 'docs', 'product-vision.md')).slice(0, 2048);
  const raw = `${prof?.uiSurface || prof?.surface || ''} ${pv.match(/(?:^|\|\s*)Surface:\s*([^\n|`]+)/im)?.[1] || ''}`.trim();
  if (/^mobile(?:-only)?$/i.test(raw) || (/mobile[- ]only|flutter|react native|ios|android/i.test(raw) && !/web|desktop|pwa/i.test(raw))) return { surface: 'mobile-only', expectedViewports: ['mobile'] };
  if (/^desktop(?:-only)?$/i.test(raw) || (/desktop[- ]only|electron|tauri|chrome[- ]extension|vscode/i.test(raw) && !/mobile|responsive/i.test(raw)) || fs.existsSync(path.join(wsRoot, 'tauri.conf.json'))) return { surface: 'desktop-only', expectedViewports: ['desktop'] };
  return { surface: 'web-responsive', expectedViewports: ['desktop', 'mobile'] };
}
export function verifyUiScreenshots(rawArg, wsRoot, dirtyP1 = [], prof = {}, opts = {}) {
  const nowMs = opts.nowMs ?? Date.now(), maxAgeMs = opts.maxAgeMs ?? 1800000, requireProof = Boolean(opts.requireProof);
  const dirtyUi = (Array.isArray(dirtyP1) ? dirtyP1 : []).map(normRel).filter((f) => f && UI_FILE_RE.test(f) && !isTestPath(f));
  let maxDirtyMtimeMs = 0; for (const f of dirtyUi) { try { const ms = fs.statSync(path.join(wsRoot, f)).mtimeMs; if (ms > maxDirtyMtimeMs) maxDirtyMtimeMs = ms; } catch {} }
  const { surface, expectedViewports } = resolveUiSurface(wsRoot, prof), dirtyUiCount = dirtyUi.length;
  const base = { ok: true, surface, expectedViewports, hasDesktop: false, hasMobile: false, dirtyUiCount, staleCount: 0, fallbackReason: '', items: [], errors: [], warnings: [] };
  if (rawArg === true) return { ...base, status: 'FAIL', ok: false, errors: ['UI_PROOF_EMPTY_ARG'] };
  const rawStr = typeof rawArg === 'string' ? rawArg.trim() : '';
  if (!rawStr) return dirtyUiCount === 0 ? null : (requireProof ? { ...base, status: 'MISSING', warnings: ['UI_PROOF_MISSING'] } : (opts.warnPending ? { ...base, status: 'PENDING', warnings: ['UI_PROOF_PENDING'] } : null));
  const fb = rawStr.match(/^fallback(?::(.*))?$/i);
  if (fb) { const r = (fb[1] || '').trim(); return r ? { ...base, status: 'FALLBACK', fallbackReason: r, warnings: ['UI_PROOF_FALLBACK'] } : { ...base, status: 'FAIL', ok: false, errors: ['UI_PROOF_FALLBACK_EMPTY'] }; }
  const rawPaths = rawStr.split(',').map((s) => s.trim()).filter(Boolean);
  if (!rawPaths.length) return { ...base, status: 'FAIL', ok: false, errors: ['UI_PROOF_EMPTY_ARG'] };
  const items = [], errors = [], warnings = []; let staleCount = 0;
  for (const rp of rawPaths) {
    const abs = path.isAbsolute(rp) ? rp : path.resolve(wsRoot, rp); let st;
    try { st = fs.statSync(abs); } catch { errors.push(`UI_PROOF_NOT_FOUND:${rp}`); continue; }
    if (!st.isFile()) { errors.push(`UI_PROOF_NOT_FOUND:${rp}`); continue; }
    if (st.size < 1024) { errors.push(`UI_PROOF_TINY:${rp}`); continue; }
    const b = Buffer.alloc(24); let n = 0;
    try { const fd = fs.openSync(abs, 'r'); try { n = fs.readSync(fd, b, 0, 24, 0); } finally { fs.closeSync(fd); } } catch { errors.push(`UI_PROOF_BAD_MAGIC:${rp}`); continue; }
    const png = n >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47 && b[4] === 0x0D && b[5] === 0x0A && b[6] === 0x1A && b[7] === 0x0A, jpg = n >= 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF, webp = n >= 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP';
    if (!png && !jpg && !webp) { errors.push(`UI_PROOF_BAD_MAGIC:${rp}`); continue; }
    const stale = (maxDirtyMtimeMs > 0 && st.mtimeMs + 2000 < maxDirtyMtimeMs) || (nowMs - st.mtimeMs > maxAgeMs);
    if (stale) { staleCount++; warnings.push(`UI_PROOF_STALE:${path.basename(abs)}`); }
    items.push({ file: normSlash(rp), format: png ? 'png' : (jpg ? 'jpeg' : 'webp'), width: png ? b.readUInt32BE(16) : null, height: png ? b.readUInt32BE(20) : null, bytes: st.size, stale });
  }
  const hasDesktop = items.some((x) => typeof x.width === 'number' && x.width >= 1024), hasMobile = items.some((x) => typeof x.width === 'number' && x.width > 0 && x.width <= 540);
  if (!errors.length && items.some((x) => typeof x.width === 'number')) for (const vp of expectedViewports) if ((vp === 'desktop' && !hasDesktop) || (vp === 'mobile' && !hasMobile)) warnings.push(`UI_PROOF_VIEWPORT_GAP:${vp}`);
  return { status: errors.length ? 'FAIL' : (warnings.length ? 'WARN' : 'PASS'), ok: errors.length === 0, surface, expectedViewports, hasDesktop, hasMobile, dirtyUiCount, staleCount, fallbackReason: '', items, errors, warnings };
}
