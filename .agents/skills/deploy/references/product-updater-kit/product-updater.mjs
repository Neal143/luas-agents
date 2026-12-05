// Self-Contained Agentic Product Packager & Updater (Node.js ESM, 0 external deps)
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const normSlash = (p) => String(p || '').replace(/\\/g, '/');
const sha256Buf = (b) => createHash('sha256').update(b).digest('hex');
const sha256File = (fp) => (fs.existsSync(fp) ? sha256Buf(fs.readFileSync(fp)) : '');
const readJsonSafe = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };
const writeAtomic = (p, txt) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, txt, 'utf8');
  try { fs.renameSync(tmp, p); } catch { fs.writeFileSync(p, txt, 'utf8'); try { fs.unlinkSync(tmp); } catch {} }
};

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function createZipBuffer(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const ent of entries) {
    const nameBuf = Buffer.from(normSlash(ent.name).replace(/^\/+/, ''), 'utf8');
    const raw = Buffer.isBuffer(ent.data) ? ent.data : Buffer.from(String(ent.data || ''), 'utf8');
    const comp = zlib.deflateRawSync(raw);
    const useDeflate = comp.length < raw.length;
    const payload = useDeflate ? comp : raw;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(raw);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(method, 8); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(payload.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nameBuf.length, 26);
    locals.push(lh, nameBuf, payload);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(method, 10); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(payload.length, 20); ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);
    offset += 30 + nameBuf.length + payload.length;
  }
  const cdBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, eocd]);
}

export function extractZipBuffer(buf, destDir) {
  let eocdOff = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocdOff = i; break; }
  }
  if (eocdOff < 0) throw new Error('INVALID_ZIP_EOCD');
  const total = buf.readUInt16LE(eocdOff + 10);
  let cdOff = buf.readUInt32LE(eocdOff + 16);
  fs.mkdirSync(destDir, { recursive: true });
  const realDest = fs.realpathSync(destDir);
  const extracted = [];
  for (let i = 0; i < total; i++) {
    if (buf.readUInt32LE(cdOff) !== 0x02014b50) throw new Error('INVALID_ZIP_CD');
    const flags = buf.readUInt16LE(cdOff + 8);
    const method = buf.readUInt16LE(cdOff + 10);
    const crcExp = buf.readUInt32LE(cdOff + 16);
    const compSize = buf.readUInt32LE(cdOff + 20);
    const nameLen = buf.readUInt16LE(cdOff + 28);
    const extraLen = buf.readUInt16LE(cdOff + 30);
    const cmtLen = buf.readUInt16LE(cdOff + 32);
    const lhOff = buf.readUInt32LE(cdOff + 42);
    const name = buf.subarray(cdOff + 46, cdOff + 46 + nameLen).toString((flags & 0x0800) ? 'utf8' : 'latin1');
    cdOff += 46 + nameLen + extraLen + cmtLen;
    if (!name || name.endsWith('/')) continue;
    const cleanRel = normSlash(name).replace(/^\/+/, '');
    if (path.isAbsolute(name) || cleanRel.split('/').includes('..')) throw new Error(`ZIP_PATH_TRAVERSAL:${name}`);
    const outAbs = path.resolve(realDest, cleanRel);
    if (!outAbs.startsWith(realDest + path.sep)) throw new Error(`ZIP_PATH_TRAVERSAL:${name}`);
    if (buf.readUInt32LE(lhOff) !== 0x04034b50) throw new Error('INVALID_ZIP_LH');
    const lhNameLen = buf.readUInt16LE(lhOff + 26);
    const lhExtraLen = buf.readUInt16LE(lhOff + 28);
    const dataStart = lhOff + 30 + lhNameLen + lhExtraLen;
    const compData = buf.subarray(dataStart, dataStart + compSize);
    const raw = method === 0 ? Buffer.from(compData) : (method === 8 ? zlib.inflateRawSync(compData) : (() => { throw new Error(`UNSUPPORTED_ZIP_METHOD:${method}`); })());
    if (crc32(raw) !== crcExp) throw new Error(`ZIP_CRC_MISMATCH:${cleanRel}`);
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    fs.writeFileSync(outAbs, raw);
    extracted.push(cleanRel);
  }
  return extracted;
}

function walkFiles(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === '.git') continue;
    const fp = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(fp, base, out);
    else if (ent.isFile()) out.push({ abs: fp, rel: normSlash(path.relative(base, fp)) });
  }
  return out;
}

function cmpSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

export function loadDistributionConfig(productRoot, customPath = '') {
  const cfgPath = customPath ? path.resolve(customPath) : path.join(productRoot, '.agents', 'product-distribution.json');
  const raw = readJsonSafe(cfgPath) || {};
  return {
    schemaVersion: 1,
    productName: String(raw.productName || path.basename(productRoot)),
    version: String(raw.version || '0.1.0').replace(/^v/i, ''),
    corePaths: Array.isArray(raw.corePaths) && raw.corePaths.length ? raw.corePaths.map(normSlash) : ['.agents', 'docs'],
    userDataPaths: Array.isArray(raw.userDataPaths) ? raw.userDataPaths.map(normSlash) : [],
    scaffoldDir: normSlash(raw.scaffoldDir || '.agents/assets/scaffold'),
    migrationsDir: normSlash(raw.migrationsDir || '.agents/migrations'),
    managedUserAssets: Array.isArray(raw.managedUserAssets) ? raw.managedUserAssets.map(normSlash) : [],
    jsonArrayMerge: Array.isArray(raw.jsonArrayMerge) ? raw.jsonArrayMerge : [],
    requiredCoreDirs: Array.isArray(raw.requiredCoreDirs) && raw.requiredCoreDirs.length ? raw.requiredCoreDirs.map(normSlash) : ['.agents/skills'],
    devAssetsToScaffold: Array.isArray(raw.devAssetsToScaffold) ? raw.devAssetsToScaffold : [],
    mcpTemplates: Array.isArray(raw.mcpTemplates) ? raw.mcpTemplates : [],
    depBuildSteps: Array.isArray(raw.depBuildSteps) ? raw.depBuildSteps : [],
    envChecks: Array.isArray(raw.envChecks) ? raw.envChecks : [],
    excludePatterns: Array.isArray(raw.excludePatterns) && raw.excludePatterns.length
      ? raw.excludePatterns
      : ['node_modules', '__pycache__', '.git', '.save-data', '.update_backups', '.setup-state.json', '.migration_version'],
    channel: {
      mode: String(raw.channel?.mode || 'private-github'),
      transport: String(raw.channel?.transport || 'release-zip'),
      repo: String(raw.channel?.repo || ''),
      branch: String(raw.channel?.branch || 'product-release'),
      remote: String(raw.channel?.remote || 'origin'),
      tokenEnvVar: String(raw.channel?.tokenEnvVar || 'GITHUB_TOKEN')
    }
  };
}

function runGit(cwd, args, allowFail = false) {
  const useSsl = args[0] === 'clone' || args[0] === 'fetch' || args[0] === 'push' || args[0] === 'ls-remote';
  const baseArgs = ['-c', 'core.autocrlf=false', ...args];
  let r = spawnSync('git', baseArgs, { cwd, encoding: 'utf8', windowsHide: true });
  if (useSsl && r.status !== 0 && /schannel|certificate|SSL/i.test(r.stderr || '')) {
    r = spawnSync('git', ['-c', 'http.sslBackend=openssl', ...baseArgs], { cwd, encoding: 'utf8', windowsHide: true });
  }
  if (!allowFail && (r.error || r.status !== 0)) {
    throw new Error(`git ${args.join(' ')} failed: ${(r.stderr || r.stdout || r.error?.message || '').trim()}`);
  }
  return { code: r.status ?? 1, stdout: String(r.stdout || '').trim(), stderr: String(r.stderr || '').trim() };
}

function sanitizeMachinePaths(txt, rootAbs, wsAbs) {
  let out = String(txt || '');
  for (const p of [rootAbs, wsAbs].filter(Boolean)) {
    const sl = normSlash(p).replace(/\/+$/, '');
    const esc = sl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\//g, '[\\\\/]');
    out = out.replace(new RegExp(`file:///${esc}[\\\\/]?`, 'gi'), '');
    out = out.replace(new RegExp(`${esc}[\\\\/]`, 'gi'), '');
    out = out.replace(new RegExp(esc, 'gi'), '.');
  }
  return out;
}

const LEAK_SECRET_RES = [
  ['OPENAI', new RegExp('\\b' + 'sk-' + '[A-Za-z0-9_-]{20,}')],
  ['GOOGLE', new RegExp('\\b' + 'AIza' + '[0-9A-Za-z_-]{32,}')],
  ['GH_TOK', new RegExp('\\b' + 'gh[pousr]_' + '[A-Za-z0-9]{20,}')],
  ['GH_PAT', new RegExp('\\b' + 'github_pat_' + '[A-Za-z0-9_]{20,}')],
  ['META_TOK', new RegExp('\\b' + 'EAA' + '[A-Za-z0-9]{40,}')],
  ['PRIV_KEY', new RegExp('-----BEGIN [A-Z0-9 ]*' + 'PRIVATE KEY-----')]
];
const FORBIDDEN_FILENAMES = new Set(['.env', '.env.local', '.env.production', '.page-tokens.json', 'cookies.txt']);

function scanLeaks(stageDir, cfg, rootAbs, wsAbs) {
  const leaks = [];
  const uPrefixes = cfg.userDataPaths.map((u) => u.replace(/^\/+|\/+$/g, '').toLowerCase()).filter(Boolean);
  const devReList = [rootAbs, wsAbs].filter(Boolean).map((p) => {
    const sl = normSlash(p).replace(/\/+$/, '');
    return new RegExp(sl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\//g, '[\\\\/]'), 'i');
  });
  const homePathRe = /(?:[A-Za-z]:[\\/]Users[\\/][^\\/\s'"`<>|]+|(?:^|[\s"'`(=:])\/(?:Users|home)\/[^/\s'"`<>|]+)/;
  for (const f of walkFiles(stageDir)) {
    const relLow = f.rel.toLowerCase(), base = path.basename(f.abs).toLowerCase();
    if (FORBIDDEN_FILENAMES.has(base)) { leaks.push(`FORBIDDEN_FILE:${f.rel}`); continue; }
    if (uPrefixes.some((u) => relLow === u || relLow.startsWith(u + '/'))) { leaks.push(`USER_DATA_LEAK:${f.rel}`); continue; }
    if (cfg.mcpTemplates.some((m) => normSlash(m.configPath).toLowerCase() === relLow)) { leaks.push(`UNRENDERED_MCP_CONFIG:${f.rel}`); continue; }
    if (!/\.(?:md|json|mjs|js|ts|py|txt|yaml|yml|toml)$/i.test(f.rel)) continue;
    const txt = fs.readFileSync(f.abs, 'utf8');
    for (const [id, re] of LEAK_SECRET_RES) { if (re.test(txt)) leaks.push(`SECRET_${id}:${f.rel}`); }
    if (f.rel !== '.agents/scripts/product-updater.mjs' && (homePathRe.test(txt) || devReList.some((r) => r.test(txt)))) {
      leaks.push(`DEV_MACHINE_PATH:${f.rel}`);
    }
  }
  return leaks;
}

export function detectStructureChanges(productRoot, cfg) {
  const top = runGit(productRoot, ['rev-parse', '--show-toplevel'], true);
  if (top.code !== 0 || !top.stdout) return { available: false, warnings: [] };
  const gitRoot = top.stdout, relProd = normSlash(path.relative(gitRoot, productRoot));
  const prefix = relProd && relProd !== '.' ? `${relProd}/` : '';
  const scRel = `${prefix}${cfg.scaffoldDir}`;
  const scDiff = runGit(gitRoot, ['diff', 'HEAD~1', 'HEAD', '--name-only', '--', scRel], true);
  const codeDiff = runGit(gitRoot, ['diff', 'HEAD~1', 'HEAD', '--', `${prefix}.agents`], true);
  const warnings = [];
  if (scDiff.code === 0 && scDiff.stdout) warnings.push({ type: 'SCAFFOLD_CHANGED', files: scDiff.stdout.split(/\r?\n/).filter(Boolean) });
  if (codeDiff.code === 0 && codeDiff.stdout) {
    const ops = codeDiff.stdout.split(/\r?\n/).filter((l) => /^\+(?!\+\+)/.test(l) && /\b(?:mkdirSync|renameSync|rmSync|cpSync|Move-Item|Rename-Item|New-Item)\b/.test(l));
    if (ops.length) warnings.push({ type: 'FS_MUTATION_IN_SCRIPTS', lines: ops.slice(0, 8) });
  }
  return { available: true, warnings };
}

function copyFilteredTree(src, dst, relBase, cfg, rootAbs) {
  const uPrefixes = cfg.userDataPaths.map((u) => u.replace(/^\/+|\/+$/g, '').toLowerCase()).filter(Boolean);
  const excl = new Set(cfg.excludePatterns.map((x) => x.toLowerCase()));
  const mcpCfgs = new Set(cfg.mcpTemplates.map((m) => normSlash(m.configPath).toLowerCase()));
  const walk = (curSrc, curDst, curRel) => {
    const low = curRel.toLowerCase();
    if (uPrefixes.some((u) => low === u || low.startsWith(u + '/'))) return;
    const st = fs.lstatSync(curSrc);
    if (st.isSymbolicLink()) return;
    if (st.isDirectory()) {
      fs.mkdirSync(curDst, { recursive: true });
      for (const ent of fs.readdirSync(curSrc, { withFileTypes: true })) {
        const bn = ent.name.toLowerCase();
        if (excl.has(bn) || FORBIDDEN_FILENAMES.has(bn) || bn.endsWith('.pyc')) continue;
        walk(path.join(curSrc, ent.name), path.join(curDst, ent.name), curRel ? `${curRel}/${ent.name}` : ent.name);
      }
      return;
    }
    if (mcpCfgs.has(low)) return;
    fs.mkdirSync(path.dirname(curDst), { recursive: true });
    if (/\.(?:md|json|txt)$/i.test(curRel)) {
      const cleaned = sanitizeMachinePaths(fs.readFileSync(curSrc, 'utf8'), rootAbs, path.dirname(rootAbs));
      fs.writeFileSync(curDst, cleaned, 'utf8');
    } else {
      fs.copyFileSync(curSrc, curDst);
    }
  };
  if (fs.existsSync(src)) walk(src, dst, relBase);
}

export function runPack(productRoot, opts = {}) {
  const rootAbs = path.resolve(productRoot);
  const cfg = loadDistributionConfig(rootAbs, opts.config || '');
  const version = String(opts.version || cfg.version).replace(/^v/i, '');
  const slug = cfg.productName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'agentic-product';
  const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ainf-pack-'));
  try {
    for (const cp of cfg.corePaths) copyFilteredTree(path.join(rootAbs, cp), path.join(stageDir, cp), cp, cfg, rootAbs);
    for (const da of cfg.devAssetsToScaffold) {
      const s = path.join(rootAbs, da.from), d = path.join(stageDir, da.to);
      if (fs.existsSync(s)) copyFilteredTree(s, d, normSlash(da.to), cfg, rootAbs);
    }
    for (const mt of cfg.mcpTemplates) {
      const srcCfg = path.join(rootAbs, mt.configPath), dstTpl = path.join(stageDir, mt.templatePath);
      if (fs.existsSync(srcCfg)) {
        const rootPosix = normSlash(rootAbs).replace(/\/+$/, '');
        const ph = String(mt.placeholder || '{{PRODUCT_ROOT}}');
        const reRoot = new RegExp(rootPosix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\//g, '[\\\\/]'), 'gi');
        fs.mkdirSync(path.dirname(dstTpl), { recursive: true });
        fs.writeFileSync(dstTpl, fs.readFileSync(srcCfg, 'utf8').replace(reRoot, ph), 'utf8');
      }
      const leftover = path.join(stageDir, mt.configPath);
      if (fs.existsSync(leftover)) fs.unlinkSync(leftover);
    }
    const leaks = scanLeaks(stageDir, cfg, rootAbs, path.dirname(rootAbs));
    if (leaks.length) return { ok: false, error: 'LEAK_GUARD_FAILED', leaks };
    for (const reqDir of cfg.requiredCoreDirs) {
      if (!fs.existsSync(path.join(stageDir, reqDir))) return { ok: false, error: 'MISSING_REQUIRED_CORE_DIR', dir: reqDir };
    }
    const filesMap = {};
    for (const f of walkFiles(stageDir)) {
      if (f.rel === '.agents/product-manifest.json') continue;
      filesMap[f.rel] = sha256File(f.abs);
    }
    const migDir = path.join(stageDir, cfg.migrationsDir);
    const migrations = fs.existsSync(migDir)
      ? fs.readdirSync(migDir).filter((n) => /^\d+_.*\.mjs$/i.test(n)).sort() : [];
    const manifest = {
      schemaVersion: 1, productName: cfg.productName, version, channel: cfg.channel,
      corePaths: cfg.corePaths, requiredCoreDirs: cfg.requiredCoreDirs, migrations,
      builtAt: new Date().toISOString(), files: filesMap
    };
    writeAtomic(path.join(stageDir, '.agents', 'product-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    const outDir = path.resolve(opts.outDir || path.join(rootAbs, '.dist'));
    fs.mkdirSync(outDir, { recursive: true });
    const zipName = `${slug}-v${version}.zip`, zipPath = path.join(outDir, zipName);
    const zipEntries = walkFiles(stageDir).map((f) => ({ name: f.rel, data: fs.readFileSync(f.abs) }));
    const zipBuf = createZipBuffer(zipEntries);
    fs.writeFileSync(zipPath, zipBuf);
    const zipSha = sha256Buf(zipBuf);
    fs.writeFileSync(`${zipPath}.sha256`, `${zipSha}  ${zipName}\n`, 'utf8');
    const struct = detectStructureChanges(rootAbs, cfg);
    let gitPublished = null;
    if (opts.publishGit) {
      const targetRemote = String(opts.remote || cfg.channel.remote || 'origin');
      const targetBranch = String(opts.branch || cfg.channel.branch || 'product-release');
      const remoteUrl = /^https?:\/\/|^git@|^file:\/\//i.test(targetRemote) || fs.existsSync(targetRemote)
        ? targetRemote : runGit(rootAbs, ['remote', 'get-url', targetRemote]).stdout;
      const devOrigin = runGit(rootAbs, ['remote', 'get-url', 'origin'], true).stdout;
      if (devOrigin && remoteUrl === devOrigin && /^(?:main|master)$/i.test(targetBranch)) {
        return { ok: false, error: 'FORBID_OVERWRITE_DEV_MAIN_BRANCH', targetBranch };
      }
      const gitStage = fs.mkdtempSync(path.join(os.tmpdir(), 'ainf-gitpub-'));
      try {
        const ls = runGit(rootAbs, ['ls-remote', '--heads', remoteUrl, targetBranch], true);
        if (ls.code === 0 && ls.stdout) runGit(os.tmpdir(), ['clone', '--depth', '1', '--branch', targetBranch, remoteUrl, gitStage]);
        else { runGit(gitStage, ['init', '-b', targetBranch]); runGit(gitStage, ['remote', 'add', 'origin', remoteUrl]); }
        for (const e of fs.readdirSync(gitStage)) if (e !== '.git') fs.rmSync(path.join(gitStage, e), { recursive: true, force: true });
        for (const f of walkFiles(stageDir)) {
          const d = path.join(gitStage, f.rel);
          fs.mkdirSync(path.dirname(d), { recursive: true });
          fs.copyFileSync(f.abs, d);
        }
        runGit(gitStage, ['add', '-A']);
        if (runGit(gitStage, ['status', '--porcelain']).stdout) {
          runGit(gitStage, ['-c', 'user.name=AgenticPacker', '-c', 'user.email=packer@local', 'commit', '-m', `release: ${slug} v${version}`]);
        }
        runGit(gitStage, ['push', '-u', 'origin', targetBranch]);
        gitPublished = { remoteUrl, branch: targetBranch, commit: runGit(gitStage, ['rev-parse', '--short', 'HEAD']).stdout };
      } finally { fs.rmSync(gitStage, { recursive: true, force: true }); }
    }
    return {
      ok: true, productName: cfg.productName, version, zipPath, zipSha256: zipSha,
      fileCount: zipEntries.length, migrations, structureWarnings: struct.warnings,
      ...(gitPublished ? { gitPublished } : {})
    };
  } finally { fs.rmSync(stageDir, { recursive: true, force: true }); }
}

function getPendingMigrations(productRoot, cfg) {
  const vFile = path.join(productRoot, '.migration_version');
  const curVer = fs.existsSync(vFile) ? (parseInt(fs.readFileSync(vFile, 'utf8').trim(), 10) || 0) : 0;
  const mDir = path.join(productRoot, cfg.migrationsDir);
  if (!fs.existsSync(mDir)) return { curVer, vFile, pending: [] };
  const pending = fs.readdirSync(mDir)
    .filter((n) => /^\d+_.*\.mjs$/i.test(n))
    .map((n) => ({ num: parseInt(n.match(/^(\d+)_/)[1], 10), name: n, abs: path.join(mDir, n) }))
    .filter((m) => m.num > curVer)
    .sort((a, b) => a.num - b.num);
  return { curVer, vFile, pending };
}

function createBackup(productRoot, cfg, itemsRel) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(productRoot, '.update_backups', `backup_${stamp}`);
  fs.mkdirSync(backupDir, { recursive: true });
  for (const rel of itemsRel) {
    const src = path.join(productRoot, rel);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(backupDir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.cpSync(src, dst, { recursive: true });
  }
  return backupDir;
}

function restoreBackup(productRoot, backupDir, itemsRel) {
  for (const rel of itemsRel) {
    const src = path.join(backupDir, rel), dst = path.join(productRoot, rel);
    if (fs.existsSync(dst)) fs.rmSync(dst, { recursive: true, force: true });
    if (fs.existsSync(src)) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.cpSync(src, dst, { recursive: true }); }
  }
}

async function applyScaffoldAndMigrations(productRoot, cfg, opts = {}) {
  for (const ud of cfg.userDataPaths) fs.mkdirSync(path.join(productRoot, ud), { recursive: true });
  const scDir = path.join(productRoot, cfg.scaffoldDir);
  const mergeTargets = new Set(cfg.jsonArrayMerge.map((m) => normSlash(m.target).toLowerCase()));
  const managedPrefixes = cfg.managedUserAssets.map((m) => m.replace(/^\/+|\/+$/g, '').toLowerCase());
  const scStats = { created: 0, updated: 0, merged: [] };
  if (fs.existsSync(scDir)) {
    for (const f of walkFiles(scDir)) {
      if (path.basename(f.rel) === '.gitkeep' || mergeTargets.has(f.rel.toLowerCase())) continue;
      const dst = path.join(productRoot, f.rel);
      const isManaged = managedPrefixes.some((p) => f.rel.toLowerCase() === p || f.rel.toLowerCase().startsWith(p + '/'));
      if (isManaged) {
        if (!fs.existsSync(dst)) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(f.abs, dst); scStats.created++; }
        else if (Buffer.compare(fs.readFileSync(f.abs), fs.readFileSync(dst)) !== 0) { fs.copyFileSync(f.abs, dst); scStats.updated++; }
      } else if (!fs.existsSync(dst)) {
        fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(f.abs, dst); scStats.created++;
      }
    }
  }
  for (const rule of cfg.jsonArrayMerge) {
    const tgt = path.join(productRoot, rule.target);
    const ids = new Set(Array.isArray(rule.addIds) ? rule.addIds : []);
    if (rule.fromScaffoldDir) {
      const scanDir = path.join(productRoot, cfg.scaffoldDir, rule.fromScaffoldDir);
      if (fs.existsSync(scanDir)) {
        for (const e of fs.readdirSync(scanDir, { withFileTypes: true })) if (e.isDirectory()) ids.add(e.name);
      }
    }
    let arr = [];
    if (fs.existsSync(tgt)) {
      const rawTxt = fs.readFileSync(tgt, 'utf8').replace(/^\uFEFF/, '');
      if (rawTxt.trim()) {
        try { const parsed = JSON.parse(rawTxt); if (!Array.isArray(parsed)) throw new Error('NOT_ARRAY'); arr = parsed; }
        catch { throw new Error(`INVALID_USER_JSON:${rule.target}`); }
      }
    }
    const added = [];
    for (const id of ids) if (!arr.includes(id)) { arr.push(id); added.push(id); }
    if (added.length > 0 || !fs.existsSync(tgt)) writeAtomic(tgt, JSON.stringify(arr, null, 2) + '\n');
    scStats.merged.push({ target: rule.target, added });
  }
  const rootPosix = normSlash(productRoot).replace(/\/+$/, '');
  for (const mt of cfg.mcpTemplates) {
    const tPath = path.join(productRoot, mt.templatePath), cPath = path.join(productRoot, mt.configPath);
    if (fs.existsSync(tPath)) {
      const ph = String(mt.placeholder || '{{PRODUCT_ROOT}}');
      writeAtomic(cPath, fs.readFileSync(tPath, 'utf8').split(ph).join(rootPosix));
    }
  }
  if (!opts.skipDeps && cfg.depBuildSteps.length) {
    const stPath = path.join(productRoot, '.setup-state.json'), st = readJsonSafe(stPath) || { deps: {} };
    for (const dep of cfg.depBuildSteps) {
      const dDir = path.join(productRoot, dep.dir);
      if (!fs.existsSync(dDir)) continue;
      const lkHash = sha256File(path.join(dDir, dep.lockfile || 'package-lock.json')) || sha256File(path.join(dDir, 'package.json'));
      const hasDist = dep.distCheck ? fs.existsSync(path.join(dDir, dep.distCheck)) : true;
      if (opts.rebuild || !hasDist || st.deps?.[dep.dir] !== lkHash) {
        for (const cmd of (dep.commands || [])) {
          const bin = process.platform === 'win32' && cmd[0] === 'npm' ? 'npm.cmd' : cmd[0];
          const r = spawnSync(bin, cmd.slice(1), { cwd: dDir, encoding: 'utf8', shell: process.platform === 'win32' && /\.cmd$/i.test(bin) });
          if (r.status !== 0) throw new Error(`DEP_BUILD_FAILED:${dep.dir}:${r.stderr || r.stdout}`);
        }
        st.deps[dep.dir] = lkHash;
      }
    }
    writeAtomic(stPath, JSON.stringify(st, null, 2) + '\n');
  }
  const envStatus = cfg.envChecks.map((ec) => {
    const okBin = ec.cmd ? spawnSync(ec.cmd, ec.args || ['--version'], { encoding: 'utf8', windowsHide: true }).status === 0 : false;
    const okPath = Array.isArray(ec.paths) ? ec.paths.some((p) => fs.existsSync(p)) : false;
    return { name: ec.name || ec.cmd, ok: okBin || okPath };
  });
  const { curVer, vFile, pending } = getPendingMigrations(productRoot, cfg);
  let ver = curVer;
  const applied = [];
  for (const mig of pending) {
    const runner = "import { pathToFileURL } from 'node:url'; const m = await import(pathToFileURL(process.env.AINF_MIG_FILE).href); if (typeof m.run !== 'function') throw new Error('MIGRATION_MISSING_RUN'); await m.run(process.env.AINF_MIG_ROOT, { cfg: JSON.parse(process.env.AINF_MIG_CFG || '{}') });";
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', runner], {
      cwd: productRoot,
      env: { ...process.env, AINF_MIG_FILE: mig.abs, AINF_MIG_ROOT: productRoot, AINF_MIG_CFG: JSON.stringify(cfg) },
      encoding: 'utf8',
      windowsHide: true
    });
    if (r.status !== 0) throw new Error((r.stderr || r.stdout || `MIGRATION_FAILED:${mig.name}`).trim());
    ver = mig.num;
    writeAtomic(vFile, String(ver));
    applied.push(mig.name);
  }
  return { scaffold: scStats, envStatus, migrationVersion: ver, appliedMigrations: applied };
}

export async function runLocalMigrate(productRoot, opts = {}) {
  const rootAbs = path.resolve(productRoot);
  const cfg = loadDistributionConfig(rootAbs, opts.config || '');
  const { pending } = getPendingMigrations(rootAbs, cfg);
  const targets = [...cfg.managedUserAssets, ...cfg.jsonArrayMerge.map((m) => m.target), ...(pending.length > 0 ? cfg.userDataPaths : [])];
  const backupDir = createBackup(rootAbs, cfg, targets);
  try {
    const res = await applyScaffoldAndMigrations(rootAbs, cfg, opts);
    return { ok: true, mode: 'local-migrate', backupDir, ...res };
  } catch (err) {
    restoreBackup(rootAbs, backupDir, [...cfg.managedUserAssets, ...cfg.jsonArrayMerge.map((m) => m.target)]);
    return { ok: false, mode: 'local-migrate', rolledBack: true, backupDir, error: String(err?.message || err) };
  }
}

async function resolveUpdateStage(cfg, opts) {
  const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ainf-upd-'));
  const src = opts.source ? String(opts.source) : '';
  if (src) {
    const abs = path.resolve(src);
    if (!fs.existsSync(abs)) throw new Error(`SOURCE_NOT_FOUND:${src}`);
    if (fs.statSync(abs).isDirectory()) {
      for (const f of walkFiles(abs)) { const d = path.join(stageDir, f.rel); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(f.abs, d); }
    } else extractZipBuffer(fs.readFileSync(abs), stageDir);
    return stageDir;
  }
  if (cfg.channel.transport === 'git-repo' || (cfg.channel.repo && !cfg.channel.transport.includes('zip'))) {
    runGit(os.tmpdir(), ['clone', '--depth', '1', '--branch', cfg.channel.branch || 'product-release', cfg.channel.repo, stageDir]);
    fs.rmSync(path.join(stageDir, '.git'), { recursive: true, force: true });
    return stageDir;
  }
  if (!cfg.channel.repo) throw new Error('NO_RELEASE_SOURCE_CONFIGURED');
  const tok = cfg.channel.tokenEnvVar ? process.env[cfg.channel.tokenEnvVar] : '';
  const hdrs = { 'User-Agent': 'agentic-product-updater', Accept: 'application/vnd.github+json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) };
  const relRes = await fetch(`https://api.github.com/repos/${cfg.channel.repo}/releases/latest`, { headers: hdrs });
  if (!relRes.ok) throw new Error(`GITHUB_RELEASE_HTTP_${relRes.status}`);
  const relJson = await relRes.json();
  const asset = (relJson.assets || []).find((a) => /\.zip$/i.test(a.name || ''));
  if (!asset) throw new Error('RELEASE_ZIP_ASSET_MISSING');
  const binRes = await fetch(asset.url, { headers: { ...hdrs, Accept: 'application/octet-stream' } });
  if (!binRes.ok) throw new Error(`ASSET_DOWNLOAD_HTTP_${binRes.status}`);
  extractZipBuffer(Buffer.from(await binRes.arrayBuffer()), stageDir);
  return stageDir;
}

export async function runUpdate(productRoot, opts = {}) {
  const rootAbs = path.resolve(productRoot);
  if (!opts.allowDevOverride && (fs.existsSync(path.join(rootAbs, '.brain', 'project-profile.json')) || fs.existsSync(path.join(path.dirname(rootAbs), '.brain', 'project-profile.json')))) {
    return { ok: false, error: 'DEV_WORKSPACE_DETECTED', hint: 'Chay che do local-migrate tren may phat trien.' };
  }
  const cfg = loadDistributionConfig(rootAbs, opts.config || '');
  const curMf = readJsonSafe(path.join(rootAbs, '.agents', 'product-manifest.json'));
  const currentVersion = curMf?.version || cfg.version || '0.0.0';
  let stageDir = '';
  try {
    stageDir = await resolveUpdateStage(cfg, opts);
    const mf = readJsonSafe(path.join(stageDir, '.agents', 'product-manifest.json'));
    if (!mf || !mf.files) throw new Error('MANIFEST_MISSING_OR_INVALID');
    for (const reqDir of (mf.requiredCoreDirs || cfg.requiredCoreDirs)) {
      if (!fs.existsSync(path.join(stageDir, reqDir))) throw new Error(`MISSING_CORE_DIR:${reqDir}`);
    }
    for (const [rel, expectedSha] of Object.entries(mf.files)) {
      const fp = path.join(stageDir, rel);
      if (!fs.existsSync(fp) || sha256File(fp) !== expectedSha) throw new Error(`MANIFEST_HASH_MISMATCH:${rel}`);
    }
    if (opts.check) {
      const cmp = cmpSemver(mf.version, currentVersion);
      return { ok: true, status: cmp > 0 ? 'UPDATE_AVAILABLE' : 'UP_TO_DATE', currentVersion, availableVersion: mf.version };
    }
    const nextCfg = loadDistributionConfig(stageDir);
    const uPrefixes = nextCfg.userDataPaths.map((u) => u.replace(/^\/+|\/+$/g, '').toLowerCase()).filter(Boolean);
    for (const cp of nextCfg.corePaths) {
      const cLow = cp.replace(/^\/+|\/+$/g, '').toLowerCase();
      if (uPrefixes.some((u) => u === cLow || cLow.startsWith(u + '/') || u.startsWith(cLow + '/'))) throw new Error(`CORE_OVERLAPS_USERDATA:${cp}`);
    }
    const migTmp = getPendingMigrations(stageDir, nextCfg);
    const curVer = fs.existsSync(path.join(rootAbs, '.migration_version')) ? (parseInt(fs.readFileSync(path.join(rootAbs, '.migration_version'), 'utf8').trim(), 10) || 0) : 0;
    const hasPendingMig = migTmp.pending.some((m) => m.num > curVer);
    const rollbackTargets = [...new Set([...cfg.corePaths, ...nextCfg.corePaths, ...nextCfg.managedUserAssets, ...nextCfg.jsonArrayMerge.map((m) => m.target)])];
    const backupDir = createBackup(rootAbs, nextCfg, [...rollbackTargets, ...(hasPendingMig ? nextCfg.userDataPaths : [])]);
    try {
      for (const cp of nextCfg.corePaths) {
        const dst = path.join(rootAbs, cp), src = path.join(stageDir, cp);
        if (fs.existsSync(dst)) fs.rmSync(dst, { recursive: true, force: true });
        if (fs.existsSync(src)) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.cpSync(src, dst, { recursive: true }); }
      }
      const res = await applyScaffoldAndMigrations(rootAbs, nextCfg, opts);
      return { ok: true, mode: 'update', previousVersion: currentVersion, version: mf.version, backupDir, ...res };
    } catch (err) {
      restoreBackup(rootAbs, backupDir, rollbackTargets);
      return { ok: false, mode: 'update', rolledBack: true, backupDir, error: String(err?.message || err) };
    }
  } catch (err) {
    return { ok: false, mode: opts.check ? 'check' : 'update', error: String(err?.message || err) };
  } finally { if (stageDir) fs.rmSync(stageDir, { recursive: true, force: true }); }
}

export async function runSmokeTest(sourcePath, opts = {}) {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ainf-smoke-'));
  try {
    const stageZip = fs.mkdtempSync(path.join(os.tmpdir(), 'ainf-smk-s-'));
    if (fs.statSync(sourcePath).isDirectory()) {
      for (const f of walkFiles(sourcePath)) { const d = path.join(stageZip, f.rel); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(f.abs, d); }
    } else extractZipBuffer(fs.readFileSync(sourcePath), stageZip);
    const cfg = loadDistributionConfig(stageZip);
    fs.rmSync(stageZip, { recursive: true, force: true });
    const freshDir = path.join(workDir, 'fresh');
    fs.mkdirSync(freshDir, { recursive: true });
    const freshRes = await runUpdate(freshDir, { source: sourcePath, skipDeps: true });
    if (!freshRes.ok) return { ok: false, stage: 'fresh-install', ...freshRes };
    const upgDir = path.join(workDir, 'upgrade');
    fs.mkdirSync(upgDir, { recursive: true });
    const seedFiles = [];
    for (const ud of cfg.userDataPaths) {
      const f = path.join(upgDir, ud, 'user-note.md');
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, `# User Data ${ud}\nOriginal content kept 100%\n`, 'utf8');
      seedFiles.push({ abs: f, sha: sha256File(f) });
    }
    for (const jm of cfg.jsonArrayMerge) {
      const jf = path.join(upgDir, jm.target);
      writeAtomic(jf, JSON.stringify(['third-party-plugin'], null, 2) + '\n');
    }
    const upgRes = await runUpdate(upgDir, { source: sourcePath, skipDeps: true });
    if (!upgRes.ok) return { ok: false, stage: 'upgrade-preserve', ...upgRes };
    for (const sf of seedFiles) {
      if (sha256File(sf.abs) !== sf.sha) return { ok: false, stage: 'upgrade-preserve', error: `USER_DATA_CORRUPTED:${sf.abs}` };
    }
    for (const jm of cfg.jsonArrayMerge) {
      const arr = readJsonSafe(path.join(upgDir, jm.target));
      if (!Array.isArray(arr) || !arr.includes('third-party-plugin')) return { ok: false, stage: 'json-merge', error: `LOST_USER_ENTRY:${jm.target}` };
    }
    const idemRes = await runLocalMigrate(upgDir, { skipDeps: true });
    if (!idemRes.ok || idemRes.appliedMigrations.length !== 0) return { ok: false, stage: 'idempotency', ...idemRes };
    return { ok: true, freshVersion: freshRes.version, upgradeVersion: upgRes.version, preservedUserFiles: seedFiles.length, idempotent: true };
  } finally { fs.rmSync(workDir, { recursive: true, force: true }); }
}

function parseCli(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const k = a.slice(2), nx = argv[i + 1];
    if (!nx || nx.startsWith('--')) out[k] = true; else { out[k] = nx; i++; }
  }
  return out;
}

if (process.argv[1] && /(?:^|[\\/])product-updater\.mjs$/i.test(process.argv[1])) {
  const args = parseCli(process.argv.slice(2)), cmd = args._[0] || 'update';
  const root = path.resolve(String(args.root || process.cwd()));
  const opts = { ...args, outDir: args['out-dir'], publishGit: Boolean(args['publish-git']), skipDeps: Boolean(args['skip-deps']), allowDevOverride: Boolean(args['allow-dev-override']) };
  let res;
  if (cmd === 'pack') res = runPack(root, opts);
  else if (cmd === 'smoke-test') res = await runSmokeTest(path.resolve(String(args.source || '')), opts);
  else if (cmd === 'local-migrate') res = await runLocalMigrate(root, opts);
  else if (cmd === 'update') res = await runUpdate(root, opts);
  else res = { ok: false, error: `UNKNOWN_CMD:${cmd}` };
  process.stdout.write(JSON.stringify(res, null, 2) + '\n');
  process.exit(res?.ok ? 0 : 1);
}
