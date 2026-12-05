// AI-Native Lean Core - Stop Telemetry & SSoT PO/PM Engine (< 35ms)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  normSlash, readJsonSafe, writeAtomic, withFileLock, splitMdRow,
  redactSecrets, findWorkspaceRoot, detectLanIps, safeSliceMd, parseProductVision, parseJobStories, parseSubFeatureContracts,
  readLocalFeedback, buildAutoFleetProposals, resolveGitContext, isEphemeralWorkspace
} from './core-utils.mjs';
import { resolveRootConv } from './plan-approval-gate.mjs';
let _auditIntent = null; try { _auditIntent = await import('./audit-intent.mjs'); } catch {}

export { redactSecrets, findWorkspaceRoot, detectLanIps, parseProductVision };

function readStdin(idleMs = 150, maxMs = 2000) {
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

const formatGmt7 = (ms) => {
  const d = new Date(ms);
  const p2 = (n) => String(n).padStart(2, '0');
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())} (GMT+7)`;
};

function readBackupStatus(wsRoot, prof, telemDir) {
  const guideSt = readJsonSafe(path.join(telemDir, 'git-guide-state.json')) || {};
  const { gitCwd } = resolveGitContext(wsRoot, prof);
  const dotGit = path.join(gitCwd, '.git');
  let gitDir = '';
  try {
    if (fs.existsSync(dotGit)) {
      const st = fs.statSync(dotGit);
      if (st.isDirectory()) gitDir = dotGit;
      else if (st.isFile()) {
        const ptr = fs.readFileSync(dotGit, 'utf8').match(/^gitdir:\s*(.+)$/im)?.[1]?.trim();
        if (ptr) gitDir = path.resolve(gitCwd, ptr);
      }
    }
  } catch {}
  const base = { hasGit: guideSt.gitInstalled !== false, hasCommits: false, hasRemote: false, provider: '', branch: '', isDraftBranch: false, snoozed: Boolean(guideSt.remotePromptSnoozed), checkedAtMs: Number(guideSt.lastCheckedAtMs || 0), gitHeadPath: '', gitConfigPath: '' };
  if (!gitDir || !fs.existsSync(gitDir)) {
    return { ...base, state: guideSt.gitInstalled === false ? 'NO_GIT' : 'NO_REPO', label: 'Chưa bật lưu mốc', tone: 'red' };
  }
  const headP = path.join(gitDir, 'HEAD'), cfgP = path.join(gitDir, 'config');
  base.gitHeadPath = headP; base.gitConfigPath = cfgP;
  try {
    if (fs.existsSync(headP)) {
      const h = fs.readFileSync(headP, 'utf8').trim();
      if (h.startsWith('ref:')) {
        const refRel = h.slice(4).trim();
        base.branch = refRel.replace(/^refs\/heads\//, '');
        base.hasCommits = fs.existsSync(path.join(gitDir, refRel)) || (fs.existsSync(path.join(gitDir, 'packed-refs')) && fs.readFileSync(path.join(gitDir, 'packed-refs'), 'utf8').includes(refRel));
      } else if (/^[0-9a-f]{40}$/i.test(h)) { base.branch = 'HEAD'; base.hasCommits = true; }
    }
  } catch {}
  try {
    if (fs.existsSync(cfgP)) {
      const originSec = fs.readFileSync(cfgP, 'utf8').match(/\[remote\s+"origin"\]([\s\S]*?)(?=\r?\n\[|$)/i)?.[1] || '';
      const urlVal = originSec.match(/^\s*url\s*=\s*(.+)$/im)?.[1]?.trim().toLowerCase() || '';
      if (urlVal) {
        base.hasRemote = true;
        base.provider = urlVal.includes('github.com') ? 'github' : (urlVal.includes('gitlab.com') ? 'gitlab' : 'other');
      }
    }
  } catch {}
  base.isDraftBranch = Boolean(base.branch && base.branch !== 'main' && base.branch !== 'master' && base.branch !== 'HEAD');
  if (!base.hasCommits && guideSt.identityConfigured === false) return { ...base, state: 'NEEDS_IDENTITY', label: 'Chưa khai báo tác giả', tone: 'orange' };
  if (!base.hasCommits) return { ...base, state: 'LOCAL_NO_COMMIT', label: 'Chưa có bản lưu nào', tone: 'orange' };
  if (!base.hasRemote) return { ...base, state: 'LOCAL_ONLY', label: 'Chỉ lưu trên máy', tone: 'orange' };
  return { ...base, state: 'CLOUD_READY', label: 'Đã sao lưu mạng', tone: 'green' };
}

const slugifyName = (n) => String(n || 'project').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'project';

function parseActiveContext(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const txt = fs.readFileSync(filePath, 'utf8');
  const get = (k) => txt.match(new RegExp(`^${k}\\s*:\\s*"?([^"\\r\\n]+)"?`, 'm'))?.[1]?.trim() || '';
  return { currentFeature: get('current_feature'), currentMode: get('current_mode') || '/build', modeStatus: get('mode_status') || 'ready', activeTier: get('active_tier') || '1' };
}

export function parseArchNodes(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const rows = [];
  let inNodeTable = false, pathColIdx = 2, roleColIdx = 3;
  const archLines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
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
        const rIdx = cols.findIndex((c) => /Vai\s*trò|Role|Mô\s*tả/i.test(c));
        pathColIdx = pIdx >= 0 ? pIdx : 2;
        roleColIdx = rIdx >= 0 ? rIdx : pathColIdx + 1;
      }
      continue;
    }
    if (!inNodeTable) continue;
    const ids = [...cols[0].matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    const files = [...String(cols[pathColIdx] || '').matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    for (const id of (ids.length ? ids : [cols[0].slice(0, 40)])) {
      rows.push({ id, partition: cols[1], files, role: String(cols[roleColIdx] || '').slice(0, 200) });
    }
  }
  return rows.slice(0, 30);
}

function parseRecentPlans(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const plans = [];
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    if (!/^\|\s*`\d{2}\/\d{2}\/\d{4}/.test(line)) continue;
    const cols = splitMdRow(line);
    if (cols.length < 6) continue;
    const t = cols[0].replace(/`/g, '').trim();
    const tp = cols[2].replace(/`/g, '').trim();
    const cp = (cols[6] || 'PENDING').replace(/`/g, '').trim();
    const lc = /^(?:PENDING|IN_PROGRESS|ACTIVE)/i.test(cp) ? 'NOW' : 'SHIPPED';
    plans.push({
      time: t, date: t, milestone: safeSliceMd(cols[1], 100), type: tp, processType: tp,
      modules: safeSliceMd(cols[3], 90), summary: safeSliceMd(cols[4], 220), checkpoint: cp, lifecycleStage: lc
    });
    if (plans.length >= 12) break;
  }
  return plans;
}

function parseCheckpoints(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const txt = fs.readFileSync(filePath, 'utf8');
  const out = [];
  const pushItem = (date, heading, body) => {
    const tagM = body.match(/\*\*Thẻ\s*\(Tag\)\s*:\*\*\s*`([^`]+)`/i)?.[1]?.trim();
    const verM = heading.match(/\b(v\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?)\b/i)?.[1];
    const ver = tagM || verM || 'Release';
    const title = heading.replace(/^(?:M\d+\s*\/\s*)?v\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?\s*[:\-–]*\s*/i, '').trim() || heading;
    const biz = body.match(/\*\*[^*\r\n]*(?:Business|Sản phẩm|Tóm tắt)[^*\r\n]*\*\*:?\s*([^\r\n]+)/i)?.[1]?.trim() || '';
    const tech = body.match(/\*\*[^*\r\n]*(?:Tech|Kỹ thuật)[^*\r\n]*\*\*:?\s*([^\r\n]+)/i)?.[1]?.trim() || '';
    out.push({ version: ver, date, title: safeSliceMd(title, 160), businessImpact: biz ? [safeSliceMd(biz, 260)] : [], techSummary: tech ? [safeSliceMd(tech, 260)] : [] });
  };
  for (const sec of txt.split(/^###\s+/m).slice(1)) {
    const nl = sec.search(/\r?\n/);
    if (nl < 0) continue;
    const h = sec.slice(0, nl).trim();
    const body = sec.slice(nl).replace(/^\r?\n/, '');
    const bracketM = h.match(/^\[([^\]]+)\]\s*-\s*(.+)$/);
    if (bracketM) { pushItem(bracketM[1].trim(), bracketM[2].trim(), body); }
    else {
      const dateStr = h.replace(/^📅\s*/, '').replace(/^Ngày\s+/i, '').trim();
      const subM = body.match(/^\s*####\s+([^\r\n]+)\r?\n([\s\S]*)$/);
      if (subM) pushItem(dateStr, subM[1].trim(), subM[2]);
    }
    if (out.length >= 12) break;
  }
  return out;
}

function parseEvolutionInbox(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const active = [], resolved = [];
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    if (!line.startsWith('|') || /^\|[\s:\-|]+\|$/.test(line)) continue;
    const cols = splitMdRow(line);
    if (cols.length < 8 || /ProposalID/i.test(cols[0])) continue;
    const id = cols[0].replace(/`/g, '').trim();
    if (!id) continue;
    const tier = /REVOLUTION/i.test(cols[1]) ? 'REVOLUTION' : (/UPGRADE/i.test(cols[1]) ? 'UPGRADE' : 'FIX');
    const c2 = cols[2].replace(/`/g, '').trim();
    const targetStore = c2.replace(/\s*\([^)]*\)\s*$/, '').trim() || 'core';
    const stageId = Number(c2.match(/#(\d+)/)?.[1] || 8);
    const sources = cols[3].replace(/\*\*/g, '').split(',').map((s) => s.trim()).filter(Boolean);
    const m4 = cols[4].match(/^\*\*([^*]+)\*\*:?\s*([\s\S]*)$/);
    const title = safeSliceMd(m4 ? m4[1] : cols[4], 140);
    const rawDetail = (m4 ? m4[2] : '').trim();
    const evM = rawDetail.match(/\[([^\]]{4,120})\]\s*$/);
    const metricEvidence = evM ? evM[1].trim() : 'Runtime Telemetry';
    const detail = safeSliceMd(evM ? rawDetail.slice(0, evM.index).trim() : rawDetail, 300);
    const c5 = cols[5].trim();
    const trigParts = c5.split(/(?:—\s*Trigger:|;\s*\(3\)\s*(?:Thời điểm\s*&\s*)?Trigger:)/i);
    const rule6Importance = safeSliceMd(trigParts[0] || c5, 240);
    const rule6Timing = trigParts[1] ? safeSliceMd('Trigger: ' + trigParts[1].trim(), 200) : '';
    const updatedAt = cols[6].replace(/`/g, '').trim();
    const status = cols[7].replace(/`/g, '').trim() || 'OPEN';
    const isResolved = /^(?:DONE|DISMISSED|REJECTED|RESOLVED|RETIRED)\b/i.test(status);
    const item = { id, tier, targetStore, stageId, sources, title, detail, metricEvidence, rule6Importance, rule6Timing, recommendation: safeSliceMd(c5, 300), updatedAt, status, isResolved };
    if (isResolved) { if (resolved.length < 10) resolved.push(item); }
    else if (active.length < 28) active.push(item);
    if (active.length >= 28 && resolved.length >= 10) break;
  }
  return [...active, ...resolved];
}

function parseProjectMap(archPath, archNodes) {
  if (!fs.existsSync(archPath)) return { domains: [], valueFlows: [], mermaidCode: '' };
  const txt = fs.readFileSync(archPath, 'utf8');
  const mermaidM = txt.match(/```mermaid\r?\n([\s\S]*?)```/i);
  const mermaidCode = mermaidM ? mermaidM[1].trim().slice(0, 26000) : '';
  const domains = [];
  const subRx = /subgraph\s+([A-Za-z0-9_]+)\s*\["?([^"\]]+)"?\]\r?\n([\s\S]*?)\r?\n\s*end/g;
  for (const m of txt.matchAll(subRx)) {
    const id = m[1].trim();
    const title = m[2].trim();
    const nodeIds = [...new Set([...m[3].matchAll(/^\s*([A-Za-z][A-Za-z0-9_-]*)\s*[\[({]/gm)].map((x) => x[1]))];
    const cnt = Math.max(nodeIds.length, 1);
    const matching = archNodes.filter((n) => nodeIds.includes(n.id));
    const role = matching.map((n) => n.role).filter(Boolean).join(' • ') || title;
    const isPend = /Chưa|Pending|🔴/i.test(title);
    domains.push({ id, title, status: isPend ? 'PLANNED' : 'LIVE', statusLabel: isPend ? 'Chờ xây dựng' : 'Đang vận hành', totalCount: cnt, liveCount: isPend ? 0 : cnt, summaryRole: safeSliceMd(role, 200), investmentCount: 1, relatedItems: [] });
  }
  if (domains.length === 0 && archNodes.length > 0) {
    archNodes.slice(0, 8).forEach((nd, i) => {
      domains.push({ id: nd.id || `dom_${i}`, title: nd.partition || nd.id, status: 'LIVE', statusLabel: 'Đang vận hành', totalCount: 1, liveCount: 1, summaryRole: safeSliceMd(nd.role, 200), investmentCount: 1, relatedItems: [] });
    });
  }
  const valueFlows = [];
  for (const fm of txt.matchAll(/^\s*%%\s*@flow\(([^)]+)\)\s*([^:\r\n]+):\s*([^\r\n]+)/gm)) {
    const rawHdr = fm[2].trim(), bm = rawHdr.match(/^\[([^\]]+)\]\s*(.*)$/);
    const title = !bm ? rawHdr : (!bm[2].trim() ? bm[1].trim() : (bm[1].toLowerCase().includes(bm[2].trim().toLowerCase()) ? bm[1].trim() : `${bm[1].trim()} — ${bm[2].trim()}`));
    const steps = fm[3].split(/<-->|<-.->|-.->|-->|==>|->/).map((s) => s.trim()).filter(Boolean);
    valueFlows.push({ id: `flow_${valueFlows.length + 1}`, level: fm[1].trim(), title, steps });
  }
  return { domains, valueFlows, mermaidCode };
}

export function parseFeatureMap(filePath) {
  const empty = { exists: false, total: 0, active: 0, designed: 0, planned: 0, hasUxSurface: false, uxFlowMermaidCode: '', items: [], subContracts: {}, jobStories: [] };
  if (!fs.existsSync(filePath)) return empty;
  const rawTxt = fs.readFileSync(filePath, 'utf8'), uxMermaidM = rawTxt.match(/```mermaid\r?\n([\s\S]*?)```/i);
  const uxFlowMermaidCode = uxMermaidM ? uxMermaidM[1].trim().slice(0, 18000) : '', items = [], subContracts = parseSubFeatureContracts(rawTxt), jobStories = parseJobStories(rawTxt);
  let active = 0, designed = 0, planned = 0;
  for (const line of rawTxt.split(/^##\s*3\./m)[0].split(/\r?\n/)) {
    const ln = line.trim();
    if (!ln.startsWith('|') || /^\|[\s:\-|]+\|$/.test(ln)) continue;
    const cols = splitMdRow(ln).map((c) => c.replace(/^`|`$/g, '').trim());
    if (cols.length < 6 || /^ID$/i.test(cols[0])) continue;
    const [id, rawTitle, route, entryFile, testIdsRaw, rawStatus] = cols, stUp = rawStatus.toUpperCase();
    const status = /^(?:ACTIVE|LIVE|DONE)$/.test(stUp) ? 'ACTIVE' : (stUp === 'DESIGNED' ? 'DESIGNED' : 'PLANNED');
    if (status === 'ACTIVE') active++; else if (status === 'DESIGNED') designed++; else planned++;
    const testIds = /^(?:N\/A|CLI|NONE|-|TBD)$/i.test(testIdsRaw) ? [] : testIdsRaw.split(',').map((s) => s.trim().replace(/^`|`$/g, '')).filter(Boolean);
    items.push({ id: id || `F-${items.length + 1}`, title: safeSliceMd(rawTitle, 220), route: route || 'TBD', entryFile: entryFile || 'TBD', testIds, testIdsRaw: testIdsRaw || 'N/A', status, rawStatus: stUp || 'PLANNED' });
    if (items.length >= 40) break;
  }
  const hasUxSurface = Boolean(uxFlowMermaidCode) || items.some((it) => it.testIds.length > 0 || /^(?:\/|http|chrome-extension:\/\/|[a-z0-9_.-]+\.html)/i.test(it.route));
  return { exists: true, total: items.length, active, designed, planned, hasUxSurface, uxFlowMermaidCode, items, subContracts, jobStories };
}

export function parseBusinessEconomics(canvasPath, prof = {}) {
  const base = {
    exists: false, isCommercialScope: prof.productScope === 'commercial', status: 'DRAFT', updatedAt: '', currency: 'USD', billingCycle: 'monthly', gtmSynced: false, gtmLastCheckpoint: '',
    sections: { hasBmc: false, hasCost: false, hasRevenue: false, hasSimulator: false }, primaryRevenueCode: '', primaryRevenueName: '', secondaryRevenueCode: '', valueMetric: '',
    bmcBlocks: [], costLayers: [], pricingTiers: [], financialRisks: [],
    unitEconomics: { arpaText: '', cacText: '', grossMarginPct: null, grossMarginGuardrailPct: 60, grossMarginHealthy: true, ltvCacText: '', paybackText: '', billingSchemaGuard: '' },
    simulatorBaseline: { currency: 'USD', currencySymbol: '$', mau: 1000, paidPct: 8, arpu: 29, fixedMonthly: 500, varCostPerFree: 0.05, aiCostPerPaidRaw: 3.5, cacheSavingsPct: 30, paymentFeePct: 3.5, paymentFixedFee: 0.3, guardrailMarginPct: 60, tier1k: 0, tier10k: 0, tier100k: 0 }
  };
  const gtmPath = path.join(path.dirname(canvasPath), 'gtm-strategy.md');
  if (fs.existsSync(gtmPath)) {
    const gtmRaw = fs.readFileSync(gtmPath, 'utf8');
    if (gtmRaw.trim()) {
      base.gtmSynced = true;
      base.gtmLastCheckpoint = gtmRaw.match(/(?:last_synced_checkpoint[`)\]]*|Last\s*(?:Checkpoint|Update))[\s*]*:[\s*]*['"`]?([^\r\n'"`]+)/i)?.[1]?.trim() || '';
    }
  }
  if (!fs.existsSync(canvasPath)) return base;
  const txt = fs.readFileSync(canvasPath, 'utf8');
  base.exists = true; base.updatedAt = formatGmt7(fs.statSync(canvasPath).mtimeMs);
  base.status = txt.match(/(?:\*\*)?Canvas\s*Status(?:\*\*)?:\s*(?:\*\*)?(DRAFT|LOCKED)/i)?.[1]?.toUpperCase() || 'DRAFT';
  base.currency = txt.match(/(?:\*\*)?Currency(?:\*\*)?:\s*(?:\*\*)?(USD|VND)/i)?.[1]?.toUpperCase() || 'USD';
  base.billingCycle = txt.match(/(?:\*\*)?Billing\s*Cycle(?:\*\*)?:\s*(?:\*\*)?(monthly|annual)/i)?.[1]?.toLowerCase() || 'monthly';
  const parseMoneyVal = (s) => {
    const m = String(s || '').replace(/,/g, '').trim().match(/(-?\d+(?:\.\d+)?)\s*(tr(?:iệu)?|m|k)?(?![a-z])/i);
    if (!m) return 0;
    const n = Number(m[1]), u = (m[2] || '').toLowerCase();
    return u === 'k' ? Math.round(n * 1000) : (u ? Math.round(n * 1000000) : n);
  };
  let sec = 0;
  for (const line of txt.split(/\r?\n/)) {
    const hM = line.match(/^##\s*([1-5])\./);
    if (hM) { sec = Number(hM[1]); continue; }
    if (sec === 5 && /^\s*-\s+/.test(line) && !/Simulator\s*Baseline:/i.test(line) && base.financialRisks.length < 5) {
      base.financialRisks.push(line.replace(/^\s*-\s+/, '').replace(/\*\*/g, '').trim()); continue;
    }
    if (!line.startsWith('|') || /^\|[\s:\-|]+\|$/.test(line)) continue;
    const c = splitMdRow(line), c0 = (c[0] || '').replace(/[*`]/g, '').trim();
    if (c.length >= 4 && /^\d+$/.test(c0)) {
      base.bmcBlocks.push({ key: c0, title: c[1], summary: c[2], validation: c[3] });
    } else if (c.length >= 5 && /^L\d/i.test(c0)) {
      const hasNameCol = c.length >= 6, [v1, v10, v100, noteStr] = hasNameCol ? [c[2], c[3], c[4], c[5]] : [c[1], c[2], c[3], c[4]], pctM = String(noteStr || '').match(/(\d+(?:\.\d+)?)\s*%/);
      base.costLayers.push({
        id: (c0.match(/^(L\d+)/i)?.[1] || c0).toUpperCase(), name: hasNameCol ? c[1] : c0, val1k: v1, val10k: v10, val100k: v100,
        pct10k: Number(pctM?.[1] || 0) || 0, note: noteStr, num1k: parseMoneyVal(v1), num10k: parseMoneyVal(v10), num100k: parseMoneyVal(v100)
      });
    } else if (sec === 3 && c.length >= 3 && !/^(?:Gói\s*giá|Tier|Package|Tên\s*gói)/i.test(c0) && base.pricingTiers.length < 4) {
      base.pricingTiers.push({ name: c0.replace(/\*\*/g, ''), price: (c[1] || '').replace(/\*\*/g, ''), quota: c[2] || '', marginNote: c[3] || '' });
    }
  }
  const sum10k = base.costLayers.reduce((acc, l) => acc + (l.num10k || 0), 0);
  if (sum10k > 0) for (const l of base.costLayers) if (!l.pct10k && l.num10k > 0) l.pct10k = Math.round((l.num10k / sum10k) * 100);
  const gmLine = txt.match(/-\s*(?:\*\*)?Gross\s*Margin\s*%?(?:\*\*)?:\s*([^\r\n]+)/i)?.[1]?.trim() || '', gmPctM = gmLine.match(/(-?\d+(?:\.\d+)?)\s*%?/), gmGuardM = gmLine.match(/Guardrail\s*>=?\s*(\d+(?:\.\d+)?)/i);
  base.unitEconomics.arpaText = txt.match(/-\s*(?:\*\*)?ARPA(?:\s*\/\s*ARPU)?(?:\*\*)?:\s*([^\r\n]+)/i)?.[1]?.trim() || '';
  base.unitEconomics.cacText = txt.match(/-\s*(?:\*\*)?CAC(?:\*\*)?:\s*([^\r\n]+)/i)?.[1]?.trim() || '';
  base.unitEconomics.grossMarginPct = gmPctM ? Number(gmPctM[1]) : null;
  if (gmGuardM) base.unitEconomics.grossMarginGuardrailPct = Number(gmGuardM[1]);
  base.unitEconomics.ltvCacText = txt.match(/-\s*(?:\*\*)?LTV\s*:?\s*CAC(?:\*\*)?:\s*([^\r\n]+)/i)?.[1]?.trim() || '';
  base.unitEconomics.paybackText = txt.match(/-\s*(?:\*\*)?CAC\s*Payback(?:\*\*)?:\s*([^\r\n]+)/i)?.[1]?.trim() || '';
  base.unitEconomics.billingSchemaGuard = txt.match(/-\s*(?:\*\*)?Billing\s*Schema\s*Guard(?:\*\*)?:\s*([^\r\n]+)/i)?.[1]?.trim() || '';
  const simM = txt.match(/(?:\*\*)?Simulator\s*Baseline(?:\*\*)?:\s*([^\r\n]+)/i);
  if (simM) {
    for (const kv of simM[1].split(';')) {
      const [k, v] = kv.split('=').map((s) => s.trim());
      if (k && v !== undefined && k in base.simulatorBaseline) {
        const numV = Number(v.replace(/,/g, ''));
        base.simulatorBaseline[k] = v === '' || Number.isNaN(numV) ? v : numV;
      }
    }
    base.simulatorBaseline.currencySymbol = base.simulatorBaseline.currency === 'VND' ? '₫' : '$';
    base.sections.hasSimulator = true;
    if (!gmGuardM && base.simulatorBaseline.guardrailMarginPct) base.unitEconomics.grossMarginGuardrailPct = Number(base.simulatorBaseline.guardrailMarginPct);
  }
  if (base.unitEconomics.grossMarginPct !== null) base.unitEconomics.grossMarginHealthy = base.unitEconomics.grossMarginPct >= base.unitEconomics.grossMarginGuardrailPct;
  base.sections.hasBmc = base.bmcBlocks.length > 0; base.sections.hasCost = base.costLayers.length > 0;
  const primM = txt.match(/(?:\*\*)?Mô hình chính(?:\*\*)?:\s*(REV-\d+)(?:\s*[—\-–:]\s*([^\r\n]+))?/i);
  base.primaryRevenueCode = primM?.[1]?.toUpperCase() || ''; base.primaryRevenueName = (primM?.[2] || '').trim();
  base.secondaryRevenueCode = txt.match(/(?:\*\*)?Mô hình bổ trợ(?:\*\*)?:\s*(REV-\d+)/i)?.[1]?.toUpperCase() || '';
  base.valueMetric = txt.match(/(?:\*\*)?Value\s*Metric(?:\*\*)?:\s*([^\r\n]+)/i)?.[1]?.trim() || '';
  base.sections.hasRevenue = Boolean(base.primaryRevenueCode || base.pricingTiers.length > 0);
  return base;
}

function parseProductRoadmap(idxPath, visionObj, recentPlans, archNodes) {
  const waitlistItems = [];
  if (fs.existsSync(idxPath)) {
    const txt = fs.readFileSync(idxPath, 'utf8');
    const wlPos = txt.search(/^##\s+(?:3\.|[^\r\n]*Waitlist)/im);
    const sec3 = wlPos >= 0 ? txt.slice(wlPos) : txt;
    for (const line of sec3.split(/\r?\n/)) {
      if (!line.startsWith('|') || /^\|[\s:\-|]+\|$/.test(line)) continue;
      const c = splitMdRow(line);
      const wlId = String(c[0] || '').replace(/[*`]/g, '').trim();
      if (c.length < 4 || !/^WL-\d+/i.test(wlId)) continue;
      const is8Col = c.length >= 8;
      const rawStatus = (is8Col ? c[7] : (c[4] || 'OPEN')).replace(/[*`]/g, '').trim().toUpperCase();
      const prioRaw = is8Col ? c[5] : c[2];
      const prio = prioRaw.match(/\b(P[0-3])\b/i)?.[1]?.toUpperCase() || 'P2';
      waitlistItems.push({
        id: wlId, createdAt: is8Col ? c[1].replace(/`/g, '').trim() : '', type: is8Col ? c[2].replace(/`/g, '').trim() : 'Feature',
        priority: prio, priorityLabel: prio, modules: is8Col ? c[3].replace(/`/g, '').trim() : 'core', title: is8Col ? c[4] : c[1],
        rule6Assessment: is8Col ? c[5] : '', triggerCondition: is8Col ? c[6] : c[3], status: rawStatus || 'OPEN',
        horizon: /^(?:DONE|DROPPED|COMPLETED)/i.test(rawStatus) ? 'SHIPPED' : (/^IN_PLAN/i.test(rawStatus) ? 'NOW' : (prio === 'P0' || prio === 'P1' || /^TRIGGER_READY/i.test(rawStatus) ? 'NEXT' : 'LATER'))
      });
    }
  }
  const activeWl = waitlistItems.filter((w) => !/^(?:DONE|DROPPED|COMPLETED)/i.test(w.status));
  const activeMs = visionObj.milestones.find((m) => m.status === 'ACTIVE') || visionObj.milestones[visionObj.milestones.length - 1];
  const nowPlans = recentPlans.filter((p) => p.lifecycleStage === 'NOW').length, shipPlans = recentPlans.filter((p) => p.lifecycleStage === 'SHIPPED').length;
  return {
    currentMilestone: activeMs ? `${activeMs.id}: ${safeSliceMd(activeMs.title, 70)} (${activeMs.scope})` : '',
    completedMilestonesCount: visionObj.milestones.filter((m) => m.status === 'COMPLETED').length,
    activePlansCount: nowPlans, archNodesTotal: archNodes.length, archNodesPending: 0,
    horizonCounts: { now: nowPlans, next: activeWl.filter((w) => w.horizon === 'NEXT').length, later: activeWl.filter((w) => w.horizon === 'LATER').length, shipped: shipPlans },
    waitlistStats: { totalActive: activeWl.length, totalAll: waitlistItems.length }, waitlistItems,
    nextStepAdvisor: activeWl[0] ? { headline: `Cân nhắc ${activeWl[0].id}: ${safeSliceMd(activeWl[0].title, 80)}`, rationale: activeWl[0].triggerCondition } : { headline: 'Sẵn sàng cho yêu cầu hoặc mốc phát triển tiếp theo', rationale: 'Waitlist đang trống.' }
  };
}

export function releaseLocksOnStop(telemDir, payload, nowMs) {
  const locksPath = path.join(telemDir, 'locks.json');
  const preLocks = readJsonSafe(locksPath);
  if (!preLocks) return {};
  const preActive = preLocks.activeBuildLocks || {}, keys = Object.keys(preActive);
  if (keys.length === 0) return {};
  const convId = String(payload?.conversationId || '');
  const { rootConvId, isSwarmWorker } = resolveRootConv(convId, payload?.artifactDirectoryPath, payload?.transcriptPath);
  const effectiveId = rootConvId && rootConvId !== 'default' ? rootConvId : convId;
  const isSubConv = Boolean(convId && effectiveId && convId !== effectiveId);
  const isFullyIdle = payload?.fullyIdle !== false;
  const dirty = keys.some((k) => !preActive[k] || Number(preActive[k].expiresAtEpochMs || 0) <= nowMs || (isFullyIdle && (k === convId || (!isSwarmWorker && !isSubConv && effectiveId && k === effectiveId))));
  if (!dirty) return preActive;
  return withFileLock(locksPath + '.lock', () => {
    const locksObj = readJsonSafe(locksPath);
    if (!locksObj) return {};
    let changed = false;
    if (locksObj.activeBuildLocks) {
      for (const [k, v] of Object.entries(locksObj.activeBuildLocks)) {
        if (!v || Number(v.expiresAtEpochMs || 0) <= nowMs) { delete locksObj.activeBuildLocks[k]; changed = true; }
      }
      if (isFullyIdle && convId && locksObj.activeBuildLocks[convId]) { delete locksObj.activeBuildLocks[convId]; changed = true; }
      if (isFullyIdle && !isSwarmWorker && !isSubConv && effectiveId && effectiveId !== convId && locksObj.activeBuildLocks[effectiveId]) {
        delete locksObj.activeBuildLocks[effectiveId]; changed = true;
      }
    }
    if (changed) { locksObj.updatedAtMs = nowMs; writeAtomic(locksPath, JSON.stringify(locksObj, null, 2)); }
    return locksObj.activeBuildLocks || {};
  });
}

export function extractLastSubagent(trPath, fullyIdle = true) {
  if (!trPath) return null;
  try {
    if (!fs.existsSync(trPath)) return null;
    const sz = fs.statSync(trPath).size;
    if (!sz) return null;
    const len = Math.min(sz, 16384), buf = Buffer.alloc(len), fd = fs.openSync(trPath, 'r');
    try { fs.readSync(fd, buf, 0, len, sz - len); } finally { fs.closeSync(fd); }
    const lines = buf.toString('utf8').split(/\r?\n/);
    for (let i = lines.length - 1; i >= (sz > len ? 1 : 0); i--) {
      if (!lines[i].includes('"invoke_subagent"')) continue;
      let obj; try { obj = JSON.parse(lines[i]); } catch { continue; }
      const tcs = Array.isArray(obj?.tool_calls) ? obj.tool_calls : [];
      for (let j = tcs.length - 1; j >= 0; j--) {
        if (tcs[j]?.name !== 'invoke_subagent') continue;
        let a = tcs[j].args ?? tcs[j].arguments ?? {};
        if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = {}; } }
        const item = Array.isArray(a?.Subagents) && a.Subagents.length ? a.Subagents[a.Subagents.length - 1] : a;
        const name = String(item?.TypeName || '').trim();
        if (/^[a-zA-Z0-9_.-]+$/.test(name)) {
          return { name, role: String(item?.Role || '').trim().slice(0, 60), status: fullyIdle === false ? 'running' : 'idle' };
        }
      }
    }
  } catch {}
  return null;
}

const SKIP_REDACT_KEYS = new Set(['workspaceRoot', 'frameworkRoot', 'shardFile', 'projectSlug']);
function sanitizeRecentHandoffs(telemDir, sinceMs = 0) {
  const dir = path.join(telemDir, 'handoffs');
  if (!fs.existsSync(dir)) return 0;
  let cleanedCount = 0;
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.md')) continue;
      const fp = path.join(dir, f);
      let st; try { st = fs.statSync(fp); } catch { continue; }
      if (!st.isFile() || (sinceMs > 0 && st.mtimeMs < sinceMs - 1000)) continue;
      const raw = fs.readFileSync(fp, 'utf8'), clean = redactSecrets(raw);
      if (clean !== raw) { writeAtomic(fp, clean); cleanedCount++; }
    }
  } catch {}
  return cleanedCount;
}
function redactDeep(v, k = '') {
  if (SKIP_REDACT_KEYS.has(k)) return v;
  if (typeof v === 'string') return redactSecrets(v);
  if (Array.isArray(v)) return v.map((x) => redactDeep(x));
  if (v && typeof v === 'object') {
    const o = {};
    for (const [ck, cv] of Object.entries(v)) o[ck] = redactDeep(cv, ck);
    return o;
  }
  return v;
}

export function updateTelemetrySync(wsRoot, payload = {}, opts = {}) {
  const nowMs = Number(opts.nowMs ?? Date.now());
  const profPath = path.join(wsRoot, '.brain', 'project-profile.json');
  const prof = readJsonSafe(profPath) || {};
  const telemDir = path.join(wsRoot, '.brain', 'telemetry');
  const lsPath = path.join(telemDir, 'live-state.json');
  const prev = readJsonSafe(lsPath) || {};
  const prevCon = prev.concurrencyState || {};
  const prevEvo = prev.frameworkEvolution || {};
  const hasLegacyItem = (arr) => Array.isArray(arr) && arr.some((x) => /v2\.0\.2|\.ps1/i.test(JSON.stringify(x || '')));
  const prevVer = String(prev.frameworkVersion || '');
  const resetLegacy = Boolean(
    (prevVer && !/^3\./.test(prevVer)) ||
    prev.productObservatory?.liveActivity ||
    hasLegacyItem(prev.runtimeDiscipline) ||
    hasLegacyItem(prev.staticHarness) ||
    hasLegacyItem(prevCon.activePlansQueue)
  );
  const dJoin = (rel) => path.join(wsRoot, rel), acPath = dJoin('.brain/active-context.md'), archPath = dJoin('.brain/docs/system-architecture.md');
  const fmapPath = dJoin('.brain/docs/feature-map.md'), visPath = dJoin('.brain/docs/product-vision.md'), canvasPath = dJoin('.brain/docs/business-gtm-canvas.md');
  const gtmPath = dJoin('.brain/docs/gtm-strategy.md'), idxPath = dJoin('.brain/plans/INDEX.md'), cpPath = dJoin('.brain/checkpoints.md'), evoPath = dJoin('.brain/evolution-inbox.md'), agPath = dJoin('AGENTS.md'), rmPath = dJoin('.brain/release-metrics.json'), bpDir = dJoin('.brain/docs/blueprints');
  const bpFiles = _auditIntent ? _auditIntent.listBlueprintFiles(wsRoot) : [];
  const TELEMETRY_SCHEMA_VER = 2, schemaStale = Number(prev.telemetrySchemaVer || 0) < TELEMETRY_SCHEMA_VER || Boolean(prev.productObservatory?.featureMap?.exists && !prev.productObservatory.featureMap.subBlueprints);
  const bpDeleted = Boolean(prev.productObservatory?.featureMap?.blueprintStats?.subTotal > 0 && bpFiles.length === 0);
  const docDeleted = Boolean((prev.productObservatory?.productVision?.exists && !fs.existsSync(visPath)) || (prev.productObservatory?.featureMap?.exists && !fs.existsSync(fmapPath)) || (prev.productObservatory?.businessEconomics?.exists && !fs.existsSync(canvasPath)) || (prev.productObservatory?.businessEconomics?.gtmSynced && !fs.existsSync(gtmPath)) || bpDeleted);
  const force = Boolean(opts.force || resetLegacy || schemaStale || docDeleted);
  const prevHb = force ? 0 : Number(prev.lastHeartbeatMs || 0);
  sanitizeRecentHandoffs(telemDir, prevHb);
  const activeBuildLocks = releaseLocksOnStop(telemDir, payload, nowMs);
  const hostLinkFw = String(readJsonSafe(path.join(telemDir, 'host-link.json'))?.frameworkRoot || '').trim();
  const gHostPath = opts.hostFile || path.join(os.homedir(), '.gemini', 'config', 'skills', 'ai-framework-provisioner', 'framework-host.json');
  const globalHostFw = String(readJsonSafe(gHostPath)?.frameworkRoot || '').trim();
  const isValidHost = (d) => Boolean(d && d !== '.' && (fs.existsSync(path.join(d, 'resources', 'hooks-store', 'scripts', 'ai-native-cli.mjs')) || fs.existsSync(path.join(d, '.brain', 'telemetry', 'shards'))));
  const isSelfFw = prof.frameworkRoot === '.' || fs.existsSync(path.join(wsRoot, 'resources', 'hooks-store', 'scripts', 'ai-native-cli.mjs'));
  const resolvedFw = [opts.fwRoot, hostLinkFw, prof.frameworkRoot, globalHostFw].find((c) => isValidHost(c)) || '';
  const fwRoot = isSelfFw ? wsRoot : resolvedFw;
  const stateFwRoot = isSelfFw ? '.' : (fwRoot ? normSlash(fwRoot) : '');
  const hasFwShards = Boolean(fwRoot && fs.existsSync(path.join(fwRoot, '.brain', 'telemetry', 'shards')));

  const wsName = path.basename(wsRoot);
  const wsSlug = slugifyName(prev.projectSlug || wsName);
  const rawPrompt = String(payload?.lastUserInput || payload?.prompt || '').trim();
  const isScheduledAudit = /^\[SCHEDULED_AUDIT\]/i.test(rawPrompt);
  const isSysMsg = !rawPrompt || isScheduledAudit || rawPrompt.startsWith('<SYSTEM_MESSAGE>') || rawPrompt.startsWith('The following is a <SYSTEM_MESSAGE>') || /^\[Message\]\s+timestamp=/.test(rawPrompt);
  const thinkingRaw = !isSysMsg ? rawPrompt : (prev.currentThinking || '');
  const thinking = redactSecrets(thinkingRaw).slice(0, 260);
  const termReason = String(payload?.terminationReason || payload?.stopReason || 'COMPLETED');
  const nextStatus = Object.keys(activeBuildLocks).length > 0 ? 'RUNNING' : 'IDLE';

  const tmpNorm = normSlash(os.tmpdir()).replace(/\/+$/, '').toLowerCase();
  const isTempWs = (p, slug = '') => { const n = normSlash(p).toLowerCase(); return isEphemeralWorkspace(p, slug) || Boolean(tmpNorm && (n === tmpNorm || n.startsWith(tmpNorm + '/'))); };
  const lockKeys = Object.keys(activeBuildLocks).sort().join(',');
  const prevLockKeys = Object.keys(prevCon.activeBuildLocks || {}).sort().join(',');
  const auditStatePath = path.join(telemDir, 'audit-state.json'), fbPath = path.join(telemDir, 'fw-feedback.json'), gitGuidePath = path.join(telemDir, 'git-guide-state.json');
  const bkRaw = readBackupStatus(wsRoot, prof, telemDir);
  const { gitHeadPath, gitConfigPath, ...backupStatus } = bkRaw;
  const watchFiles = [acPath, archPath, fmapPath, visPath, canvasPath, gtmPath, idxPath, cpPath, evoPath, profPath, agPath, auditStatePath, fbPath, rmPath, gitGuidePath, gitHeadPath, gitConfigPath, bpDir, ...bpFiles].filter(Boolean);
  const mtimeCache = new Map();
  const getMtime = (p) => {
    if (mtimeCache.has(p)) return mtimeCache.get(p);
    let mt = 0;
    try { mt = Math.floor(fs.statSync(p).mtimeMs); } catch {}
    mtimeCache.set(p, mt);
    return mt;
  };
  const isNewer = (p) => getMtime(p) > prevHb;
  const shardOk = !hasFwShards || isTempWs(wsRoot, wsSlug) || fs.existsSync(path.join(fwRoot, '.brain', 'telemetry', 'shards', `${wsSlug}.js`));
  const extractedSub = extractLastSubagent(payload?.transcriptPath, payload?.fullyIdle);
  const prevSubNorm = prev.activeSubagent?.status === 'running' && payload?.fullyIdle !== false
    ? { ...prev.activeSubagent, status: 'idle' } : (prev.activeSubagent || null);
  const rawSub = payload?.subagent || extractedSub || prevSubNorm || null;
  const cleanSub = rawSub && /^[a-zA-Z0-9_.-]+$/.test(String(rawSub.name || '')) ? rawSub : null;
  if (!force && prevHb > 0 && (nowMs - prevHb) < 60000 && shardOk && prev.status === nextStatus &&
      lockKeys === prevLockKeys && (prev.currentThinking || '') === thinking &&
      (prev.lastTerminationReason || '') === termReason &&
      (prev.activeSubagent?.name || '') === (cleanSub?.name || '') &&
      (prev.activeSubagent?.status || '') === (cleanSub?.status || '') && !watchFiles.some(isNewer)) {
    return { ok: true, slug: wsSlug, bytes: 0, status: nextStatus, skipped: true };
  }
  let hbMs = opts.nowMs !== undefined ? nowMs : Math.max(nowMs, Date.now());
  for (const wf of watchFiles) { const mt = getMtime(wf); if (mt > hbMs && mt <= hbMs + 1000) hbMs = mt; }

  const acInfo = (force || !prev.currentMode || isNewer(acPath)) ? parseActiveContext(acPath) : {};
  const archNodes = (force || !Array.isArray(prev.archNodes) || isNewer(archPath)) ? parseArchNodes(archPath) : prev.archNodes;
  const recentPlans = (force || !Array.isArray(prev.recentPlans) || isNewer(idxPath)) ? parseRecentPlans(idxPath) : prev.recentPlans;
  const centralInbox = (force || !Array.isArray(prevEvo.centralInboxProposals) || isNewer(evoPath))
    ? parseEvolutionInbox(evoPath) : prevEvo.centralInboxProposals;
  const releaseNotes = (force || !Array.isArray(prev.productObservatory?.releaseNotes) || isNewer(cpPath))
    ? parseCheckpoints(cpPath) : prev.productObservatory.releaseNotes;
  const bpChanged = isNewer(bpDir) || bpFiles.some(isNewer);
  const fmStale = force || !prev.productObservatory?.featureMap || !Array.isArray(prev.productObservatory.featureMap.jobStories) || !prev.productObservatory.featureMap.subBlueprints || isNewer(fmapPath) || bpChanged;
  let featureMap = prev.productObservatory?.featureMap;
  if (fmStale) {
    featureMap = (force || !featureMap || !Array.isArray(featureMap.jobStories) || isNewer(fmapPath)) ? parseFeatureMap(fmapPath) : { ...featureMap };
    const bp = _auditIntent ? _auditIntent.parseSubFeatureBlueprints(wsRoot) : { items: {}, groupOverviews: {} };
    featureMap.subBlueprints = bp.items; featureMap.groupBlueprints = bp.groupOverviews;
    featureMap.blueprintStats = { subTotal: Object.keys(bp.items).length, groupTotal: Object.keys(bp.groupOverviews).length };
  }
  const validFeatIds = featureMap.exists ? new Set((featureMap.items || []).map((it) => String(it.id || '').toUpperCase()).filter(Boolean)) : null;
  const activeFeatIds = featureMap.exists ? new Set((featureMap.items || []).filter((it) => it.status === 'ACTIVE').map((it) => String(it.id || '').toUpperCase()).filter(Boolean)) : null;
  const needVision = force || !prev.productObservatory?.productVision || (prev.productObservatory?.productVision?.exists && (!prev.productObservatory?.productVision?.jtbdCanvas || !prev.productObservatory.productVision.jtbdCanvas.featureToOutcomes)) || isNewer(visPath) || isNewer(fmapPath) || isNewer(profPath);
  const productVision = needVision ? parseProductVision(visPath, prof, validFeatIds, activeFeatIds) : prev.productObservatory.productVision;
  const projectMap = (force || !Array.isArray(prev.productObservatory?.projectMap?.domains) || prev.productObservatory?.projectMap?.mermaidCode === undefined || isNewer(archPath))
    ? parseProjectMap(archPath, archNodes) : prev.productObservatory.projectMap;
  const businessEconomics = (force || !prev.productObservatory?.businessEconomics || isNewer(canvasPath) || isNewer(gtmPath) || isNewer(profPath))
    ? parseBusinessEconomics(canvasPath, prof) : prev.productObservatory.businessEconomics;
  const productRoadmap = (force || !prev.productRoadmap?.waitlistItems || isNewer(idxPath) || isNewer(visPath) || isNewer(archPath))
    ? parseProductRoadmap(idxPath, productVision, recentPlans, archNodes) : prev.productRoadmap;
  const rmRaw = (force || !prev.productObservatory?.releaseMetrics || isNewer(rmPath)) ? readJsonSafe(rmPath) : null;
  const releaseMetrics = rmRaw ? {
    exists: Boolean(rmRaw.snapshots?.length), projectType: String(rmRaw.projectType || ''), budgets: rmRaw.budgets || {},
    snapshots: (Array.isArray(rmRaw.snapshots) ? rmRaw.snapshots : []).slice(0, 12).map((s) => ({
      version: s.version, tag: s.tag, title: s.title, capturedAtUtc: s.capturedAtUtc, source: s.source,
      rolledBack: Boolean(s.rolledBack), baselineVersion: s.baselineVersion || null, poSummary: s.poSummary, metrics: s.metrics, deltas: s.deltas
    }))
  } : (prev.productObservatory?.releaseMetrics || { exists: false, projectType: '', budgets: {}, snapshots: [] });

  const lockCount = Object.keys(activeBuildLocks).length;
  const prevWk = prev.workContext || {};
  const pruneLegacy = (arr) => resetLegacy ? [] : (Array.isArray(arr) ? arr.filter((x) => !/v2\.0\.2|\.ps1/i.test(JSON.stringify(x || ''))) : []);
  const agentsBootstrapOk = (force || prev.agentsBootstrapOk === undefined || isNewer(agPath))
    ? (() => { try { const t = fs.readFileSync(agPath, 'utf8'); return /core-kernel\.md/i.test(t) && /ai-native-cli\.mjs/i.test(t); } catch { return false; } })()
    : Boolean(prev.agentsBootstrapOk);
  const auditSt = readJsonSafe(auditStatePath), openAudit = Array.isArray(auditSt?.findings) ? auditSt.findings.filter((f) => f && f.state !== 'ACKED' && f.state !== 'IGNORED') : [];
  const toAuditAlert = (f) => ({ code: String(f.ruleId || 'AUDIT'), title: String(f.file || f.ruleId || 'Audit'), severity: (f.severity === 'P0' || f.severity === 'FAIL') ? 'FAIL' : (String(f.severity || '').toUpperCase() === 'P2' ? 'P2' : 'WARN'), bucket: f.bucket || (f.severity === 'P0' || f.severity === 'FAIL' ? 'hardError' : 'contradiction'), detail: redactSecrets(String(f.detail || '')).slice(0, 180), source: 'audit' });
  const auditAlerts = openAudit.filter((f) => /^(?:P0|P1|FAIL)$/i.test(String(f.severity || ''))).slice(0, 20).map(toAuditAlert);
  const auditP2 = openAudit.filter((f) => String(f.severity || '').toUpperCase() === 'P2').slice(0, 15).map(toAuditAlert);
  const bSum = auditSt?.bucketsSummary || { hardErrorCount: openAudit.filter((f) => f.severity === 'P0').length, contradictionCount: openAudit.filter((f) => f.severity !== 'P0').length, blindSpotCount: 0, p2Count: openAudit.filter((f) => f.severity === 'P2').length };
  const mergedDrifts = [...auditAlerts, ...pruneLegacy(prev.driftAlerts).filter((d) => d?.source !== 'audit')].slice(0, 25);
  const locksObj = readJsonSafe(path.join(telemDir, 'locks.json')) || {};
  const autoProps = buildAutoFleetProposals(openAudit, locksObj, { microLoopCount: Number(prev.microLoopCount || 0) }, { updatedAt: formatGmt7(nowMs), frameworkVersion: String(prof.frameworkVersion || prev.frameworkVersion || '3.9.6') });
  const propMap = new Map();
  for (const p of [...readLocalFeedback(wsRoot), ...autoProps]) if (p?.id && !propMap.has(p.id)) propMap.set(p.id, p);
  const nextProposals = [...propMap.values()].slice(0, 25);
  const nextState = {
    telemetrySchemaVer: TELEMETRY_SCHEMA_VER,
    projectSlug: wsSlug, projectName: prev.projectName || wsName, workspaceRoot: normSlash(wsRoot), frameworkRoot: stateFwRoot,
    topology: String(prof.topology || prev.topology || 'B'), frameworkVersion: String(prof.frameworkVersion || prev.frameworkVersion || '3.1.0'),
    agentsBootstrapOk, status: nextStatus, lastUpdated: formatGmt7(nowMs), lastHeartbeatMs: hbMs, lastRealEventMs: isScheduledAudit ? Number(prev.lastRealEventMs || nowMs) : nowMs,
    currentFeature: acInfo.currentFeature || prev.currentFeature || '', currentMode: acInfo.currentMode || prev.currentMode || '/build',
    modeStatus: acInfo.modeStatus || prev.modeStatus || 'ready', activeTier: acInfo.activeTier || prev.activeTier || '1',
    activeStageId: Number(prev.activeStageId || 4), activeSubagent: cleanSub, currentThinking: thinking, lastTerminationReason: termReason,
    lastGateDecision: (!resetLegacy && prev.lastGateDecision?.decision && !/Lean Core v3\.0/i.test(String(prev.lastGateDecision.reason || '')))
      ? prev.lastGateDecision : { decision: 'ALLOW', reason: 'Lean Core v3.1', timestamp: formatGmt7(nowMs) },
    microLoopCount: Number(prev.microLoopCount || 0),
    workContext: { ...prevWk, activeFeature: acInfo.currentFeature || prevWk.activeFeature || '', milestone: productRoadmap.currentMilestone || prevWk.milestone || '' },
    governanceScore: (prev.governanceScore && typeof prev.governanceScore.passed === 'number') ? prev.governanceScore : { passed: 14, total: 14, percent: 100, verdict: '100% ĐÚNG KHUNG' },
    staticHarness: pruneLegacy(prev.staticHarness), runtimeDiscipline: pruneLegacy(prev.runtimeDiscipline), driftAlerts: mergedDrifts, migrationGaps: pruneLegacy(prev.migrationGaps),
    ...(auditSt ? { auditSummary: { status: auditSt.status || ((auditSt.lastTier0Ms || auditSt.lastDeepMs) ? 'PASS' : ''), lastTier0Ms: auditSt.lastTier0Ms || 0, lastDeepMs: auditSt.lastDeepMs || 0, openP0P1: openAudit.filter((f) => f.severity === 'P0' || f.severity === 'P1').length, ...bSum, hasPendingChanges: Boolean(auditSt.hasPendingChanges), lastCheckedAt: auditSt.lastTier0Ms ? formatGmt7(auditSt.lastTier0Ms) : '', p2Items: auditP2, hardLimits: Array.isArray(auditSt.hardLimits) ? auditSt.hardLimits : [], intentCoverage: auditSt.intentCoverage || null, impactHighlight: auditSt.impactHighlight || null } } : {}),
    taskProgress: (prev.taskProgress && typeof prev.taskProgress.completed === 'number') ? prev.taskProgress : { completed: 0, total: 0, activeTaskIndex: 0, tasks: [] },
    productRoadmap, productObservatory: { productVision, projectMap, featureMap, businessEconomics, releaseNotes, releaseMetrics, backupStatus }, archNodes, recentPlans,
    recentEvents: pruneLegacy(prev.recentEvents).slice(-20),
    concurrencyState: { concurrencyVerdict: lockCount > 0 ? 'BLUE_BUILDING' : 'GREEN_CLEAN', lastConflictReason: resetLegacy ? '' : redactSecrets(prevCon.lastConflictReason || ''), activeBuildLocks, activePlansQueue: pruneLegacy(prevCon.activePlansQueue).slice(0, 12) },
    frameworkEvolution: { ceremonyRatio: Number(prevEvo.ceremonyRatio || 0), localHarnessDiffs: pruneLegacy(prevEvo.localHarnessDiffs), stageFriction: resetLegacy ? {} : (prevEvo.stageFriction || {}), proposals: nextProposals, centralInboxProposals: centralInbox }
  };

  const compactJson = JSON.stringify(redactDeep(nextState));
  writeAtomic(lsPath, compactJson);

  if (hasFwShards && !isTempWs(wsRoot, wsSlug)) {
    const shardsDir = path.join(fwRoot, '.brain', 'telemetry', 'shards');
    withFileLock(path.join(shardsDir, 'manifest.lock'), () => {
      const mfJsonPath = path.join(shardsDir, 'manifest.json');
      const mf = readJsonSafe(mfJsonPath) || { updatedAt: '', updatedAtMs: nowMs, projects: [] };
      const list = [];
      for (const p of (Array.isArray(mf.projects) ? mf.projects : [])) {
        const keep = p && p.workspaceRoot && !isTempWs(p.workspaceRoot, p.slug) && fs.existsSync(p.workspaceRoot);
        if (keep) list.push(p);
        else if (p?.slug) { try { fs.rmSync(path.join(shardsDir, `${p.slug}.js`), { force: true }); } catch {} }
      }
      writeAtomic(
        path.join(shardsDir, `${wsSlug}.js`),
        `window.__AI_NATIVE_SHARDS__ = window.__AI_NATIVE_SHARDS__ || {};\nwindow.__AI_NATIVE_SHARDS__[${JSON.stringify(wsSlug)}] = ${compactJson};\n`
      );
      const idx = list.findIndex((p) => p.slug === wsSlug || normSlash(p.workspaceRoot).toLowerCase() === normSlash(wsRoot).toLowerCase());
      const entry = { slug: wsSlug, name: nextState.projectName, workspaceRoot: normSlash(wsRoot), topology: nextState.topology, shardFile: `shards/${wsSlug}.js`, updatedAtMs: nowMs };
      if (idx >= 0) list[idx] = { ...list[idx], ...entry };
      else list.push(entry);
      const nextMf = { updatedAt: formatGmt7(nowMs), updatedAtMs: nowMs, lanIps: detectLanIps(), projects: list };
      writeAtomic(mfJsonPath, JSON.stringify(nextMf));
      writeAtomic(path.join(shardsDir, 'manifest.js'), `window.__AI_NATIVE_FLEET_MANIFEST__ = ${JSON.stringify(nextMf)};\n`);
    });
  }
  return { ok: true, slug: wsSlug, bytes: compactJson.length, status: nextState.status };
}

const isMain = /(?:^|[\\/])stop-telemetry-trigger\.mjs$/i.test(process.argv[1] || '');
if (isMain) {
  try {
    const rawIn = (await readStdin()).trim();
    const payload = rawIn ? JSON.parse(rawIn) : {};
    let wsRoot = '';
    if (Array.isArray(payload?.workspacePaths)) {
      for (const wp of payload.workspacePaths) { wsRoot = findWorkspaceRoot(wp); if (wsRoot) break; }
    }
    if (!wsRoot) wsRoot = findWorkspaceRoot(process.cwd()) || findWorkspaceRoot(path.dirname(fileURLToPath(import.meta.url)));
    if (wsRoot) updateTelemetrySync(wsRoot, payload);
  } catch {}
  process.stdout.write('{"decision":"allow"}\n');
  process.exit(0);
}
