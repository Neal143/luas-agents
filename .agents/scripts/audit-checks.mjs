// AI-Native Lean Core - Lazy Audit & Consistency Engine (0 npm deps, Read-Only Default)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  normSlash, readJsonSafe, writeAtomic, withFileLock, splitMdRow, redactSecrets, scanSecretsInText, resolveGitContext, isLabProject, isLabPath, isEphemeralWorkspace, sha256Hex, checkMermaidNodeParity, FW_SSOT, CORE_SCRIPTS, isSelfFwRoot
} from './core-utils.mjs';
import { runGateSync, runDoctor, detectPlatformDrift } from './gate-checks.mjs';

let _auditIntent = null; try { _auditIntent = await import('./audit-intent.mjs'); } catch {}
let _impactEngine = null; try { _impactEngine = await import('./impact-engine.mjs'); } catch {}
const HISTORY_HEAD_RE = /^##\s+(?:\d+\.\s*)?(?:Nhật\s*ký|Lịch\s*sử|Changelog|History|Archived|Các\s*Chặng\s*Đã\s*Lưu|Resolved\s*&\s*Dismissed)/i;
const RETIRED_DEFAULTS = [
  { label: 'Rule 6/7/12/13', re: /\bRule\s*(?:6|7|12|13)\b/gi }, { label: 'all_nodes.md', re: /\ball_nodes\.md\b/gi },
  { label: 'Shared-Doc JIT Merge Guard', re: /\bShared-Doc\s+JIT\s+Merge\s+Guard\b/gi }, { label: '$watchPaths', re: /\$watchPaths\b/g },
  { label: '.ps1 / $env:USERPROFILE', re: /\b[a-z0-9_-]+\.ps1\b|\$env:USERPROFILE|\b(?:powershell|pwsh)\s+-(?:File|ExecutionPolicy|Command)\b/gi }
];
const NEGATION_RE = /(?:0%|cấm|không|xóa|loại\s*bỏ|thay\s*thế|đã\s*xóa|miễn|bỏ|tuyệt\s*đối\s*không|never|no|without)\s+[^.\n]{0,45}$/i;

function stripExcludedMd(raw, opts = {}) {
  const lines = String(raw || '').split(/\r?\n/), kept = [], fences = [];
  let inHist = false, inFence = false, fenceLang = '', fenceBuf = [];
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i], t = ln.trim();
    if (!inFence && t.startsWith('```')) { if (t.slice(3).includes('```')) continue; inFence = true; fenceLang = t.slice(3).trim().split(/\s+/)[0].toLowerCase(); fenceBuf = []; continue; }
    if (inFence) { if (t.startsWith('```')) { fences.push({ lang: fenceLang, code: fenceBuf.join('\n'), line: i + 1 }); inFence = false; } else fenceBuf.push(ln); continue; }
    if (/^##\s+/.test(t)) inHist = opts.onlyHeadingsRe ? (!opts.onlyHeadingsRe.test(t) && !/^##\s*1\./.test(t)) : HISTORY_HEAD_RE.test(t);
    if (!inHist) kept.push({ line: i + 1, text: ln });
  }
  return { lines: kept, fences };
}

const readBufSafe = (p) => { try { return fs.readFileSync(p); } catch { return null; } };
const readTxtSafe = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };
function walkFiles(dir, out = [], base = dir) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (FW_SSOT.SKIP_DIRS.has(ent.name) || ent.isSymbolicLink()) continue;
    const fp = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(fp, out, base);
    else if (ent.isFile()) out.push({ abs: fp, rel: normSlash(path.relative(base, fp)) });
  }
  return out;
}

/** Check SHA256 parity, frontmatter contracts, cockpit XSS/CDN hygiene, and telemetry leaks. */
export function checkFrameworkParity(wsRoot, prof = {}, isSelfFw = false, opts = {}) {
  const findings = [], add = (severity, ruleId, file, detail) => findings.push({ severity, ruleId, file, detail });
  const mf = isSelfFw ? null : readJsonSafe(path.join(wsRoot, '.brain/telemetry/install-manifest.json'));
  if (isSelfFw && !opts.skipSelfSyncable) {
    const cmpPair = (srcRel, dstRel) => {
      const sBuf = readBufSafe(path.join(wsRoot, srcRel)); if (!sBuf) return;
      const dBuf = readBufSafe(path.join(wsRoot, dstRel));
      if (!dBuf) add('P0', 'SHA_PARITY_MISSING', dstRel, `Thiếu bản đồng bộ từ ${srcRel}`);
      else if (Buffer.compare(sBuf, dBuf) !== 0) add('P0', 'SHA_PARITY_MISMATCH', dstRel, `Lệch nội dung với ${srcRel}`);
    };
    cmpPair('resources/hooks-store/hooks.json', '.agents/hooks.json');
    cmpPair('resources/telemetry-store/cockpit.html', '.brain/telemetry/cockpit.html');
    for (const f of walkFiles(path.join(wsRoot, 'resources/rules-store'))) if (f.rel !== 'ps1-encoding.md') cmpPair(`resources/rules-store/${f.rel}`, `.agents/rules/${f.rel}`);
    for (const f of walkFiles(path.join(wsRoot, 'resources/skills-store'))) cmpPair(`resources/skills-store/${f.rel}`, `.agents/skills/${f.rel}`);
    for (const f of walkFiles(path.join(wsRoot, 'resources/agents-store'))) cmpPair(`resources/agents-store/${f.rel}`, `.agents/agents/${f.rel}`);
    for (const s of CORE_SCRIPTS) {
      const wp = path.join(wsRoot, '.agents/scripts', s);
      if (!fs.existsSync(wp)) add('P0', 'CORE_WRAPPER_MISSING', `.agents/scripts/${s}`, 'Thiếu wrapper script lõi');
      else if (!readTxtSafe(wp).includes(`resources/hooks-store/scripts/${s}`)) add('P0', 'CORE_WRAPPER_INVALID', `.agents/scripts/${s}`, 'Wrapper không trỏ đúng resources/hooks-store/scripts/');
    }
    const coreSet = new Set(CORE_SCRIPTS), labKeep = isLabPath(wsRoot) ? FW_SSOT.LAB_KEEP : null;
    for (const [dRel, msg] of [['resources/hooks-store/scripts', 'Script lõi chưa đăng ký trong FW_SSOT.CORE_SCRIPTS'], ['.agents/scripts', 'Wrapper thừa ngoài FW_SSOT.CORE_SCRIPTS']]) {
      const absD = path.join(wsRoot, dRel);
      if (!fs.existsSync(absD)) continue;
      for (const e of fs.readdirSync(absD, { withFileTypes: true })) if (e.isFile() && e.name.endsWith('.mjs') && !coreSet.has(e.name) && !labKeep?.has(e.name)) add('P0', 'CORE_SCRIPT_REGISTRY_DRIFT', `${dRel}/${e.name}`, msg);
    }
  } else if (!isSelfFw && mf && !fs.existsSync(path.join(wsRoot, '.agents/scripts/audit-checks.mjs'))) {
    add('P1', 'AUDIT_MODULE_NOT_SYNCED', '.agents/scripts/audit-checks.mjs', 'Dự án con chưa được đồng bộ audit-checks.mjs');
  }
  const agPath = path.join(wsRoot, 'AGENTS.md'), hasAg = fs.existsSync(agPath);
  const managedSkills = new Set(Object.keys(mf?.files || {}).map((k) => normSlash(k).match(/^\.agents\/skills\/([^/]+)\//)?.[1]).filter(Boolean));
  const skillCorpus = hasAg ? (readTxtSafe(agPath) + (isSelfFw ? '\n' + readTxtSafe(path.join(wsRoot, 'resources/rules-store/core-kernel.md')) : '')) : '';
  const skillRoot = path.join(wsRoot, isSelfFw ? 'resources/skills-store' : '.agents/skills');
  if (fs.existsSync(skillRoot)) {
    for (const ent of fs.readdirSync(skillRoot, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const skRel = `${isSelfFw ? 'resources/skills-store' : '.agents/skills'}/${ent.name}/SKILL.md`, skAbs = path.join(wsRoot, skRel);
      if (!fs.existsSync(skAbs)) { add('P1', 'SKILL_MISSING_MD', skRel, 'Thư mục skill thiếu SKILL.md'); continue; }
      const fm = fs.readFileSync(skAbs, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/);
      if (!fm) { add('P1', 'SKILL_MISSING_FRONTMATTER', skRel, 'Thiếu YAML frontmatter'); continue; }
      const nm = fm[1].match(/^name:\s*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, ''), dm = fm[1].match(/^description:\s*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, '');
      if (nm !== ent.name) add('P1', 'SKILL_NAME_MISMATCH', skRel, `name='${nm || ''}' khác thư mục '${ent.name}'`);
      if (dm && dm.length > 90) add('P1', 'YAML_DESC_LONG', skRel, `description ${dm.length} > 90 ký tự`);
      if (FW_SSOT.DESTRUCTIVE_SKILLS.has(ent.name) && !/^disable-model-invocation:\s*true\b/m.test(fm[1])) add('P1', 'DESTRUCTIVE_SKILL_UNPROTECTED', skRel, 'Thiếu disable-model-invocation: true');
      if (hasAg && (isSelfFw || !managedSkills.has(ent.name))) {
        const esc = ent.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const rx = new RegExp(`(?:^|[\\s|\`(])${isSelfFw ? '/' : '(?:/|\\.agents/skills/)'}${esc}(?![a-z0-9-])`, 'i');
        if (!rx.test(skillCorpus)) add('P2', 'ORPHAN_SKILL_UNREFERENCED', skRel, `Skill '${ent.name}' chưa được nhắc trong AGENTS.md`);
      }
      if (!isSelfFw && !managedSkills.has(ent.name)) {
        for (const sf of walkFiles(path.join(skillRoot, ent.name))) {
          if (/(?:^|\/)scripts\//i.test(sf.rel) || /\.(?:m?js|cjs|ts|py|sh|ps1|bat|cmd|exe)$/i.test(sf.rel)) add('P1', 'DOM_SKILL_EXEC_FORBIDDEN', `.agents/skills/${ent.name}/${sf.rel}`, 'DOM Skill dự án con cấm chứa scripts/ hoặc tệp thực thi');
        }
      }
    }
  }
  for (const [sub, pred] of [[isSelfFw ? 'resources/rules-store' : '.agents/rules', (r) => /\.md$/i.test(r)], [isSelfFw ? 'resources/agents-store' : '.agents/agents', (r) => /(?:^|\/)agent\.md$/i.test(r)]]) {
    for (const f of walkFiles(path.join(wsRoot, sub))) {
      if (!pred(f.rel)) continue;
      const fm = readTxtSafe(f.abs).match(/^---\r?\n([\s\S]*?)\r?\n---/);
      const dm = fm?.[1].match(/^description:\s*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, '');
      if (dm && dm.length > 90) add('P1', 'YAML_DESC_LONG', `${sub}/${f.rel}`, `description ${dm.length} > 90 ký tự`);
    }
  }
  const criticRel = isSelfFw ? 'resources/agents-store/critic-agent/agent.md' : '.agents/agents/critic-agent/agent.md';
  if (fs.existsSync(path.join(wsRoot, criticRel))) {
    const cFm = fs.readFileSync(path.join(wsRoot, criticRel), 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] || '';
    if (!/commandExecutionPolicy:\s*off/i.test(cFm) || !/inheritCustomizations:\s*false/i.test(cFm) || !/inheritMcp:\s*false/i.test(cFm)) add('P0', 'CRITIC_ISOLATION_BROKEN', criticRel, 'critic-agent thiếu khóa cô lập commandExecutionPolicy/inherit*');
  }
  const HOOK_EVENTS = ['SessionStart', 'PreToolUse', 'PostToolUse', 'PreInvocation', 'PostInvocation', 'Stop'], HOOK_KEYS = new Set(['enabled', ...HOOK_EVENTS]);
  const isPlainObj = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v));
  const hooksRel = isSelfFw ? 'resources/hooks-store/hooks.json' : '.agents/hooks.json', hooksAbs = path.join(wsRoot, hooksRel);
  let hooksObj = null;
  if (fs.existsSync(hooksAbs)) {
    try { hooksObj = JSON.parse(fs.readFileSync(hooksAbs, 'utf8')); } catch (e) { add('P0', 'HOOKS_JSON_INVALID', hooksRel, `JSON không hợp lệ: ${e.message}`); }
    if (hooksObj !== null && !isPlainObj(hooksObj)) { add('P0', 'HOOKS_JSON_INVALID', hooksRel, 'Root phải là object'); hooksObj = null; }
  }
  if (hooksObj) {
    const sDir = isSelfFw ? 'resources/hooks-store/scripts' : '.agents/scripts';
    for (const [grp, cfg] of Object.entries(hooksObj)) {
      if (!isPlainObj(cfg)) { add('P0', 'HOOKS_JSON_INVALID', hooksRel, `Group '${grp}' phải là object`); continue; }
      for (const k of Object.keys(cfg)) if (!HOOK_KEYS.has(k)) add('P1', 'HOOKS_JSON_INVALID', hooksRel, `Key lạ '${k}' trong group '${grp}'`);
      for (const k of HOOK_EVENTS) {
        if (!(k in cfg)) continue;
        if (!Array.isArray(cfg[k])) { add('P0', 'HOOKS_JSON_INVALID', hooksRel, `Event '${grp}/${k}' phải là mảng`); continue; }
        for (const ent of cfg[k]) for (const h of (Array.isArray(ent?.hooks) ? ent.hooks : (ent?.command ? [ent] : []))) {
          const m = String(h.command || '').match(/\.\/scripts\/([a-z0-9._-]+\.mjs)/i);
          if (m && !fs.existsSync(path.join(wsRoot, sDir, m[1]))) add('P0', 'HOOK_SCRIPT_MISSING', hooksRel, `Hook '${grp}/${k}' trỏ file không tồn tại: ${m[1]}`);
          if (Number(h.timeout || 0) > 30) add('P1', 'HOOK_TIMEOUT_HIGH', hooksRel, `Hook '${grp}/${k}' timeout ${h.timeout}s > 30s`);
        }
      }
    }
  }
  const ckRel = isSelfFw ? 'resources/telemetry-store/cockpit.html' : '.brain/telemetry/cockpit.html';
  const ckBuf = opts.p1BufferMap?.get(ckRel);
  if (ckBuf !== undefined || fs.existsSync(path.join(wsRoot, ckRel))) {
    const ck = ckBuf ?? fs.readFileSync(path.join(wsRoot, ckRel), 'utf8');
    if (/<(?:script|link)\b[^>]+\b(?:src|href)\s*=\s*['"]https?:\/\//i.test(ck)) add('P0', 'NO_GO2_EXTERNAL_CDN', ckRel, 'Phát hiện nạp CDN ngoài trong cockpit.html');
    if (/\bon[a-z]+\s*=\s*(?:"[^"]*|'[^']*)\$\{escAttr\(|[a-zA-Z0-9_$.]+\(\s*(?:[^)\r\n]*,\s*)?['"]\$\{escAttr\(|<[a-z][^>\r\n]*>[^<\r\n]*\$\{\s*(?:toPoText|toPoOdi)\s*\(/i.test(ck)) add('P0', 'COCKPIT_XSS_SINK', ckRel, 'Phát hiện escAttr() trong inline handler hoặc toPoText() không escHtml()');
    if (/\b(?:document\.write|eval)\s*\(/.test(ck)) add('P1', 'COCKPIT_UNSAFE_SINK', ckRel, 'Phát hiện document.write() hoặc eval() trong cockpit.html');
    if (/copyCockpitCmd\(\s*['"`][^'"`\r\n]*(?:node\s+\S*ai-native-cli|npx\s+|git\s+|gh\s+|winget\b)|anchor:\s*['"`][^'"`\r\n]*ai-native-cli\b|bằng\s+git-check\b/.test(ck)) add('P1', 'COCKPIT_USER_CLI_LEAK', ckRel, 'Nút Copy/Prompt Cockpit chứa lệnh CLI thô hướng về người dùng (vi phạm 0% User CLI)');
  }
  for (const sub of ['.brain', '.agents']) for (const f of walkFiles(path.join(wsRoot, sub))) if (/\.tmp(?:\.\d+)?$/i.test(f.rel)) add('P2', 'STRAY_TMP_FILE', `${sub}/${f.rel}`, 'File tạm chưa dọn');
  return findings;
}

/** Deterministic Tier-A cross-doc & intra-doc contradiction detector with 4 Exclusion Rules. */
export function checkDocConsistency(wsRoot, prof = {}, isSelfFw = false, intentRes = null, opts = {}) {
  const findings = [];
  const add = (severity, ruleId, file, detail) => findings.push({ severity, ruleId, file, detail });
  const mdCache = new Map(), parseMdCached = (rel) => {
    if (mdCache.has(rel)) return mdCache.get(rel);
    const abs = path.join(wsRoot, rel);
    const v = fs.existsSync(abs) ? stripExcludedMd(fs.readFileSync(abs, 'utf8')) : null;
    mdCache.set(rel, v); return v;
  };

  // 1. DOC_MERMAID_NODE_PARITY in system-architecture.md
  if (!opts.skipMermaidParity) for (const f of checkMermaidNodeParity(wsRoot)) add(f.severity, f.ruleId, f.file, f.detail);

  // 2. DOC_LINK_INTEGRITY on AGENTS.md, README.md, .brain/docs/*.md
  const linkDocs = ['AGENTS.md', 'README.md'], docsDir = path.join(wsRoot, '.brain/docs');
  if (fs.existsSync(docsDir)) for (const e of fs.readdirSync(docsDir, { withFileTypes: true })) if (e.isFile() && /\.md$/i.test(e.name)) linkDocs.push(`.brain/docs/${e.name}`);
  for (const rel of linkDocs) {
    const parsed = parseMdCached(rel); if (!parsed) continue;
    const { lines } = parsed, dir = path.dirname(path.join(wsRoot, rel));
    for (const { line, text } of lines) for (const m of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
      const rawTgt = m[1].trim().split(/\s+/)[0].replace(/^<|>$/g, '');
      if (!rawTgt || /^(?:https?:|mailto:|sidecar:|conversation:|#|file:\/\/\/)/i.test(rawTgt)) continue;
      const target = rawTgt.split('#')[0]; if (!target || FW_SSOT.OPTIONAL_DOCS.has(path.basename(target))) continue;
      if (!fs.existsSync(path.resolve(dir, target)) && !fs.existsSync(path.resolve(wsRoot, target.replace(/^\/+/, '')))) add('P0', 'DOC_LINK_INTEGRITY', `${rel}#L${line}`, `Liên kết hỏng tới '${target}'`);
    }
  }

  // 3. DOC_VERSION_DRIFT & 4. DOC_CLI_CONTRACT (Self-Framework)
  if (isSelfFw) {
    const fv = String(prof?.frameworkVersion || '').trim();
    if (fv) {
      for (const rel of ['AGENTS.md', 'README.md']) {
        const h1 = readTxtSafe(path.join(wsRoot, rel)).split(/\r?\n/, 3).join(' ').match(/\bv(\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?)\b/i)?.[1];
        if (h1 && h1 !== fv) add('P1', 'DOC_VERSION_DRIFT', `${rel}#L1`, `Version 'v${h1}' lệch project-profile.json ('v${fv}')`);
      }
      const ckv = readTxtSafe(path.join(wsRoot, 'resources/telemetry-store/cockpit.html')).match(/DEFAULT_FW_VER\s*=\s*["']([^"']+)["']/)?.[1];
      if (ckv && ckv !== fv) add('P1', 'DOC_VERSION_DRIFT', 'resources/telemetry-store/cockpit.html', `DEFAULT_FW_VER='${ckv}' lệch '${fv}'`);
    }
    const cliSrcPath = path.join(wsRoot, 'resources/hooks-store/scripts/ai-native-cli.mjs');
    if (fs.existsSync(cliSrcPath)) {
      const validCmds = new Set([...fs.readFileSync(cliSrcPath, 'utf8').matchAll(/\bcmd\s*===\s*'([a-z-]+)'/g)].map((m) => m[1]));
      const cliDocs = [...linkDocs, ...walkFiles(path.join(wsRoot, 'resources/rules-store')).map((f) => `resources/rules-store/${f.rel}`), ...walkFiles(path.join(wsRoot, 'resources/skills-store')).filter((f) => /\.md$/i.test(f.rel)).map((f) => `resources/skills-store/${f.rel}`)];
      const CLI_CMD_RE = /ai-native-cli\.mjs["']?[ \t]+([a-z][a-z0-9-]*)/g;
      const PROSE_CLI_RE = /\bnode[ \t]+[^\r\n`]*?ai-native-cli\.mjs["']?[ \t]+([a-z][a-z0-9-]*)/g;
      for (const rel of cliDocs) {
        const parsed = parseMdCached(rel); if (!parsed) continue;
        const { lines, fences } = parsed;
        for (const fc of fences) {
          if (!isLabPath(wsRoot) && /^(?:powershell|ps1)$/i.test(fc.lang)) add('P1', 'DOC_RETIRED_REF', `${rel}#L${fc.line}`, 'Còn khối lệnh powershell đã khai tử trên docs cross-OS');
          for (const ln of fc.code.split(/\r?\n/)) if (!/^\s*(?:#|\/\/)/.test(ln)) for (const m of ln.matchAll(CLI_CMD_RE)) if (!validCmds.has(m[1])) add('P1', 'DOC_CLI_CONTRACT', `${rel}#L${fc.line}`, `Gọi lệnh CLI không tồn tại: '${m[1]}'`);
        }
        for (const { line, text } of lines) {
          for (const bt of text.matchAll(/`([^`]+)`/g)) for (const m of bt[1].matchAll(CLI_CMD_RE)) if (!validCmds.has(m[1])) add('P1', 'DOC_CLI_CONTRACT', `${rel}#L${line}`, `Tham chiếu lệnh CLI không tồn tại: '${m[1]}'`);
          for (const m of text.replace(/`[^`]*`/g, ' ').matchAll(PROSE_CLI_RE)) if (!validCmds.has(m[1])) add('P1', 'DOC_CLI_CONTRACT', `${rel}#L${line}`, `Tham chiếu lệnh CLI không tồn tại: '${m[1]}'`);
        }
      }
    }
  }

  // 5. DOC_ID_CROSS_REF (feature-map UX Flow & Waitlist Milestone Triggers)
  const fmPath = path.join(wsRoot, '.brain/docs/feature-map.md');
  if (fs.existsSync(fmPath)) {
    const fmRaw = fs.readFileSync(fmPath, 'utf8'), fmIds = new Set();
    for (const ln of fmRaw.replace(/```[\s\S]*?```/g, '').split(/\r?\n/)) {
      const m = ln.match(/^\|\s*`?(F-\d+)`?\s*\|/i);
      if (m) fmIds.add(m[1].toUpperCase());
    }
    const uxFlow = fmRaw.match(/```mermaid\r?\n([\s\S]*?)```/i)?.[1] || '';
    for (const m of uxFlow.matchAll(/\b(F-\d+)\b/gi)) {
      if (fmIds.size > 0 && !fmIds.has(m[1].toUpperCase())) add('P1', 'DOC_ID_CROSS_REF', '.brain/docs/feature-map.md', `UX Flow tham chiếu '${m[1]}' chưa có trong bảng tính năng`);
    }
  }
  const visPath = path.join(wsRoot, '.brain/docs/product-vision.md'), idxPath = path.join(wsRoot, '.brain/plans/INDEX.md');
  if (fs.existsSync(visPath)) {
    const visRaw = fs.readFileSync(visPath, 'utf8'), visLines = visRaw.split(/\r?\n/);
    if (/^##\s*2\./m.test(visRaw) || visLines.filter((l) => l.trim()).length > 5) {
      const cj = (visRaw.match(/\*\*(?:Core|Main)\s+Job(?:\s+Statement)?[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i)?.[1] || '').trim();
      let odi = (visRaw.match(/^[ \t]*(?:[-*+]|\d+\.)[ \t]+\*\*Desired\s+Outcomes?[^*\r\n]*\*\*:?[ \t]*(.*)$/im)?.[1] || '').trim();
      if (!odi) {
        const om = visRaw.match(/^[ \t]*(?:[-*+]|\d+\.)[ \t]+\*\*Desired\s+Outcomes?[^*\r\n]*\*\*:?[ \t]*$/im);
        if (om) odi = visRaw.slice(om.index + om[0].length).split(/\r?\n/).slice(1).find((l) => /^(?:[ \t]{2,}|\t)(?:[-*+]|\d+\.)[ \t]+/.test(l))?.trim() || '';
      }
      if (/^##\s*2\./m.test(visRaw) && (!cj || !odi)) add('P2', 'VISION_EMPTY_JTBD', '.brain/docs/product-vision.md', 'Mục 2 thiếu Core/Main Job hoặc Desired Outcomes (hoặc lệch nhãn parser)');
      if (cj && /^(?:Khi|When|Là một|As a|Giúp tôi|Help me)\b/i.test(cj)) add('P2', 'VISION_JOB_STORY_AS_MAIN_JOB', '.brain/docs/product-vision.md', 'Core/Main Job đang viết theo khuôn Job Story / User Story / từ đệm');
      if (cj && (/^(?:Quản lý|Duy trì|Manage|Maintain|Learn)\b/i.test(cj) || /(?:\/[a-z][a-z0-9-]+|%%\s*@flow|\b(?:React|Next\.js|Node\.js|SQLite|ChatGPT|Gemini|LLM|JSON-LD|llms\.txt)\b)/i.test(cj))) add('P2', 'VISION_TECH_OR_ENDLESS_VERB', '.brain/docs/product-vision.md', 'Core/Main Job chứa động từ kéo dài vô tận hoặc tên công nghệ/lệnh');
      if (odi && !/\b(?:Minimize|Maximize|Giảm thiểu|Tối đa hóa)\b/i.test(odi)) add('P2', 'VISION_NON_ODI_OUTCOME', '.brain/docs/product-vision.md', 'Desired Outcomes thiếu hướng cải tiến chuẩn ODI (Minimize/Maximize)');
    }
  }
  const docIntent = intentRes ? null : _auditIntent?.checkIntentDocs(wsRoot, prof);
  if (docIntent) for (const f of docIntent.findings) add(f.severity, f.ruleId, f.file, f.detail);
  if (fs.existsSync(visPath) && fs.existsSync(idxPath)) {
    const completedMs = new Set();
    for (const ln of fs.readFileSync(visPath, 'utf8').split(/\r?\n/)) {
      if (/^\|\s*`?(M\d+)`?\s*\|/.test(ln) && /\|\s*`?COMPLETED`?\s*\|/i.test(ln)) completedMs.add(ln.match(/`?(M\d+)`?/)?.[1]?.toUpperCase());
    }
    const { lines } = stripExcludedMd(fs.readFileSync(idxPath, 'utf8'), { onlyHeadingsRe: /^##\s*(?:3\.|[^\r\n]*Waitlist)/i });
    for (const { line, text } of lines) {
      if (!/^\|\s*`?WL-\d+`?\s*\|/i.test(text)) continue;
      const cols = splitMdRow(text);
      const st = (cols[7] || '').replace(/`/g, '').trim(), trig = cols[6] || '';
      if (/^(?:OPEN|TRIGGER_READY|IN_PLAN)$/i.test(st)) {
        for (const mm of trig.matchAll(/\b(M\d+)\b/g)) {
          if (completedMs.has(mm[1].toUpperCase())) add('P1', 'STALE_WAITLIST_TRIGGER', `.brain/plans/INDEX.md#L${line}`, `Trigger '${trig}' tham chiếu mốc đã COMPLETED (${mm[1]})`);
        }
      }
    }
  }
  const dsPath = path.join(wsRoot, '.brain/docs/design-system.md');
  if (fs.existsSync(dsPath)) {
    const dsRaw = fs.readFileSync(dsPath, 'utf8'), dsLines = dsRaw.split(/\r?\n/).length;
    if (dsLines > 150) add('P2', 'DS_TOO_LONG', '.brain/docs/design-system.md', `${dsLines} > 150 dòng`);
    const { lines } = stripExcludedMd(dsRaw);
    const parseHex6 = (c) => { const m = String(c || '').match(/(?:^|[\s(\[`'"])#([0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-f])/i); if (!m) return ''; const h = m[1].toLowerCase(); return '#' + (h.length === 3 ? h.split('').map((x) => x + x).join('') : h); };
    const lum = (hex) => [0, 2, 4].reduce((s, o, i) => { const c = parseInt(hex.slice(1 + o, 3 + o), 16) / 255; return s + [0.2126, 0.7152, 0.0722][i] * (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); }, 0);
    const light = new Map(), dark = new Map(), core = new Set(['bg.canvas', 'bg.surface-1', 'text.primary', 'text.secondary', 'accent.primary', 'accent.on']);
    for (const { line, text } of lines) {
      if (/\bTBD\b|\{\{[^}]+\}\}/i.test(text.replace(/`[^`]*`/g, ''))) add('P2', 'DS_PLACEHOLDER', `.brain/docs/design-system.md#L${line}`, 'Còn placeholder TBD/{{...}}');
      if (text.trim().startsWith('|') && !/^\|[\s:\-|]+\|$/.test(text.trim())) {
        const cols = splitMdRow(text), role = (cols[0] || '').replace(/[*`]/g, '').trim().toLowerCase();
        if (cols.length >= 3 && core.has(role)) { const lHex = parseHex6(cols[1]), dHex = parseHex6(cols[2]); if (lHex) light.set(role, lHex); if (dHex) dark.set(role, dHex); }
      }
    }
    for (const [mode, mp] of [['Light', light], ['Dark', dark]]) for (const [fg, bg] of [['text.primary', 'bg.canvas'], ['text.primary', 'bg.surface-1'], ['text.secondary', 'bg.canvas'], ['text.secondary', 'bg.surface-1'], ['accent.on', 'accent.primary']]) {
      const fh = mp.get(fg), bh = mp.get(bg);
      if (!fh || !bh) continue;
      const l1 = lum(fh), l2 = lum(bh), ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      if (ratio < 4.5) add('P2', 'DS_WCAG_CONTRAST', '.brain/docs/design-system.md', `${mode}: '${fg}' (${fh}) trên '${bg}' (${bh}) tương phản ${ratio.toFixed(2)}:1 < 4.5:1`);
    }
  }

  // 6. DOC_RETIRED_REF (with Exclusion Rules & Negation Guard)
  const retiredSpecs = isSelfFw ? [...RETIRED_DEFAULTS] : [];
  if (Array.isArray(prof?.retiredTerms)) {
    for (const t of prof.retiredTerms) if (t) retiredSpecs.push({ label: String(t), re: new RegExp(String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi') });
  }
  if (retiredSpecs.length > 0) {
    const scanPool = [...linkDocs];
    if (isSelfFw) {
      for (const d of ['resources/rules-store', 'resources/skills-store', 'resources/agents-store']) {
        for (const f of walkFiles(path.join(wsRoot, d))) if (/\.md$/i.test(f.rel)) scanPool.push(`${d}/${f.rel}`);
      }
    }
    for (const rel of scanPool) {
      const parsed = parseMdCached(rel); if (!parsed) continue;
      for (const { line, text } of parsed.lines) for (const { label, re } of retiredSpecs) {
        re.lastIndex = 0; const m = re.exec(text); if (!m) continue;
        if (!NEGATION_RE.test(text.slice(Math.max(0, m.index - 50), m.index)) && !(isLabPath(wsRoot) && label[0] === '.' && /(?:test-design-prototype|detect-structure-changes|invoke-checkpoint|provision-workspace)\.ps1/i.test(text) && !/(?:update-live-telemetry|plan-approval-gate|enforce-utf8-bom|manage-partition2-snapshot|invoke-evolution-triage|sync-factory-scaffold|save_progress)\.ps1|\$env:USERPROFILE/i.test(text))) add('P1', 'DOC_RETIRED_REF', `${rel}#L${line}`, `Còn tham chiếu thuật ngữ đã khai tử: '${label}'`);
      }
    }
  }
  return findings;
}

function checkDownstreamSecurityAndSurface(wsRoot, prof = {}, isSelfFw = false, opts = {}) {
  const findings = [], add = (severity, ruleId, file, detail) => findings.push({ severity, ruleId, file, detail });
  const bufMap = opts.p1BufferMap instanceof Map ? opts.p1BufferMap : null;
  const { gitCwd, relPrefix } = resolveGitContext(wsRoot, prof), hasGit = fs.existsSync(path.join(gitCwd, '.git'));
  const giRoot = fs.existsSync(path.join(wsRoot, '.gitignore')) ? path.join(wsRoot, '.gitignore') : path.join(gitCwd, '.gitignore');
  if (hasGit) {
    if (!fs.existsSync(giRoot)) add('P1', 'MISSING_GITIGNORE', '.gitignore', 'Repo có Git nhưng chưa có .gitignore');
    else if (!/\.env\b/.test(fs.readFileSync(giRoot, 'utf8'))) add('P1', 'GITIGNORE_MISSING_ENV', '.gitignore', '.gitignore chưa loại trừ .env');
    const ls = spawnSync('git', ['ls-files'], { cwd: gitCwd, encoding: 'utf8', windowsHide: true });
    if (ls.status === 0 && ls.stdout) for (const f of ls.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) {
      const bn = path.basename(f).toLowerCase(), relF = relPrefix ? `${relPrefix}/${f}` : f;
      if (/^\.brain\/plans\/20[^/]*\.md$/i.test(normSlash(f))) add('P1', 'TRACKED_DRAFT_PLAN', relF, 'Kế hoạch nháp bị theo dõi trong Git');
      if ((bn === '.env' || (bn.startsWith('.env.') && !/^\.env\.(?:example|sample|template)$/i.test(bn))) || /\.(?:pem|key|p12|pfx)$/i.test(bn) || /^(?:id_rsa|id_ed25519)$/.test(bn)) add('P0', 'TRACKED_SECRET_FILE', relF, 'File nhạy cảm bị theo dõi trong Git');
    }
  }
  const p1Paths = Array.isArray(prof?.partition1Paths) ? prof.partition1Paths : [];
  let hasP1Code = false;
  const SELF_SEC_EXEMPT_RE = /^(?:resources\/(?:telemetry-store\/cockpit\.html|hooks-store\/scripts\/(?:core-utils|audit-checks|stop-telemetry-trigger)\.mjs)|\.agents\/scripts\/(?:core-utils|audit-checks|stop-telemetry-trigger)\.mjs|\.brain\/telemetry\/cockpit\.html)$/i;
  const SELF_SINK_EXEMPT_RE = /^(?:resources\/(?:telemetry-store\/cockpit\.html|hooks-store\/scripts\/(?:audit-checks|audit-intent)\.mjs)|\.agents\/scripts\/(?:audit-checks|audit-intent)\.mjs|\.brain\/telemetry\/cockpit\.html)$/i;
  for (const p1 of p1Paths) {
    const absP1 = path.join(wsRoot, p1); if (!fs.existsSync(absP1)) continue;
    const items = fs.statSync(absP1).isFile() ? [{ abs: absP1, rel: normSlash(p1) }] : walkFiles(absP1, [], wsRoot);
    for (const it of items) {
      const isCode = /\.(?:js|mjs|cjs|ts|tsx|jsx|py|go|rs|java|kt|cs|rb|php|vue|svelte)$/i.test(it.rel);
      if (isCode) hasP1Code = true;
      if (!isCode && !/\.(?:json|yml|yaml|env|toml|html)$/i.test(it.rel)) continue;
      if (/(?:^|\/)(?:tests?|__tests__|evals|fixtures?|mocks?)(?:\/|$)|\.(?:test|spec)\./i.test(it.rel)) continue;
      const txt = bufMap?.get(it.rel) ?? readTxtSafe(it.abs);
      const hits = (isSelfFw && SELF_SEC_EXEMPT_RE.test(it.rel)) ? [] : scanSecretsInText(txt);
      if (hits.length > 0) add('P0', 'SECRET_LEAK_CODE', it.rel, `Nghi lộ khóa bí mật (${hits.join(', ')})`);
      if (!(isSelfFw && SELF_SINK_EXEMPT_RE.test(it.rel))) {
        const tamp = _auditIntent?.findLinterTampering?.(it.rel, txt);
        if (tamp) add('P2', 'LINTER_TAMPERING', it.rel, `Tắt kiểm tra linter/type trần (${tamp})`);
        for (const sk of (_auditIntent?.scanSecuritySinks?.(it.rel, txt) || [])) add(sk.severity, 'SECURITY_SINK_PATTERN', it.rel, `L${sk.line}: ${sk.id} — ${sk.hint}`);
        if (!isSelfFw) for (const ap of (_auditIntent?.scanAnalyticsPii?.(it.rel, txt, prof) || [])) add(ap.severity, ap.ruleId, it.rel, ap.detail);
      }
      if (isCode && !/\.min\./i.test(it.rel)) {
        let dense = 0, maxL = 0, ne = 0, ch = 0;
        for (const l of txt.split(/\r?\n/)) { if (!l.trim() || /data:image|base64|<path\b|https?:\/\//i.test(l)) continue; const n = l.length; ne++; ch += n; if (n > 300) dense++; if (n > maxL) maxL = n; }
        const avg = ne ? Math.round(ch / ne) : 0;
        if (dense >= 10 || maxL > 600 || (ne >= 50 && avg >= 120)) add('P2', 'CODE_LINE_DENSE', it.rel, `${dense} dòng > 300 ký tự (max=${maxL}, avg=${avg}) — tách dòng/hàm tránh nén dòng lách trần`);
      }
    }
  }
  if (!isSelfFw) for (const tp of (_auditIntent?.checkTrackingPlanPresence?.(wsRoot, prof, hasP1Code) || [])) add(tp.severity, tp.ruleId, tp.file, tp.detail);
  const rbAbs = path.join(wsRoot, '.brain/docs/deploy-runbook.md');
  if (fs.existsSync(rbAbs)) { const h = scanSecretsInText(fs.readFileSync(rbAbs, 'utf8')); if (h.length > 0) add('P0', 'SECRET_LEAK_CODE', '.brain/docs/deploy-runbook.md', `Nghi lộ khóa bí mật (${h.join(', ')})`); }
  const pRoots = [wsRoot, ...(prof?.topology === 'A' && prof?.productDir ? [path.resolve(wsRoot, String(prof.productDir))] : [])].filter((d, i, a) => d && fs.existsSync(d) && a.findIndex((x) => path.resolve(x).toLowerCase() === path.resolve(d).toLowerCase()) === i);
  const relOf = (abs) => normSlash(path.relative(wsRoot, abs)) || '.';
  for (const pr of pRoots) {
    if (prof?.productScope === 'commercial' && fs.existsSync(path.join(pr, 'package.json'))) for (const dep of Object.keys(readJsonSafe(path.join(pr, 'package.json'))?.dependencies || {})) {
      const lic = String(readJsonSafe(path.join(pr, 'node_modules', dep, 'package.json'))?.license || '');
      if (/\b(?:A?GPL|SSPL)\b/i.test(lic) && !/\bLGPL\b/i.test(lic)) add('P1', 'LICENSE_COPYLEFT_RISK', relOf(path.join(pr, 'package.json')), `Thư viện '${dep}' dùng giấy phép ${lic} trên dự án commercial`);
    }
    for (const mdDir of ['migrations', 'prisma/migrations', 'drizzle', 'alembic/versions']) for (const mf of walkFiles(path.join(pr, mdDir), [], wsRoot)) if (/\.(?:sql|py)$/i.test(mf.rel) && readTxtSafe(mf.abs).split(/\r?\n/).some((ln) => /\b(?:DROP\s+(?:TABLE|COLUMN)|TRUNCATE\s+TABLE)\b/i.test(ln) && !/(?:--|#|\/\*)\s*safe-drop\b/i.test(ln))) add('P1', 'UNSAFE_DROP_MIGRATION', mf.rel, 'Lệnh DROP/TRUNCATE thiếu chú thích -- safe-drop (rủi ro vỡ rollback)');
  }
  const telDir = path.join(wsRoot, '.brain/telemetry'), shardDir = path.join(telDir, 'shards'), hOffDir = path.join(telDir, 'handoffs');
  const telScanList = [...(fs.existsSync(telDir) ? fs.readdirSync(telDir, { withFileTypes: true }).filter((e) => e.isFile() && /\.json$/i.test(e.name)).map((e) => e.name) : []), 'shards/manifest.json',
    ...(fs.existsSync(shardDir) ? fs.readdirSync(shardDir).filter((x) => x.endsWith('.js')).map((x) => `shards/${x}`) : []),
    ...(fs.existsSync(hOffDir) ? fs.readdirSync(hOffDir).filter((x) => x.endsWith('.md')).map((x) => `handoffs/${x}`) : [])];
  for (const fName of telScanList) { const txt = readTxtSafe(path.join(telDir, fName)); if (txt) { const hits = scanSecretsInText(txt); if (hits.length > 0) add('P0', 'SECRET_LEAK_TELEMETRY', `.brain/telemetry/${fName}`, `Lộ bí mật trong telemetry (${hits.join(', ')})`); } }
  const rmTxt = readTxtSafe(path.join(wsRoot, '.brain/release-metrics.json'));
  if (rmTxt) { const hits = scanSecretsInText(rmTxt); if (hits.length > 0) add('P0', 'SECRET_LEAK_TELEMETRY', '.brain/release-metrics.json', `Lộ bí mật trong telemetry (${hits.join(', ')})`); }
  const hoDir = path.join(wsRoot, '.brain/handoff');
  if (fs.existsSync(hoDir)) {
    let hoTotal = 0;
    for (const hf of walkFiles(hoDir, [], wsRoot)) {
      const buf = readBufSafe(hf.abs); if (!buf) continue;
      hoTotal += buf.length;
      if (!/\.(?:json|md|markdown|txt)$/i.test(hf.rel) || buf.includes(0)) add('P0', 'HANDOFF_BINARY_FILE', hf.rel, 'Gói bàn giao chứa tệp nhị phân/ngoài danh sách text cho phép');
      else { const hits = scanSecretsInText(buf.toString('utf8'), { includeKv: true }); if (hits.length > 0) add('P0', 'SECRET_LEAK_HANDOFF', hf.rel, `Lộ bí mật trong gói bàn giao (${hits.join(', ')})`); }
    }
    if (hoTotal > 102400) add('P1', 'HANDOFF_OVERSIZED', '.brain/handoff/latest.json', `Gói bàn giao vượt ngưỡng 100 KB (${hoTotal} bytes)`);
  }
  const mods = new Set(Array.isArray(prof?.modules) ? prof.modules : []);
  const hasBackend = pRoots.some((pr) => ['package.json', 'pyproject.toml', 'requirements.txt', 'go.mod', 'Cargo.toml', 'prisma/schema.prisma'].some((f) => fs.existsSync(path.join(pr, f))) || ['server', 'api', 'migrations', 'alembic', 'drizzle'].some((d) => fs.existsSync(path.join(pr, d))));
  const fmTxt = readTxtSafe(path.join(wsRoot, '.brain/docs/feature-map.md'));
  const hasUi = isSelfFw || /data-testid|cockpit\.html|\.(?:tsx|jsx|vue|svelte|html)\b/i.test(fmTxt) || pRoots.some((pr) => ['manifest.json', 'tauri.conf.json', 'index.html', 'pubspec.yaml'].some((f) => fs.existsSync(path.join(pr, f)))) || fs.existsSync(path.join(wsRoot, '.brain/docs/design-system.md'));
  const isCmd = (v) => Boolean((typeof v === 'string' && v.trim()) || (Array.isArray(v) && v.length > 0)), hasV = Object.values(prof?.verifyCommands || {}).some(isCmd);
  if (!isSelfFw && mods.has('mod-software') && (hasBackend || hasP1Code || pRoots.some((pr) => fs.existsSync(path.join(pr, 'pubspec.yaml'))))) {
    if (!hasV) add('P2', 'PROFILE_NO_VERIFY_CMDS', '.brain/project-profile.json', 'Dự án phần mềm chưa khai báo verifyCommands (typecheck/lint/unit)');
    else if (!isCmd(prof?.verifyCommands?.lint)) add('P2', 'PROFILE_NO_LINT_CMD', '.brain/project-profile.json', 'Dự án phần mềm có verifyCommands nhưng thiếu khóa lint (biome/oxlint/eslint/ruff/golangci-lint)');
  }
  const hasAi = mods.has('mod-ai-node'), lenses = [];
  if ((mods.has('mod-software') && (hasBackend || isSelfFw)) || prof?.productScope === 'commercial' || prof?.productScope === 'public' || fs.existsSync(rbAbs)) lenses.push('01-appsec-backend-data.md');
  if (hasUi || hasAi) lenses.push('02-ui-ai-surfaces.md');
  if (fs.existsSync(path.join(wsRoot, '.brain/docs'))) lenses.push('03-doc-contradiction-matrix.md');
  const hardLimits = ['Live Pentest / DAST & Cloud IAM', 'Load, Stress & Chaos Engineering', 'Runtime Prod Telemetry (APM/SIEM)', ...(hasUi ? ['Physical Device / Real Screen-Reader A11y'] : []), ...(hasAi ? ['Production Long-Tail LLM Eval & Red-Teaming'] : [])];
  return { findings, recommendedLenses: lenses, hardLimits, hasP1Code };
}

const WIN_CMD_BINS = /^(?:npm|npx|pnpm|yarn|tsc|vitest|jest|playwright|biome|eslint|oxlint|ruff|pytest)$/i;
export function parseSafeCommand(cmd) {
  if (Array.isArray(cmd)) { const parts = cmd.map((x) => String(x || '')).filter(Boolean); return parts.length > 0 ? { bin: parts[0], argv: parts.slice(1) } : { blocked: 'EMPTY_COMMAND' }; }
  const raw = String(cmd || '').trim(); if (!raw) return { blocked: 'EMPTY_COMMAND' };
  const argv = []; let cur = '', quote = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quote) { if (ch === quote) quote = ''; else if (ch === '\\' && quote === '"' && i + 1 < raw.length && /["\\]/.test(raw[i + 1])) cur += raw[++i]; else cur += ch; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (/[;&|`$<>\r\n]/.test(ch)) return { blocked: `SHELL_METACHAR_BLOCKED: phát hiện ký tự '${ch === '\n' ? '\\n' : ch}'` };
    if (/\s/.test(ch)) { if (cur) { argv.push(cur); cur = ''; } continue; }
    cur += ch;
  }
  if (quote) return { blocked: 'SHELL_METACHAR_BLOCKED: chuỗi nháy chưa đóng' };
  if (cur) argv.push(cur);
  return argv.length > 0 ? { bin: argv[0], argv: argv.slice(1) } : { blocked: 'EMPTY_COMMAND' };
}

export function runVerificationExec(wsRoot, prof = {}, isSelfFw = false, opts = {}) {
  const depth = Number(process.env.AINF_VERIFY_EXEC_DEPTH || 0), curWs = (() => { try { return fs.realpathSync(wsRoot).toLowerCase(); } catch { return path.resolve(wsRoot).toLowerCase(); } })();
  const seenWs = new Set(String(process.env.AINF_VERIFY_EXEC_WS || '').split(path.delimiter).filter(Boolean));
  if (depth >= 3 || (depth >= 1 && (seenWs.size === 0 || seenWs.has(curWs)))) return { status: 'SKIPPED_RECURSION', checks: [] };
  const skipKeys = new Set((Array.isArray(opts.excludeKeys) ? opts.excludeKeys : []).map((k) => String(k || '').toLowerCase()));
  const cmds = prof?.verifyCommands && typeof prof.verifyCommands === 'object' ? prof.verifyCommands : {};
  const entries = Object.entries(cmds).filter(([k, v]) => !skipKeys.has(k.toLowerCase()) && ((typeof v === 'string' && v.trim()) || (Array.isArray(v) && v.length > 0)));
  if (entries.length === 0 && !isSelfFw) return { status: 'NOT_APPLICABLE', checks: [] };
  const checks = [], timeoutMs = Number(opts.execTimeoutMs || prof?.verifyTimeoutMs || 120000);
  const childEnv = { ...process.env, AINF_VERIFY_EXEC_DEPTH: String(depth + 1), AINF_VERIFY_EXEC_WS: [...seenWs, curWs].join(path.delimiter) };
  if (isSelfFw) {
    const sDir = path.join(wsRoot, 'resources/hooks-store/scripts');
    for (const ent of (fs.existsSync(sDir) ? fs.readdirSync(sDir) : [])) {
      if (!ent.endsWith('.mjs')) continue;
      const r = spawnSync(process.execPath, ['--check', path.join(sDir, ent)], { cwd: wsRoot, encoding: 'utf8', timeout: 30000, windowsHide: true, env: childEnv });
      checks.push({ name: `syntax:${ent}`, status: r.status === 0 ? 'PASS' : 'FAIL', stderr: redactSecrets(([r.error?.code, r.stderr].filter(Boolean).join(' ')).trim()).slice(-400) });
    }
  }
  for (const [name, cmd] of entries) {
    const cmdStr = Array.isArray(cmd) ? cmd.join(' ') : String(cmd);
    if (/ai-native-cli\.mjs["']?\s+(?:[^;&|\r\n]*\s+)?audit\b/i.test(cmdStr)) { checks.push({ name, cmd: cmdStr, status: 'FAIL', blocked: true, stderr: 'RECURSIVE_AUDIT_COMMAND_BLOCKED' }); continue; }
    const parsed = opts.allowShellVerify ? null : parseSafeCommand(cmd);
    if (parsed?.blocked) { checks.push({ name, cmd: cmdStr, status: 'FAIL', blocked: true, stderr: parsed.blocked }); continue; }
    const execOpts = { cwd: wsRoot, encoding: 'utf8', timeout: timeoutMs, windowsHide: true, env: childEnv };
    let r;
    if (opts.allowShellVerify) r = spawnSync(String(cmd), { ...execOpts, shell: true });
    else {
      const bin = parsed.bin === 'node' ? process.execPath : parsed.bin;
      r = spawnSync(bin, parsed.argv, { ...execOpts, shell: false });
      if (process.platform === 'win32' && r.error?.code === 'ENOENT' && WIN_CMD_BINS.test(parsed.bin) && parsed.argv.every((a) => !/[%^&|<>"\r\n]/.test(a))) {
        r = spawnSync([parsed.bin, ...parsed.argv].map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' '), { ...execOpts, shell: true });
      }
    }
    const rawOut = [r.stderr, r.stdout].map((s) => String(s || '').trim()).filter(Boolean).join('\n');
    const timedOut = r.error?.code === 'ETIMEDOUT', missing = !timedOut && (r.error?.code === 'ENOENT' || r.status === 127 || r.status === 9009);
    const safeOut = redactSecrets(rawOut), pfx = timedOut ? `[ETIMEDOUT after ${timeoutMs}ms${r.signal ? ` ${r.signal}` : ''}] ` : '';
    const clipOut = (s, max = 1520) => { if (s.length <= max) return s; const sep = '\n...[truncated]...\n', h = Math.max(40, Math.floor((max - sep.length) / 2)); return s.slice(0, h) + sep + s.slice(-h); };
    checks.push({ name, cmd: cmdStr, status: r.status === 0 ? 'PASS' : (missing ? 'NOT_AVAILABLE' : 'FAIL'), stderr: (pfx + clipOut(safeOut, Math.max(120, 1520 - pfx.length))).trim() });
  }
  const hasFail = checks.some((c) => c.status === 'FAIL'), hasNa = checks.some((c) => c.status === 'NOT_AVAILABLE');
  return { status: hasFail ? 'FAIL' : (hasNa ? 'NOT_AVAILABLE' : 'PASS'), checks };
}

const parseJsonSafe = (raw) => { try { return JSON.parse(String(raw || '').trim()); } catch { return null; } };
export function runDependencyAudit(wsRoot, prof = {}, opts = {}) {
  const dirs = [wsRoot], pDir = prof?.productDir ? path.resolve(wsRoot, String(prof.productDir)) : '';
  if (pDir && pDir.toLowerCase() !== path.resolve(wsRoot).toLowerCase() && fs.existsSync(pDir)) dirs.push(pDir);
  const timeoutMs = Number(opts.depTimeoutMs || 15000), checks = [];
  const runTool = (bin, argv, cwd) => {
    if (typeof opts.runner === 'function') return opts.runner(bin, argv, cwd);
    const execOpts = { cwd, encoding: 'utf8', timeout: timeoutMs, windowsHide: true };
    if (process.platform === 'win32' && /^(?:npm|pnpm|yarn)$/i.test(bin)) {
      const r1 = spawnSync(`${bin}.cmd`, argv, { ...execOpts, shell: false });
      return (r1.error?.code === 'ENOENT' || r1.error?.code === 'EINVAL') ? spawnSync([bin, ...argv].join(' '), { ...execOpts, shell: true }) : r1;
    }
    return spawnSync(bin, argv, { ...execOpts, shell: false });
  };
  for (const dir of dirs) {
    const relDir = normSlash(path.relative(wsRoot, dir)), pfx = relDir ? `${relDir}/` : '';
    const npmLock = ['package-lock.json', 'npm-shrinkwrap.json'].find((f) => fs.existsSync(path.join(dir, f)));
    if (npmLock) {
      const r = runTool('npm', ['audit', '--omit=dev', '--json'], dir), obj = parseJsonSafe(r?.stdout), vulns = obj?.metadata?.vulnerabilities;
      if (r?.error || !vulns || obj?.error) checks.push({ ecosystem: 'npm', file: `${pfx}${npmLock}`, status: 'NOT_AVAILABLE', critical: 0, high: 0, detail: obj?.error?.summary || r?.error?.code || 'npm audit unavailable' });
      else { const crit = Number(vulns.critical || 0), high = Number(vulns.high || 0); checks.push({ ecosystem: 'npm', file: `${pfx}${npmLock}`, status: crit > 0 ? 'FAIL' : (high > 0 ? 'WARN' : 'PASS'), critical: crit, high, detail: `${crit} critical, ${high} high` }); }
    } else if (fs.existsSync(path.join(dir, 'pnpm-lock.yaml')) || fs.existsSync(path.join(dir, 'yarn.lock'))) {
      const isPnpm = fs.existsSync(path.join(dir, 'pnpm-lock.yaml')), lFile = isPnpm ? 'pnpm-lock.yaml' : 'yarn.lock';
      const r = runTool(isPnpm ? 'pnpm' : 'yarn', isPnpm ? ['audit', '--prod', '--json'] : ['audit', '--json'], dir);
      const vulns = isPnpm ? parseJsonSafe(r?.stdout)?.metadata?.vulnerabilities : String(r?.stdout || '').split(/\r?\n/).map(parseJsonSafe).find((x) => x?.type === 'auditSummary')?.data?.vulnerabilities;
      if (r?.error || !vulns) checks.push({ ecosystem: isPnpm ? 'pnpm' : 'yarn', file: `${pfx}${lFile}`, status: 'NOT_AVAILABLE', critical: 0, high: 0, detail: r?.error?.code || `${isPnpm ? 'pnpm' : 'yarn'} audit unavailable` });
      else { const crit = Number(vulns.critical || 0), high = Number(vulns.high || 0); checks.push({ ecosystem: isPnpm ? 'pnpm' : 'yarn', file: `${pfx}${lFile}`, status: crit > 0 ? 'FAIL' : (high > 0 ? 'WARN' : 'PASS'), critical: crit, high, detail: `${crit} critical, ${high} high` }); }
    }
    const pyFile = ['requirements.txt', 'pyproject.toml'].find((f) => fs.existsSync(path.join(dir, f)));
    if (pyFile) {
      const r = runTool('pip-audit', pyFile === 'requirements.txt' ? ['-f', 'json', '-r', 'requirements.txt'] : ['-f', 'json'], dir), obj = parseJsonSafe(r?.stdout), deps = Array.isArray(obj) ? obj : obj?.dependencies;
      if (r?.error || !Array.isArray(deps)) checks.push({ ecosystem: 'pip', file: `${pfx}${pyFile}`, status: 'NOT_AVAILABLE', critical: 0, high: 0, detail: r?.error?.code || 'pip-audit unavailable' });
      else { let crit = 0, high = 0; for (const d of deps) for (const v of (d?.vulns || [])) { const sv = String(v?.severity || ''); if (/critical/i.test(sv)) crit++; else if (/high/i.test(sv) || !sv) high++; } checks.push({ ecosystem: 'pip', file: `${pfx}${pyFile}`, status: crit > 0 ? 'FAIL' : (high > 0 ? 'WARN' : 'PASS'), critical: crit, high, detail: `${crit} critical, ${high} high` }); }
    }
    if (fs.existsSync(path.join(dir, 'go.mod'))) {
      const r = runTool('govulncheck', ['-json', './...'], dir), lines = String(r?.stdout || '').split(/\r?\n/).map(parseJsonSafe).filter(Boolean);
      if (r?.error || (r?.status !== 0 && lines.length === 0)) checks.push({ ecosystem: 'go', file: `${pfx}go.mod`, status: 'NOT_AVAILABLE', critical: 0, high: 0, detail: r?.error?.code || 'govulncheck unavailable' });
      else { const hits = lines.filter((x) => x.finding).length; checks.push({ ecosystem: 'go', file: `${pfx}go.mod`, status: hits > 0 ? 'WARN' : 'PASS', critical: 0, high: hits, detail: `${hits} findings` }); }
    }
    if (fs.existsSync(path.join(dir, 'Cargo.lock'))) {
      const r = runTool('cargo', ['audit', '--json'], dir), obj = parseJsonSafe(r?.stdout), vs = obj?.vulnerabilities;
      if (r?.error || !vs) checks.push({ ecosystem: 'cargo', file: `${pfx}Cargo.lock`, status: 'NOT_AVAILABLE', critical: 0, high: 0, detail: r?.error?.code || 'cargo audit unavailable' });
      else { const hits = Number(vs.count ?? vs.list?.length ?? 0); checks.push({ ecosystem: 'cargo', file: `${pfx}Cargo.lock`, status: hits > 0 ? 'WARN' : 'PASS', critical: 0, high: hits, detail: `${hits} findings` }); }
    }
  }
  if (checks.length === 0) return { status: 'NOT_APPLICABLE', checks: [] };
  const status = checks.some((c) => c.status === 'FAIL') ? 'FAIL' : (checks.some((c) => c.status === 'WARN') ? 'WARN' : (checks.some((c) => c.status === 'NOT_AVAILABLE') ? 'NOT_AVAILABLE' : 'PASS'));
  return { status, checks };
}

const fpOf = (f) => sha256Hex(`${f.ruleId || ''}|${f.file || ''}|${f.detail || ''}`).slice(0, 12);
const hasGitWorktreeChanges = (gitCwd) => (spawnSync('git', ['status', '--porcelain', '-uall'], { cwd: gitCwd, encoding: 'utf8', windowsHide: true }).stdout || '').split(/\r?\n/).some((ln) => { const t = ln.trim().replace(/^[A-Z?!]{1,2}\s+/, ''); return t && !FW_SSOT.TELEM_IGNORE_RE.test(t); });

export function writeAuditState(wsRoot, auditRes, opts = {}) {
  const statePath = path.join(wsRoot, '.brain/telemetry/audit-state.json'), prof = readJsonSafe(path.join(wsRoot, '.brain/project-profile.json')) || {};
  const { gitCwd } = resolveGitContext(wsRoot, prof), hasGit = fs.existsSync(path.join(gitCwd, '.git'));
  const curHead = hasGit ? (spawnSync('git', ['rev-parse', 'HEAD'], { cwd: gitCwd, encoding: 'utf8', windowsHide: true }).stdout || '').trim() : '';
  const dirty = hasGit ? hasGitWorktreeChanges(gitCwd) : false;
  return withFileLock(statePath + '.lock', () => {
    const prev = readJsonSafe(statePath) || {}, now = Number(opts.nowMs ?? Date.now());
    const prevByFp = new Map((Array.isArray(prev.findings) ? prev.findings : []).map((f) => [f.fp, f]));
    const stRank = (s) => s === 'OPEN' ? 0 : (s === 'ACKED' ? 1 : 2), svRank = (s) => s === 'P0' ? 0 : (s === 'P1' ? 1 : 2);
    const execRan = Boolean(auditRes?.verify?.status && auditRes.verify.status !== 'NOT_RUN');
    const merged = [...(auditRes.findings || [])];
    if (!execRan && curHead === prev.lastExecHeadSha) {
      const seenFp = new Set(merged.map((f) => f.fp || fpOf(f)));
      for (const pf of (Array.isArray(prev.findings) ? prev.findings : [])) {
        if (/^(?:VERIFY_CMD_FAIL|DEP_VULN_)/i.test(String(pf?.ruleId || '')) && !seenFp.has(pf.fp)) { seenFp.add(pf.fp); merged.push(pf); }
      }
    }
    const nextFindings = merged.map((f) => {
      const fp = f.fp || fpOf(f), old = prevByFp.get(fp);
      return { fp, ruleId: f.ruleId, severity: f.severity, bucket: f.bucket || bucketOf(f), file: f.file, detail: f.detail, firstSeenMs: old?.firstSeenMs || now, lastSeenMs: now, state: old?.state || 'OPEN' };
    }).sort((a, b) => (stRank(a.state) - stRank(b.state)) || (svRank(a.severity) - svRank(b.severity)));
    const openAll = nextFindings.filter((f) => f.state === 'OPEN'), openP0P1 = openAll.filter((f) => f.severity === 'P0' || f.severity === 'P1');
    const openHash = sha256Hex(openP0P1.map((f) => f.fp).sort().join(',')).slice(0, 12);
    const bucketsSummary = {
      hardErrorCount: openAll.filter((f) => (f.bucket || bucketOf(f)) === 'hardError').length,
      contradictionCount: openAll.filter((f) => (f.bucket || bucketOf(f)) === 'contradiction').length,
      blindSpotCount: openAll.filter((f) => (f.bucket || bucketOf(f)) === 'blindSpot').length,
      p2Count: openAll.filter((f) => f.severity === 'P2').length
    };
    const icSrc = auditRes?.buckets?.coverageAndBlindSpots?.intentCoverage || auditRes?.intentChainSummary;
    const intentCoverage = icSrc ? { status: icSrc.status, totals: icSrc.totals || null, coverage: icSrc.coverage || null } : (prev.intentCoverage || null);
    const hardLimits = Array.isArray(auditRes?.buckets?.coverageAndBlindSpots?.hardLimits) ? auditRes.buckets.coverageAndBlindSpots.hardLimits : (Array.isArray(auditRes?.hardLimits) ? auditRes.hardLimits : (Array.isArray(prev.hardLimits) ? prev.hardLimits : []));
    let headSha = prev.lastDeepHeadSha || '', hasPendingChanges = Boolean(prev.hasPendingChanges);
    if (hasGit) {
      if (opts.markDeep) { headSha = curHead || headSha; hasPendingChanges = false; }
      else if (curHead && (curHead !== prev.lastDeepHeadSha || dirty)) hasPendingChanges = true;
    }
    let keptIh = prev.impactHighlight;
    const prevCpMap = (prev.checkpointAtByConv && typeof prev.checkpointAtByConv === 'object') ? { ...prev.checkpointAtByConv } : {};
    if (opts.clearImpactCheckpoint && opts.checkpointConvId) prevCpMap[String(opts.checkpointConvId).trim().toLowerCase().slice(0, 6)] = now;
    const cpEntries = Object.entries(prevCpMap).filter(([k, v]) => k && Number(v) > 0).sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, 10);
    if (keptIh && (opts.clearImpactCheckpoint || opts.clearImpactPre)) {
      const cpConv = String(opts.checkpointConvId || '').trim().toLowerCase(), list = Array.isArray(keptIh.plans) ? keptIh.plans : [keptIh];
      const rem = list.filter((x) => x && (opts.clearImpactCheckpoint ? (x.mode === 'pre' && Boolean(cpConv && x.convId && x.convId !== cpConv)) : x.mode !== 'pre')).map(({ plans: _d, ...r }) => r);
      keptIh = rem.length === 0 ? null : (rem.length === 1 ? rem[0] : { ...rem[0], plans: rem });
    }
    const next = {
      schemaVersion: 1, lastTier0Ms: now, lastTier0HeadSha: curHead || prev.lastTier0HeadSha || '',
      lastExecMs: execRan ? now : Number(prev.lastExecMs || 0), lastExecHeadSha: execRan ? curHead : (prev.lastExecHeadSha || ''),
      lastDeepMs: opts.markDeep ? now : Number(prev.lastDeepMs || 0), lastFullAuditMs: opts.markFull ? now : Number(prev.lastFullAuditMs || 0),
      firstPendingAtMs: hasPendingChanges ? (Number(prev.firstPendingAtMs || 0) || now) : 0, lastDeepHeadSha: headSha, hasPendingChanges,
      status: openP0P1.some((f) => f.severity === 'P0') ? 'FAIL' : (openP0P1.length > 0 ? 'WARN' : 'PASS'),
      openP0P1Count: openP0P1.length, openP0P1Hash: openHash, bucketsSummary, hardLimits, intentCoverage,
      lastNotifiedHash: prev.lastNotifiedHash || '', lastNotifiedConvId: prev.lastNotifiedConvId || '',
      lastDeadManConvId: prev.lastDeadManConvId || '', lastTier0AttemptMs: Number(prev.lastTier0AttemptMs || 0),
      ...(prev.lastPlanCaptureKey ? { lastPlanCaptureKey: prev.lastPlanCaptureKey } : {}),
      ...(cpEntries.length ? { checkpointAtByConv: Object.fromEntries(cpEntries) } : {}),
      ...(keptIh ? { impactHighlight: keptIh } : {}), findings: nextFindings.slice(0, 80)
    };
    writeAtomic(statePath, JSON.stringify(next, null, 2));
    return { ok: true, statePath: normSlash(statePath), openP0P1Count: openP0P1.length, openP0P1Hash: openHash, status: next.status };
  });
}

export function ackAuditFinding(wsRoot, fp, targetState = 'IGNORED') {
  const statePath = path.join(wsRoot, '.brain/telemetry/audit-state.json');
  return withFileLock(statePath + '.lock', () => {
    const st = readJsonSafe(statePath); if (!st || !Array.isArray(st.findings)) return { ok: false, error: 'AUDIT_STATE_NOT_FOUND' };
    let updated = 0; for (const f of st.findings) if (f.fp === fp) { f.state = targetState; updated++; }
    const openAll = st.findings.filter((f) => f.state === 'OPEN'), openP0P1 = openAll.filter((f) => f.severity === 'P0' || f.severity === 'P1');
    st.openP0P1Count = openP0P1.length; st.openP0P1Hash = sha256Hex(openP0P1.map((f) => f.fp).sort().join(',')).slice(0, 12);
    st.bucketsSummary = { hardErrorCount: openAll.filter((f) => (f.bucket || bucketOf(f)) === 'hardError').length, contradictionCount: openAll.filter((f) => (f.bucket || bucketOf(f)) === 'contradiction').length, blindSpotCount: openAll.filter((f) => (f.bucket || bucketOf(f)) === 'blindSpot').length, p2Count: openAll.filter((f) => f.severity === 'P2').length };
    st.status = openP0P1.some((f) => f.severity === 'P0') ? 'FAIL' : (openP0P1.length > 0 ? 'WARN' : 'PASS');
    if (updated > 0) writeAtomic(statePath, JSON.stringify(st, null, 2));
    return { ok: updated > 0, updated, openP0P1Count: st.openP0P1Count };
  });
}

export function runPreflight(wsRoot, fwRoot = '', opts = {}) {
  const now = Number(opts.nowMs ?? Date.now()), prof = readJsonSafe(path.join(wsRoot, '.brain/project-profile.json')) || {}, { gitCwd } = resolveGitContext(wsRoot, prof);
  const locks = readJsonSafe(path.join(wsRoot, '.brain/telemetry/locks.json')) || {};
  if (Object.values(locks.activeBuildLocks || {}).some((l) => Number(l?.expiresAtEpochMs || 0) > now) || fs.existsSync(path.join(gitCwd, '.git/index.lock'))) return { ok: true, action: 'DEFERRED_ACTIVE_LOCK', reason: 'Đang có phiên /build hoặc thao tác Git hoạt động' };
  const st = readJsonSafe(path.join(wsRoot, '.brain/telemetry/audit-state.json')) || {}, hasGit = fs.existsSync(path.join(gitCwd, '.git'));
  const headSha = hasGit ? (spawnSync('git', ['rev-parse', 'HEAD'], { cwd: gitCwd, encoding: 'utf8', windowsHide: true }).stdout || '').trim() : '';
  const dirty = hasGit ? hasGitWorktreeChanges(gitCwd) : false, drift = isSelfFwRoot(wsRoot, prof) ? detectPlatformDrift(wsRoot, opts) : { driftDetected: false };
  const daysSinceFull = st.lastFullAuditMs ? Math.floor((now - Number(st.lastFullAuditMs)) / 86400000) : 999;
  if (!st.lastFullAuditMs || daysSinceFull >= 7 || drift.driftDetected) return { ok: true, action: 'WEEKLY_FULL', headSha, baseSha: st.lastDeepHeadSha || '', dirty, platformDrift: Boolean(drift.driftDetected) };
  if (headSha && headSha === st.lastDeepHeadSha && !dirty) return { ok: true, action: 'SKIPPED_NO_CHANGE', headSha };
  let changedFiles = [];
  if (hasGit && st.lastDeepHeadSha) {
    const df = spawnSync('git', ['diff', '--name-only', `${st.lastDeepHeadSha}..HEAD`], { cwd: gitCwd, encoding: 'utf8', windowsHide: true });
    if (df.status !== 0) return { ok: true, action: 'WEEKLY_FULL', headSha, baseSha: st.lastDeepHeadSha, dirty, reason: 'GIT_DIFF_FAILED' };
    if (df.stdout) changedFiles = df.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  }
  if (dirty) {
    const stOut = (spawnSync('git', ['status', '--porcelain', '-uall'], { cwd: gitCwd, encoding: 'utf8', windowsHide: true }).stdout || '');
    for (const ln of stOut.split(/\r?\n/)) { const m = ln.match(/^..\s+(?:.+?\s+->\s+)?(.+)$/); if (m && !FW_SSOT.TELEM_IGNORE_RE.test(m[1].trim())) changedFiles.push(m[1].trim()); }
    changedFiles = [...new Set(changedFiles)];
  }
  return { ok: true, action: 'DAILY_DIFF', headSha, baseSha: st.lastDeepHeadSha || '', dirty, changedFiles: changedFiles.slice(0, 60) };
}

const COV_BLIND_RE = /^(?:PROFILE_NO_|BOUNDARY_LANG_UNSUPPORTED|DRIFT_|STALE_TELEMETRY|NEAR_CAP_FILE|CODE_LINE_DENSE|GARDENER_REFACTOR_DUE|INTENT_GUARD_UNTESTED|ACTIVE_SUB_NO_TEST_ANCHOR|BR_NO_TEST_ANCHOR|BR_OVER_CAP|BLUEPRINT_TOO_COMPLEX|BLUEPRINT_FULL_MISSING_RULES|STRAY_TMP_FILE|CORE_KERNEL_SOFT_CAP|AGENTS_MD_LARGE|CUSTOM_RULE_LONG|LOCAL_PATH_WARN|IME_COMPOSING_WARN|TRACKING_PLAN_MISSING|NODE_ZERO_TESTS|IMPACT_BLIND_SPOT)/i;
const bucketOf = (f) => f?.severity === 'P0' ? 'hardError' : (COV_BLIND_RE.test(String(f?.ruleId || '')) ? 'blindSpot' : 'contradiction');
export function classifyAuditBuckets(findings = [], extras = {}) {
  const hardErrors = [], contradictions = [], items = [];
  for (const f of (Array.isArray(findings) ? findings : [])) {
    const bk = f?.bucket || bucketOf(f);
    if (bk === 'hardError') hardErrors.push(f); else if (bk === 'blindSpot') items.push(f); else contradictions.push(f);
  }
  return { hardErrors, contradictions, coverageAndBlindSpots: { items, intentCoverage: extras?.intentRes?.summary || null, hardLimits: Array.isArray(extras?.hardLimits) ? extras.hardLimits : [], ...(extras?.nodeTestCoverage ? { nodeTestCoverage: extras.nodeTestCoverage } : {}), ...(extras?.blindSpots ? { blindSpots: extras.blindSpots } : {}) } };
}

export function runFastStaticAudit(wsRoot, prof = {}, isSelfFw = false, opts = {}) {
  const ds = checkDownstreamSecurityAndSurface(wsRoot, prof, isSelfFw, opts);
  const par = opts.skipFrameworkParity ? [] : checkFrameworkParity(wsRoot, prof, isSelfFw, { ...opts, skipSelfSyncable: Boolean(opts.skipSelfSyncable) });
  const raw = [...par, ...checkDocConsistency(wsRoot, prof, isSelfFw, null, opts), ...ds.findings, ...(_auditIntent?.checkAuditConfigDrift?.(wsRoot, prof, isSelfFw) || []), ...(_impactEngine?.checkContractParity?.(wsRoot, prof, opts)?.findings || []), ...(_auditIntent?.checkSkillHygiene?.(wsRoot, isSelfFw) || [])];
  const findings = raw.map((f) => ({ fp: fpOf(f), ...f }));
  const buckets = classifyAuditBuckets(findings, { hardLimits: ds.hardLimits });
  return { ok: buckets.hardErrors.length === 0, buckets, findings };
}

export function runAudit(wsRoot, fwRoot = '', opts = {}) {
  const t0 = Date.now(), prof = readJsonSafe(path.join(wsRoot, '.brain/project-profile.json')) || {}, isSelfFw = isSelfFwRoot(wsRoot, prof);
  const gate = runGateSync(wsRoot, true, '', { readonly: true }), doctor = runDoctor(wsRoot, fwRoot, opts), findings = [];
  const pushF = (severity, ruleId, file, detail) => findings.push({ fp: fpOf({ ruleId, file, detail }), severity, ruleId, file, detail });
  for (const b of gate.brokenArchPaths) pushF('P0', 'BROKEN_ARCH_PATH', '.brain/docs/system-architecture.md', `Đường dẫn không tồn tại: ${b}`);
  for (const g of gate.godFiles) pushF('P1', 'GOD_FILE', g.file, `${g.lines} > ${prof?.invariants?.maxLines || 800} dòng`);
  for (const v of gate.invariantViolations) pushF('P0', v.rule, v.file, v.reason || v.target || '');
  for (const fe of gate.featureMapErrors) pushF('P0', 'FEATURE_MAP_ERROR', '.brain/docs/feature-map.md', fe);
  for (const w of gate.warnings) pushF('P2', w.split(':')[0], '.brain/', w);
  for (const n of (doctor.nearCapFiles || [])) pushF('P2', 'NEAR_CAP_FILE', n.file, `${n.lines}/${n.maxLines} dòng`);
  const capRisk = (doctor.nearCapFiles?.length || 0) + (gate.godFiles?.length || 0), rmObj = readJsonSafe(path.join(wsRoot, '.brain/release-metrics.json'));
  const rmSnaps = (rmObj?.snapshots || []).filter((s) => s && !s.rolledBack), latestRm = rmSnaps[0], rmBud = prof?.metrics?.budgets || rmObj?.budgets || {};
  const bloatDue = Boolean(latestRm?.poSummary?.gardenerDue && /bloat/i.test(String(latestRm.poSummary.gardenerTrigger || '')));
  if (capRisk >= 2 || bloatDue) pushF('P2', 'GARDENER_REFACTOR_DUE', '.brain/release-metrics.json', capRisk >= 2 ? `Có ${capRisk} tệp >= 700 dòng — nên tách 1 phiên /refactor dọn cấu trúc` : `${latestRm.poSummary.gardenerReason || 'Mã nguồn phình nhanh qua 3 mốc'} — nên chạy /refactor`);
  for (const [k, getV, u] of [['unitDurationMs', (s) => s.metrics?.speed?.unitMs, 'ms'], ['artifactKB', (s) => s.metrics?.resources?.artifactKB, 'KB'], ['hookMedianMs', (s) => s.metrics?.speed?.hookGateMs, 'ms'], ['lcpMs', (s) => s.metrics?.web?.lcpMs, 'ms']]) {
    const lim = Number(rmBud[k] || 0), vals = lim > 0 ? rmSnaps.map(getV).filter((v) => typeof v === 'number' && Number.isFinite(v)) : [];
    if (vals.length && vals[0] > lim && (vals[vals.length - 1] > lim || (vals.length >= 2 && vals[1] > lim && Math.abs((vals[0] - vals[1]) / Math.max(1, Math.abs(vals[1]))) <= 0.1))) pushF('P2', 'BUDGET_MISCONFIGURED', '.brain/project-profile.json', `Ngưỡng ${k}=${lim}${u} thấp hơn thực tế (${vals[0]}${u}${vals.length > 1 ? ` vs ${vals[vals.length - 1]}${u}` : ''}) — rà soát hoặc đặt 0 nếu là chỉ số tương đối`);
  }
  for (const adv of (doctor.docAudit?.advisory || [])) if (adv.status === 'STALE_TELEMETRY' || adv.status === 'PARITY_MISMATCH') pushF('P1', adv.status, adv.doc, adv.reason);
  const dsOpts = { p1BufferMap: gate._p1BufferMap, skipMermaidParity: true };
  const ds = checkDownstreamSecurityAndSurface(wsRoot, prof, isSelfFw, dsOpts), intentRes = _auditIntent ? _auditIntent.analyzeIntentChains(wsRoot, prof, { isSelfFw, changedFiles: opts.changedFiles }) : null;
  if ((ds.hasP1Code || isSelfFw) && intentRes?.hasIntentArtifacts) ds.recommendedLenses.push('04-intent-chain-audit.md');
  for (const f of [...checkFrameworkParity(wsRoot, prof, isSelfFw, dsOpts), ...checkDocConsistency(wsRoot, prof, isSelfFw, intentRes, dsOpts), ...ds.findings, ...(_auditIntent?.checkAuditConfigDrift?.(wsRoot, prof, isSelfFw) || []), ...(intentRes?.findings || []), ...(intentRes?.docFindings || []), ...(_auditIntent?.checkSkillHygiene?.(wsRoot, isSelfFw) || []), ...(_impactEngine?.checkContractParity?.(wsRoot, prof, dsOpts)?.findings || [])]) pushF(f.severity, f.ruleId, f.file, f.detail);
  const verify = opts.exec ? runVerificationExec(wsRoot, prof, isSelfFw, opts) : { status: 'NOT_RUN', checks: [] };
  if (verify.status === 'FAIL') for (const c of verify.checks.filter((x) => x.status === 'FAIL')) pushF('P0', 'VERIFY_CMD_FAIL', c.name, redactSecrets(c.stderr || 'Command failed'));
  const depAudit = (opts.exec && !opts.skipDepAudit) ? runDependencyAudit(wsRoot, prof, opts) : { status: 'NOT_RUN', checks: [] };
  for (const c of depAudit.checks) { if (c.critical > 0) pushF('P0', 'DEP_VULN_CRITICAL', c.file, c.detail); else if (c.high > 0 || c.status === 'WARN') pushF('P1', 'DEP_VULN_HIGH', c.file, c.detail); }
  const disc = _impactEngine?.discoverContracts?.(wsRoot, { prof, p1BufferMap: gate._p1BufferMap, skipGitLog: true }) || null;
  if (disc?.nodeTestCoverage?.zeroTestNodes?.length) pushF('P2', 'NODE_ZERO_TESTS', '.brain/docs/system-architecture.md', `Khối chưa có test bảo vệ: ${disc.nodeTestCoverage.zeroTestNodes.slice(0, 6).join(', ')}`);
  const bs = disc?.blindSpots;
  if (bs && (bs.unresolvedInternalCount || bs.dynamicImportCount || bs.skippedLargeCount || bs.unsupportedExtCount)) pushF('P2', 'IMPACT_BLIND_SPOT', '.brain/docs/system-architecture.md', `Điểm mù quét tĩnh: unresolved=${bs.unresolvedInternalCount}, dynamic=${bs.dynamicImportCount}, large=${bs.skippedLargeCount}, unsupportedExt=${bs.unsupportedExtCount}`);
  const hasP0 = findings.some((f) => f.severity === 'P0'), hasP1 = findings.some((f) => f.severity === 'P1'), status = (hasP0 || verify.status === 'FAIL') ? 'FAIL' : (hasP1 ? 'WARN' : 'PASS');
  const projectReadiness = _impactEngine?.evaluateProjectReadiness?.(wsRoot, prof, doctor.docAudit) || null;
  const buckets = classifyAuditBuckets(findings, { intentRes, hardLimits: ds.hardLimits, nodeTestCoverage: disc?.nodeTestCoverage || null, blindSpots: bs || null });
  return { ok: !hasP0 && verify.status !== 'FAIL', status, readonly: true, elapsedMs: Date.now() - t0, isSelfFw, counts: { p0: findings.filter((f) => f.severity === 'P0').length, p1: findings.filter((f) => f.severity === 'P1').length, p2: findings.filter((f) => f.severity === 'P2').length }, findings, buckets, recommendedLenses: ds.recommendedLenses, hardLimits: ds.hardLimits, intentChainSummary: intentRes?.summary || null, agentReadiness: doctor.agentReadiness || null, projectReadiness, verify, depAudit, docAudit: doctor.docAudit, gateSummary: { ok: gate.ok, warningsCount: gate.warnings.length }, doctorOk: doctor.ok };
}

export async function runAuditCommand(wsRoot, fwRoot = '', args = {}) {
  if (args.ack) return ackAuditFinding(wsRoot, String(args.ack), 'ACKED');
  if (args.ignore) return ackAuditFinding(wsRoot, String(args.ignore), 'IGNORED');
  if (args.preflight) return runPreflight(wsRoot, fwRoot);
  if (args.fleet) {
    const mf = readJsonSafe(path.join(fwRoot || wsRoot, '.brain/telemetry/shards/manifest.json')) || { projects: [] };
    const projects = mf.projects.filter((p) => p?.workspaceRoot && !isLabProject(p) && !isEphemeralWorkspace(p.workspaceRoot, p.slug)).map((p) => {
      if (!fs.existsSync(p.workspaceRoot)) return { slug: p.slug, ok: true, status: 'UNREACHABLE_OFFLINE', workspaceRoot: p.workspaceRoot };
      const pre = runPreflight(p.workspaceRoot, fwRoot); if (pre.action === 'DEFERRED_ACTIVE_LOCK') return { slug: p.slug, ok: true, status: 'DEFERRED_ACTIVE_LOCK' };
      const r = runAudit(p.workspaceRoot, fwRoot, { exec: Boolean(args.exec) }); return { slug: p.slug, ok: r.ok, status: r.status, counts: r.counts };
    });
    return { ok: projects.every((p) => p.ok), fleetCount: projects.length, projects };
  }
  const res = runAudit(wsRoot, fwRoot, { exec: Boolean(args.exec) });
  if (args.writeState || args.markDeep || args.markFull) {
    const prevSt = readJsonSafe(path.join(wsRoot, '.brain/telemetry/audit-state.json')) || {};
    const allowDeep = Boolean(args.exec || args.forceDeep || res.verify?.status === 'NOT_APPLICABLE' || (prevSt.lastExecMs && Date.now() - Number(prevSt.lastExecMs) < 1800000));
    if (args.markDeep && !allowDeep) res.markDeepBlocked = true;
    res.stateSaved = writeAuditState(wsRoot, res, { markDeep: Boolean(args.markDeep && allowDeep), markFull: Boolean(args.markFull && allowDeep) });
  }
  return res;
}
