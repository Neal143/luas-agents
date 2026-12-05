// AI-Native Lean Core - Portable Core Utilities (0 external deps, hot-hook safe)
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const normSlash = (p) => String(p || '').replace(/\\/g, '/');
export const MANAGED_RULE_NAMES = new Set(['core-kernel.md', 'workflow-arch.md', 'software-arch.md', 'ui-semantic-hooks.md', 'in-app-ai-node.md', 'ps1-encoding.md']);
export const FW_SSOT = {
  PORTABLE_CORE: ['core-utils.mjs', 'ai-native-cli.mjs', 'gate-checks.mjs', 'audit-checks.mjs', 'audit-intent.mjs', 'release-metrics.mjs', 'git-advisor.mjs', 'impact-engine.mjs', 'cli-provision.mjs'],
  ADAPTER_SCRIPTS: ['plan-approval-gate.mjs', 'pre-invocation-check.mjs', 'stop-telemetry-trigger.mjs'],
  CORE_SCRIPTS: ['core-utils.mjs', 'plan-approval-gate.mjs', 'pre-invocation-check.mjs', 'stop-telemetry-trigger.mjs', 'gate-checks.mjs', 'ai-native-cli.mjs', 'audit-checks.mjs', 'audit-intent.mjs', 'release-metrics.mjs', 'git-advisor.mjs', 'impact-engine.mjs', 'cli-provision.mjs'],
  MANAGED_RULE_NAMES,
  RETIRED_FILES: new Set(['ps1-encoding.md', 'enforce-utf8-bom.mjs', 'enforce-utf8-bom.ps1', 'plan-approval-gate.ps1', 'detect-structure-changes.ps1', 'manage-partition2-snapshot.ps1', 'invoke-checkpoint.ps1', 'invoke-evolution-triage.ps1', 'invoke-sandbox-upgrade.ps1', 'update-live-telemetry.ps1', 'provision-workspace.ps1']),
  RETIRED_AGENT_DIRS: new Set(['explorer-agent', 'architect-agent', 'builder-agent', 'debugger-agent', 'prototype-optimizer-agent', 'ux-visual-critic-agent']),
  LAB_KEEP: new Set(['prototype-optimizer-agent', 'ux-visual-critic-agent', 'detect-structure-changes.ps1', 'test-design-prototype.ps1', 'invoke-checkpoint.ps1', 'provision-workspace.ps1']),
  OPTIONAL_DOCS: new Set(['business-gtm-canvas.md', 'gtm-strategy.md', 'design-system.md', 'product-vision.md', 'feature-map.md', 'deploy-runbook.md']),
  SKIP_DIRS: new Set(['node_modules', 'dist', 'build', 'out', 'coverage', '.git', '.save-data', 'sandbox-data', '.venv', 'venv', '__pycache__', 'target', 'vendor', '.next', '.nuxt', 'archive']),
  DESTRUCTIVE_SKILLS: new Set(['checkpoint', 'rollback', 'deploy']),
  ROOT_ONLY_SKILLS: new Set(['evolve', 'upgrade-sandbox', 'new-project', 'new-sandbox', 'ai-framework-provisioner']),
  TELEM_IGNORE_RE: /^(?:\?\?\s+)?(?:\.brain\/telemetry\/(?:[^/]+\.(?:json|lock|tmp(?:\.\d+)?)|(?:handoffs|shards)\/.+)|\.brain\/release-metrics\.json)$/i
};
export const CORE_SCRIPTS = FW_SSOT.CORE_SCRIPTS;
export function isSelfFwRoot(wsRoot, prof = {}) { return Boolean(prof?.frameworkRoot === '.' || (wsRoot && fs.existsSync(path.join(wsRoot, 'resources', 'hooks-store', 'scripts', 'ai-native-cli.mjs')))); }
export function readJsonSafe(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } }
export function sleepSync(ms) { if (ms > 0) try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch {} }
export function writeAtomic(p, txt) {
  const dir = path.dirname(p), tmp = `${p}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(tmp, txt, 'utf8');
  try {
    for (let i = 0; i < 3; i++) {
      try { fs.renameSync(tmp, p); return; } catch (e) { if ((e?.code === 'EPERM' || e?.code === 'EBUSY') && i < 2) sleepSync(10); else throw e; }
    }
  } catch { fs.writeFileSync(p, txt, 'utf8'); } finally { try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch {} }
}
export function withFileLock(lockPath, fn, ttlMs = 5000, waitMs = 1500, opts = {}) {
  const dir = path.dirname(lockPath), token = `${process.pid}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`, deadline = Date.now() + waitMs;
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  let timedOut = false, acquired = false;
  while (true) {
    try { const fd = fs.openSync(lockPath, 'wx'); try { fs.writeSync(fd, token); } finally { fs.closeSync(fd); } acquired = true; break; } catch (err) {
      if (err?.code !== 'EEXIST') break;
      try { if (Date.now() - fs.statSync(lockPath).mtimeMs > ttlMs) { try { fs.unlinkSync(lockPath); } catch {} continue; } } catch { continue; }
      if (Date.now() >= deadline) { timedOut = true; break; }
      sleepSync(15);
    }
  }
  if (!acquired && opts.failClosed) throw new Error(timedOut ? 'LOCK_TIMEOUT' : 'LOCK_FAILED');
  try { return fn(); } finally { if (acquired) try { if (fs.readFileSync(lockPath, 'utf8') === token) fs.unlinkSync(lockPath); } catch {} }
}

const escRe = (s) => s.replace(/[.+^${}()|[\]\\]/g, '\\$&');
export function globToBody(g) {
  let out = '';
  for (let i = 0; i < g.length; i++) {
    if (g[i] === '{') {
      const end = g.indexOf('}', i);
      if (end > i) {
        out += `(?:${g.slice(i + 1, end).split(',').map((s) => globToBody(s.trim())).join('|')})`;
        i = end;
        continue;
      }
    }
    if (g[i] === '*' && g[i + 1] === '*') { out += g[i + 2] === '/' ? (i += 2, '(?:.*/)?') : (i++, '.*'); continue; }
    out += g[i] === '*' ? '[^/]*' : (g[i] === '?' ? '[^/]' : escRe(g[i]));
  }
  return out;
}
export const globToRegex = (glob) => new RegExp('^' + globToBody(normSlash(glob).replace(/^\/+/, '')) + '$', 'i');

export const splitMdRow = (ln) =>
  String(ln || '').trim()
    .replace(/`[^`]*`/g, (m) => m.replace(/\|/g, '\u0000'))
    .split(/(?<!\\)\|/).slice(1, -1)
    .map((c) => c.replace(/\u0000/g, '|').replace(/\\\|/g, '|').trim());

export const SECRET_PATTERNS = [
  { id: 'OPENAI_KEY', re: /\bsk-[A-Za-z0-9_-]{20,}/g }, { id: 'GOOGLE_KEY', re: /\bAIza[0-9A-Za-z_-]{32,}/g },
  { id: 'GH_TOKEN', re: /\bgh[pousr]_[A-Za-z0-9]{20,}/g }, { id: 'GH_PAT', re: /\bgithub_pat_[A-Za-z0-9_]{20,}/g },
  { id: 'AWS_ACCESS', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g }, { id: 'STRIPE_KEY', re: /\b(?:sk|rk)_(?:live|test)_[0-9A-Za-z]{16,}/g },
  { id: 'WEBHOOK_SECRET', re: /\bwhsec_[A-Za-z0-9]{16,}/g }, { id: 'SLACK_KEY', re: /\bxox[baprs]-[A-Za-z0-9-]{16,}/g },
  { id: 'GITLAB_HF_NPM_SG', re: /\b(?:glpat-[A-Za-z0-9_-]{20,}|hf_[A-Za-z0-9]{20,}|npm_[A-Za-z0-9]{20,}|SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,})/g },
  { id: 'JWT_TOKEN', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
  { id: 'PRIVATE_KEY', re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----(?:[\s\S]{0,8192}?-----END [A-Z0-9 ]*PRIVATE KEY-----|[^\n]*(?:\n(?![ \t]*\r?\n)[^\n]{1,128}){0,32})/g },
  { id: 'DB_URI_PASS', re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^:\s'"`]+:[^@\s'"`]+@/gi },
  { id: 'BEARER_TOKEN', re: /\bBearer\s+[A-Za-z0-9._+/=-]{16,}/gi }, { id: 'BASIC_AUTH', re: /\bBasic\s+[A-Za-z0-9+/=]{16,}/g },
  { id: 'COOKIE_HEADER', re: /\b(?:Set-Cookie|Cookie)\s*:\s*(?!\[REDACTED\])[^\r\n;]{12,}/gi }, { id: 'AUTH_HEADER', re: /\b(?:Authorization|X-API-Key)\s*:\s*(?!Bearer\b|Basic\b|\[REDACTED\])[^\s'"`,;]{12,}/gi },
  { id: 'TELEGRAM_BOT', re: /\b\d{8,10}:[A-Za-z0-9_-]{30,}\b/g }, { id: 'URL_SECRET_PARAM', re: /[?&](?:api_?key|access_?token|auth_?token|secret|token|password|passwd)=(?!\[REDACTED\])[^&\s'"`]{12,}/gi }
];
const KV_SECRET_RE = /(['"]?)(?:api[_-]?key|secret|password|passwd|access[_-]?token|auth[_-]?token|token)\1\s*[:=]\s*(['"]?)(?!\[REDACTED\])[^\s'"`,;}{]{12,}\2/gi;
export const redactSecrets = (text) => {
  let out = String(text || ''); if (!out) return '';
  for (const { re } of SECRET_PATTERNS) { re.lastIndex = 0; out = out.replace(re, '[REDACTED]'); }
  KV_SECRET_RE.lastIndex = 0; return out.replace(KV_SECRET_RE, '[REDACTED]');
};
export const scanSecretsInText = (txt, opts = {}) => {
  const s = String(txt || ''), hits = [];
  for (const { id, re } of SECRET_PATTERNS) { re.lastIndex = 0; if (re.test(s)) hits.push(id); }
  if (opts?.includeKv) { KV_SECRET_RE.lastIndex = 0; if (KV_SECRET_RE.test(s)) hits.push('KV_SECRET'); }
  return hits;
};
export const sanitizeLocalPaths = (txt) => String(txt || '').replace(/[A-Za-z]:\\Users\\[^\\/\s'"`<>|]+/g, '<HOME>').replace(/[A-Za-z]:\/Users\/[^/\s'"`<>|]+/g, '<HOME>').replace(/(^|[\s"'`(=:])\/(?:Users|home)\/[^/\s'"`<>|]+/g, '$1<HOME>');
export function findWorkspaceRoot(startPath) {
  if (!startPath) return '';
  let cur = path.resolve(String(startPath).replace(/^"+|"+$/g, ''));
  try { if (fs.existsSync(cur) && fs.statSync(cur).isFile()) cur = path.dirname(cur); } catch {}
  while (cur) {
    if (fs.existsSync(path.join(cur, '.brain', 'project-profile.json'))) return cur;
    const p = path.dirname(cur);
    if (!p || p === cur) break;
    cur = p;
  }
  return '';
}
export function detectLanIps() {
  const realIps = [], virtIps = [];
  try {
    for (const [ifName, addrs] of Object.entries(os.networkInterfaces() || {})) {
      const isVirt = /vEthernet|WSL|Hyper-V|Docker|VirtualBox|VMware|Loopback/i.test(ifName);
      for (const a of (addrs || [])) if (a && !a.internal && (a.family === 'IPv4' || a.family === 4) && a.address && !a.address.startsWith('169.254.')) (isVirt ? virtIps : realIps).push(a.address);
    }
  } catch {}
  return [...new Set([...realIps, ...virtIps])];
}
export function resolveGitContext(wsRoot, prof = {}) {
  if (fs.existsSync(path.join(wsRoot, '.git'))) return { gitCwd: wsRoot, relPrefix: '' };
  const pDir = String(prof?.productDir || '').trim();
  return (pDir && fs.existsSync(path.join(wsRoot, pDir, '.git'))) ? { gitCwd: path.join(wsRoot, pDir), relPrefix: normSlash(pDir).replace(/\/+$/, '') } : { gitCwd: wsRoot, relPrefix: '' };
}

export const isLabPath = (p) => /(?:^|[/\\])(?:[^/\\]*-lab|sandbox-lab)(?:$|[/\\])/i.test(String(p || ''));
export const isLabProject = (p) => Boolean(p && (isLabPath(p.workspaceRoot || '') || /(?:^|-)lab$/i.test(String(p.slug || p.projectSlug || ''))));
export function isEphemeralWorkspace(wsPath, slug = '') {
  const n = normSlash(wsPath || '').toLowerCase();
  if (slug && /^swarm-/i.test(String(slug))) return true;
  if (!n) return false;
  return Boolean(/\/(?:temp|tmp)\/ainative-/i.test(n) || /\/\.gemini\/antigravity\/worktrees(?:\/|$)/i.test(n) || /(?:^|\/)swarm-[a-z0-9-]+$/i.test(n));
}
export const sha256Hex = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

export function safeSliceMd(str, maxLen) {
  const s = String(str || '').trim();
  if (s.length <= maxLen) return s;
  let cut = s.slice(0, maxLen).replace(/\s+\S*$/, '').trim() || s.slice(0, maxLen);
  if (((cut.match(/`/g) || []).length % 2) === 1) cut = cut.replace(/`[^`]*$/, '').trim();
  if (((cut.match(/\*\*/g) || []).length % 2) === 1) cut = cut.replace(/\*\*[^*]*$/, '').trim();
  return cut;
}

const classifyQuadrant = (iStep, fOut) => {
  if (!(iStep >= 1 && iStep <= 10) || !(fOut >= 1 && fOut <= 10)) return 'WATCH';
  if (iStep >= 7 && fOut >= 7) return 'CORE_OPPORTUNITY';
  if (iStep >= 7 && fOut <= 4) return 'PROTECT';
  if (iStep <= 4 && fOut >= 7) return 'NOISE_TRAP';
  if (iStep <= 4 && fOut <= 4) return 'IGNORE';
  return 'WATCH';
};

const FEAT_ID_RE = /(?<![A-Za-z0-9_-])(F-\d+)(?!\.\d|\d|[A-Za-z0-9_-])/gi;

export function parseProductVision(filePath, prof = {}, validFeatureIds = null, activeFeatureIds = null) {
  const emptyForces = { raw: '', push: '', pull: '', anxiety: '', habit: '' };
  const emptyCanvas = {
    hasCanvas: false, jobPerformer: '', aspirations: '', relatedJobs: '', circumstances: '',
    emotionalSocialJobs: '', consumptionJobs: '', consumptionFeatureIds: [], consumptionItems: [], fourForces: emptyForces,
    desiredOutcomes: [], jobSteps: [], bottleneckCount: 0, uncoveredBottlenecks: [], featureToOutcomes: {}
  };
  const empty = {
    exists: false,
    axes: { intelligence: 'deterministic', surface: 'headless', productScope: prof.productScope || 'internal', engagementCadence: prof.engagementCadence || 'utility' },
    positioning: '', coreJob: '', desiredOutcome: '', counterMetric: '', appetite: '', mlpSlice: '', noGos: [], killAssumptions: [], milestones: [],
    jtbdCanvas: emptyCanvas
  };
  if (!fs.existsSync(filePath)) return empty;
  const txt = fs.readFileSync(filePath, 'utf8'), field = (rx) => (txt.match(rx)?.[1] || '').trim(), axesLine = field(/\*\*4 Công tắc[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i);
  const axes = {
    intelligence: axesLine.match(/Intelligence:[ \t]*([^|`\r\n]+)/i)?.[1]?.trim() || 'ai-native',
    surface: axesLine.match(/Surface:[ \t]*([^|`\r\n]+)/i)?.[1]?.trim() || 'gui',
    productScope: axesLine.match(/productScope:[ \t]*([a-z]+)/i)?.[1] || prof.productScope || 'internal',
    engagementCadence: axesLine.match(/engagementCadence:[ \t]*([a-z]+)/i)?.[1] || prof.engagementCadence || 'utility'
  };
  const noGos = [...txt.matchAll(/^[ \t]*-[ \t]*(?:`|\*\*)?No-Go[ \t]*\d+:?(?:`|\*\*)?:?[ \t]*([^\r\n]+)/gim)].map((m) => m[1].trim()), milestones = [], killAssumptions = [], jobSteps = [];
  const toSet = (s) => (s instanceof Set ? new Set([...s].map((x) => String(x).toUpperCase())) : null);
  const validSet = validFeatureIds instanceof Set && validFeatureIds.size > 0 ? toSet(validFeatureIds) : null;
  const covSet = toSet(activeFeatureIds) || validSet;
  const featToOut = new Map(), addFeatOut = (fid, oid) => { if (!fid || !oid) return; if (!featToOut.has(fid)) featToOut.set(fid, new Set()); featToOut.get(fid).add(oid); };
  for (const line of txt.split(/\r?\n/)) {
    if (!line.startsWith('|') || /^\|[\s:\-|]+\|$/.test(line)) continue;
    const c = splitMdRow(line);
    if (c.length < 4) continue;
    const id = c[0].replace(/[*`]/g, '').trim();
    if (c.length >= 5 && /^M\d+/i.test(id)) {
      const st = c[4].replace(/[*`]/g, '').trim().toUpperCase();
      milestones.push({ id, title: c[1].replace(/\*\*/g, ''), scope: c[2].replace(/`/g, ''), exitCriteria: c[3], status: st, convergencePct: st === 'COMPLETED' ? 100 : (st === 'ACTIVE' ? 65 : 0), deliverables: [] });
    } else if (c.length >= 5 && /^KA-\d+/i.test(id)) {
      killAssumptions.push({ id, riskGroup: c[1].replace(/[*`]/g, ''), assumption: c[2], mitigation: c[3], status: c[4].replace(/[*`]/g, '') });
    } else {
      const jm = id.match(/^(\d{1,2})\.\s*([^\r\n|]{2,140})$/);
      const stepNum = jm ? Number(jm[1]) : 0;
      if (jm && stepNum >= 1 && stepNum <= 12 && !/^(?:Giai\s*đoạn|Stage|Bước(?:\s+công\s+việc)?|Step)$/i.test(jm[2].trim()) && jobSteps.length < 14) {
        const opp = String(c[3] || '').replace(/[*`]/g, '').trim();
        const c1Clean = String(c[1] || '').replace(/[*`]/g, '').trim();
        const iMatch = c1Clean.match(/^(\d{1,2})$/);
        const iStep = iMatch && Number(iMatch[1]) >= 1 && Number(iMatch[1]) <= 10 ? Number(iMatch[1]) : null;
        const rawCol5 = c.length >= 5 ? String(c[4] || '') : '';
        const rawFeats = [...new Set([...rawCol5.matchAll(FEAT_ID_RE)].map((m) => m[1].toUpperCase()))];
        const explicitMap = new Map();
        for (const mm of rawCol5.matchAll(/(?<![A-Za-z0-9_-])(F-\d+)(?!\.\d|\d)\s*:\s*([^);|\r\n]+)/gi)) {
          const dos = [...mm[2].matchAll(/\b(DO-\d+)\b/gi)].map((x) => x[1].toUpperCase());
          if (dos.length > 0) explicitMap.set(mm[1].toUpperCase(), new Set(dos));
        }
        const unmappedFeatureIds = validSet ? rawFeats.filter((fid) => !validSet.has(fid)) : [];
        const hasCoverage = covSet ? rawFeats.some((fid) => covSet.has(fid)) : rawFeats.length > 0;
        const rawStageTxt = jm[2].trim();
        const ckM = rawStageTxt.match(/\(([^()]{2,40})\)\s*$/);
        const checklistStage = iStep && ckM ? ckM[1].trim() : '';
        const cleanStageTitle = iStep && ckM ? rawStageTxt.slice(0, ckM.index).trim() : rawStageTxt;
        if (iStep !== null) {
          const outcomes = String(c[2] || '').split(/<br\s*\/?>|\s*•\s*/i).map((s) => s.replace(/^[-*]\s+/, '').trim()).filter(Boolean).slice(0, 6).map((rawO) => {
            const dom = rawO.match(/^[*`]*(DO-\d+):?[*`]*\s*/i);
            const outId = dom ? dom[1].toUpperCase() : '', body = dom ? rawO.slice(dom[0].length) : rawO;
            const fm = body.match(/[*`]*[\[(]\s*F\s*=\s*(\d{1,2})(★|\*)?\s*[\])][*`]*\.?(?:\s*\([^)\r\n]{1,40}\))?\s*$/i);
            const fVal = fm ? Math.min(10, Math.max(1, Number(fm[1]))) : null;
            const cleanText = fm ? body.slice(0, fm.index).trim() : body.trim();
            const outFeats = (outId && explicitMap.size > 0)
              ? rawFeats.filter((fid) => !explicitMap.has(fid) || explicitMap.get(fid).has(outId))
              : [...rawFeats];
            for (const fid of outFeats) addFeatOut(fid, outId);
            return {
              ...(outId ? { id: outId } : {}),
              text: safeSliceMd(cleanText, 240), fOutcome: fVal, verified: Boolean(fm && fm[2]),
              priorityScore: fVal ? iStep * fVal : null, quadrant: classifyQuadrant(iStep, fVal), featureIds: outFeats
            };
          });
          const maxScore = outcomes.reduce((mx, o) => Math.max(mx, o.priorityScore || 0), 0);
          const hasCore = outcomes.some((o) => o.quadrant === 'CORE_OPPORTUNITY');
          const bestOut = [...outcomes].sort((a, b) => (b.priorityScore || 0) - (a.priorityScore || 0))[0];
          const topQuadrant = hasCore ? 'CORE_OPPORTUNITY' : (bestOut?.quadrant || (/Đột\s*phá|BOTTLENECK/i.test(opp) ? 'CORE_OPPORTUNITY' : 'WATCH'));
          const isBottleneck = topQuadrant === 'CORE_OPPORTUNITY' || /BOTTLENECK|Đột\s*phá/i.test(opp);
          jobSteps.push({
            step: stepNum, stage: `${stepNum}. ${cleanStageTitle}`, checklistStage, iStep, maxScore, topQuadrant,
            outcomes, goal: '', outcome: safeSliceMd(outcomes.map((o) => o.text).join(' • '), 500),
            opportunity: opp || (isBottleneck ? 'Cơ hội đột phá' : 'Thường'), isBottleneck,
            featureIds: rawFeats, hasCoverage, unmappedFeatureIds
          });
        } else {
          const isBottleneck = /BOTTLENECK/i.test(opp);
          const dom = String(c[2] || '').trim().match(/^`?(DO-\d+):?`?\s*/i);
          const outId = dom ? dom[1].toUpperCase() : '', outText = safeSliceMd(dom ? String(c[2]).trim().slice(dom[0].length) : c[2], 220);
          for (const fid of rawFeats) addFeatOut(fid, outId);
          jobSteps.push({
            step: stepNum, stage: `${stepNum}. ${rawStageTxt}`, checklistStage: '', iStep: null, maxScore: 0,
            topQuadrant: isBottleneck ? 'CORE_OPPORTUNITY' : 'WATCH',
            outcomes: outText ? [{ ...(outId ? { id: outId } : {}), text: outText, fOutcome: null, verified: false, priorityScore: null, quadrant: isBottleneck ? 'CORE_OPPORTUNITY' : 'WATCH', featureIds: [...rawFeats] }] : [],
            goal: safeSliceMd(c[1], 220), outcome: outText, opportunity: opp || 'Thường', isBottleneck,
            featureIds: rawFeats, hasCoverage, unmappedFeatureIds
          });
        }
      }
    }
  }
  const parseOdi = () => {
    const m = txt.match(/^[ \t]*(?:[-*+]|\d+\.)[ \t]+\*\*Desired\s+Outcomes?[^*\r\n]*\*\*:?[ \t]*(.*)$/im);
    if (!m) return { text: '', items: [] };
    const inline = m[1].trim();
    if (inline) return { text: inline, items: inline.split(/\s*•\s*/).map((s) => s.trim()).filter(Boolean).slice(0, 6) };
    const tail = txt.slice(m.index + m[0].length).split(/\r?\n/).slice(1), items = [];
    for (const ln of tail) {
      const bm = ln.match(/^(?:[ \t]{2,}|\t)(?:[-*+]|\d+\.)[ \t]+(.+)$/);
      if (!bm) break;
      const cleaned = bm[1].trim().replace(/[.;]+$/, '').trim();
      if (cleaned) items.push(cleaned);
      if (items.length >= 6) break;
    }
    return { text: safeSliceMd(items.join(' • '), 700), items };
  };
  const odi = parseOdi(), coreJob = field(/\*\*(?:Core|Main)\s+Job(?:\s+Statement)?[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i);
  const jobPerformer = field(/\*\*Đối tượng mục tiêu[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i) || field(/\*\*Job\s+Performer[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i);
  const circumstances = field(/\*\*Bối cảnh[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i) || field(/\*\*Circumstances[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i);
  const aspirations = field(/\*\*Khát vọng[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i) || field(/\*\*Aspirations?[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i);
  const relatedJobs = field(/\*\*Công việc Liên quan[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i) || field(/\*\*Related\s+Jobs?[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i);
  const emotionalSocialJobs = field(/\*\*Emotional\s*(?:&|and)\s*Social\s+Jobs?[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i);
  const consumptionJobs = field(/\*\*Công việc Tiêu dùng[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i) || field(/\*\*Consumption\s+Jobs?[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i);
  const consumptionFeatureIds = [...new Set([...consumptionJobs.matchAll(FEAT_ID_RE)].map((m) => m[1].toUpperCase()))];
  const consumptionItems = consumptionJobs.split(/\s*;\s*/).map((seg) => {
    const cm = seg.trim().match(/^[*`]*(CJ-\d+):?[*`]*\s*/i), cid = cm ? cm[1].toUpperCase() : '';
    const fids = [...new Set([...seg.matchAll(FEAT_ID_RE)].map((m) => m[1].toUpperCase()))];
    for (const fid of fids) addFeatOut(fid, cid);
    const clean = safeSliceMd((cm ? seg.trim().slice(cm[0].length) : seg).replace(/\([^)]*\bF-\d+\b[^)]*\)/gi, '').trim(), 180);
    return (cid || fids.length > 0) ? { ...(cid ? { id: cid } : {}), text: clean, featureIds: fids } : null;
  }).filter(Boolean);
  const featureToOutcomes = Object.fromEntries([...featToOut.entries()].map(([k, s]) => [k, [...s]]));
  const fourForcesRaw = field(/\*\*Bốn lực chuyển đổi[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i) || field(/\*\*Four\s+Forces[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i);
  const pickForce = (rx) => (fourForcesRaw.match(rx)?.[1] || '').replace(/^[`:\s*]+|[`*\s]+$/g, '').trim();
  const fourForces = {
    raw: fourForcesRaw,
    push: pickForce(/Push\s*:?\s*([^|•\r\n]+)/i), pull: pickForce(/Pull\s*:?\s*([^|•\r\n]+)/i),
    anxiety: pickForce(/Anxiety\s*:?\s*([^|•\r\n]+)/i), habit: pickForce(/Habit\s*:?\s*([^|•\r\n]+)/i)
  };
  const uncoveredBottlenecks = jobSteps.filter((s) => s.isBottleneck && !s.hasCoverage).map((s) => s.stage);
  const jtbdCanvas = {
    hasCanvas: Boolean(jobSteps.length > 0 || aspirations || relatedJobs || circumstances || emotionalSocialJobs || consumptionJobs || fourForcesRaw),
    jobPerformer, aspirations, relatedJobs, circumstances, emotionalSocialJobs, consumptionJobs, consumptionFeatureIds, consumptionItems, fourForces,
    desiredOutcomes: odi.items, jobSteps, bottleneckCount: jobSteps.filter((s) => s.isBottleneck).length, uncoveredBottlenecks, featureToOutcomes
  };
  return {
    exists: true, axes, positioning: field(/\*\*Khác biệt cốt lõi[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i),
    coreJob, desiredOutcome: odi.text, counterMetric: field(/\*\*Counter-Metrics?[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i),
    appetite: field(/\*\*Khẩu vị Đầu tư[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i), mlpSlice: field(/\*\*Lát cắt MLP[^*\r\n]*\*\*:?[ \t]*([^\r\n]+)/i),
    noGos, killAssumptions, milestones, jtbdCanvas
  };
}

export function parseJobStories(rawTxt) {
  const stories = [];
  let inFence = false;
  for (const raw of String(rawTxt || '').split(/\r?\n/)) {
    const ln = raw.trim();
    if (ln.startsWith('```')) { inFence = !inFence; continue; }
    if (inFence) continue;
    const m = ln.match(/^[-*]\s+(?:\*\*|`)*(JS-\d+)(?:\*\*|`)*\s*((?:`?\[[^\]]+\]`?\s*)*):?\s*(.+)$/i);
    if (!m) continue;
    const id = m[1].toUpperCase(), meta = m[2] || '', text = safeSliceMd(m[3].replace(/^:\s*/, ''), 280);
    const steps = [];
    for (const sm of meta.matchAll(/(?:Step|Bước)\s*([0-9,\s]+)(?=[^0-9,\s]|$)/gi)) {
      for (const n of sm[1].match(/\d{1,2}/g) || []) { const v = Number(n); if (v >= 1 && v <= 12 && !steps.includes(v)) steps.push(v); }
    }
    steps.sort((a, b) => a - b);
    const fm = meta.match(/\b(F-\d+)\b/i);
    const outcomeIds = [...new Set([...meta.matchAll(/\b((?:DO|CJ)-\d+)\b/gi)].map((x) => x[1].toUpperCase()))];
    stories.push({ id, featureId: fm ? fm[1].toUpperCase() : null, step: steps[0] ?? null, steps, outcomeIds, verified: /\bVERIFIED\b|★|✓/i.test(meta), text });
  }
  return stories;
}

export function parseSubFeatureContracts(rawTxt) {
  const contracts = {};
  let inFence = false, count = 0, hdr = null;
  for (const raw of String(rawTxt || '').split(/\r?\n/)) {
    const ln = raw.trim();
    if (ln.startsWith('```')) { inFence = !inFence; continue; }
    if (inFence || !ln.startsWith('|')) { hdr = null; continue; }
    if (/^\|[\s:\-|]+\|$/.test(ln)) continue;
    const cols = splitMdRow(ln).map((c) => c.replace(/^`|`$/g, '').trim());
    const c0 = cols[0].replace(/[*`]/g, '').trim().toUpperCase();
    if (/^(?:MÃ\s*CON|SUB-?ID)$/i.test(c0)) {
      const f = (rx, d) => { const i = cols.findIndex((c) => rx.test(c)); return i >= 0 ? i : d; };
      const pIdx = cols.findIndex((c) => /Mục\s*đích|Job\s*Stor|Purpose/i.test(c));
      hdr = { purpose: pIdx, entry: f(/Điểm\s*vào|Entry/i, pIdx >= 0 ? 2 : 1), obs: f(/Kết\s*quả|Observable/i, pIdx >= 0 ? 3 : 2), anc: f(/Neo|Anchor/i, pIdx >= 0 ? 4 : 3), st: f(/Trạng\s*thái|Status/i, pIdx >= 0 ? 5 : 4) };
      continue;
    }
    if (!/^F-\d+\.\d+$/.test(c0) || (cols.length !== 5 && cols.length !== 6)) continue;
    const map = hdr || (cols.length === 6 ? { purpose: 1, entry: 2, obs: 3, anc: 4, st: 5 } : { purpose: -1, entry: 1, obs: 2, anc: 3, st: 4 });
    const purposeRaw = map.purpose >= 0 ? (cols[map.purpose] || '') : '';
    const entryRaw = cols[map.entry] || '', obsRaw = cols[map.obs] || '', anchorsRaw = cols[map.anc] || '', stRaw = cols[map.st] || 'PLANNED';
    const stUp = String(stRaw).replace(/[*`]/g, '').trim().toUpperCase();
    const status = /^(?:ACTIVE|LIVE|DONE)$/.test(stUp) ? 'ACTIVE' : (stUp === 'DESIGNED' ? 'DESIGNED' : 'PLANNED');
    const purposes = purposeRaw.split(/[,;/\s]+/).map((s) => s.trim().replace(/^`+|`+$/g, '')).filter((s) => s && !/^(?:N\/A|NONE|-|TBD)$/i.test(s)).map((tok) => {
      const up = tok.toUpperCase();
      if (/^JS-\d+$/.test(up)) return { kind: 'js', value: up };
      if (/^CJ-\d+$/.test(up)) return { kind: 'cj', value: up };
      if (/^GUARD:(?:KA-\d+|NG-\d+|CM)$/.test(up)) return { kind: 'guard', value: up };
      if (/^ENABLER:F-\d+$/.test(up)) return { kind: 'enabler', value: up, targetFeatureId: up.slice(8) };
      return { kind: 'invalid', value: tok };
    });
    const anchors = /^(?:N\/A|NONE|-|TBD)?$/i.test(anchorsRaw) ? [] : anchorsRaw.split(',').map((s) => s.trim().replace(/^`|`$/g, '')).filter((s) => s && !/^(?:N\/A|NONE|-|TBD)$/i.test(s)).map((val) => {
      if (/^(?:(?:T|C)\d+|FH-\d+)$/i.test(val)) return { kind: 'test', value: val.toUpperCase() };
      if (val.includes('/') || /\.(?:mjs|cjs|js|ts|tsx|jsx|html|css|md|json|py|go|rs|sql)$/i.test(val)) return { kind: 'file', value: val };
      return { kind: 'testid', value: val };
    });
    contracts[c0] = {
      id: c0, parentId: c0.replace(/\.\d+$/, ''),
      ...(purposeRaw ? { purposeRaw: safeSliceMd(purposeRaw, 120) } : {}),
      purposes, entry: safeSliceMd(entryRaw, 200), observable: safeSliceMd(obsRaw, 260),
      anchors, anchorsRaw: safeSliceMd(anchorsRaw, 200), status, rawStatus: stUp || 'PLANNED'
    };
    if (++count >= 80) break;
  }
  return contracts;
}

export function verifySubFeatureContracts(wsRoot, rawTxt, parentMetaMap, p1BufferMap, tidsOf) {
  const contracts = parseSubFeatureContracts(rawTxt), list = Object.values(contracts);
  const errors = [];
  let testIdsSet = null, jsMap = null, pvRefs = null;
  const ensureJs = () => {
    if (jsMap) return jsMap;
    jsMap = new Map();
    for (const j of parseJobStories(rawTxt)) { jsMap.set(j.id, j); if (j.featureId && !parentMetaMap.has(j.featureId)) errors.push(`JOBSTORY_MISSING_FEATURE:${j.id}:${j.featureId}`); }
    return jsMap;
  };
  ensureJs();
  if (list.length === 0) return errors;
  const ensureTests = () => {
    if (testIdsSet) return testIdsSet;
    testIdsSet = new Set();
    const prof = readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {}, seen = new Set();
    const tFileRe = /(?:\.(?:test|spec)\.[a-z0-9]+|^test_.+\.py|_test\.(?:py|go|rs))$/i;
    const tIdRe = /(?:\b(?:test|it)\s*\(\s*['"`](?:[^'"`\r\n]*?\b)?((?:T|C)\d+|FH[-_]\d+)\b|\b(?:def\s+test_|fn\s+test_|func\s+Test)_?(?:[A-Za-z0-9_]*?_)?((?:T|C)\d+|FH[-_]\d+)(?:_|(?=[A-Z(])))/g;
    const scanFile = (fp) => {
      if (seen.size >= 300 || seen.has(fp) || !tFileRe.test(path.basename(fp))) return;
      try { const st = fs.lstatSync(fp); if (st.isSymbolicLink() || !st.isFile() || st.size > 262144) return; seen.add(fp); } catch { return; }
      try { for (const m of fs.readFileSync(fp, 'utf8').matchAll(tIdRe)) testIdsSet.add((m[1] || m[2]).toUpperCase().replace(/_/g, '-')); } catch {}
    };
    const walkT = (dir) => {
      let st; try { st = fs.lstatSync(dir); } catch { return; }
      if (st.isSymbolicLink() || seen.size >= 300) return;
      if (st.isFile()) { scanFile(dir); return; }
      if (st.isDirectory()) for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (!e.isSymbolicLink() && !FW_SSOT.SKIP_DIRS.has(e.name)) walkT(path.join(dir, e.name));
    };
    const pRoots = [wsRoot, ...(prof.topology === 'A' && prof.productDir ? [path.join(wsRoot, String(prof.productDir))] : [])];
    for (const r of pRoots) for (const td of ['tests', 'test', '__tests__', 'spec']) walkT(path.join(r, td));
    for (const p1 of (Array.isArray(prof.partition1Paths) ? prof.partition1Paths : [])) walkT(path.join(wsRoot, String(p1)));
    return testIdsSet;
  };
  const ensurePvRefs = () => {
    if (pvRefs !== null) return pvRefs;
    const vp = path.join(wsRoot, '.brain', 'docs', 'product-vision.md');
    if (!fs.existsSync(vp)) return (pvRefs = false);
    const vTxt = fs.readFileSync(vp, 'utf8');
    const cj = new Set([...vTxt.matchAll(/\b(CJ-\d+)\b/gi)].map((m) => m[1].toUpperCase()));
    const ka = new Set([...vTxt.matchAll(/\b(KA-\d+)\b/gi)].map((m) => m[1].toUpperCase()));
    const ng = new Set([...vTxt.matchAll(/No-Go[ \t]*(\d+)/gi)].map((m) => `NG-${m[1]}`));
    return (pvRefs = { cj, ka, ng, cm: /\*\*Counter-Metrics?/i.test(vTxt) });
  };
  for (const sc of list) {
    if (!parentMetaMap.has(sc.parentId)) { errors.push(`SUBFEATURE_ORPHAN_PARENT:${sc.id}`); continue; }
    for (const p of (sc.purposes || [])) {
      if (p.kind === 'invalid') errors.push(`SUBFEATURE_INVALID_PURPOSE:${sc.id}:${p.value}`);
      else if (p.kind === 'js') { const j = ensureJs().get(p.value); if (!j) errors.push(`SUBFEATURE_MISSING_JS:${sc.id}:${p.value}`); else if (j.featureId && j.featureId !== sc.parentId) errors.push(`SUBFEATURE_JS_FEATURE_MISMATCH:${sc.id}:${p.value}:${j.featureId}`); }
      else if (p.kind === 'enabler' && !parentMetaMap.has(p.targetFeatureId)) errors.push(`SUBFEATURE_MISSING_ENABLER:${sc.id}:${p.targetFeatureId}`);
      else if (p.kind === 'cj' && ensurePvRefs() && !pvRefs.cj.has(p.value)) errors.push(`SUBFEATURE_MISSING_CJ:${sc.id}:${p.value}`);
      else if (p.kind === 'guard' && ensurePvRefs()) {
        const ref = p.value.slice(6);
        const ok = ref === 'CM' ? pvRefs.cm : (ref.startsWith('KA-') ? pvRefs.ka.has(ref) : pvRefs.ng.has(ref));
        if (!ok) errors.push(`SUBFEATURE_MISSING_GUARD:${sc.id}:${p.value}`);
      }
    }
    if (sc.status !== 'ACTIVE') continue;
    if (!sc.entry || /^TBD$/i.test(sc.entry) || !sc.observable || /^TBD$/i.test(sc.observable) || sc.anchors.length === 0 || /\bTBD\b/i.test(sc.anchorsRaw)) {
      errors.push(`SUBFEATURE_INCOMPLETE:${sc.id}`); continue;
    }
    const pMeta = parentMetaMap.get(sc.parentId);
    for (const a of sc.anchors) {
      if (a.kind === 'file') {
        const rel = normSlash(a.value).replace(/^\/+/, '');
        if (!fs.existsSync(path.join(wsRoot, rel))) errors.push(`SUBFEATURE_MISSING_FILE:${sc.id}:${rel}`);
      } else if (a.kind === 'test') {
        if (!ensureTests().has(a.value)) errors.push(`SUBFEATURE_MISSING_TEST:${sc.id}:${a.value}`);
      } else {
        let found = Boolean(pMeta?.fileTxt && tidsOf(pMeta.entryNorm, pMeta.fileTxt).has(a.value));
        if (!found && pMeta?.dirPrefix && pMeta.dirPrefix !== '.') {
          for (const [k, buf] of p1BufferMap) { if (k.startsWith(pMeta.dirPrefix + '/') && tidsOf(k, buf).has(a.value)) { found = true; break; } }
        }
        if (!found) errors.push(`SUBFEATURE_MISSING_TESTID:${sc.id}:${a.value}`);
      }
    }
  }
  return errors;
}

const MERMAID_KW = new Set(['subgraph', 'end', 'flowchart', 'graph', 'direction', 'classdef', 'class', 'style', 'click', 'linkstyle']);
const FW_AUTO_RULE_RE = /^(?:DOC_MERMAID_NODE_PARITY|HOOK_|CORE_KERNEL_|COCKPIT_|DOC_CLI_CONTRACT|DOC_VERSION_DRIFT|DOC_RETIRED_REF|NO_GO2_)/i;
const RESOLVED_EVO_RE = /^(?:DONE|DISMISSED|REJECTED|RESOLVED|RETIRED)\b/i;

/** Check @flow Node IDs in system-architecture.md against Mermaid diagram and Node ID table. */
export function checkMermaidNodeParity(wsRoot) {
  const findings = [], rel = '.brain/docs/system-architecture.md', archPath = path.join(wsRoot, rel);
  if (!fs.existsSync(archPath)) return findings;
  const archTxt = fs.readFileSync(archPath, 'utf8'), mBlock = archTxt.match(/```mermaid\r?\n([\s\S]*?)```/i)?.[1] || '';
  if (!mBlock) return findings;
  const definedIds = new Set(), flowRefs = new Set();
  for (const ln of mBlock.split(/\r?\n/)) {
    const fm = ln.match(/^\s*%%\s*@flow\([^)]*\)\s*(?:\[[^\]]*\])?\s*[^:]*:\s*(.+)$/i);
    if (fm) {
      for (const tok of fm[1].split(/(?:<-->|<-.->|-->|-.->|==>|->|,|\s)+/)) {
        const id = tok.trim();
        if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(id) && !MERMAID_KW.has(id.toLowerCase())) flowRefs.add(id);
      }
      continue;
    }
    if (/^\s*%%/.test(ln)) continue;
    for (const m of ln.matchAll(/\b([a-zA-Z_][a-zA-Z0-9_]*)\s*(?:\[\(|\(\[|\[\[|\{\{|\(\(|\[\"|\[|\(|\{|>)/g)) {
      if (!MERMAID_KW.has(m[1].toLowerCase())) definedIds.add(m[1]);
    }
  }
  const tableIds = new Set();
  let inTbl = false;
  for (const ln of archTxt.replace(/```[\s\S]*?```/g, '').split(/\r?\n/)) {
    const t = ln.trim();
    if (!t.startsWith('|')) { inTbl = false; continue; }
    if (/^\|[\s:\-|]+\|$/.test(t)) continue;
    const cols = splitMdRow(t);
    if (cols.length >= 3 && /Node\s*ID/i.test(cols[0].replace(/[*`]/g, ''))) { inTbl = true; continue; }
    if (inTbl) for (const m of cols[0].matchAll(/`([^`]+)`/g)) tableIds.add(m[1].trim());
  }
  for (const fid of flowRefs) {
    if (!definedIds.has(fid)) findings.push({ severity: 'P0', ruleId: 'DOC_MERMAID_NODE_PARITY', file: rel, detail: `Node '${fid}' trong @flow không tồn tại trong sơ đồ Mermaid` });
    else if (tableIds.size > 0 && !tableIds.has(fid)) findings.push({ severity: 'P1', ruleId: 'DOC_MERMAID_NODE_PARITY', file: rel, detail: `Node '${fid}' thiếu trong bảng ánh xạ Node ID` });
  }
  return findings;
}

/** Normalize a feedback entry to Feedback Payload Schema v1 with secret redaction. */
export function normalizeFeedbackEntry(raw, defaults = {}) {
  const tierUp = String(raw?.tier || defaults.tier || 'FIX').toUpperCase();
  const tier = /^(?:FIX|UPGRADE|REVOLUTION)$/.test(tierUp) ? tierUp : 'FIX';
  const origLow = String(raw?.origin || defaults.origin || 'ai').toLowerCase();
  const origin = /^(?:user|ai|auto)$/.test(origLow) ? origLow : 'ai';
  const title = safeSliceMd(redactSecrets(String(raw?.title || '').replace(/[\r\n|]+/g, ' ')), 140);
  const evidence = safeSliceMd(redactSecrets(String(raw?.evidence || '').replace(/[\r\n|]+/g, ' ')), 240);
  const detail = safeSliceMd(redactSecrets(String(raw?.detail || evidence || title).replace(/[\r\n|]+/g, ' ')), 300);
  const targetStore = safeSliceMd(String(raw?.targetStore || raw?.store || defaults.targetStore || 'core').replace(/[^a-zA-Z0-9_/, -]/g, ''), 40) || 'core';
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 14) || 'item';
  const rawId = String(raw?.id || '').trim().toUpperCase().replace(/[^A-Z0-9_.-]/g, '');
  const id = rawId || `FB_${tier}_${slug.toUpperCase()}_${sha256Hex(title.toLowerCase()).slice(0, 6).toUpperCase()}`;
  const nowStr = String(defaults.updatedAt || raw?.updatedAt || new Date().toISOString());
  return {
    id, tier, targetStore, stageId: Number(raw?.stageId || defaults.stageId || 8), origin,
    frameworkVersion: String(raw?.frameworkVersion || defaults.frameworkVersion || ''),
    os: String(raw?.os || os.platform()), title, detail, evidence,
    createdAt: String(raw?.createdAt || nowStr), updatedAt: nowStr,
    status: String(raw?.status || 'OPEN'), syncedRemote: Boolean(raw?.syncedRemote)
  };
}

/** Read local qualitative feedback entries from .brain/telemetry/fw-feedback.json. */
export function readLocalFeedback(wsRoot, maxItems = 15, includeResolved = false) {
  const obj = readJsonSafe(path.join(wsRoot, '.brain', 'telemetry', 'fw-feedback.json'));
  if (!obj || !Array.isArray(obj.items)) return [];
  return obj.items.map((x) => normalizeFeedbackEntry(x)).filter((x) => x.id && x.title && (includeResolved || !RESOLVED_EVO_RE.test(String(x.status || '').trim()))).slice(0, maxItems);
}

/** Record or deduplicate a local feedback entry safely under file lock (max 15 open items). */
export function recordLocalFeedback(wsRoot, raw, defaults = {}, maxItems = 15) {
  const fbPath = path.join(wsRoot, '.brain', 'telemetry', 'fw-feedback.json');
  const entry = normalizeFeedbackEntry(raw, defaults);
  return withFileLock(fbPath + '.lock', () => {
    const prev = readJsonSafe(fbPath) || { schemaVersion: 1, items: [] };
    const list = Array.isArray(prev.items) ? prev.items.map((x) => normalizeFeedbackEntry(x)).filter((x) => x.title) : [];
    const idx = list.findIndex((x) => x.id === entry.id || x.title.toLowerCase() === entry.title.toLowerCase());
    let deduped = false;
    if (idx >= 0) {
      deduped = true;
      const old = list[idx];
      list[idx] = { ...old, ...entry, id: old.id, createdAt: old.createdAt || entry.createdAt, syncedRemote: Boolean(old.syncedRemote || entry.syncedRemote) };
    } else {
      list.unshift(entry);
    }
    const trimmed = list.slice(0, maxItems);
    writeAtomic(fbPath, JSON.stringify({ schemaVersion: 1, updatedAt: entry.updatedAt, items: trimmed }, null, 2));
    return { ok: true, entry: idx >= 0 ? list[idx] : entry, totalOpen: trimmed.length, deduped, file: normSlash(fbPath) };
  });
}

/** Prune resolved feedback items (including AUTO_RULE_ prefix variants) from a child workspace fw-feedback.json. */
export function pruneResolvedLocalFeedback(wsRoot, resolvedIds, updatedAt = '') {
  const fbPath = wsRoot ? path.join(wsRoot, '.brain', 'telemetry', 'fw-feedback.json') : '';
  if (!fbPath || !fs.existsSync(fbPath)) return { pruned: 0 };
  const norm = new Set();
  for (const id of (resolvedIds || [])) { const u = String(id || '').trim().toUpperCase(), b = u.replace(/^AUTO_RULE_/, ''); if (b) { norm.add(u); norm.add(b); norm.add(`AUTO_RULE_${b}`); } }
  return withFileLock(fbPath + '.lock', () => {
    const prev = readJsonSafe(fbPath);
    if (!prev || !Array.isArray(prev.items) || prev.items.length === 0) return { pruned: 0 };
    const next = prev.items.filter((x) => { const u = String(x?.id || '').trim().toUpperCase(); return !RESOLVED_EVO_RE.test(String(x?.status || '').trim()) && (!u || (!norm.has(u) && !norm.has(u.replace(/^AUTO_RULE_/, '')))); });
    if (next.length === prev.items.length) return { pruned: 0 };
    writeAtomic(fbPath, JSON.stringify({ ...prev, schemaVersion: prev.schemaVersion || 1, updatedAt: updatedAt || new Date().toISOString(), items: next }, null, 2));
    return { pruned: prev.items.length - next.length };
  });
}

/** Build deterministic framework proposals from open audit alerts and friction counters. */
export function buildAutoFleetProposals(openAudit = [], locksObj = {}, liveState = {}, opts = {}) {
  const out = [], grouped = new Map(), ver = String(opts.frameworkVersion || ''), ts = String(opts.updatedAt || '');
  for (const f of (Array.isArray(openAudit) ? openAudit : [])) {
    const rid = String(f?.ruleId || '').trim(), sev = String(f?.severity || '').toUpperCase();
    if (!rid || !/^(?:P0|P1|FAIL)$/i.test(sev) || !FW_AUTO_RULE_RE.test(rid)) continue;
    const g = grouped.get(rid) || { count: 0, sev, file: String(f.file || ''), sample: String(f.detail || '') };
    g.count++;
    if (sev === 'P0') g.sev = 'P0';
    grouped.set(rid, g);
  }
  for (const [rid, g] of grouped) {
    const store = /COCKPIT|NO_GO2/i.test(rid) ? 'telemetry-store' : (/HOOK/i.test(rid) ? 'hooks-store' : 'skills-store / rules-store');
    out.push(normalizeFeedbackEntry({
      id: `AUTO_RULE_${rid.toUpperCase()}`, tier: 'FIX', targetStore: store, stageId: 7, origin: 'auto',
      title: `[Auto] ${rid} (${g.count} ${g.sev})`, detail: g.sample, evidence: `${g.file} (${g.count}x)`
    }, { frameworkVersion: ver, updatedAt: ts }));
  }
  const ml = Number(liveState?.microLoopCount || 0), t1 = Number(locksObj?.tier1OverflowCount || 0);
  if (ml >= 2) out.push(normalizeFeedbackEntry({ id: 'AUTO_FRICTION_MICRO_LOOP', tier: 'UPGRADE', targetStore: 'skills-store / rules-store', stageId: 6, origin: 'auto', title: `[Auto] Micro-Loop cao (${ml}/3)`, detail: `Phát sinh ${ml} vòng tự sửa liên tiếp trong phiên`, evidence: `microLoopCount=${ml}` }, { frameworkVersion: ver, updatedAt: ts }));
  if (t1 >= 3) out.push(normalizeFeedbackEntry({ id: 'AUTO_FRICTION_TIER1_OVERFLOW', tier: 'UPGRADE', targetStore: 'hooks-store', stageId: 1, origin: 'auto', title: `[Auto] Tràn ngưỡng Tier 1 (${t1}x)`, detail: `Dự án vượt ngưỡng 4 file ở Tier 1 nhiều lần`, evidence: `tier1OverflowCount=${t1}` }, { frameworkVersion: ver, updatedAt: ts }));
  const im = locksObj?.impactStats || {}, cpCnt = (Array.isArray(openAudit) ? openAudit : []).filter((f) => /^CONTRACT_(?:STALE|NO_TEST_ANCHOR)$/i.test(String(f?.ruleId || ''))).length, uCnt = Array.isArray(im.undeclaredEvents) ? im.undeclaredEvents.filter((e) => Number(e?.ts || 0) >= Date.now() - 12096e5).length : Number(im.undeclaredCount || 0);
  if ((im.truncatedCount || 0) >= 2) out.push(normalizeFeedbackEntry({ id: 'AUTO_FRICTION_IMPACT_TRUNCATED', tier: 'UPGRADE', targetStore: 'hooks-store', stageId: 7, origin: 'auto', title: `[Auto] Impact Radar chạm trần (${im.truncatedCount}x)`, detail: 'Quét ảnh hưởng bị cắt ngắn nhiều lần ở dự án lớn', evidence: `truncatedCount=${im.truncatedCount}` }, { frameworkVersion: ver, updatedAt: ts })); if (uCnt >= 2) out.push(normalizeFeedbackEntry({ id: 'AUTO_FRICTION_UNDECLARED_CONTRACT', tier: 'FIX', targetStore: 'hooks-store', stageId: 7, origin: 'auto', title: `[Auto] Hợp đồng ẩn chưa khai báo (${uCnt}x)`, detail: 'Phát hiện token dùng chung chéo Node nhiều lần', evidence: `undeclaredCount=${uCnt}` }, { frameworkVersion: ver, updatedAt: ts })); if (cpCnt >= 2) out.push(normalizeFeedbackEntry({ id: 'AUTO_RULE_CONTRACT_PARITY', tier: 'FIX', targetStore: 'hooks-store', stageId: 7, origin: 'auto', title: `[Auto] CONTRACT_PARITY (${cpCnt} P2)`, detail: 'Hợp đồng Dùng chung mục nát hoặc thiếu test bảo vệ', evidence: `CONTRACT_STALE/NO_TEST_ANCHOR=${cpCnt}` }, { frameworkVersion: ver, updatedAt: ts }));
  return out;
}

export function parseEvolutionIds(evoPath) {
  const allIds = new Set(), resolvedIds = new Set();
  if (!fs.existsSync(evoPath)) return { allIds, resolvedIds };
  for (const ln of fs.readFileSync(evoPath, 'utf8').split(/\r?\n/)) {
    if (!ln.startsWith('|') || /^\|[\s:\-|]+\|$/.test(ln)) continue;
    const c = splitMdRow(ln), id = String(c[0] || '').replace(/`/g, '').trim();
    if (!id || /ProposalID/i.test(id)) continue;
    allIds.add(id.toUpperCase());
    if (RESOLVED_EVO_RE.test(String(c[7] || '').replace(/`/g, '').trim())) resolvedIds.add(id.toUpperCase());
  }
  return { allIds, resolvedIds };
}

/** Collect repeated audit/friction signals and open qualitative feedbacks across all local fleet shards. */
export function collectFleetSignals(fwRoot) {
  const shardsDir = path.join(fwRoot, '.brain', 'telemetry', 'shards');
  const { resolvedIds } = parseEvolutionIds(path.join(fwRoot, '.brain', 'evolution-inbox.md'));
  const ruleMap = new Map(), openFeedbacks = [];
  let scannedProjects = 0;
  if (!fs.existsSync(shardsDir)) return { scannedProjects, repeatedRules: [], openFeedbacks };
  for (const ent of fs.readdirSync(shardsDir, { withFileTypes: true })) {
    if (!ent.isFile() || !ent.name.endsWith('.js') || ent.name === 'manifest.js') continue;
    const raw = fs.readFileSync(path.join(shardsDir, ent.name), 'utf8'), eq = raw.indexOf('] = ');
    if (eq < 0) continue;
    let sh; try { sh = JSON.parse(raw.slice(eq + 4).replace(/;\s*$/, '')); } catch { continue; }
    if (!sh || isLabProject(sh)) continue;
    scannedProjects++;
    const proj = String(sh.projectName || sh.projectSlug || ent.name.replace(/\.js$/, ''));
    const bumpRule = (ruleId, sev, detail) => {
      const k = String(ruleId || '').replace(/^AUTO_RULE_/i, '');
      if (!k || resolvedIds.has(`AUTO_RULE_${k}`.toUpperCase())) return;
      const rec = ruleMap.get(k) || { ruleId: k, projects: new Set(), count: 0, maxSeverity: sev, sampleDetail: detail };
      rec.projects.add(proj);
      rec.count++;
      if (sev === 'P0' || sev === 'FAIL') rec.maxSeverity = 'P0';
      if (!rec.sampleDetail && detail) rec.sampleDetail = detail;
      ruleMap.set(k, rec);
    };
    for (const a of (Array.isArray(sh.driftAlerts) ? sh.driftAlerts : [])) {
      if (a?.source === 'audit' && a?.code) bumpRule(a.code, a.severity === 'FAIL' ? 'P0' : 'P1', a.detail || a.title || '');
    }
    for (const pr of (Array.isArray(sh.frameworkEvolution?.proposals) ? sh.frameworkEvolution.proposals : [])) {
      if (!pr?.id || RESOLVED_EVO_RE.test(String(pr.status || '').trim()) || resolvedIds.has(String(pr.id).toUpperCase())) continue;
      if (pr.origin === 'auto') { bumpRule(pr.id, pr.tier === 'FIX' ? 'P1' : 'P2', pr.detail || pr.title || ''); continue; }
      openFeedbacks.push({ ...pr, project: proj });
    }
  }
  const repeatedRules = [...ruleMap.values()].map((r) => ({
    ruleId: r.ruleId, projects: [...r.projects], count: r.count, maxSeverity: r.maxSeverity,
    sampleDetail: safeSliceMd(r.sampleDetail, 180), suspectedFrameworkGap: r.projects.size >= 2
  })).sort((a, b) => b.projects.length - a.projects.length || b.count - a.count);
  return { scannedProjects, repeatedRules, openFeedbacks };
}

/** Harvest open Fleet feedbacks, repeated framework rule gaps, and remote GitHub issues into evolution-inbox.md. */
export function harvestFleetToInbox(wsRoot, signals = {}, remoteIssues = [], nowStr = '') {
  const evoPath = path.join(wsRoot, '.brain', 'evolution-inbox.md');
  if (!fs.existsSync(evoPath)) return { ok: false, error: 'EVOLUTION_INBOX_NOT_FOUND', harvested: [] };
  const raw = fs.readFileSync(evoPath, 'utf8'), eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const { allIds } = parseEvolutionIds(evoPath), candidates = [];
  for (const fb of (signals.openFeedbacks || [])) candidates.push({ id: fb.id, tier: fb.tier || 'FIX', store: fb.targetStore || 'core', stage: fb.stageId || 8, src: fb.project || 'Fleet', title: fb.title, detail: fb.detail, ev: fb.evidence || fb.origin });
  for (const rr of (signals.repeatedRules || []).filter((x) => x.suspectedFrameworkGap)) {
    candidates.push({ id: `AUTO_RULE_${rr.ruleId.toUpperCase()}`, tier: 'FIX', store: 'skills-store / rules-store', stage: 7, src: rr.projects.join(', '), title: `Lặp quy tắc ${rr.ruleId} trên ${rr.projects.length} dự án`, detail: rr.sampleDetail, ev: `Fleet ${rr.projects.length} projects (${rr.maxSeverity})` });
  }
  for (const gi of (Array.isArray(remoteIssues) ? remoteIssues : [])) {
    const id = gi.id || `GH_ISSUE_${gi.number}`;
    candidates.push({ id, tier: gi.tier || 'FIX', store: gi.targetStore || 'core', stage: 8, src: gi.project || 'GitHub Remote', title: gi.title, detail: gi.detail || '', ev: gi.url || `Issue #${gi.number}` });
  }
  const rows = [], harvested = [];
  let skippedExisting = 0;
  for (const c of candidates) {
    const key = String(c.id || '').toUpperCase();
    if (!key || allIds.has(key)) { skippedExisting++; continue; }
    allIds.add(key);
    const tierBadge = c.tier === 'REVOLUTION' ? '⚡ `REVOLUTION`' : (c.tier === 'UPGRADE' ? '🚀 `UPGRADE`' : '🛠 `FIX`');
    const clean = (s, n) => safeSliceMd(redactSecrets(String(s || '').replace(/[\r\n|]+/g, ' ')), n);
    rows.push(`| \`${key}\` | ${tierBadge} | \`${clean(c.store, 36)} (Stage #${Number(c.stage || 8)})\` | **${clean(c.src, 60)}** | **${clean(c.title, 120)}**: ${clean(c.detail, 220)} [${clean(c.ev, 100)}] | Tự động thu hoạch từ Fleet Signal — Trigger: Thẩm định và xử lý trong /evolve | \`${nowStr.replace(' (GMT+7)', '')}\` | \`OPEN\` |`);
    harvested.push(key);
  }
  if (rows.length > 0) {
    const lines = raw.split(/\r?\n/), s1 = lines.findIndex((l) => /^##\s*1\./.test(l)), sep = lines.findIndex((l, i) => i > s1 && /^\|[\s:\-|]+\|$/.test(l));
    if (sep >= 0) { lines.splice(sep + 1, 0, ...rows); writeAtomic(evoPath, lines.join(eol)); }
  }
  return { ok: true, harvested, skippedExisting, totalAdded: rows.length };
}

/** Mark the latest non-rolled-back release metrics snapshot as rolledBack after /rollback. */
export function markLatestMetricRolledBack(wsRoot, ref = '') {
  const p = path.join(wsRoot, '.brain', 'release-metrics.json'), obj = readJsonSafe(p);
  if (!obj || !Array.isArray(obj.snapshots) || !obj.snapshots[0] || obj.snapshots[0].rolledBack) return false;
  obj.snapshots[0] = { ...obj.snapshots[0], rolledBack: true, rolledBackTo: String(ref || '') };
  writeAtomic(p, JSON.stringify(obj, null, 2) + '\n');
  return true;
}

export function recordGateStreak(wsRoot, ok) {
  const telDir = path.join(wsRoot, '.brain', 'telemetry'), locksPath = path.join(telDir, 'locks.json');
  if (!fs.existsSync(telDir)) return 0;
  try { return withFileLock(locksPath + '.lock', () => { const cur = readJsonSafe(locksPath) || { schemaVersion: 2, activeBuildLocks: {}, approvedPlans: {} }; cur.gateFailStreak = ok ? 0 : Number(cur.gateFailStreak || 0) + 1; cur.gateFailAtMs = Date.now(); writeAtomic(locksPath, JSON.stringify(cur, null, 2)); return cur.gateFailStreak; }); } catch { return 0; }
}
