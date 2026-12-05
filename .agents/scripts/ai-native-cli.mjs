// AI-Native Lean Core - Internal Agent & Hook Runner (Antigravity App-First, < 100ms Node.js ESM, 0 PowerShell, 0 npm deps)
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { normSlash, readJsonSafe, writeAtomic, splitMdRow, findWorkspaceRoot, withFileLock, detectLanIps, resolveGitContext, isLabPath, isLabProject, redactSecrets, readLocalFeedback, recordLocalFeedback, pruneResolvedLocalFeedback, collectFleetSignals, harvestFleetToInbox, MANAGED_RULE_NAMES, markLatestMetricRolledBack, recordGateStreak, isSelfFwRoot } from './core-utils.mjs';
export { normSlash, writeAtomic };
function parseArgs(argv) {
  const out = { _: [] }, setK = (k, v) => { out[k] = v; out[k.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v; };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]; if (!a.startsWith('--')) { out._.push(a); continue; }
    const b = a.slice(2), eq = b.indexOf('='); if (eq > 0) { setK(b.slice(0, eq), b.slice(eq + 1)); continue; }
    const nxt = argv[i + 1]; if (!nxt || nxt.startsWith('--')) setK(b, true); else { setK(b, nxt); i++; }
  }
  return out;
}
const _isDirectCli = Boolean(process.argv[1] && /(?:^|[\\/])ai-native-cli\.mjs$/i.test(process.argv[1]));
const _cliArgs = _isDirectCli ? parseArgs(process.argv.slice(2)) : null;
const _cliCmd = _isDirectCli ? String(_cliArgs._[0] || 'context').trim() : '';
const _skipEagerCli = _isDirectCli && new Set(['serve', 'doctor', 'eval', 'bench', 'rollback', 'remote-check', 'git-check', 'feedback', 'audit', 'impact']).has(_cliCmd);
const _needProvision = !_isDirectCli || new Set(['provision', 'new-project', 'sandbox', 'checkpoint']).has(_cliCmd) || (_cliCmd === 'remote-check' && Boolean(_cliArgs?.apply));
let _updateTelemetrySync = null, _auditProjectDocs = null, _syncReadiness = null, _prov = null;
if (!_skipEagerCli) {
  try { ({ updateTelemetrySync: _updateTelemetrySync } = await import('./stop-telemetry-trigger.mjs')); } catch {}
  try { ({ auditProjectDocs: _auditProjectDocs } = await import('./gate-checks.mjs')); } catch {}
  try { ({ syncReadinessState: _syncReadiness } = await import('./impact-engine.mjs')); } catch {}
}
if (_needProvision) {
  try {
    _prov = await import('./cli-provision.mjs');
    _prov.setProvisionHooks({ updateTelemetrySync: _updateTelemetrySync, auditProjectDocs: _auditProjectDocs, syncReadiness: _syncReadiness });
  } catch {}
}
export const syncWorkspaceIncremental = _prov ? (...a) => _prov.syncWorkspaceIncremental(...a) : undefined;
export const initProjectBrain = _prov ? (...a) => _prov.initProjectBrain(...a) : undefined;
export const syncMainToLab = _prov ? (...a) => _prov.syncMainToLab(...a) : undefined;
export const syncGlobalInstall = _prov ? (...a) => _prov.syncGlobalInstall(...a) : undefined;
const tryUpdateTelemetry = (ws, payload = {}, opts = {}) => _updateTelemetrySync ? _updateTelemetrySync(ws, payload, opts) : { ok: false, error: 'TELEMETRY_ADAPTER_NOT_INSTALLED' };
const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const getGlobalSkillDir = () => path.join(os.homedir(), '.gemini', 'config', 'skills', 'ai-framework-provisioner');
export const getGlobalHostFile = () => path.join(getGlobalSkillDir(), 'framework-host.json');
const gitRun = (cwd, args, raw = false) => { const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true }); return { code: r.status ?? 1, stdout: raw ? (r.stdout || '').trimEnd() : (r.stdout || '').trim(), stderr: (r.stderr || '').trim() }; };
function formatGmt7(ms = Date.now()) { const d = new Date(ms), p2 = (n) => String(n).padStart(2, '0'); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())} (GMT+7)`; }
function compactStampNow(ms = Date.now()) { const d = new Date(ms), p2 = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}`; }
export const isValidFwDir = (d) => Boolean(d && fs.existsSync(path.join(d, 'resources', 'hooks-store', 'scripts', 'ai-native-cli.mjs')));
export const getHostLinkPath = (wsRoot) => path.join(wsRoot, '.brain', 'telemetry', 'host-link.json');
export const readHostLinkFw = (wsRoot) => String(readJsonSafe(getHostLinkPath(wsRoot))?.frameworkRoot || '').trim();
export function resolveHostFwRoot(hints = []) {
  const cands = [...(Array.isArray(hints) ? hints : [hints]), path.resolve(__dirname, '..', '..', '..'), path.resolve(__dirname, '..', '..'), readJsonSafe(getGlobalHostFile())?.frameworkRoot || ''];
  for (const c of cands) if (c && c !== '.' && isValidFwDir(path.resolve(String(c)))) return path.resolve(String(c));
  return '';
}
function toGitRelPaths(wsRoot, gitCwd, relPaths, requireExists = true) {
  const out = [];
  for (const rp of relPaths) {
    const abs = path.resolve(wsRoot, rp), rel = normSlash(path.relative(gitCwd, abs));
    if (rel !== '..' && !rel.startsWith('../') && (!requireExists || fs.existsSync(abs))) { const t = rel === '' ? '.' : rel; if (!out.includes(t)) out.push(t); }
  }
  return out;
}
export async function runGate(wsRoot, full = false, planPath = '', opts = {}) { return (await import('./gate-checks.mjs')).runGateSync(wsRoot, full, planPath, opts); }

export function computeCheckpointStagePaths(wsRoot, gitCwd, prof = {}, args = {}) {
  const p1 = Array.isArray(prof?.partition1Paths) ? prof.partition1Paths : [], manifests = ['package.json', 'package-lock.json', 'pyproject.toml', 'Cargo.toml'].filter((p) => fs.existsSync(path.join(wsRoot, p)));
  const extra = ['.brain/release-metrics.json', '.brain/archive/release-metrics-history.json', '.brain/handoff'].filter((p) => fs.existsSync(path.join(wsRoot, p)));
  const defaultTargets = [...p1, ...manifests, '.agents', 'tests', 'evals', '.brain/checkpoints.md', '.brain/plans/INDEX.md', '.brain/active-context.md', '.brain/project-profile.json', '.brain/evolution-inbox.md', '.brain/archive', '.brain/docs', ...extra, 'AGENTS.md', 'README.md', '.gitignore'];
  const scopeStr = typeof args.scope === 'string' ? args.scope.trim() : '';
  return toGitRelPaths(wsRoot, gitCwd, scopeStr ? [...scopeStr.split(',').map((s) => s.trim()).filter(Boolean), ...(args.version ? ['README.md', 'AGENTS.md', 'resources/telemetry-store/cockpit.html', '.agents', ...manifests] : []), '.brain/checkpoints.md', '.brain/plans/INDEX.md', '.brain/active-context.md', '.brain/project-profile.json', ...extra] : defaultTargets, !scopeStr);
}

export async function runCheckpoint(wsRoot, fwRoot, args) {
  const t0 = Date.now(), gate = await runGate(wsRoot, false);
  if (!gate.ok) return { ok: false, error: 'GATE_FAILED', gate };
  const profPath = path.join(wsRoot, '.brain', 'project-profile.json'), prof = readJsonSafe(profPath) || {};
  const isSelfFw = fwRoot && path.resolve(fwRoot).toLowerCase() === path.resolve(wsRoot).toLowerCase();
  const ver = args.version ? String(args.version).replace(/^v/i, '').trim() : String(prof.frameworkVersion || '3.9.1');
  const refTag = args.tag ? String(args.tag).trim() : (args.version ? `v${ver}` : `cp-${compactStampNow()}`);
  if (!refTag || /^-/.test(refTag)) return { ok: false, error: 'INVALID_TAG', tag: refTag };
  const title = String(args.title || `Checkpoint ${refTag}`), summary = String(args.summary || title), biz = String(args.businessSummary || summary);
  const { gitCwd } = resolveGitContext(wsRoot, prof);
  if (computeCheckpointStagePaths(wsRoot, gitCwd, prof, args).length === 0) return { ok: false, error: 'NO_VALID_STAGE_PATHS', gitCwd: normSlash(gitCwd) };
  if (args.version && !args.allowBranchVersion && fs.existsSync(path.join(gitCwd, '.git'))) {
    const curBranch = gitRun(gitCwd, ['symbolic-ref', '--quiet', '--short', 'HEAD']).stdout;
    if (curBranch) {
      const ga = await import('./git-advisor.mjs');
      if (ga.isDraftBranchName(curBranch)) return ga.attachGitErr({ ok: false, error: 'RELEASE_VERSION_ON_DRAFT_BRANCH', branch: curBranch, version: ver }, 'ON_DRAFT_BRANCH', 'ON_DRAFT_BRANCH');
    }
  }
  let auditAdvisory = null, fastAuditRes = null, writeAuditFn = null;
  try {
    const { runFastStaticAudit, writeAuditState } = await import('./audit-checks.mjs');
    const fa = runFastStaticAudit(wsRoot, prof, Boolean(isSelfFw), { skipFrameworkParity: !fs.existsSync(path.join(wsRoot, '.agents', 'hooks.json')) || (Boolean(isSelfFw) && !fs.existsSync(path.join(wsRoot, 'resources', 'hooks-store', 'hooks.json'))), skipSelfSyncable: Boolean(isSelfFw), p1BufferMap: gate._p1BufferMap, skipMermaidParity: true });
    fastAuditRes = fa; writeAuditFn = writeAuditState;
    if (fa.buckets.hardErrors.length > 0) return { ok: false, error: 'FAST_AUDIT_FAILED', fastAudit: fa };
    const st = readJsonSafe(path.join(wsRoot, '.brain', 'telemetry', 'audit-state.json')), openSt = Number(st?.openP0P1Count || 0);
    if (fa.buckets.contradictions.length > 0 || openSt > 0) auditAdvisory = { contradictions: fa.buckets.contradictions.length, openAuditP0P1: openSt };
  } catch {}
  let rmMod = null, preMutateTreeSig = '';
  if (!args.skipMetrics) { try { rmMod = await import('./release-metrics.mjs'); preMutateTreeSig = rmMod.computeTreeSignature(wsRoot, prof); } catch {} }

  if (isSelfFw) {
    const gHost = readJsonSafe(getGlobalHostFile());
    const ownsGlobal = Boolean(gHost?.frameworkRoot && path.resolve(String(gHost.frameworkRoot)).toLowerCase() === path.resolve(wsRoot).toLowerCase());
    if ((args.version || ownsGlobal) && !_prov) return { ok: false, error: 'PROVISION_MODULE_NOT_INSTALLED' };
    if (args.version) {
      prof.frameworkVersion = ver;
      writeAtomic(profPath, JSON.stringify(prof, null, 2) + '\n');
      const rmP = path.join(wsRoot, 'README.md'), agP = path.join(wsRoot, 'AGENTS.md'), ckP = path.join(wsRoot, 'resources', 'telemetry-store', 'cockpit.html');
      for (const p of [rmP, agP]) { if (fs.existsSync(p)) writeAtomic(p, fs.readFileSync(p, 'utf8').replace(/^(#\s+[^\r\n]*?\bv)\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?/m, `$1${ver}`)); }
      if (fs.existsSync(ckP)) {
        const ckTxt = fs.readFileSync(ckP, 'utf8').replace(/DEFAULT_FW_VER\s*=\s*["'][^"']+["']/, `DEFAULT_FW_VER = "${ver}"`).replace(/(<title>AI-Native Framework\s+v)\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?/i, `$1${ver}`).replace(/(id="hdr-brand-ver"[^>]*>v)\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?/i, `$1${ver}`);
        writeAtomic(ckP, ckTxt);
      }
    }
    if (args.version || ownsGlobal) _prov.syncWorkspaceIncremental(wsRoot, wsRoot, args.version ? {} : { preserveProfile: true });
    if (!isLabPath(wsRoot) && fs.existsSync(getGlobalSkillDir()) && (args.version || ownsGlobal)) _prov.syncGlobalInstall(wsRoot, ver);
    else if (!isLabPath(wsRoot) && args.version) writeAtomic(getGlobalHostFile(), JSON.stringify({ schemaVersion: 1, frameworkRoot: normSlash(wsRoot), frameworkVersion: ver, updatedAt: formatGmt7() }, null, 2));
  }
  const cpPath = path.join(wsRoot, '.brain', 'checkpoints.md'), cpRaw = fs.existsSync(cpPath) ? fs.readFileSync(cpPath, 'utf8') : '## Danh Sách Điểm Lưu (Checkpoints)\n';
  const entry = `\n### [${formatGmt7().replace(' (GMT+7)', '')}] - ${refTag}: ${title}\n- **Thẻ (Tag):** \`${refTag}\`\n- **📱 Sản phẩm / Business:** ${biz}\n- **🛠️ Kỹ thuật (Tech):** ${String(args.techSummary || summary)}\n`;
  const anchor = cpRaw.indexOf('## Danh Sách Điểm Lưu');
  if (anchor >= 0) { const nl = cpRaw.indexOf('\n', anchor); writeAtomic(cpPath, nl >= 0 ? (cpRaw.slice(0, nl + 1) + entry + cpRaw.slice(nl + 1)) : (cpRaw.trimEnd() + '\n' + entry)); } else writeAtomic(cpPath, cpRaw + entry);

  const idxPath = path.join(wsRoot, '.brain', 'plans', 'INDEX.md');
  if (fs.existsSync(idxPath)) {
    let nextIdx = fs.readFileSync(idxPath, 'utf8').split(/\r?\n/).map((ln) => (/\|[^|\r\n]*-lab\b/i.test(ln) ? ln : ln.replace(/\|\s*`?(?:PENDING|Pending\s+Checkpoint[^|\r\n]*)`?\s*\|/gi, `| \`${refTag}\` |`))).join('\n');
    for (const wl of String(args.closeWaitlist || '').split(',').map((s) => s.trim()).filter(Boolean)) {
      nextIdx = nextIdx.replace(new RegExp(`(\\|\\s*\`?${wl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\`?[^\\r\\n]*\\|)\\s*\`?(?:OPEN|QUEUED|TRIGGER_READY|IN_PLAN)\`?\\s*\\|$`, 'gim'), '$1 `DONE` |');
    }
    writeAtomic(idxPath, nextIdx);
  }
  const acPath = path.join(wsRoot, '.brain', 'active-context.md'), oldAc = fs.existsSync(acPath) ? fs.readFileSync(acPath, 'utf8') : '';
  const nextFeat = String(args.feature || args.title || '').trim() || oldAc.match(/^current_feature\s*:\s*"?([^"\r\n]+)"?/m)?.[1]?.trim() || title;
  const qLinks = oldAc.match(/\r?\n##\s+(?:Quick\s+Links|Liên\s+Kết\s+Nhanh)[\s\S]*$/i)?.[0] || '';
  writeAtomic(acPath, `---\nproject: "${path.basename(wsRoot)}"\ntopology: "${prof.topology || 'B'}"\nframework_version: "${prof.frameworkVersion || ver}"\ncurrent_feature: "${nextFeat.replace(/"/g, "'")}"\ncurrent_mode: "/checkpoint"\nmode_status: "completed"\nlast_updated: "${formatGmt7()}"\n---\n\n# Dashboard: ${path.basename(wsRoot)}\n\n- **Mốc gần nhất:** \`${refTag}\` — ${title}\n- **Tóm tắt:** ${biz}\n${qLinks ? '\n' + qLinks.trim() + '\n' : ''}`);

  const locksPath = path.join(wsRoot, '.brain', 'telemetry', 'locks.json'), scopeItems = typeof args.scope === 'string' ? args.scope.split(',').map((s) => normSlash(s).trim().replace(/^\/+|\/+$/g, '').toLowerCase()).filter(Boolean) : [];
  if (fs.existsSync(locksPath)) withFileLock(locksPath + '.lock', () => { const lo = readJsonSafe(locksPath); if (lo) { if (scopeItems.length > 0) { for (const [k, lk] of Object.entries(lo.activeBuildLocks || {})) if ((lk?.targetFiles || []).some((tf) => { const n = normSlash(tf).replace(/^\/+/, '').toLowerCase(); return scopeItems.some((si) => n === si || n.startsWith(si + '/') || si.startsWith(n + '/')); })) delete lo.activeBuildLocks[k]; } else { lo.activeBuildLocks = {}; lo.approvedPlans = {}; } lo.updatedAtMs = Date.now(); writeAtomic(locksPath, JSON.stringify(lo, null, 2)); } });
  let metricsResult = null;
  if (rmMod && !args.skipMetrics) { try { metricsResult = await rmMod.captureReleaseSnapshot(wsRoot, { prof, isSelfFw, preMutateTreeSig, preGate: gate, version: args.version ? `v${ver}` : refTag, tag: refTag, title, fullBench: Boolean(args.fullBench), scoped: Boolean(args.scope) }); } catch {} }
  try { _updateTelemetrySync?.(wsRoot, {}, { fwRoot: isSelfFw ? wsRoot : fwRoot, force: true }); } catch {}

  const stageRel = computeCheckpointStagePaths(wsRoot, gitCwd, prof, args);
  if (stageRel.length === 0) return { ok: false, error: 'NO_VALID_STAGE_PATHS', gitCwd: normSlash(gitCwd) };
  const gaMod = () => import('./git-advisor.mjs');
  const addRes = gitRun(gitCwd, ['add', '-A', '--', ...stageRel]);
  if (addRes.code !== 0) return (await gaMod()).attachGitErr({ ok: false, error: 'GIT_ADD_FAILED', stderr: addRes.stderr }, 'NOT_A_GIT_REPO');
  const cRes = gitRun(gitCwd, ['commit', '-m', `chore(checkpoint): ${refTag} - ${title}`]);
  if (cRes.code !== 0 && !/nothing to commit/i.test(cRes.stdout + cRes.stderr)) return (await gaMod()).attachGitErr({ ok: false, error: 'GIT_COMMIT_FAILED', stderr: cRes.stderr }, 'GIT_IDENTITY_MISSING');
  const hashRes = gitRun(gitCwd, ['rev-parse', '--short', 'HEAD']), tagRes = gitRun(gitCwd, ['tag', '-f', refTag]);
  if (tagRes.code !== 0) return (await gaMod()).attachGitErr({ ok: false, error: 'GIT_TAG_FAILED', tag: refTag, commitHash: hashRes.stdout, stderr: tagRes.stderr }, 'NO_COMMITS_YET');
  if (fastAuditRes && writeAuditFn && (fs.existsSync(path.join(wsRoot, '.brain', 'telemetry', 'audit-state.json')) || !args.skipMetrics)) { try { writeAuditFn(wsRoot, fastAuditRes, { markDeep: Boolean(args.fullBench && metricsResult?.ok), clearImpactCheckpoint: !args.scope, checkpointConvId: String(process.env.ANTIGRAVITY_CONVERSATION_ID || '').trim().slice(0, 6).toLowerCase() }); _updateTelemetrySync?.(wsRoot, {}, { fwRoot: isSelfFw ? wsRoot : fwRoot, force: true }); } catch {} }

  if (isSelfFw && !args.noFleet) {
    const mf = readJsonSafe(path.join(wsRoot, '.brain', 'telemetry', 'shards', 'manifest.json')) || { projects: [] }, nowMs = Date.now();
    for (const p of (Array.isArray(mf.projects) ? mf.projects : [])) {
      const pRoot = p?.workspaceRoot;
      if (!pRoot || isLabProject(p) || path.resolve(pRoot).toLowerCase() === path.resolve(wsRoot).toLowerCase() || !fs.existsSync(path.join(pRoot, '.brain', 'project-profile.json'))) continue;
      const pLocks = readJsonSafe(path.join(pRoot, '.brain', 'telemetry', 'locks.json')) || {};
      if (!Object.values(pLocks.activeBuildLocks || {}).some((l) => Number(l?.expiresAtEpochMs || 0) > nowMs)) { try { _prov?.syncWorkspaceIncremental?.(wsRoot, pRoot); } catch {} }
    }
  }
  if (args.push) { if (isLabPath(wsRoot)) return { ok: false, error: 'LAB_PUSH_FORBIDDEN' }; const ga = await gaMod(), pRes = gitRun(gitCwd, ga.withGitSslArgs(['push', 'origin', 'HEAD', '--tags'])); if (pRes.code !== 0) return ga.attachGitErr({ ok: false, error: 'GIT_PUSH_FAILED', commitHash: hashRes.stdout, tag: refTag, stderr: pRes.stderr }, 'NO_REMOTE_ORIGIN'); }
  const baseOut = { ok: true, commitHash: hashRes.stdout, tag: refTag, version: args.version ? ver : (prof.frameworkVersion || ver), pushed: Boolean(args.push), ...(metricsResult ? { metrics: metricsResult } : {}), ...(auditAdvisory ? { auditAdvisory } : {}), elapsedMs: Date.now() - t0 };
  try { return (await gaMod()).attachCheckpointPostGit(wsRoot, baseOut, args); } catch { return baseOut; }
}
function resolveUpstreamRef(fwRoot) {
  const up = gitRun(fwRoot, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
  return (up.code === 0 && up.stdout) ? up.stdout : (['origin/master', 'origin/main'].find((c) => gitRun(fwRoot, ['rev-parse', '--verify', '--quiet', c]).code === 0) || '');
}

async function runRemoteCheck(fwRoot, args) {
  const statePath = path.join(fwRoot, '.brain', 'telemetry', 'remote-sync-state.json'), now = Date.now();
  const saveRs = (fn) => withFileLock(statePath + '.lock', () => { const p = readJsonSafe(statePath) || {}, nx = fn(p); writeAtomic(statePath, JSON.stringify(nx, null, 2)); return nx; });
  if (args.snooze) { const hrs = typeof args.snooze === 'string' && Number(args.snooze) > 0 ? Number(args.snooze) : 2; saveRs((p) => ({ ...p, snoozedUntilMs: now + hrs * 3600000 })); return { ok: true, status: 'SNOOZED', hours: hrs }; }
  if (args.dismiss) { saveRs((p) => ({ ...p, dismissedRemoteSha: p.remoteSha || '' })); return { ok: true, status: 'DISMISSED' }; }
  const ga = await import('./git-advisor.mjs'), fRes = gitRun(fwRoot, ga.withGitSslArgs(['fetch', '--quiet', 'origin']));
  if (fRes.code !== 0) return { ok: false, status: 'REMOTE_CHECK_FAILED', error: 'GIT_FETCH_FAILED', stderr: fRes.stderr, lastCheckedMs: now };
  const upRef = resolveUpstreamRef(fwRoot);
  if (args.apply) {
    if (!_prov) return { ok: false, status: 'PROVISION_MODULE_NOT_INSTALLED', error: 'PROVISION_MODULE_NOT_INSTALLED' };
    if (!upRef) return { ok: false, status: 'NO_UPSTREAM_BRANCH' };
    let st = gitRun(fwRoot, ['status', '--porcelain', '--untracked-files=no']);
    if (/^[MT]\s+\.brain\/project-profile\.json$/m.test(st.stdout) && st.stdout.split(/\r?\n/).filter(Boolean).length === 1) {
      const chg = gitRun(fwRoot, ['diff', '-U0', '--', '.brain/project-profile.json']).stdout.split(/\r?\n/).filter((l) => /^[+-](?![+-]{2})/.test(l));
      if (chg.length > 0 && chg.every((l) => /"updatedAt"\s*:/.test(l))) { gitRun(fwRoot, ['checkout', '--', '.brain/project-profile.json']); st = gitRun(fwRoot, ['status', '--porcelain', '--untracked-files=no']); }
    }
    if (st.stdout) return { ok: false, status: 'DIRTY_FRAMEWORK_TREE', files: st.stdout.split(/\r?\n/) };
    const mRes = gitRun(fwRoot, ['merge', '--ff-only', upRef]);
    if (mRes.code !== 0) return { ok: false, status: 'FF_MERGE_FAILED', stderr: mRes.stderr };
    const synced = _prov.syncWorkspaceIncremental(fwRoot, fwRoot, { preserveProfile: true }), hostFile = getGlobalHostFile(), hostObj = readJsonSafe(hostFile);
    let globalSynced = false;
    const isLab = isLabPath(fwRoot), sameHost = Boolean(hostObj?.frameworkRoot && path.resolve(String(hostObj.frameworkRoot)).toLowerCase() === path.resolve(fwRoot).toLowerCase());
    if (!isLab && (!hostObj?.frameworkRoot || (sameHost && fs.existsSync(getGlobalSkillDir())))) { _prov.syncGlobalInstall(fwRoot, synced.frameworkVersion || hostObj?.frameworkVersion || ''); globalSynced = true; }
    else if (!isLab && sameHost) writeAtomic(hostFile, JSON.stringify({ ...hostObj, frameworkVersion: synced.frameworkVersion || hostObj.frameworkVersion, updatedAt: formatGmt7() }, null, 2));
    const headSha = gitRun(fwRoot, ['rev-parse', '--verify', 'HEAD']).stdout;
    saveRs(() => ({ schemaVersion: 1, lastCheckedMs: now, upstream: upRef, localSha: headSha, remoteSha: headSha, behindCount: 0, status: 'UP_TO_DATE' }));
    return { ok: true, status: 'APPLIED', upstream: upRef, localSha: headSha, remoteSha: headSha, behindCount: 0, globalSynced, output: mRes.stdout };
  }
  const localRes = gitRun(fwRoot, ['rev-parse', '--verify', 'HEAD']), remoteRes = upRef ? gitRun(fwRoot, ['rev-parse', '--verify', upRef]) : { code: 1, stdout: '' };
  if (localRes.code !== 0 || remoteRes.code !== 0) return { ok: false, status: 'REMOTE_CHECK_FAILED', upstream: upRef, lastCheckedMs: now };
  const cntRes = gitRun(fwRoot, ['rev-list', '--count', `HEAD..${upRef}`]), behindCount = cntRes.code === 0 ? Number(cntRes.stdout || 0) : 0;
  return saveRs((p) => ({
    schemaVersion: 1, lastCheckedMs: now, upstream: upRef, localSha: localRes.stdout, remoteSha: remoteRes.stdout, behindCount, status: behindCount > 0 ? 'UPDATE_AVAILABLE' : 'UP_TO_DATE',
    ...(p.snoozedUntilMs ? { snoozedUntilMs: p.snoozedUntilMs } : {}), ...(p.dismissedRemoteSha ? { dismissedRemoteSha: p.dismissedRemoteSha } : {}),
    ...(p.lastGlobalPromptConvId ? { lastGlobalPromptConvId: p.lastGlobalPromptConvId } : {}), ...(p.lastNotifiedConvId && p.remoteSha === remoteRes.stdout ? { lastNotifiedConvId: p.lastNotifiedConvId } : {})
  }));
}

function summarizeFeatureMap(wsRoot) {
  const fp = path.join(wsRoot, '.brain', 'docs', 'feature-map.md');
  if (!fs.existsSync(fp)) return null;
  let total = 0, active = 0, planned = 0;
  for (const ln of fs.readFileSync(fp, 'utf8').split(/\r?\n/)) {
    const t = ln.trim();
    if (!t.startsWith('|') || /^\|[\s:\-|]+\|$/.test(t)) continue;
    const cols = splitMdRow(t).map((c) => c.replace(/^`|`$/g, ''));
    if (cols.length >= 6 && !/^ID$/i.test(cols[0])) { total++; if (/^(?:ACTIVE|LIVE|DONE)$/i.test(cols[5])) active++; else planned++; }
  }
  return { total, active, planned };
}

export function moveEvolutionRows(rawTxt, idsRaw, newStat) {
  if (!idsRaw) return { txt: rawTxt, count: 0 };
  const eol = rawTxt.includes('\r\n') ? '\r\n' : '\n', lines = rawTxt.split(/\r?\n/), ids = String(idsRaw).split(',').map((s) => s.trim()).filter(Boolean);
  let count = 0; const moved = [], sec1 = lines.findIndex((l) => /^##\s*1\./.test(l)), sec2 = lines.findIndex((l) => /^##\s*2\./.test(l)), kept = [];
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i], inSec1 = sec1 >= 0 && sec2 > sec1 && i > sec1 && i < sec2;
    const matched = ids.find((id) => new RegExp(`^\\|\\s*\`?${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\`?\\s*\\|`, 'i').test(ln));
    if (matched) {
      const upd = ln.replace(/\|\s*`?(?:OPEN|IN_PLAN)`?\s*\|\s*$/i, `| \`${newStat}\` |`);
      const fin = upd !== ln ? upd : ln.replace(/\|[^|]*\|\s*$/, `| \`${newStat}\` |`);
      if (inSec1) { moved.push(fin); count++; continue; }
      if (fin !== ln) count++;
      kept.push(fin); continue;
    }
    kept.push(ln);
  }
  if (moved.length > 0) {
    const s2 = kept.findIndex((l) => /^##\s*2\./.test(l)), sepIdx = kept.findIndex((l, idx) => idx > s2 && /^\|[\s:\-|]+\|$/.test(l));
    kept.splice(sepIdx >= 0 ? sepIdx + 1 : s2 + 1, 0, ...moved);
  }
  return { txt: kept.join(eol), count };
}

const ghRun = (cwd, args) => { const r = spawnSync('gh', args, { cwd, encoding: 'utf8', windowsHide: true, timeout: 8000 }); return { code: r.status ?? 1, stdout: (r.stdout || '').trim(), stderr: (r.stderr || '').trim() }; };
const resolveGhRepo = (fwRoot) => (fwRoot ? gitRun(fwRoot, ['remote', 'get-url', 'origin']).stdout : '').match(/github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/i)?.[1] || '';
function fetchOpenGhFeedback(fwRoot, outErr = null) {
  const repo = resolveGhRepo(fwRoot); if (!repo) return [];
  const r = ghRun(fwRoot, ['issue', 'list', '--repo', repo, '--label', 'fleet-feedback', '--state', 'open', '--limit', '30', '--json', 'number,title,body,updatedAt,url']);
  if (r.code !== 0 || !r.stdout) { if (outErr) outErr.stderr = r.stderr; return []; }
  try { return JSON.parse(r.stdout).map((it) => ({ number: it.number, id: it.title.match(/\[([A-Z0-9_.-]+)\]/)?.[1] || `GH_ISSUE_${it.number}`, tier: it.title.match(/\[(FIX|UPGRADE|REVOLUTION)\]/i)?.[1]?.toUpperCase() || 'FIX', title: it.title.replace(/^\[[^\]]+\]\s*(?:\[[^\]]+\]\s*)?/, '').trim(), detail: String(it.body || '').slice(0, 220), url: it.url, updatedAt: it.updatedAt })); } catch { return []; }
}
const fetchGhIssuesSafe = async (fwRoot) => { const e = {}, items = fetchOpenGhFeedback(fwRoot, e); return (!items.length && /x509|tls|certificate/i.test(e.stderr || '')) ? (await import('./git-advisor.mjs')).fetchPublicGhIssues(resolveGhRepo(fwRoot)) : items; };
function pushGhFeedback(fwRoot, entry, projName) {
  const repo = resolveGhRepo(fwRoot);
  if (!repo) return { ok: false, error: 'NO_GH_REPO' };
  ghRun(fwRoot, ['label', 'create', 'fleet-feedback', '--repo', repo, '--color', 'd93f0b', '--force']);
  if (fetchOpenGhFeedback(fwRoot).some((x) => x.id === entry.id)) return { ok: true, dedupedRemote: true };
  const body = redactSecrets(`**Dự án:** ${projName}\n**Store:** \`${entry.targetStore}\` | **Origin:** \`${entry.origin}\` | **Version:** \`${entry.frameworkVersion}\` | **OS:** \`${entry.os}\`\n**Chi tiết:** ${entry.detail}\n**Bằng chứng:** ${entry.evidence}`);
  const cr = ghRun(fwRoot, ['issue', 'create', '--repo', repo, '--title', `[${entry.id}] [${entry.tier}] ${entry.title}`, '--label', 'fleet-feedback', '--body', body]);
  return { ok: cr.code === 0, ...(cr.code === 0 ? { url: cr.stdout } : { error: cr.stderr || 'GH_CREATE_FAILED' }) };
}
export function runFeedbackCommand(wsRoot, fwRoot = '', args = {}) {
  if (args.setTransport) {
    const t = String(args.setTransport).toLowerCase() === 'github-issues' ? 'github-issues' : 'local', hf = getGlobalHostFile();
    const cur = readJsonSafe(hf) || { schemaVersion: 1, frameworkRoot: normSlash(fwRoot || wsRoot) };
    writeAtomic(hf, JSON.stringify({ ...cur, feedbackTransport: t, updatedAt: formatGmt7() }, null, 2));
    return { ok: true, feedbackTransport: t, hostFile: normSlash(hf) };
  }
  if (args.list) return { ok: true, items: readLocalFeedback(wsRoot) };
  const origin = String(args.origin || 'ai').toLowerCase(), title = String(args.title || '').trim(), evidence = String(args.evidence || (origin === 'user' ? args.detail || '' : '')).trim();
  if (!title || !evidence) return { ok: false, error: 'MISSING_TITLE_OR_EVIDENCE' };
  const prof = readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {};
  const rec = recordLocalFeedback(wsRoot, { id: args.id, tier: args.tier || 'FIX', targetStore: args.store || args.targetStore || 'core', stageId: args.stage || 8, origin, title, detail: args.detail || evidence, evidence }, { updatedAt: formatGmt7(), frameworkVersion: String(prof.frameworkVersion || '') });
  tryUpdateTelemetry(wsRoot, {}, { fwRoot, force: true });
  const transport = args.noRemote ? 'local' : (args.remote ? 'github-issues' : (typeof args.transport === 'string' ? args.transport : (readJsonSafe(getGlobalHostFile())?.feedbackTransport || 'local')));
  let remote = null;
  if (transport === 'github-issues' && !args.dryRun && fwRoot) {
    remote = pushGhFeedback(fwRoot, rec.entry, path.basename(wsRoot));
    if (remote.ok && !remote.dedupedRemote) recordLocalFeedback(wsRoot, { ...rec.entry, syncedRemote: true }, { updatedAt: formatGmt7() });
  }
  return { ...rec, transport, ...(remote ? { remote } : {}) };
}

export async function runEvolveCommand(wsRoot, args = {}) {
  if (args.facts) { const facts = (await import('./gate-checks.mjs')).extractRunEvalFacts(wsRoot), rm = await import('./release-metrics.mjs'); return { ...facts, failureSlices: rm.extractFailureSlices(wsRoot, facts._transcriptPath ? { transcriptPath: facts._transcriptPath } : {}), impactBaseline: rm.collectEvolveImpactBaseline(wsRoot), remoteGithubIssues: (!args.noRemote && args.remote !== false && !isLabPath(wsRoot)) ? await fetchGhIssuesSafe(wsRoot) : [] }; }
  if (args.impact) return (await import('./release-metrics.mjs')).computeEvolveImpact(wsRoot, args.files || args._.slice(1));
  if (args.ackPlatformAudit) return (await import('./gate-checks.mjs')).ackPlatformAudit(wsRoot, { modelName: typeof args.model === 'string' ? args.model : '', builtinDir: typeof args.builtinDir === 'string' ? args.builtinDir : undefined });
  if (args.harvest) return harvestFleetToInbox(wsRoot, collectFleetSignals(wsRoot), args.noRemote ? [] : await fetchGhIssuesSafe(wsRoot), formatGmt7());
  const evoPath = path.join(wsRoot, '.brain', 'evolution-inbox.md'), txt = fs.existsSync(evoPath) ? fs.readFileSync(evoPath, 'utf8') : '';
  const profVer = readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json'))?.frameworkVersion;
  const evoVer = String(args.version || profVer || '3.9.1').replace(/^v/i, '').trim() || '3.9.1';
  const doneIds = typeof args.done === 'string' ? args.done : (typeof args.accept === 'string' ? args.accept : ''), disIds = typeof args.dismiss === 'string' ? args.dismiss : (typeof args.reject === 'string' ? args.reject : ''), retireIds = typeof args.retire === 'string' ? args.retire : '';
  const r1 = moveEvolutionRows(txt, doneIds, `DONE (v${evoVer})`), r2 = moveEvolutionRows(r1.txt, disIds, 'DISMISSED'), r3 = moveEvolutionRows(r2.txt, retireIds, `RETIRED (v${evoVer})`);
  const updated = r1.count + r2.count + r3.count;
  if (updated > 0) {
    writeAtomic(evoPath, r3.txt);
    const repo = args.noRemote ? '' : resolveGhRepo(wsRoot), ids = new Set([doneIds, disIds, retireIds].filter(Boolean).join(',').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean));
    if (repo && ids.size > 0) for (const it of await fetchGhIssuesSafe(wsRoot)) if (ids.has(String(it.id).toUpperCase())) ghRun(wsRoot, ['issue', 'close', String(it.number), '--repo', repo, '--comment', `Resolved in AI-Native-Framework v${evoVer}`]);
    if (ids.size > 0) { const ts = formatGmt7(), mf = readJsonSafe(path.join(wsRoot, '.brain', 'telemetry', 'shards', 'manifest.json')); try { pruneResolvedLocalFeedback(wsRoot, ids, ts); } catch {} for (const p of (Array.isArray(mf?.projects) ? mf.projects : [])) if (p?.workspaceRoot && !isLabProject(p) && path.resolve(p.workspaceRoot).toLowerCase() !== path.resolve(wsRoot).toLowerCase()) { try { pruneResolvedLocalFeedback(p.workspaceRoot, ids, ts); } catch {} } }
  }
  const sec2Idx = r3.txt.search(/^##\s*2\./m), sec1Txt = sec2Idx >= 0 ? r3.txt.slice(0, sec2Idx) : r3.txt;
  return { ok: true, openCount: (sec1Txt.match(/\|\s*`?(?:OPEN|IN_PLAN)`?\s*\|\s*$/gim) || []).length, updated };
}

function collectContextMeta(wsRoot) {
  const listDir = (dir, pred) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && pred(e.name)).map((e) => e.name).sort(); } catch { return []; } };
  const docs = listDir(path.join(wsRoot, '.brain', 'docs'), (n) => /\.md$/i.test(n)).map((n) => `.brain/docs/${n}`);
  const customRules = listDir(path.join(wsRoot, '.agents', 'rules'), (n) => /\.md$/i.test(n) && !MANAGED_RULE_NAMES.has(n));
  const envExampleKeys = [], envPath = path.join(wsRoot, '.env.example');
  if (fs.existsSync(envPath)) for (const ln of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) { const m = ln.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/); if (m && !envExampleKeys.includes(m[1])) envExampleKeys.push(m[1]); }
  return { docs, customRules, envExampleKeys, packageScripts: Object.keys(readJsonSafe(path.join(wsRoot, 'package.json'))?.scripts || {}) };
}

export function detectGitDocDrift(wsRoot, prof = {}) {
  const { gitCwd, relPrefix } = resolveGitContext(wsRoot, prof);
  if (!fs.existsSync(path.join(gitCwd, '.git')) || relPrefix !== '') return [];
  const cpPath = path.join(wsRoot, '.brain', 'checkpoints.md');
  const tag = (fs.existsSync(cpPath) ? fs.readFileSync(cpPath, 'utf8').slice(0, 4096) : '').match(/\b(v\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?|cp-\d{8}-\d{4})\b/i)?.[1] || '';
  const hasTag = tag && gitRun(wsRoot, ['rev-parse', '--verify', '--quiet', `${tag}^{commit}`]).code === 0;
  const baseRef = hasTag ? tag : (gitRun(wsRoot, ['rev-parse', '--verify', '--quiet', 'HEAD']).code === 0 ? 'HEAD' : '');
  if (!baseRef) return [];
  const changed = new Set(), statusDirty = new Set();
  for (const ln of gitRun(wsRoot, ['diff', '--name-only', baseRef]).stdout.split(/\r?\n/)) { const p = normSlash(ln).trim(); if (p) changed.add(p); }
  for (const ln of gitRun(wsRoot, ['status', '--porcelain', '-uall'], true).stdout.split(/\r?\n/)) {
    if (ln.length < 4) continue;
    let p = ln.slice(3).trim();
    if (p.includes(' -> ')) p = p.split(' -> ').pop().trim();
    if (p.startsWith('"') && p.endsWith('"')) { try { p = JSON.parse(p); } catch {} }
    p = normSlash(p); if (p) { changed.add(p); statusDirty.add(p); }
  }
  const p1List = (Array.isArray(prof.partition1Paths) ? prof.partition1Paths : []).map((x) => normSlash(x).replace(/^\/+|\/+$/g, '').toLowerCase()).filter(Boolean);
  let p1Count = 0, docsCount = 0; const dirtyP1 = [];
  for (const rel of changed) { const low = rel.toLowerCase(); if (low.startsWith('.brain/docs/')) docsCount++; else if (p1List.some((p1) => low === p1 || low.startsWith(p1 + '/'))) { p1Count++; if (statusDirty.has(rel)) dirtyP1.push(rel); } }
  return Object.defineProperty((p1Count >= 5 && docsCount === 0) ? [`DRIFT_DOCS_STALE:${p1Count}p1`] : [], '_dirtyP1', { value: dirtyP1, enumerable: false });
}

export function runRollback(wsRoot, args) {
  const ref = String(args.to || '').trim(), prof = readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {};
  const p1 = Array.isArray(prof.partition1Paths) ? prof.partition1Paths : [], { gitCwd } = resolveGitContext(wsRoot, prof), relP1 = toGitRelPaths(wsRoot, gitCwd, p1, false);
  const sameRoot = path.resolve(gitCwd).toLowerCase() === path.resolve(wsRoot).toLowerCase();
  if (!ref || /^-/.test(ref) || relP1.length === 0 || (sameRoot && relP1.includes('.')) || gitRun(gitCwd, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).code !== 0) {
    return { ok: false, error: 'INVALID_REF_OR_EMPTY_P1', ref, p1 };
  }
  const stAdd = gitRun(gitCwd, ['-c', 'core.quotepath=false', 'diff', '--cached', '--no-renames', '--name-only', '--diff-filter=A', '--', ...relP1]);
  gitRun(gitCwd, ['reset', 'HEAD', '--', ...relP1]);
  const addedRes = gitRun(gitCwd, ['-c', 'core.quotepath=false', 'diff', '--no-renames', '--name-only', '--diff-filter=A', ref, 'HEAD', '--', ...relP1]);
  const addedFiles = [...new Set([...(addedRes.code === 0 ? addedRes.stdout.split(/\r?\n/) : []), ...(stAdd.code === 0 ? stAdd.stdout.split(/\r?\n/) : [])].filter(Boolean))];
  const refPaths = relP1.filter((rp) => gitRun(gitCwd, ['ls-tree', '--name-only', ref, '--', rp]).stdout);
  const r = refPaths.length > 0 ? gitRun(gitCwd, ['checkout', ref, '--', ...refPaths]) : { code: 0, stderr: '' };
  if (r.code !== 0) return { ok: false, ref, restoredPaths: relP1, removedAddedFiles: [], stderr: r.stderr };
  const rmRes = addedFiles.length > 0 ? gitRun(gitCwd, ['rm', '-rf', '--ignore-unmatch', '--', ...addedFiles]) : { code: 0, stderr: '' };
  for (const af of addedFiles) { const full = path.join(gitCwd, af); if (fs.existsSync(full)) fs.rmSync(full, { recursive: true, force: true }); }
  const cleanRes = gitRun(gitCwd, ['clean', '-fd', '--', ...relP1]);
  if (rmRes.code !== 0 || cleanRes.code !== 0) return { ok: false, ref, restoredPaths: relP1, removedAddedFiles: addedFiles, stderr: [rmRes.stderr, cleanRes.stderr].filter(Boolean).join('\n') };
  try { markLatestMetricRolledBack(wsRoot, ref); } catch {}
  return { ok: true, ref, restoredPaths: relP1, removedAddedFiles: addedFiles, stderr: r.stderr };
}

function runServe(wsRoot, fwRoot, args) {
  const hostRoot = fwRoot || wsRoot, telemDir = path.resolve(hostRoot, '.brain', 'telemetry'), port = Number(args.port) || 4800;
  const bindHost = typeof args.host === 'string' ? args.host : (args.lan ? '0.0.0.0' : '127.0.0.1');
  const lanIps = detectLanIps(), urls = lanIps.map((ip) => `http://${ip}:${port}/cockpit.html`), localUrl = `http://localhost:${port}/cockpit.html`;
  if (args.check || args.info) return { ok: true, mode: 'INFO', port, bindHost, telemDir: normSlash(telemDir), lanIps, urls, localUrl };
  let realTelem = '';
  try { if (fs.existsSync(telemDir) && fs.statSync(telemDir).isDirectory()) realTelem = fs.realpathSync(telemDir); } catch {}
  if (!realTelem) return { ok: false, error: 'TELEMETRY_DIR_NOT_FOUND', telemDir: normSlash(telemDir) };
  const mimeMap = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8' };
  const allowServe = (r) => r === 'cockpit.html' || r === 'live-state.json' || r === 'shards/manifest.js' || r === 'shards/manifest.json' || /^shards\/[a-z0-9._-]+\.js$/i.test(r);
  const srv = http.createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', bindHost === '127.0.0.1' ? 'same-origin' : 'same-site');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    if (String(req.headers['sec-fetch-site'] || '').toLowerCase() === 'cross-site') { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('403 Forbidden'); return; }
    const org = String(req.headers.origin || '');
    if (/^https?:\/\/(?:localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)(?::\d+)?$/i.test(org)) { res.setHeader('Access-Control-Allow-Origin', org); res.setHeader('Vary', 'Origin'); }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
    let rawUrl = '/'; try { rawUrl = decodeURIComponent(String(req.url || '/').split('?')[0]); } catch { res.writeHead(400); res.end('400 Bad Request'); return; }
    if (rawUrl === '/api/lan-info') { res.writeHead(200, { 'Content-Type': mimeMap['.json'] }); res.end(JSON.stringify({ ok: true, port, lanIps: detectLanIps(), urls: detectLanIps().map((ip) => `http://${ip}:${port}/cockpit.html`), localUrl })); return; }
    const rel = normSlash(rawUrl === '/' ? 'cockpit.html' : rawUrl.replace(/^\/+/, '')), abs = path.resolve(telemDir, rel), ext = path.extname(abs).toLowerCase();
    let realAbs = ''; try { if (allowServe(rel) && fs.existsSync(abs) && fs.statSync(abs).isFile()) realAbs = fs.realpathSync(abs); } catch {}
    if (!realAbs || !realAbs.toLowerCase().startsWith(realTelem.toLowerCase() + path.sep) || !mimeMap[ext]) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('404 Not Found'); return; }
    try { const body = req.method === 'HEAD' ? undefined : fs.readFileSync(realAbs); res.writeHead(200, { 'Content-Type': mimeMap[ext] }); res.end(body); }
    catch (err) { res.writeHead(err?.code === 'ENOENT' ? 404 : 503, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(err?.code === 'ENOENT' ? '404 Not Found' : '503 Unavailable'); }
  });
  srv.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') { process.stdout.write(JSON.stringify({ ok: true, mode: 'ALREADY_RUNNING', port, bindHost, telemDir: normSlash(telemDir), lanIps, urls, localUrl }, null, 2) + '\n'); process.exit(0); }
    process.stdout.write(JSON.stringify({ ok: false, error: String(err?.message || err) }, null, 2) + '\n'); process.exit(1);
  });
  srv.listen(port, bindHost, () => { process.stdout.write(JSON.stringify({ ok: true, mode: 'SERVING', port, bindHost, telemDir: normSlash(telemDir), lanIps, urls, localUrl }, null, 2) + '\n'); });
  return null;
}

if (_isDirectCli && !globalThis.__AINF_CLI_ACTIVE && (globalThis.__AINF_CLI_ACTIVE = true)) {
  const args = _cliArgs, cmd = _cliCmd;
  const wsRoot = findWorkspaceRoot(args.target || process.cwd()) || path.resolve(args.target || process.cwd());
  const wsProfFw = readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json'))?.frameworkRoot || '';
  const fwRoot = resolveHostFwRoot([args.fw, isValidFwDir(wsRoot) ? wsRoot : '', readHostLinkFw(wsRoot), wsProfFw]);
  let result = { ok: true };
  if (cmd === 'context') {
    const prof = readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {}, locks = readJsonSafe(path.join(wsRoot, '.brain', 'telemetry', 'locks.json')) || {}, cpPath = path.join(wsRoot, '.brain', 'checkpoints.md');
    const lastTag = (fs.existsSync(cpPath) ? fs.readFileSync(cpPath, 'utf8').slice(0, 4096) : '').match(/\b(v\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?|cp-\d{8}-\d{4})\b/i)?.[1] || `v${prof.frameworkVersion || '3.9.1'}`;
    const { auditProjectDocs } = await import('./gate-checks.mjs');
    result = { ok: true, workspaceRoot: normSlash(wsRoot), profile: prof, lastTag, activeLocks: locks.activeBuildLocks || {}, featureMap: summarizeFeatureMap(wsRoot), ...collectContextMeta(wsRoot), docAudit: auditProjectDocs(wsRoot, prof) };
  } else if (cmd === 'gate') {
    const gProf = readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {};
    result = await runGate(wsRoot, Boolean(args.full), typeof args.plan === 'string' ? args.plan : '', { readonly: Boolean(args.readonly) });
    const dWarns = detectGitDocDrift(wsRoot, gProf); if (dWarns.length) result.warnings = [...(result.warnings || []), ...dWarns];
    if (!args.readonly && result._p1BufferMap?.size && dWarns._dirtyP1?.length > 0 && dWarns._dirtyP1.length <= 20) { try { const { computeImpact, formatGateImpactWarnings, resolveConvMeta } = await import('./impact-engine.mjs'); const conv = await resolveConvMeta(); result.impact = computeImpact(wsRoot, { mode: 'post', prof: gProf, files: dWarns._dirtyP1, p1BufferMap: result._p1BufferMap, recordStats: true, ...conv }); const iw = formatGateImpactWarnings(result.impact); if (iw.length) result.warnings = [...(result.warnings || []), ...iw]; } catch {} }
    if (!args.readonly && !isLabPath(wsRoot) && gProf.frameworkRoot !== '.' && !fs.existsSync(path.join(wsRoot, 'resources/hooks-store/scripts/ai-native-cli.mjs'))) { try { const rr = _syncReadiness?.(wsRoot, gProf, { docAudit: _auditProjectDocs?.(wsRoot, gProf) }); if (rr?.status === 'NEEDS_UPGRADE') result.readiness = rr; } catch {} }
    if (args.full) { try { const { runFastStaticAudit } = await import('./audit-checks.mjs'); const fa = runFastStaticAudit(wsRoot, gProf, isSelfFwRoot(wsRoot, gProf), { p1BufferMap: result._p1BufferMap, skipMermaidParity: true }); result.fastAudit = fa; if (fa.buckets.hardErrors.length > 0) { result.ok = false; result.status = 'FAIL'; } } catch {} }
    if (args.verify) { const vt0 = Date.now(), isSelfV = isSelfFwRoot(wsRoot, gProf);
      try { const v = (await import('./audit-checks.mjs')).runVerificationExec(wsRoot, gProf, isSelfV, { excludeKeys: ['audit'] }); result.verify = v; if (v.status === 'FAIL') { result.ok = false; result.status = 'FAIL'; } else if (v.status === 'NOT_APPLICABLE') result.warnings = [...(result.warnings || []), 'VERIFY_NOT_APPLICABLE']; else if (v.status === 'NOT_AVAILABLE') result.warnings = [...(result.warnings || []), ...v.checks.filter((c) => c.status === 'NOT_AVAILABLE').map((c) => `VERIFY_CMD_NOT_AVAILABLE:${c.name}`)]; }
      catch { result.verify = { status: 'NOT_AVAILABLE', checks: [], error: 'VERIFY_ENGINE_MISSING' }; result.warnings = [...(result.warnings || []), 'VERIFY_ENGINE_MISSING']; }
      result.elapsedMs = Number(result.elapsedMs || 0) + (Date.now() - vt0);
    }
    if (args.screenshots || args.full || dWarns._dirtyP1?.length > 0) {
      try {
        const u = (await import('./audit-intent.mjs')).verifyUiScreenshots(args.screenshots, wsRoot, dWarns._dirtyP1 || [], gProf, { requireProof: Boolean(args.full), warnPending: !args.full && !args.screenshots });
        if (u) { result.uiProof = u; if (u.warnings?.length) result.warnings = [...(result.warnings || []), ...u.warnings]; if (!u.ok) { result.ok = false; result.status = 'FAIL'; } }
      } catch {}
    }
    if (!args.readonly) { const gs = recordGateStreak(wsRoot, result.ok !== false); if (gs >= 2) result.warnings = [...(result.warnings || []), `RECOVERY_HINT:THRASHING:gateFailStreak=${gs}`]; }
  } else if (cmd === 'audit') { result = await (await import('./audit-checks.mjs')).runAuditCommand(wsRoot, fwRoot, args); }
  else if (cmd === 'bench') result = await (await import('./release-metrics.mjs')).runBenchCommand(wsRoot, fwRoot, args);
  else if (cmd === 'doctor') { result = (await import('./gate-checks.mjs')).runDoctor(wsRoot, fwRoot); try { result.gitReadiness = (await import('./git-advisor.mjs')).diagnoseGitState(wsRoot, { writeState: true, skipGh: Boolean(args.fast) }); } catch {} }
  else if (cmd === 'git-check') result = (await import('./git-advisor.mjs')).runGitCheckCommand(wsRoot, args);
  else if (cmd === 'telemetry') result = tryUpdateTelemetry(wsRoot, {}, { fwRoot, force: true });
  else if (cmd === 'provision') {
    if (!fwRoot) result = { ok: false, error: 'FRAMEWORK_ROOT_NOT_FOUND' };
    else if (!_prov) result = { ok: false, error: 'PROVISION_MODULE_NOT_INSTALLED' };
    else {
      const isSelfProv = path.resolve(fwRoot).toLowerCase() === path.resolve(wsRoot).toLowerCase(), synced = _prov.syncWorkspaceIncremental(fwRoot, wsRoot, args), extra = {};
      if (!args.dryRun && !isLabPath(fwRoot) && (args.installGlobal || (isSelfProv && fs.existsSync(getGlobalSkillDir())))) Object.assign(extra, _prov.syncGlobalInstall(fwRoot));
      if (args.fleet) { const mf = readJsonSafe(path.join(fwRoot, '.brain', 'telemetry', 'shards', 'manifest.json')) || { projects: [] }, fleetOpts = { dryRun: Boolean(args.dryRun), force: Boolean(args.force) }; extra.fleet = mf.projects.filter((p) => p?.workspaceRoot && !isLabProject(p) && path.resolve(p.workspaceRoot).toLowerCase() !== path.resolve(fwRoot).toLowerCase() && fs.existsSync(path.join(p.workspaceRoot, '.brain', 'project-profile.json'))).map((p) => _prov.syncWorkspaceIncremental(fwRoot, p.workspaceRoot, fleetOpts)); }
      result = { ok: true, ...synced, ...extra };
    }
  } else if (cmd === 'new-project') {
    if (!fwRoot) result = { ok: false, error: 'FRAMEWORK_ROOT_NOT_FOUND' };
    else if (!_prov) result = { ok: false, error: 'PROVISION_MODULE_NOT_INSTALLED' };
    else {
      const projDir = path.join(path.resolve(String(args.parent || path.dirname(fwRoot || wsRoot))), String(args.name || 'NewProject'));
      if (fs.existsSync(projDir)) result = { ok: false, error: 'TARGET_EXISTS', projDir: normSlash(projDir) };
      else { const p1Init = args.partition1 || args.productDir || 'src'; fs.mkdirSync(path.join(projDir, String(p1Init).split(',')[0].trim()), { recursive: true }); const gInit = gitRun(projDir, ['init']), gitWarn = gInit.code !== 0 ? (await import('./git-advisor.mjs')).classifyGitError(gInit.stderr || 'GIT_NOT_INSTALLED', { fallbackCode: 'GIT_NOT_INSTALLED' }) : null; result = { ok: true, ..._prov.syncWorkspaceIncremental(fwRoot, projDir, { ...args, partition1: p1Init }), ...(gitWarn ? { gitWarning: gitWarn } : {}) }; }
    }
  } else if (cmd === 'checkpoint') result = await runCheckpoint(wsRoot, fwRoot, args);
  else if (cmd === 'rollback') result = await (async (r) => r?.ok === false ? (await import('./git-advisor.mjs')).attachGitErr(r, 'NO_COMMITS_YET') : r)(runRollback(wsRoot, args));
  else if (cmd === 'remote-check') result = await (async (r) => r?.ok === false ? (await import('./git-advisor.mjs')).attachGitErr(r, 'NO_REMOTE_ORIGIN') : r)(fwRoot ? await runRemoteCheck(fwRoot, args) : { ok: false, error: 'FRAMEWORK_ROOT_NOT_FOUND' });
  else if (cmd === 'feedback') result = runFeedbackCommand(wsRoot, fwRoot, args);
  else if (cmd === 'evolve') result = await runEvolveCommand(wsRoot, args);
  else if (cmd === 'eval') { const baseDir = (args.fw && fwRoot) ? fwRoot : wsRoot, evalPath = path.join(baseDir, 'evals', 'behavioral.eval.mjs'); result = !fs.existsSync(evalPath) ? { ok: false, error: 'EVAL_SUITE_NOT_FOUND', evalPath: normSlash(evalPath) } : await (await import(pathToFileURL(evalPath).href)).runBehavioralEvals({ wsRoot: baseDir }); }
  else if (cmd === 'sandbox') { const labDir = fwRoot ? path.resolve(String(args.lab || path.join(path.dirname(fwRoot), 'AI-Native-Framework-Lab'))) : ''; result = !fwRoot ? { ok: false, error: 'FRAMEWORK_ROOT_NOT_FOUND' } : (!_prov ? { ok: false, error: 'PROVISION_MODULE_NOT_INSTALLED' } : (fs.existsSync(labDir) ? _prov.syncMainToLab(fwRoot, labDir, Boolean(args.apply)) : { ok: false, error: 'LAB_NOT_FOUND', labDir: normSlash(labDir) })); }
  else if (cmd === 'serve') { const sRes = runServe(wsRoot, fwRoot, args); if (sRes) result = sRes; }
  else if (cmd === 'impact') { result = await (await import('./impact-engine.mjs')).runImpactCommand(wsRoot, args); if (args.refreshTelemetry && !args.readonly) { try { (await import('./stop-telemetry-trigger.mjs')).updateTelemetrySync(wsRoot, {}, { fwRoot, force: true }); } catch {} } }
  else result = { ok: false, error: `UNKNOWN_CMD:${cmd}` };
  if (cmd !== 'serve' || args.check || args.info || result?.ok === false) { process.stdout.write(JSON.stringify(result, null, 2) + '\n'); process.exit(result?.ok === false ? 1 : 0); }
}
