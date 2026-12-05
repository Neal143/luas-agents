// AI-Native Lean Core - Lazy Workspace, Global & Sandbox Lab Provisioning Engine (0 npm deps, pure FS)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  normSlash, readJsonSafe, writeAtomic, withFileLock, isLabPath, sha256Hex,
  parseEvolutionIds, pruneResolvedLocalFeedback, MANAGED_RULE_NAMES, FW_SSOT, CORE_SCRIPTS
} from './core-utils.mjs';

let _hooks = { updateTelemetrySync: null, auditProjectDocs: null, syncReadiness: null };
export function setProvisionHooks(h = {}) {
  _hooks = { ..._hooks, ...(h && typeof h === 'object' ? h : {}) };
}

const getGlobalSkillDir = () => path.join(os.homedir(), '.gemini', 'config', 'skills', 'ai-framework-provisioner');
const getGlobalHostFile = () => path.join(getGlobalSkillDir(), 'framework-host.json');
const getHostLinkPath = (wsRoot) => path.join(wsRoot, '.brain', 'telemetry', 'host-link.json');
function formatGmt7(ms = Date.now()) {
  const d = new Date(ms), p2 = (n) => String(n).padStart(2, '0');
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())} (GMT+7)`;
}
const makeCoreWrapper = (s) => `export * from '../../resources/hooks-store/scripts/${s}';\nimport '../../resources/hooks-store/scripts/${s}';\n`;

function copyIfDifferent(src, dest) {
  const srcBuf = fs.readFileSync(src);
  if (fs.existsSync(dest) && Buffer.compare(srcBuf, fs.readFileSync(dest)) === 0) return false;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, srcBuf);
  return true;
}

function syncDirIncremental(srcDir, dstDir, filterFn = () => true) {
  let updated = 0;
  if (!fs.existsSync(srcDir)) return updated;
  for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (!filterFn(ent.name, ent.isDirectory())) continue;
    const s = path.join(srcDir, ent.name), d = path.join(dstDir, ent.name);
    updated += ent.isDirectory() ? syncDirIncremental(s, d, filterFn) : (copyIfDifferent(s, d) ? 1 : 0);
  }
  return updated;
}

function removeRetiredInDir(dirPath, isAgentsRoot = false, skipSet = null) {
  let removed = 0;
  if (!fs.existsSync(dirPath)) return removed;
  for (const ent of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fp = path.join(dirPath, ent.name);
    if (ent.isDirectory()) {
      if (isAgentsRoot && (ent.name === 'agents' || ent.name === 'agents-store')) {
        for (const ag of fs.readdirSync(fp, { withFileTypes: true })) {
          if (ag.isDirectory() && FW_SSOT.RETIRED_AGENT_DIRS.has(ag.name) && !skipSet?.has(ag.name)) {
            fs.rmSync(path.join(fp, ag.name), { recursive: true, force: true });
            removed++;
          }
        }
      }
      removed += removeRetiredInDir(fp, false, skipSet);
    } else if (FW_SSOT.RETIRED_FILES.has(ent.name) && !skipSet?.has(ent.name)) {
      fs.unlinkSync(fp);
      removed++;
    }
  }
  return removed;
}

function detectBrownfieldLayout(wsRoot, opts) {
  let topology = opts.topology || '', productDir = opts.productDir || '';
  let modules = opts.modules ? String(opts.modules).split(',').map((s) => s.trim()).filter(Boolean) : [];
  let partition1Paths = opts.partition1 ? String(opts.partition1).split(',').map((s) => s.trim()).filter(Boolean) : [];
  if (!topology || partition1Paths.length === 0) {
    for (const ent of fs.readdirSync(wsRoot, { withFileTypes: true })) {
      if (ent.isDirectory() && !ent.name.startsWith('.') && fs.existsSync(path.join(wsRoot, ent.name, '.agents'))) {
        topology ||= 'A';
        productDir ||= ent.name;
        if (partition1Paths.length === 0) partition1Paths = [`${ent.name}/.agents`];
        if (modules.length === 0) modules = ['core', 'mod-workflow', 'mod-software'];
        break;
      }
    }
  }
  topology ||= 'B';
  if (partition1Paths.length === 0) {
    const found = ['src', 'app', 'lib', 'packages', 'server', 'extension'].filter((d) => fs.existsSync(path.join(wsRoot, d)));
    partition1Paths = found.length > 0 ? found : (productDir ? [productDir] : ['src']);
  }
  return { topology, productDir, modules: modules.length ? modules : ['core', 'mod-software'], partition1Paths };
}

/** Sync framework assets incrementally into a target workspace while preserving manual edits. */
export function syncWorkspaceIncremental(fwRoot, wsRoot, opts = {}) {
  const isSelfFw = path.resolve(fwRoot).toLowerCase() === path.resolve(wsRoot).toLowerCase();
  const dryRun = Boolean(opts.dryRun), force = Boolean(opts.force);
  const fwProf = readJsonSafe(path.join(fwRoot, '.brain', 'project-profile.json')) || {};
  const profPath = path.join(wsRoot, '.brain', 'project-profile.json'), existingProf = readJsonSafe(profPath);
  const splitList = (v) => String(v).split(',').map((s) => s.trim()).filter(Boolean);
  let prof;
  if (existingProf) {
    prof = { ...existingProf };
    for (const [ok, pk] of [['topology', 'topology'], ['productScope', 'productScope'], ['engagementCadence', 'engagementCadence']]) if (opts[ok]) prof[pk] = String(opts[ok]);
    if (opts.productDir !== undefined) prof.productDir = String(opts.productDir);
    for (const [ok, pk] of [['modules', 'modules'], ['partition1', 'partition1Paths'], ['partition2', 'partition2Paths']]) if (opts[ok]) prof[pk] = splitList(opts[ok]);
  } else {
    const det = detectBrownfieldLayout(wsRoot, opts);
    prof = {
      schemaVersion: 1, frameworkVersion: String(fwProf.frameworkVersion || '3.9.1'), topology: det.topology, productDir: det.productDir,
      productScope: String(opts.productScope || 'internal'), engagementCadence: String(opts.engagementCadence || 'utility'),
      modules: det.modules, partition1Paths: det.partition1Paths, partition2Paths: opts.partition2 ? splitList(opts.partition2) : ['sandbox-data'],
      invariants: { maxLines: 800, pathAliases: {}, boundaries: [], forbidPatterns: [] }, verifyCommands: {}
    };
  }

  const agentsDir = path.join(wsRoot, '.agents'), mfPath = path.join(wsRoot, '.brain', 'telemetry', 'install-manifest.json');
  const prevMf = readJsonSafe(mfPath) || { schemaVersion: 1, files: {} }, nextFiles = { ...(prevMf.files || {}) };
  const skippedConflicts = [], plannedUpdates = [];
  let changedFiles = 0;

  // Normalize CRLF/LF before 3-way hash check so Git Windows EOL conversions never trigger false conflicts.
  const normLfBuf = (b) => b.includes(0) ? b : Buffer.from(b.toString('utf8').replace(/\r\n?/g, '\n'), 'utf8');
  const syncManaged = (src, dst, relKey, overrideTxt = null) => {
    const srcBuf = overrideTxt !== null ? Buffer.from(overrideTxt, 'utf8') : fs.readFileSync(src);
    const srcNorm = normLfBuf(srcBuf), srcHash = sha256Hex(srcNorm);
    if (fs.existsSync(dst)) {
      const dstBuf = fs.readFileSync(dst), dstNorm = normLfBuf(dstBuf);
      if (Buffer.compare(isSelfFw ? srcBuf : srcNorm, isSelfFw ? dstBuf : dstNorm) === 0) { nextFiles[relKey] = srcHash; return 0; }
      const recorded = prevMf.files?.[relKey];
      if (!isSelfFw && recorded && sha256Hex(dstBuf) !== recorded && sha256Hex(dstNorm) !== recorded && !force) { skippedConflicts.push(relKey); return 0; }
    }
    if (dryRun) { plannedUpdates.push(relKey); return 1; }
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, srcBuf);
    nextFiles[relKey] = srcHash;
    return 1;
  };
  const syncManagedDir = (srcDir, dstDir, relBase, filterFn = () => true) => {
    let cnt = 0;
    if (!fs.existsSync(srcDir)) return cnt;
    for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
      if (!filterFn(ent.name, ent.isDirectory())) continue;
      const s = path.join(srcDir, ent.name), d = path.join(dstDir, ent.name), rk = normSlash(path.join(relBase, ent.name));
      cnt += ent.isDirectory() ? syncManagedDir(s, d, rk, filterFn) : syncManaged(s, d, rk);
    }
    return cnt;
  };

  const removedFiles = dryRun ? 0 : removeRetiredInDir(agentsDir, true, (isLabPath(fwRoot) || isLabPath(wsRoot)) ? FW_SSOT.LAB_KEEP : null);
  changedFiles += syncManaged(path.join(fwRoot, 'resources', 'hooks-store', 'hooks.json'), path.join(agentsDir, 'hooks.json'), '.agents/hooks.json');
  if (isSelfFw) {
    for (const s of CORE_SCRIPTS) changedFiles += syncManaged(null, path.join(agentsDir, 'scripts', s), `.agents/scripts/${s}`, makeCoreWrapper(s));
  } else {
    changedFiles += syncManagedDir(path.join(fwRoot, 'resources', 'hooks-store', 'scripts'), path.join(agentsDir, 'scripts'), '.agents/scripts', (n) => n.endsWith('.mjs') || (isLabPath(fwRoot) && FW_SSOT.LAB_KEEP.has(n)));
  }

  const mods = Array.isArray(prof.modules) ? prof.modules : [], rulesStoreDir = path.join(fwRoot, 'resources', 'rules-store');
  const managedRuleNames = new Set(MANAGED_RULE_NAMES);
  if (fs.existsSync(rulesStoreDir)) for (const ent of fs.readdirSync(rulesStoreDir, { withFileTypes: true })) if (ent.isFile()) managedRuleNames.add(ent.name);
  const allowRule = (n) => n === 'core-kernel.md' || (n !== 'ps1-encoding.md' && (isSelfFw || (n === 'workflow-arch.md' && mods.includes('mod-workflow')) || ((n === 'software-arch.md' || n === 'ui-semantic-hooks.md') && (mods.includes('mod-software') || prof.topology === 'B')) || (n === 'in-app-ai-node.md' && mods.includes('mod-ai-node'))));
  const rulesDstDir = path.join(agentsDir, 'rules');
  changedFiles += syncManagedDir(rulesStoreDir, rulesDstDir, '.agents/rules', (n) => allowRule(n));
  if (!dryRun && !isSelfFw && fs.existsSync(rulesDstDir)) {
    for (const ent of fs.readdirSync(rulesDstDir, { withFileTypes: true })) {
      if (ent.isFile() && managedRuleNames.has(ent.name) && !allowRule(ent.name)) {
        fs.unlinkSync(path.join(rulesDstDir, ent.name));
        delete nextFiles[`.agents/rules/${ent.name}`];
      }
    }
  }
  changedFiles += syncManagedDir(path.join(fwRoot, 'resources', 'agents-store'), path.join(agentsDir, 'agents'), '.agents/agents');

  const allowDeploy = mods.includes('mod-software') || prof.topology === 'B' || Boolean(prof.productDir) || prof.productScope === 'commercial';
  changedFiles += syncManagedDir(path.join(fwRoot, 'resources', 'skills-store'), path.join(agentsDir, 'skills'), '.agents/skills', (n, isD) => !isD || isSelfFw || (!FW_SSOT.ROOT_ONLY_SKILLS.has(n) && (n !== 'gtm' || prof.productScope === 'commercial') && (n !== 'deploy' || allowDeploy)));
  if (!dryRun && !isSelfFw) {
    for (const rSkill of [...FW_SSOT.ROOT_ONLY_SKILLS, ...(prof.productScope !== 'commercial' ? ['gtm'] : []), ...(!allowDeploy ? ['deploy'] : [])]) {
      const stale = path.join(agentsDir, 'skills', rSkill);
      if (fs.existsSync(stale)) fs.rmSync(stale, { recursive: true, force: true });
    }
  }
  const ckSrc = path.join(fwRoot, 'resources', 'telemetry-store', 'cockpit.html'), ckDst = path.join(wsRoot, '.brain', 'telemetry', 'cockpit.html');
  if (fs.existsSync(ckSrc) && (isSelfFw || fs.existsSync(ckDst))) changedFiles += syncManaged(ckSrc, ckDst, '.brain/telemetry/cockpit.html');

  const stamp = formatGmt7(), preserveProf = Boolean(opts.preserveProfile && existingProf);
  prof.frameworkVersion = String(fwProf.frameworkVersion || prof.frameworkVersion || '3.9.1');
  if (isSelfFw) prof.frameworkRoot = '.'; else delete prof.frameworkRoot;
  if (!preserveProf) prof.updatedAt = stamp;
  delete prof.semanticAuditVersion; delete prof.devPlugins;
  if (prof.productDir && Array.isArray(prof.partition2Paths)) {
    const pdLow = normSlash(prof.productDir).replace(/^\/+|\/+$/g, '').toLowerCase();
    prof.partition2Paths = prof.partition2Paths.filter((x) => normSlash(x).replace(/^\/+|\/+$/g, '').toLowerCase() !== pdLow);
  }
  let createdDocs = [];
  if (!dryRun) {
    if (!isSelfFw) {
      createdDocs = initProjectBrain(wsRoot, { topology: prof.topology, productDir: prof.productDir, partition1Paths: prof.partition1Paths, partition2Paths: prof.partition2Paths });
      const fwMfUpd = String(readJsonSafe(path.join(fwRoot, '.brain', 'telemetry', 'install-manifest.json'))?.updatedAt || stamp);
      writeAtomic(getHostLinkPath(wsRoot), JSON.stringify({ schemaVersion: 1, frameworkRoot: normSlash(fwRoot), fwManifestUpdatedAt: fwMfUpd, updatedAt: stamp }, null, 2));
    }
    if (!preserveProf) writeAtomic(profPath, JSON.stringify(prof, null, 2) + '\n');
    writeAtomic(mfPath, JSON.stringify({ schemaVersion: 1, frameworkVersion: prof.frameworkVersion, updatedAt: stamp, files: nextFiles }, null, 2));
    for (const d of ['archive', 'plans', 'telemetry']) fs.mkdirSync(path.join(wsRoot, '.brain', d), { recursive: true });
    const giP = path.join(wsRoot, '.gitignore');
    if (fs.existsSync(giP)) {
      const gi = fs.readFileSync(giP, 'utf8'), hasGi = new Set(gi.split(/\r?\n/).map((l) => l.trim().replace(/^\.\//, '').replace(/\/+$/, '')).filter(Boolean));
      const addGi = ['.brain/telemetry/handoffs/', ...(Array.isArray(prof.partition2Paths) && prof.partition2Paths.length ? prof.partition2Paths : ['sandbox-data']).map((x) => { const n = normSlash(x).trim().replace(/^\.\//, '').replace(/^\/+|\/+$/g, ''); return n ? (fs.existsSync(path.join(wsRoot, n)) && fs.statSync(path.join(wsRoot, n)).isFile() ? n : `${n}/`) : ''; }).filter(Boolean)].filter((x) => !hasGi.has(x.replace(/\/+$/, '')));
      if (addGi.length) writeAtomic(giP, gi.replace(/\s*$/, '\n' + addGi.join('\n') + '\n'));
    }
    try { pruneResolvedLocalFeedback(wsRoot, parseEvolutionIds(path.join(fwRoot, '.brain', 'evolution-inbox.md')).resolvedIds, stamp); } catch {}
    const lkP = path.join(wsRoot, '.brain', 'telemetry', 'locks.json');
    if (fs.existsSync(lkP)) try { withFileLock(lkP + '.lock', () => { const cur = readJsonSafe(lkP); if (cur?.impactStats && !Array.isArray(cur.impactStats.undeclaredEvents)) { cur.impactStats = { ...cur.impactStats, undeclaredEvents: [], undeclaredCount: 0 }; writeAtomic(lkP, JSON.stringify(cur, null, 2)); } }); } catch {}
    if (!isSelfFw && !opts.skipTelemetry) { try { _hooks.updateTelemetrySync?.(wsRoot, {}, { fwRoot, force: true, ...(opts.hostFile ? { hostFile: opts.hostFile } : {}) }); } catch {} }
    if (!isSelfFw && !isLabPath(wsRoot)) { try { _hooks.syncReadiness?.(wsRoot, prof, { docAudit: _hooks.auditProjectDocs?.(wsRoot, prof) }); } catch {} }
  }
  return { workspaceRoot: normSlash(wsRoot), frameworkVersion: prof.frameworkVersion, productScope: prof.productScope, productDir: prof.productDir, changedFiles, removedFiles, skippedConflicts, createdDocs, ...(dryRun ? { dryRun: true, plannedUpdates } : {}) };
}

/** Scaffold missing .brain/ SSoT docs and AGENTS.md for a workspace. */
export function initProjectBrain(wsRoot, profOpts = {}) {
  const name = path.basename(wsRoot), topo = String(profOpts.topology || 'B').toUpperCase(), pDir = normSlash(profOpts.productDir || '').replace(/^\/+|\/+$/g, '');
  const p1List = (Array.isArray(profOpts.partition1Paths) && profOpts.partition1Paths.length > 0 ? profOpts.partition1Paths : String(profOpts.partition1 || 'src').split(',')).map((s) => normSlash(s).trim()).filter(Boolean);
  const p2List = (Array.isArray(profOpts.partition2Paths) && profOpts.partition2Paths.length > 0 ? profOpts.partition2Paths : ['sandbox-data']).map((s) => normSlash(s).trim()).filter(Boolean);
  const skipDirs = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', '.git', '__pycache__', 'vendor', 'target']), nodes = [];
  for (const p1 of p1List) {
    const absP1 = path.join(wsRoot, p1);
    let subAdded = false;
    if (fs.existsSync(absP1) && fs.statSync(absP1).isDirectory()) {
      for (const ent of fs.readdirSync(absP1, { withFileTypes: true })) {
        if (ent.isDirectory() && !ent.name.startsWith('.') && !skipDirs.has(ent.name) && nodes.length < 8) {
          const rel = `${p1}/${ent.name}`;
          nodes.push({ id: rel.replace(/[^a-zA-Z0-9_]/g, '_'), label: ent.name, rel, role: `Mô-đun ${ent.name}` });
          subAdded = true;
        }
      }
    }
    if (!subAdded && nodes.length < 8) nodes.push({ id: (nodes.length === 0 && p1List.length === 1) ? 'core' : p1.replace(/[^a-zA-Z0-9_]/g, '_'), label: p1, rel: p1, role: 'Mã nguồn sản phẩm' });
  }
  if (nodes.length === 0) nodes.push({ id: 'core', label: 'Core Module', rel: 'src', role: 'Mã nguồn sản phẩm' });
  const flowLine = `%% @flow(1) Luồng chính: ${nodes.map((n) => n.id).join(' -> ')}`;
  const mermLines = [flowLine, ...nodes.map((n) => `  ${n.id}["${n.label}"]`), ...nodes.slice(0, -1).map((n, i) => `  ${n.id} --> ${nodes[i + 1].id}`)].join('\n');
  const tableRows = nodes.map((n) => `| \`${n.id}\` | Phân vùng 1 | \`${n.rel}\` | ${n.role} |`).join('\n');
  const createdDocs = [], w = (rel, txt) => { const p = path.join(wsRoot, rel); if (!fs.existsSync(p)) { writeAtomic(p, txt); createdDocs.push(rel); } };
  const topoNote = topo === 'A' && pDir ? ` (lưu ý: \`.agents/\` ở root thuộc Tầng 0 của Khung, \`${pDir}/.agents/\` thuộc Tầng 1 mã nguồn sản phẩm)` : '';
  w('AGENTS.md', [
    `# Bản Đồ Kiến Trúc & Tiếp Nhận: ${name} (Topology ${topo})`, '',
    `- **Phân vùng 0 (Dev Brain & Khung):** \`AGENTS.md\`, \`.brain/\`, \`.agents/\`${topoNote}`,
    `- **Phân vùng 1 (Mã nguồn):** ${p1List.map((x) => `\`${x}\``).join(', ')}`,
    `- **Phân vùng 2 (Dữ liệu/Sandbox):** ${p2List.map((x) => `\`${x}\``).join(', ')}`,
    '- **Bootstrap Khung AI-Native (App-First):** Đọc [`.agents/rules/core-kernel.md`](.agents/rules/core-kernel.md) & [`.agents/skills/`](.agents/skills/); **Agent** tự chạy nội bộ `node .agents/scripts/ai-native-cli.mjs context` & `gate` qua `run_command` (chạm OS/global/remote/deploy hay `/rollback`/`--force`/xóa nhánh phải hỏi User xác nhận trước). User (`Vibe Coder`) thao tác qua chat/`Proceed`/`/skill` — không bảo User gõ CLI vận hành khung (không hạn chế sản phẩm đích là CLI/SDK).',
    `- **Lõi bất biến (portable 100%):** \`.brain/*\`, \`.agents/rules/core-kernel.md\`, \`.agents/skills/*\`, ${FW_SSOT.PORTABLE_CORE.map((s) => `\`.agents/scripts/${s}\``).join(', ')}.`,
    `- **Adapter Antigravity (không cắm trực tiếp sang nền tảng khác):** \`.agents/hooks.json\`, ${FW_SSOT.ADAPTER_SCRIPTS.map((s) => `\`${s}\``).join(', ')}, frontmatter \`critic-agent\`.`,
    '- **Hồ sơ SSoT:** [`.brain/active-context.md`](.brain/active-context.md) | [`system-architecture.md`](.brain/docs/system-architecture.md) | [`feature-map.md`](.brain/docs/feature-map.md) | [`project-profile.json`](.brain/project-profile.json)'
  ].join('\n') + '\n');
  w('.brain/docs/system-architecture.md', `# Bản Vẽ Kiến Trúc: ${name}\n\n\`\`\`mermaid\nflowchart LR\n${mermLines}\n\`\`\`\n\n| Node ID | Phân vùng | Đường dẫn File Thực tế | Vai trò |\n| :--- | :--- | :--- | :--- |\n${tableRows}\n`);
  w('.brain/docs/feature-map.md', `# Bản Đồ Tính Năng (2 Chặng): ${name}\n\n| ID | Tính năng | Route / Entry | Entry File | data-testid | Trạng thái |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n`);
  w('.brain/plans/INDEX.md', `# Bản Đồ Tiến Hóa & Kế Hoạch: ${name}\n\n## 2. Lịch Sử Kế Hoạch\n\n| Thời gian | Chặng / Phiên bản | Loại | Node | Tóm Tắt | Hồ Sơ | Checkpoint |\n| :--- | :--- | :--- | :--- | :--- | :--- | :--- |\n\n## 3. Product Waitlist\n\n| Mã WL | Ngày tạo | Phân loại | Phân Hệ & Node Liên Đới | Tên Tính Năng & Mô Tả Ngắn | Đánh Giá (Ưu Tiên & Lý Do Chờ) | Trigger Kích Hoạt | Trạng Thái |\n| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |\n`);
  w('.brain/checkpoints.md', `# Lịch Sử Phiên Bản (${name})\n\n## Danh Sách Điểm Lưu (Checkpoints)\n`);
  w('.brain/active-context.md', `---\nproject: "${name}"\ntopology: "${profOpts.topology || 'B'}"\ncurrent_feature: "Khởi tạo dự án ${name}"\ncurrent_mode: "/brainstorm"\nmode_status: "ready"\nlast_updated: "${formatGmt7()}"\n---\n\n# Dashboard: ${name}\n\n- **Khởi tạo:** Đã gắn khung AI-Native Lean Core.\n`);
  w('.gitignore', '.env\n.env.*\n!.env.example\nsandbox-data/\nscratch/\n*.tmp.*\n.brain/telemetry/handoffs/\n.brain/telemetry/*.json\n.brain/telemetry/*.md\n.brain/telemetry/*.lock\n.brain/telemetry/*.tmp\n.brain/plans/[0-9]*.md\n');
  return createdDocs;
}

const LAB_HYBRID_SKILLS = new Set(['build', 'spec-plan', 'design', 'debug', 'brainstorm', 'evolve', 'checkpoint']);
const LAB_HYBRID_FILES = new Set(['resources/hooks-store/hooks.json', 'resources/hooks-store/scripts/plan-approval-gate.mjs', 'resources/hooks-store/scripts/stop-telemetry-trigger.mjs', 'resources/agents-store/critic-agent/agent.md']);
const isLabProt = (rel) => rel === 'resources/rules-store/core-kernel.md' || (rel.startsWith('resources/agents-store/') && rel !== 'resources/agents-store/critic-agent/agent.md');
const isLabHybrid = (rel) => LAB_HYBRID_FILES.has(rel) || [...LAB_HYBRID_SKILLS].some((sk) => rel.startsWith(`resources/skills-store/${sk}/`));

/** Selectively scan or apply non-conflicting Main framework updates into Sandbox Lab. */
export function syncMainToLab(fwRoot, labDir, apply) {
  const candidates = [];
  let protectedSkipped = 0, hybridSkipped = 0;
  for (const d of ['hooks-store', 'rules-store', 'agents-store', 'skills-store', 'telemetry-store']) {
    const srcRoot = path.join(fwRoot, 'resources', d);
    if (!fs.existsSync(srcRoot)) continue;
    const walk = (cur) => {
      for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
        const fp = path.join(cur, ent.name);
        if (ent.isDirectory()) { walk(fp); continue; }
        const rel = normSlash(path.relative(fwRoot, fp));
        if (isLabProt(rel)) { protectedSkipped++; continue; }
        const dst = path.join(labDir, rel);
        const hSk = rel.startsWith('resources/skills-store/') ? path.join(labDir, '.agents', 'skills', rel.split('/')[2]) : '';
        if (isLabHybrid(rel) && (fs.existsSync(dst) || (hSk && fs.existsSync(hSk)))) { hybridSkipped++; protectedSkipped++; continue; }
        if (!fs.existsSync(dst) || Buffer.compare(fs.readFileSync(fp), fs.readFileSync(dst)) !== 0) { candidates.push(rel); if (apply) copyIfDifferent(fp, dst); }
      }
    };
    walk(srcRoot);
  }
  if (apply) {
    removeRetiredInDir(path.join(labDir, 'resources'), true, FW_SSOT.LAB_KEEP);
    removeRetiredInDir(path.join(labDir, '.agents'), true, FW_SSOT.LAB_KEEP);
    for (const s of CORE_SCRIPTS) {
      const dstScript = path.join(labDir, '.agents', 'scripts', s);
      if (s === 'plan-approval-gate.mjs' && fs.existsSync(dstScript)) continue;
      if (!fs.existsSync(path.join(labDir, 'resources', 'hooks-store', 'scripts', s))) continue;
      const wrap = makeCoreWrapper(s);
      if (!fs.existsSync(dstScript) || fs.readFileSync(dstScript, 'utf8') !== wrap) { fs.mkdirSync(path.dirname(dstScript), { recursive: true }); fs.writeFileSync(dstScript, wrap, 'utf8'); }
    }
    syncDirIncremental(path.join(labDir, 'resources', 'rules-store'), path.join(labDir, '.agents', 'rules'), (n) => n !== 'core-kernel.md' && n !== 'ps1-encoding.md');
    syncDirIncremental(path.join(labDir, 'resources', 'skills-store'), path.join(labDir, '.agents', 'skills'), (n, isD) => !(isD && LAB_HYBRID_SKILLS.has(n) && fs.existsSync(path.join(labDir, '.agents', 'skills', n))));
    if (!fs.existsSync(path.join(labDir, '.agents', 'hooks.json')) && fs.existsSync(path.join(labDir, 'resources', 'hooks-store', 'hooks.json'))) copyIfDifferent(path.join(labDir, 'resources', 'hooks-store', 'hooks.json'), path.join(labDir, '.agents', 'hooks.json'));
    if (!fs.existsSync(path.join(labDir, '.agents', 'agents', 'critic-agent', 'agent.md')) && fs.existsSync(path.join(labDir, 'resources', 'agents-store', 'critic-agent', 'agent.md'))) copyIfDifferent(path.join(labDir, 'resources', 'agents-store', 'critic-agent', 'agent.md'), path.join(labDir, '.agents', 'agents', 'critic-agent', 'agent.md'));
    const ckLab = path.join(labDir, 'resources', 'telemetry-store', 'cockpit.html');
    if (fs.existsSync(ckLab)) copyIfDifferent(ckLab, path.join(labDir, '.brain', 'telemetry', 'cockpit.html'));
  }
  return { ok: true, mode: apply ? 'APPLIED' : 'SCAN', labDir: normSlash(labDir), protectedSkipped, hybridSkipped, candidateCount: candidates.length, candidates: candidates.slice(0, 30) };
}

/** Sync global provisioner skill scripts and host pointer while preserving existing GEMINI.md. */
export function syncGlobalInstall(fwRoot, verOverride = '') {
  const gDir = getGlobalSkillDir(), oldPs1 = path.join(gDir, 'scripts', 'provision-workspace.ps1');
  syncDirIncremental(path.join(fwRoot, 'resources', 'skills-store', 'ai-framework-provisioner'), gDir);
  if (fs.existsSync(oldPs1)) fs.unlinkSync(oldPs1);
  syncDirIncremental(path.join(fwRoot, 'resources', 'hooks-store', 'scripts'), path.join(gDir, 'scripts'), (n) => n.endsWith('.mjs'));
  const gMd = path.join(os.homedir(), '.gemini', 'GEMINI.md'), tpl = path.join(fwRoot, 'resources', 'skills-store', 'ai-framework-provisioner', 'references', 'thin-global-persona.md');
  let geminiMdStatus = 'EXISTING_PRESERVED';
  if (!fs.existsSync(gMd)) {
    const tplRaw = fs.existsSync(tpl) ? fs.readFileSync(tpl, 'utf8') : '', sep = tplRaw.indexOf('---'), body = sep >= 0 ? tplRaw.slice(sep + 3).trim() : tplRaw.trim();
    if (body) writeAtomic(gMd, body + '\n');
    geminiMdStatus = 'CREATED';
  }
  const fwProf = readJsonSafe(path.join(fwRoot, '.brain', 'project-profile.json')) || {}, fwMfUpd = String(readJsonSafe(path.join(fwRoot, '.brain', 'telemetry', 'install-manifest.json'))?.updatedAt || '');
  writeAtomic(getGlobalHostFile(), JSON.stringify({ schemaVersion: 1, frameworkRoot: normSlash(fwRoot), frameworkVersion: verOverride || fwProf.frameworkVersion || '3.9.1', ...(fwMfUpd ? { fwManifestUpdatedAt: fwMfUpd } : {}), updatedAt: formatGmt7() }, null, 2));
  return { geminiMdStatus, globalInstalled: normSlash(gDir) };
}
