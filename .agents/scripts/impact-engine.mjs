// AI-Native Lean Core - Lazy 3-Channel Impact Radar & Shared Contract Parity (0 npm deps, +0ms hot-path)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { normSlash, readJsonSafe, splitMdRow, writeAtomic, withFileLock, parseSubFeatureContracts, redactSecrets } from './core-utils.mjs';
let _auditIntent = null; try { _auditIntent = await import('./audit-intent.mjs'); } catch {}
const CODE_EXT_RE = /\.(?:js|mjs|cjs|ts|tsx|jsx|py|go|rs|dart|kt|kts|swift|java|cs|php|rb|vue|svelte|css|scss|html|sql|prisma|md|json)$/i;
const EXTRA_EXT_RE = /\.(?:html|sql|prisma|md|json)$/i;
const ASSET_EXT_RE = /\.(?:png|jpe?g|gif|webp|svg|ico|woff2?|ttf|eot|otf|pdf|zip|gz|tar|mp[34]|wav|webm|map|lock|sum)$/i;
const EXEC_CODE_RE = /\.(?:js|mjs|cjs|ts|tsx|jsx|py|go|rs|dart|kt|kts|swift|java|cs|php|rb|vue|svelte)$/i;
const SKIP_DIR_RE = /^(?:node_modules|dist|build|out|coverage|\.git|\.save-data|sandbox-data|\.venv|venv|__pycache__|target|vendor|\.next|\.nuxt|archive)$/i;
const HISTORY_HEAD_RE = /^##\s+(?:\d+\.\s*)?(?:Nhật\s*ký|Lịch\s*sử|Changelog|History|Archived|Các\s*Chặng\s*Đã\s*Lưu|Resolved\s*&\s*Dismissed)/i;
const STOPWORDS = new Set('const,let,var,function,return,import,export,default,class,true,false,null,undefined,async,await,try,catch,throw,typeof,instanceof,switch,break,continue,extends,implements,interface,string,number,boolean,any,void,object,Promise,console,module,require,describe,test,expect,assert,from,with,else,for,while,this,super,node_modules,child_process,data-testid,data-test,data-cy,data-qa'.split(','));
const GENERIC_BASE_RE = /^(?:index|main|app|utils|helpers|constants|types|styles|config)\.[a-z0-9]+$/i;
const MAX_BYTES = 131072;
const P1_CODE_RE = /\.(?:js|mjs|cjs|ts|tsx|jsx|py|go|rs|java|kt|kts|swift|dart|cs|php|rb|vue|svelte|css|scss|html|sql|prisma)$/i;
const SQL_SKIP_KW = new Set('select,where,set,values,into,from,join,null,dual,table,if,not,exists,index,view,temp,temporary,or,and,as,on,by,left,right,inner,outer,full,cross'.split(','));
const DOM_EVT_SKIP = new Set('click,change,input,submit,keydown,keyup,keypress,focus,blur,load,resize,scroll,error,close,data,end,exit,message,open,connect,disconnect'.split(','));
const ENV_SKIP = new Set('NODE_ENV,PATH,PORT,HOST,HOME,USERPROFILE,CI,DEBUG,TZ,PWD,TMP,TEMP,TMPDIR,SHELL,LANG'.split(','));
const normRel = (p) => normSlash(String(p || '')).trim().replace(/^\/+/, '').replace(/^\.\//, '');
const readSafe = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };
const isTestPath = (rel) => _auditIntent?.isTestPath ? _auditIntent.isTestPath(rel) : /(?:\.(?:test|spec)\.[a-z0-9]+|(?:^|\/)(?:test_.+\.py|.*_(?:test|spec)\.[a-z0-9]+|[A-Za-z0-9_]+(?:Test|Tests|Spec)\.[a-z0-9]+))$/i.test(normRel(rel));

function parseArchNodesAndEdges(wsRoot) {
  const txt = readSafe(path.join(wsRoot, '.brain', 'docs', 'system-architecture.md')), nodePaths = [], neighbors = new Map();
  for (const ln of (txt.match(/```mermaid\r?\n([\s\S]*?)```/i)?.[1] || '').split(/\r?\n/)) {
    const em = ln.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?:<-->|<-.->|-->|-.->|==>)\s*(?:\|[^|]*\|\s*)?([A-Za-z_][A-Za-z0-9_]*)/);
    if (!em) continue;
    for (const [a, b] of [[em[1], em[2]], [em[2], em[1]]]) { if (!neighbors.has(a)) neighbors.set(a, new Set()); neighbors.get(a).add(b); }
  }
  let inTbl = false, pathIdx = 2;
  for (const raw of txt.replace(/```[\s\S]*?```/g, '').split(/\r?\n/)) {
    const t = raw.trim();
    if (!t.startsWith('|')) { inTbl = false; continue; }
    if (/^\|[\s:\-|]+\|$/.test(t)) continue;
    const cols = splitMdRow(t);
    if (cols.length < 3) { inTbl = false; continue; }
    if (/Node\s*ID/i.test(cols[0].replace(/[*`]/g, ''))) { inTbl = true; pathIdx = Math.max(0, cols.findIndex((c) => /Đường\s*dẫn|Path|File/i.test(c))) || 2; continue; }
    if (!inTbl) continue;
    const nid = [...cols[0].matchAll(/`([^`]+)`/g)].map((m) => m[1].trim())[0] || cols[0].replace(/[*`]/g, '').trim();
    for (const m of (cols[pathIdx] || '').matchAll(/`([^`]+)`/g)) { const p = normRel(m[1]).replace(/\/+$/, ''); if (p && (p.includes('/') || /\.[a-z0-9]+$/i.test(p))) nodePaths.push({ node: nid, prefix: p }); }
  }
  return { nodePaths: nodePaths.sort((a, b) => b.prefix.length - a.prefix.length), neighbors };
}

const matchDeclaredNode = (rel, nodePaths) => {
  const n = normRel(rel);
  for (const np of nodePaths) if (n === np.prefix || n.startsWith(np.prefix + '/')) return np.node;
  return null;
};
const mapFileToNode = (rel, nodePaths) => {
  const hit = matchDeclaredNode(rel, nodePaths);
  if (hit) return hit;
  const segs = normRel(rel).split('/'); return segs.length > 2 ? `${segs[0]}/${segs[1]}` : (segs.length > 1 ? segs[0] : 'unknown');
};

/** Parse optional 4-column Shared Contracts pointer table from system-architecture.md. */
export function parseSharedContracts(wsRoot) {
  const txt = readSafe(path.join(wsRoot, '.brain', 'docs', 'system-architecture.md'));
  if (!txt) return { contracts: [] };
  const contracts = []; let inFence = false, foundSec = false, inTbl = false;
  for (const raw of txt.split(/\r?\n/)) {
    const t = raw.trim();
    if (t.startsWith('```')) { inFence = !inFence; continue; }
    if (inFence) continue;
    if (/^##\s+/.test(t)) { foundSec = /(?:Hợp\s*Đồng\s*Dùng\s*Chung|Shared\s*Contracts)/i.test(t); inTbl = false; continue; }
    if (!foundSec || !t.startsWith('|')) { if (inTbl && !t.startsWith('|')) break; continue; }
    if (/^\|[\s:\-|]+\|$/.test(t) || splitMdRow(t).length < 4) continue;
    const cols = splitMdRow(t), c0Clean = cols[0].replace(/[*`]/g, '').trim();
    if (/^Node\s*ID$/i.test(c0Clean)) { inTbl = false; continue; }
    if (/^(?:Hợp\s*đồng|Contract)$/i.test(c0Clean)) { inTbl = true; continue; }
    if (!inTbl) continue;
    const token = cols[0].match(/`([^`]+)`/)?.[1]?.trim() || c0Clean, type = cols[1].replace(/[*`]/g, '').trim().toUpperCase(), files = [], nodes = [], c3 = cols[3] || '';
    for (const m of cols[2].matchAll(/`([^`]+)`/g)) { const v = normRel(m[1]); if (v) (v.includes('/') || /\.[a-z0-9]+$/i.test(v) ? files : nodes).push(v); }
    const features = [...new Set([...c3.matchAll(/\b((?:F-\d+(?:\.\d+)?)|(?:BR-\d+))\b/gi)].map((m) => m[1].toUpperCase()))];
    const tests = [...new Set([...[...c3.matchAll(/\b((?:T|C)\d+|FH-\d+)\b/gi)].map((m) => m[1].toUpperCase()), ...[...c3.matchAll(/`([^`]+\.(?:test|spec)\.[a-z0-9]+)`/gi)].map((m) => normRel(m[1]))])];
    contracts.push({ name: c0Clean, token, type, files: [...new Set(files)], nodes: [...new Set(nodes)], features, tests });
  }
  return { contracts };
}

function stripJsonc(raw) {
  let out = '', q = false, esc = false, lc = false, bc = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i], n = raw[i + 1];
    if (lc) { if (c === '\n') { lc = false; out += c; } } else if (bc) { if (c === '*' && n === '/') { bc = false; i++; } }
    else if (q) { out += c; esc = !esc && c === '\\'; if (!esc && c === '"') q = false; }
    else if (c === '"') { q = true; out += c; } else if (c === '/' && n === '/') { lc = true; i++; } else if (c === '/' && n === '*') { bc = true; i++; } else out += c;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

export function loadProjectAliases(wsRoot, prof = {}) {
  const aliases = {}, psr4 = {}; let goModule = '';
  const readCfg = (rel, d = 0) => {
    const txt = d <= 1 ? readSafe(path.join(wsRoot, rel)) : ''; if (!txt) return {};
    try {
      const o = JSON.parse(stripJsonc(txt));
      if (typeof o?.extends === 'string' && o.extends.startsWith('.')) {
        const p = readCfg(normRel(path.posix.join(path.posix.dirname(normRel(rel)), o.extends.endsWith('.json') ? o.extends : `${o.extends}.json`)), d + 1);
        return { ...p, ...o, compilerOptions: { ...(p.compilerOptions || {}), ...(o.compilerOptions || {}) } };
      }
      return o;
    } catch { return {}; }
  };
  for (const cfgRel of ['tsconfig.json', 'jsconfig.json']) {
    const co = readCfg(cfgRel)?.compilerOptions || {}, base = normRel(co.baseUrl || '');
    for (const [k, arr] of Object.entries(co.paths || {})) {
      const tgt = Array.isArray(arr) ? String(arr[0] || '') : ''; if (!tgt) continue;
      const ak = k.endsWith('/*') ? k.slice(0, -1) : k.replace(/\*$/, ''), tv = normRel(tgt.endsWith('/*') ? tgt.slice(0, -1) : tgt.replace(/\*$/, ''));
      const full = (base && base !== '.' ? normRel(`${base}/${tv}`) : tv) + (tgt.endsWith('/*') && !tv.endsWith('/') ? '/' : '');
      if (ak && full) aliases[ak] = full;
    }
  }
  const pubM = readSafe(path.join(wsRoot, 'pubspec.yaml')).match(/^\s*name\s*:\s*['"]?([A-Za-z0-9_]+)['"]?/m); if (pubM) aliases[`package:${pubM[1]}/`] = 'lib/';
  const goM = readSafe(path.join(wsRoot, 'go.mod')).match(/^\s*module\s+([^\s\r\n]+)/m); if (goM) goModule = goM[1].trim();
  for (const [ns, dir] of Object.entries(readJsonSafe(path.join(wsRoot, 'composer.json'))?.autoload?.['psr-4'] || {})) psr4[ns] = normRel(Array.isArray(dir) ? dir[0] : dir);
  return { aliases: Object.assign(aliases, prof?.invariants?.pathAliases || {}), goModule, psr4 };
}

function walkPartitionFiles(wsRoot, prof, onFile, blindMeta = null) {
  const walk = (abs, rel) => {
    let st; try { st = fs.lstatSync(abs); } catch { return; }
    if (st.isSymbolicLink()) return;
    if (st.isFile()) {
      const nRel = normRel(rel); if (/\.min\./i.test(nRel) || ASSET_EXT_RE.test(nRel)) return;
      if (blindMeta) blindMeta.totalP1Files++;
      if (!CODE_EXT_RE.test(nRel)) { if (blindMeta) { const e = path.extname(nRel).toLowerCase() || '(no-ext)'; blindMeta.unsupportedExtMap[e] = (blindMeta.unsupportedExtMap[e] || 0) + 1; } return; }
      if (st.size > MAX_BYTES) { if (blindMeta && blindMeta.skippedLargeFiles.length < 20) blindMeta.skippedLargeFiles.push({ file: nRel, bytes: st.size }); return; }
      onFile(abs, nRel); return;
    }
    if (st.isDirectory()) for (const e of fs.readdirSync(abs, { withFileTypes: true })) if (!e.isSymbolicLink() && !SKIP_DIR_RE.test(e.name)) walk(path.join(abs, e.name), rel ? `${rel}/${e.name}` : e.name);
  };
  for (const p1 of (Array.isArray(prof?.partition1Paths) ? prof.partition1Paths : [])) walk(path.join(wsRoot, p1), normRel(p1));
}

function supplementP1Extras(wsRoot, bufMap, prof, blindMeta = null) {
  let added = 0;
  walkPartitionFiles(wsRoot, prof, (abs, nRel) => { if (added < 200 && EXTRA_EXT_RE.test(nRel) && !bufMap.has(nRel)) { try { bufMap.set(nRel, fs.readFileSync(abs, 'utf8')); added++; } catch {} } }, blindMeta);
}

function buildPriorityBufferMap(wsRoot, prof, targetFiles, contracts, nodePaths, neighbors, blindMeta = null) {
  const bufMap = new Map(), allFiles = [], t0 = Date.now();
  walkPartitionFiles(wsRoot, prof, (abs, rel) => allFiles.push({ rel, abs }), blindMeta);
  const contractFiles = new Set(contracts.flatMap((c) => c.files)), touchedNodes = new Set(targetFiles.map((f) => mapFileToNode(f, nodePaths)));
  const neighborNodes = new Set([...touchedNodes].flatMap((n) => [...(neighbors.get(n) || [])]));
  const prio = (rel) => contractFiles.has(rel) ? 0 : (touchedNodes.has(mapFileToNode(rel, nodePaths)) ? 1 : (neighborNodes.has(mapFileToNode(rel, nodePaths)) ? 2 : 3));
  allFiles.sort((a, b) => prio(a.rel) - prio(b.rel));
  let truncated = false;
  for (const f of allFiles) { if (bufMap.size >= 2000 || (bufMap.size > 100 && Date.now() - t0 > 250)) { truncated = true; break; } try { bufMap.set(f.rel, fs.readFileSync(f.abs, 'utf8')); } catch {} }
  if (blindMeta && truncated) blindMeta.truncated = true;
  return { bufMap, truncated };
}

function buildProjContext(allKeys, bufMap, aliasMeta) {
  const pyTop = new Set(), javaPkgs = new Set(), csNs = new Set(), swiftTargets = new Set();
  for (const k of allKeys) {
    if (k.endsWith('.py')) { const s = k.split('/'); pyTop.add(s[0] === 'src' && s[1] ? s[1] : s[0].replace(/\.py$/, '')); }
    if (k.endsWith('.swift')) { const s = k.split('/'); const idx = s.indexOf('Sources'); if (idx >= 0 && s[idx + 1]) swiftTargets.add(s[idx + 1]); else if (s.length > 1) swiftTargets.add(s[s.length - 2]); }
  }
  for (const [f, txt] of bufMap) {
    if (/\.(?:java|kt|kts)$/i.test(f)) { const m = txt.match(/^\s*package\s+([A-Za-z0-9_.]+)/m); if (m) javaPkgs.add(m[1].split('.').slice(0, 2).join('.')); }
    else if (f.endsWith('.cs')) { const m = txt.match(/^\s*namespace\s+([A-Za-z0-9_.]+)/m); if (m) csNs.add(m[1].split('.').slice(0, 2).join('.')); }
  }
  return { ...aliasMeta, aliasKeys: Object.entries(aliasMeta.aliases || {}).sort((a, b) => b[0].length - a[0].length), pyTop, javaPkgs, csNs, swiftTargets };
}

function extractImportsForFile(rel, content, bufKeys, ctxOrAliases, tracker = null) {
  const projCtx = ctxOrAliases?.aliasKeys ? ctxOrAliases : { aliasKeys: Object.entries(ctxOrAliases || {}).sort((a, b) => b[0].length - a[0].length), pyTop: new Set(), javaPkgs: new Set(), csNs: new Set(), swiftTargets: new Set(), goModule: '', psr4: {} };
  const refs = new Set(), ext = path.extname(rel).toLowerCase(), dir = path.posix.dirname(rel), rawSpecs = [];
  const pushSpec = (s, kind = 'js', conf = 'EXACT') => { if (s) rawSpecs.push({ s: String(s).trim(), kind, conf }); };
  const addDyn = (expr) => { if (tracker && !isTestPath(rel) && tracker.dynamicImports.length < 20) tracker.dynamicImports.push({ file: rel, expr: String(expr).trim().slice(0, 64) }); };
  const addUnres = (sp) => { if (tracker && !isTestPath(rel) && tracker.unresolvedInternal.length < 20) tracker.unresolvedInternal.push({ file: rel, spec: String(sp).slice(0, 80) }); };
  const addHit = (target, conf = 'EXACT') => { refs.add(target); if (tracker) { tracker.resolvedInternal++; const ek = `${rel}->${target}`; if (tracker.edgeConf.get(ek) !== 'EXACT') tracker.edgeConf.set(ek, conf); } };
  if (/\.(?:js|mjs|cjs|ts|tsx|jsx|vue|svelte)$/i.test(ext)) {
    for (const m of content.matchAll(/(?:import|export)\s+(?:[^'"\n]*\s+from\s+)?['"]([^'"]+)['"]/g)) { const lp = content.slice(content.lastIndexOf('\n', m.index) + 1, m.index); if (!/\$\{/.test(m[1]) && (lp.match(/`/g)?.length || 0) % 2 === 0) pushSpec(m[1], 'js'); }
    for (const m of content.matchAll(/\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) pushSpec(m[1], 'js');
    if (tracker) for (const m of content.matchAll(/(?:^|[^\w.$])(?:import|require)\s*\(\s*(`[^`\r\n]*\$\{[^}\r\n]+\}[^`\r\n]*`|[^'"`\s)][^()\r\n]{0,60})\s*\)/g)) {
      const pre = content.slice(Math.max(0, m.index - 40), m.index); if (!/^\?/.test(m[1]) && !/\/\/[^\r\n]*$/.test(pre) && !/\/\*[\s\S]*$/.test(pre)) addDyn(m[1]);
    }
  } else if (ext === '.py') {
    for (const m of content.matchAll(/^\s*from\s+(\.+[a-zA-Z0-9_.]*|[a-zA-Z0-9_.]+)\s+import\b/gm)) pushSpec(m[1], 'py');
    for (const m of content.matchAll(/^\s*import\s+([a-zA-Z0-9_.]+)/gm)) pushSpec(m[1], 'py');
    if (tracker) for (const m of content.matchAll(/\b(?:importlib\.import_module|__import__)\s*\(\s*(f?['"][^'"\r\n]*\{[^}\r\n]+\}[^'"\r\n]*['"]|[^'"\s)][^()\r\n]{0,60})/g)) addDyn(m[1]);
  } else if (ext === '.dart') { for (const m of content.matchAll(/^\s*(?:import|export|part)\s+['"]([^'"]+)['"]/gm)) pushSpec(m[1], 'dart'); }
  else if (ext === '.java' || ext === '.kt' || ext === '.kts') { for (const m of content.matchAll(/^\s*import\s+(?:static\s+)?([A-Za-z0-9_.*]+)/gm)) pushSpec(m[1], 'jvm'); }
  else if (ext === '.swift') { for (const m of content.matchAll(/^\s*import\s+(?:struct|class|enum|func|var|let\s+)?([A-Za-z0-9_]+)/gm)) pushSpec(m[1], 'swift', 'HEURISTIC'); }
  else if (ext === '.cs') { for (const m of content.matchAll(/^\s*using\s+(?:static\s+)?([A-Za-z0-9_.]+)\s*;/gm)) pushSpec(m[1], 'cs', 'HEURISTIC'); }
  else if (ext === '.php') {
    for (const m of content.matchAll(/^\s*use\s+([A-Za-z0-9_\\]+)/gm)) pushSpec(m[1], 'php_ns');
    for (const m of content.matchAll(/\b(?:require|include)(?:_once)?\s*(?:\(\s*)?['"]([^'"]+)['"]/g)) pushSpec(m[1], 'php_rel');
    if (tracker) for (const m of content.matchAll(/\b(?:require|include)(?:_once)?\s*(?:\(\s*)?([^'"\s;][^;\r\n]{0,60}\$[^;\r\n]{0,60})/g)) addDyn(m[1]);
  } else if (ext === '.rb') {
    for (const m of content.matchAll(/^\s*require_relative\s*\(?\s*['"]([^'"]+)['"]/gm)) pushSpec(m[1], 'rb_rel');
    for (const m of content.matchAll(/^\s*require\s*\(?\s*['"]([^'"]+)['"]/gm)) pushSpec(m[1], 'rb_req');
    if (tracker) for (const m of content.matchAll(/^\s*require(?:_relative)?\s*\(?\s*(['"][^'"\r\n]*#\{[^}\r\n]+\}[^'"\r\n]*['"])/gm)) addDyn(m[1]);
  } else if (ext === '.css' || ext === '.scss') { for (const m of content.matchAll(/@import\s+['"]([^'"]+)['"]/g)) pushSpec(m[1], 'js'); }
  else if (ext === '.html') { for (const m of content.matchAll(/<(?:script|link)\b[^>]*(?:src|href)\s*=\s*['"]([^'"]+)['"]/gi)) pushSpec(m[1], 'js'); }
  else if (ext === '.md') {
    for (const m of content.matchAll(/`([a-zA-Z0-9_./-]+\.(?:mjs|js|cjs|ts|tsx|jsx|py|go|rs|dart|kt|java|cs|php|rb|css|scss|html|sql|prisma|json|md|vue|svelte))`/g)) pushSpec(m[1], 'doc');
    for (const m of content.matchAll(/(?:^|\s|\]\()(\.\.?\/[a-zA-Z0-9_./-]+\.[a-z0-9]+)/gm)) pushSpec(m[1], 'doc');
    for (const m of content.matchAll(/\bnode\s+([.\w/\\-]+\.mjs)\b/g)) pushSpec(m[1], 'doc');
  } else if (ext === '.json') { for (const m of content.matchAll(/"([a-zA-Z0-9_./-]+\.(?:mjs|js|cjs|ts|tsx|jsx|py|dart|css|html|md|json|sql|prisma))"/g)) pushSpec(m[1], 'doc'); }
  else if (ext === '.go' || ext === '.rs') { for (const m of content.matchAll(/(?:"([a-zA-Z0-9_./-]+)"|\b(?:mod|use\s+crate::)\s*([a-zA-Z0-9_:]+))/g)) pushSpec(m[1] ? m[1] : ('./' + m[2].replace(/::/g, '/') + ext), ext === '.go' ? 'go' : 'rs'); }

  for (const { s: spRaw, kind, conf } of rawSpecs) {
    let sp = normSlash(spRaw).split(/[?#]/)[0];
    if (!sp || /^(?:https?:|node:|bun:|data:|dart:)/i.test(sp)) { if (tracker && sp) tracker.externalIgnored++; continue; }
    let aliased = false;
    for (const [ak, av] of projCtx.aliasKeys) if (sp.startsWith(ak)) { sp = normRel(av) + sp.slice(ak.length); aliased = true; break; }
    if (kind === 'js' || kind === 'doc') {
      const isInternal = aliased || sp.startsWith('.') || sp.startsWith('/');
      if (kind === 'js' && !isInternal && !bufKeys.has(normRel(sp))) { if (tracker) tracker.externalIgnored++; continue; }
      const c = sp.startsWith('.') ? normRel(path.posix.join(dir, sp)) : normRel(sp); let matched = false;
      if (bufKeys.has(c)) { addHit(c, conf); matched = true; }
      for (const sx of ['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '/index.js', '/index.mjs', '/index.ts']) if (bufKeys.has(c + sx)) { addHit(c + sx, conf); matched = true; }
      if (!matched && kind === 'doc' && (sp.includes('/') || !GENERIC_BASE_RE.test(path.posix.basename(sp)))) { const suf = '/' + normRel(sp).replace(/^\.\//, ''); for (const k of bufKeys) if (k === normRel(sp) || k.endsWith(suf)) { addHit(k, conf); matched = true; } }
      if (!matched && kind === 'js' && isInternal) addUnres(spRaw);
    } else if (kind === 'py') {
      const dots = sp.match(/^\.+/)?.[0]?.length || 0, mod = sp.slice(dots).replace(/\./g, '/'), top = sp.replace(/^\.+/, '').split('.')[0];
      if (!dots && !projCtx.pyTop.has(top)) { if (tracker) tracker.externalIgnored++; continue; }
      let base = dir; for (let i = 1; i < dots; i++) base = path.posix.dirname(base);
      const cands = dots ? [normRel(path.posix.join(base, mod))] : [normRel(mod), normRel(`src/${mod}`)]; let matched = false;
      for (const c of cands) for (const sx of ['.py', '/__init__.py']) if (bufKeys.has(c + sx)) { addHit(c + sx, conf); matched = true; }
      if (!matched && dots) addUnres(spRaw);
    } else if (kind === 'dart') {
      if (spRaw.startsWith('package:') && !aliased) { if (tracker) tracker.externalIgnored++; continue; }
      const c = sp.startsWith('.') ? normRel(path.posix.join(dir, sp)) : normRel(sp);
      if (bufKeys.has(c)) addHit(c, conf); else addUnres(spRaw);
    } else if (kind === 'go') {
      const gm = projCtx.goModule, sub = sp.startsWith('./') || sp.startsWith('../') ? normRel(path.posix.join(dir, sp)) : (gm && sp.startsWith(gm + '/') ? normRel(sp.slice(gm.length + 1)) : '');
      if (!sub) { if (tracker) tracker.externalIgnored++; continue; }
      let matched = false; for (const k of bufKeys) if (k.endsWith('.go') && (k === sub || k.startsWith(sub + '/'))) { addHit(k, conf); matched = true; }
      if (!matched) addUnres(spRaw);
    } else if (kind === 'rs') {
      const c = sp.startsWith('.') ? normRel(path.posix.join(dir, sp)) : normRel(sp); let matched = false;
      for (const hit of [c, c.replace(/\.rs$/, '/mod.rs')]) if (bufKeys.has(hit)) { addHit(hit, conf); matched = true; }
      if (!matched && !sp.startsWith('./')) { if (tracker) tracker.externalIgnored++; } else if (!matched) addUnres(spRaw);
    } else if (kind === 'jvm') {
      if (![...projCtx.javaPkgs].some((p) => sp.startsWith(p + '.'))) { if (tracker) tracker.externalIgnored++; continue; }
      const pp = sp.replace(/\.\*$/, '').replace(/\./g, '/'); let matched = false;
      for (const k of bufKeys) if (/\.(?:java|kt|kts)$/i.test(k) && (sp.endsWith('.*') ? k.includes('/' + pp + '/') : (k.endsWith('/' + pp + '.java') || k.endsWith('/' + pp + '.kt')))) { addHit(k, sp.endsWith('.*') ? 'HEURISTIC' : 'EXACT'); matched = true; }
      if (!matched) addUnres(spRaw);
    } else if (kind === 'swift') {
      if (!projCtx.swiftTargets.has(sp)) { if (tracker) tracker.externalIgnored++; continue; }
      for (const k of bufKeys) if (k.endsWith('.swift') && k.split('/').includes(sp)) addHit(k, 'HEURISTIC');
    } else if (kind === 'cs') {
      if (![...projCtx.csNs].some((p) => sp === p || sp.startsWith(p + '.'))) { if (tracker) tracker.externalIgnored++; continue; }
      for (const k of bufKeys) if (k.endsWith('.cs') && k.includes('/' + sp.replace(/\./g, '/') + '/')) addHit(k, 'HEURISTIC');
    } else if (kind === 'php_ns' || kind === 'php_rel') {
      let matched = false;
      if (kind === 'php_rel') { const c = normRel(path.posix.join(dir, sp)); if (bufKeys.has(c)) { addHit(c, 'EXACT'); matched = true; } else addUnres(spRaw); }
      else { for (const [ns, nd] of Object.entries(projCtx.psr4 || {})) if (sp.startsWith(ns)) { const c = normRel(path.posix.join(nd, sp.slice(ns.length).replace(/\\/g, '/') + '.php')); if (bufKeys.has(c)) { addHit(c, 'EXACT'); matched = true; } } if (!matched && tracker) tracker.externalIgnored++; }
    } else if (kind === 'rb_rel' || kind === 'rb_req') {
      const base = kind === 'rb_rel' ? normRel(path.posix.join(dir, sp)) : normRel(sp); let matched = false;
      for (const c of (kind === 'rb_rel' ? [base, `${base}.rb`] : [`lib/${base}.rb`, `app/models/${base}.rb`, `app/services/${base}.rb`])) if (bufKeys.has(c)) { addHit(c, 'EXACT'); matched = true; }
      if (!matched) { if (kind === 'rb_rel') addUnres(spRaw); else if (tracker) tracker.externalIgnored++; }
    }
  }
  return refs;
}

const iterMdActiveLines = (content, fn) => {
  let inFence = false, inHist = false;
  const lines = String(content || '').replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i], t = ln.trim();
    if (t.startsWith('```')) { inFence = !inFence; continue; }
    if (!inFence && /^##\s+/.test(t)) inHist = HISTORY_HEAD_RE.test(t);
    if (!inHist) { const scanTxt = inFence ? ln : [...ln.matchAll(/`([^`]+)`/g)].map((m) => m[1]).join(' '); if (scanTxt) fn(i, scanTxt); }
  }
};

function extractDiffTokens(wsRoot, files, bufMap, mode = 'pre') {
  const rawLines = [];
  if (files.length) {
    const hasGit = fs.existsSync(path.join(wsRoot, '.git'));
    const r = hasGit ? spawnSync('git', ['diff', '-U0', 'HEAD', '--', ...files], { cwd: wsRoot, encoding: 'utf8', windowsHide: true, maxBuffer: 512 * 1024, timeout: 6000 }) : { status: -1, stdout: '' };
    if (r.status === 0 && (r.stdout || '').trim()) {
      for (const ln of r.stdout.replace(/\r\n/g, '\n').split('\n')) if ((ln.startsWith('+') && !ln.startsWith('+++')) || (ln.startsWith('-') && !ln.startsWith('---'))) rawLines.push(ln.slice(1));
    } else if (!(mode === 'post' && hasGit && r.status === 0)) {
      for (const f of files.filter((x) => bufMap.has(x) || fs.existsSync(path.join(wsRoot, x)))) {
        const txt = bufMap.get(f) ?? readSafe(path.join(wsRoot, f));
        if (f.endsWith('.md')) iterMdActiveLines(txt, (_, s) => rawLines.push(s)); else rawLines.push(...txt.replace(/\r\n/g, '\n').split('\n'));
      }
    }
  }
  const tokens = new Set(), seamTokens = new Set(), rxList = [
    /(?:var\(\s*|[\s{;])(--[a-z][a-z0-9_-]{3,})(?=\s*[,):])/g, /\bdata-[a-z][a-z0-9-]{2,}\b/g,
    /['"`](\/(?:api|v\d+)\/[a-zA-Z0-9/_-]+)['"`]|ipc(?:Main\.handle|Renderer\.invoke)\(\s*['"]([^'"]+)['"]/g,
    /\b[a-z][a-z0-9_]{5,47}\b/g, /\b[a-z][a-zA-Z]{6,}(?:Mode|Theme|Color|Tone|Token|State|Type|Key|Id)\b/g, /\b[A-Z][A-Z0-9]*_[A-Z0-9_]{1,46}\b/g
  ];
  for (const ln of rawLines) {
    for (let i = 0; i < rxList.length; i++) { const rx = rxList[i]; rx.lastIndex = 0; for (const m of ln.matchAll(rx)) { const tok = (m[1] || m[2] || m[0] || '').trim(); if (tok && !STOPWORDS.has(tok) && (!/^[a-z0-9_]+$/.test(tok) || tok.includes('_'))) { tokens.add(tok); if (i < 3) seamTokens.add(tok); } } }
    for (const [rx, fn] of SEAM_RX) { rx.lastIndex = 0; for (const m of ln.matchAll(rx)) { const t = fn(m); if (t) { tokens.add(t); seamTokens.add(t); } } }
  }
  return { tokens: [...new Set([...seamTokens, ...tokens])].slice(0, 40), seamTokens };
}

function extractSubFileAnchors(content, matchTerms, ext) {
  const lines = String(content || '').replace(/\r\n/g, '\n').split('\n'), hitLines = [], terms = [...new Set(matchTerms.filter(Boolean))];
  if (!terms.length) return [];
  const recHit = (i, ln) => { const t = terms.find((k) => ln.includes(k)); if (t) hitLines.push({ i, t }); };
  if (ext === '.md') iterMdActiveLines(content, recHit); else for (let i = 0; i < lines.length; i++) recHit(i, lines[i]);
  const isMd = ext === '.md', isJson = ext === '.json', isCss = /\.(?:css|scss)$/i.test(ext), maxWalk = isJson ? 30 : (isMd ? lines.length : 60);
  const secRe = isMd ? /^#{1,4}\s+(.+)$|^\s*\d+\.\s+\*\*([^*]+)\*\*/ : (isJson ? /^\s*"([^"]+)"\s*:\s*[\[{]/ : (isCss ? /^\s*([^{};/*][^{};]{0,79}?)\s*\{/ : /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:(?:function|class|def|fn|func|pub\s+fn|impl|CREATE\s+TABLE|ALTER\s+TABLE)\s+([\w.]+)|(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>)/));
  const anchors = [], seen = new Set();
  for (const { i: h, t } of hitLines) {
    if (anchors.length >= 4) break;
    let section = '(top-level)';
    for (let k = h; k >= Math.max(0, h - maxWalk); k--) { const m = lines[k]?.match(secRe); if (m) { section = (m[1] || m[2] || '').trim().slice(0, 80); break; } }
    const key = section === '(top-level)' ? `top:${Math.floor(h / 10)}` : section;
    if (seen.has(key)) continue;
    seen.add(key); anchors.push({ line: h + 1, section, token: t.slice(0, 48) });
  }
  return anchors;
}

/** Walk standard test directories + colocated test files inside partition buffers (max 300 files). */
function scanTestFiles(wsRoot, bufMap, prof = null) {
  const testMap = new Map();
  for (const [k, v] of bufMap) if (isTestPath(k)) testMap.set(k, v);
  const addFile = (abs, rel) => {
    if (testMap.size >= 300 || testMap.has(rel) || !isTestPath(rel)) return;
    let st; try { st = fs.lstatSync(abs); } catch { return; }
    if (!st.isSymbolicLink() && st.isFile() && st.size <= MAX_BYTES) try { testMap.set(rel, fs.readFileSync(abs, 'utf8')); } catch {}
  };
  const walkT = (abs, rel) => {
    let st; try { st = fs.lstatSync(abs); } catch { return; }
    if (st.isSymbolicLink() || testMap.size >= 300) return;
    if (st.isFile()) { addFile(abs, normRel(rel)); return; }
    if (st.isDirectory()) for (const e of fs.readdirSync(abs, { withFileTypes: true })) if (!e.isSymbolicLink() && !SKIP_DIR_RE.test(e.name)) walkT(path.join(abs, e.name), rel ? `${rel}/${e.name}` : e.name);
  };
  const roots = ['', ...(prof?.topology === 'A' && prof?.productDir ? [normRel(prof.productDir)] : [])];
  for (const r of roots) for (const td of ['tests', 'test', '__tests__', 'spec']) { const rel = r ? `${r}/${td}` : td; if (fs.existsSync(path.join(wsRoot, rel))) walkT(path.join(wsRoot, rel), rel); }
  if (bufMap.size === 0 && prof?.partition1Paths) walkPartitionFiles(wsRoot, prof, addFile);
  try { for (const e of fs.readdirSync(wsRoot, { withFileTypes: true })) if (e.isFile()) addFile(path.join(wsRoot, e.name), normRel(e.name)); } catch {}
  return testMap;
}

/** Bounded N-hop BFS over revAdj returning reachable test file paths (excludes seed targets themselves if non-test). */
function bfsRelatedTests(seeds, testFileSet, revAdj, maxDepth = 6) {
  const found = [], seen = new Set(seeds), q = [...seeds].map((f) => ({ f, d: 0 }));
  for (let i = 0; i < q.length; i++) {
    const { f, d } = q[i];
    if (testFileSet.has(f) && !found.includes(f)) found.push(f);
    if (d >= maxDepth) continue;
    for (const imp of (revAdj.get(f) || [])) {
      if (testFileSet.has(imp) && !found.includes(imp)) found.push(imp);
      if (!seen.has(imp)) { seen.add(imp); q.push({ f: imp, d: d + 1 }); }
    }
  }
  return found;
}

function recordImpactStats(wsRoot, res) {
  const telDir = path.join(wsRoot, '.brain', 'telemetry'), locksPath = path.join(telDir, 'locks.json'), WIN = 12096e5, now = Date.now();
  if (!fs.existsSync(telDir)) return;
  try {
    withFileLock(locksPath + '.lock', () => {
      const cur = readJsonSafe(locksPath) || { schemaVersion: 1, activeBuildLocks: {}, approvedPlans: {} };
      const st = cur.impactStats || { runs: 0, truncatedCount: 0, omissionRuns: 0, undeclaredEvents: [], undeclaredCount: 0 };
      const evMap = new Map();
      if (Array.isArray(st.undeclaredEvents)) for (const e of st.undeclaredEvents) if (e?.tok && Number(e.ts || 0) >= now - WIN) evMap.set(e.tok, Number(e.ts));
      for (const u of (res.undeclaredContracts || [])) if (u?.token) evMap.set(u.token, now);
      const uEvents = [...evMap.entries()].map(([tok, ts]) => ({ tok, ts })).slice(-50);
      cur.impactStats = { runs: (st.runs || 0) + 1, truncatedCount: (st.truncatedCount || 0) + (res.truncated ? 1 : 0), omissionRuns: (st.omissionRuns || 0) + (res.omissionCandidates?.length ? 1 : 0), undeclaredEvents: uEvents, undeclaredCount: uEvents.length, lastElapsedMs: res.elapsedMs || 0, updatedAtMs: now };
      writeAtomic(locksPath, JSON.stringify(cur, null, 2));
    });
  } catch {}
}

const ESC_RE = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SEAM_RX = [
  [/(?:process\.env\.|import\.meta\.env\.)([A-Z][A-Z0-9_]{1,40})|(?:os\.(?:getenv|environ\.get)|Platform\.environment\[|ENV\[)\s*\(?\s*['"]([A-Z][A-Z0-9_]{1,40})['"]/g, (m) => { const k = m[1] || m[2]; return k && !ENV_SKIP.has(k) ? `ENV:${k}` : ''; }],
  [/^\s*model\s+([A-Z][A-Za-z0-9_]{1,40})\s*\{|\bprisma\.([a-z][A-Za-z0-9_]{1,40})\./gm, (m) => `SCHEMA:${(m[1] || m[2]).toLowerCase()}`],
  [/\b(?:CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?|ALTER\s+TABLE|INSERT\s+INTO|FROM|JOIN|UPDATE)\s+[`"\[]?([a-zA-Z_][a-zA-Z0-9_]{2,40})/g, (m) => !SQL_SKIP_KW.has(m[1].toLowerCase()) ? `SCHEMA:${m[1].toLowerCase()}` : ''],
  [/\.(?:emit|on|once|publish|subscribe)\(\s*['"]([a-zA-Z0-9:._-]{3,48})['"]/g, (m) => !DOM_EVT_SKIP.has(m[1].toLowerCase()) ? `EVENT:${m[1]}` : '']
];
function summarizeCovAndBlind(wsRoot, prof, bufMap, testMap, revAdj, blindMeta, tracker, nodePaths, contracts) {
  const testFileSet = new Set(testMap.keys()), testIds = new Set(), nodeFilesMap = new Map(), declared = [...new Set(nodePaths.map((x) => x.node))];
  for (const txt of testMap.values()) for (const m of txt.matchAll(/\b((?:T|C)\d+|FH-\d+|BR-\d+)\b/gi)) testIds.add(m[1].toUpperCase());
  for (const f of bufMap.keys()) { if (testFileSet.has(f)) continue; const n = matchDeclaredNode(f, nodePaths) || (declared.length ? null : mapFileToNode(f, nodePaths)); if (n && n !== 'unknown') { if (!nodeFilesMap.has(n)) nodeFilesMap.set(n, []); nodeFilesMap.get(n).push(f); } }
  const nodes = [], zeroTestNodes = [];
  for (const node of (declared.length ? declared : [...nodeFilesMap.keys()])) {
    const nFiles = nodeFilesMap.get(node) || [], execFiles = nFiles.filter((f) => EXEC_CODE_RE.test(f)), impTests = bfsRelatedTests(nFiles, testFileSet, revAdj, 6);
    const cTests = contracts.filter((c) => c.nodes.includes(node) || c.files.some((cf) => nFiles.includes(cf))).flatMap((c) => c.tests).filter((t) => testIds.has(t) || testFileSet.has(t) || fs.existsSync(path.join(wsRoot, t)));
    const relCount = impTests.length || cTests.length, via = impTests.length ? 'IMPORT' : (cTests.length ? 'CONTRACT_ANCHOR' : 'NONE'), status = execFiles.length === 0 ? 'DOCS_ONLY' : (relCount > 0 ? 'COVERED' : 'UNTESTED');
    if (status === 'UNTESTED') zeroTestNodes.push(node);
    nodes.push({ node, files: nFiles.length, relatedTests: relCount, via, status });
  }
  const fmRaw = readSafe(path.join(wsRoot, '.brain', 'docs', 'feature-map.md')), brGap = fmRaw && /\bBR-\d+\b/i.test(fmRaw) && _auditIntent?.computeBrTestGaps ? _auditIntent.computeBrTestGaps(wsRoot, fmRaw, prof, { testIds, testFiles: testFileSet }) : null;
  const totalP1 = blindMeta.totalP1Files || bufMap.size, impTotal = tracker.resolvedInternal + tracker.unresolvedInternal.length, unsupportedExtCount = Object.values(blindMeta.unsupportedExtMap).reduce((a, b) => a + b, 0);
  const blindSpots = { unresolvedInternalCount: tracker.unresolvedInternal.length, unresolvedInternal: tracker.unresolvedInternal.slice(0, 10), dynamicImportCount: tracker.dynamicImports.length, dynamicImports: tracker.dynamicImports.slice(0, 8), unsupportedExtCount, unsupportedExtSummary: Object.fromEntries(Object.entries(blindMeta.unsupportedExtMap).slice(0, 10)), skippedLargeCount: blindMeta.skippedLargeFiles.length, skippedLargeFiles: blindMeta.skippedLargeFiles.slice(0, 8), truncated: Boolean(blindMeta.truncated) };
  const reasons = [...(blindSpots.truncated ? ['TRUNCATED'] : []), ...(blindSpots.unresolvedInternalCount ? ['UNRESOLVED_INTERNAL'] : []), ...(blindSpots.dynamicImportCount ? ['DYNAMIC_IMPORT'] : []), ...(blindSpots.unsupportedExtCount ? ['UNSUPPORTED_EXT'] : []), ...(blindSpots.skippedLargeCount ? ['SKIPPED_LARGE'] : [])];
  return {
    confidence: reasons.length ? 'HEURISTIC' : 'EXACT', confidenceReasons: reasons, blindSpots,
    coverage: { totalP1Files: totalP1, scannedFiles: bufMap.size, scanCoveragePct: totalP1 ? Math.round((bufMap.size / totalP1) * 1000) / 10 : 100, importEdges: impTotal, resolvedInternalImports: tracker.resolvedInternal, externalIgnoredImports: tracker.externalIgnored, importResolutionPct: impTotal ? Math.round((tracker.resolvedInternal / impTotal) * 1000) / 10 : 100, truncated: Boolean(blindMeta.truncated) },
    nodeTestCoverage: { totalNodes: nodes.length, testedNodes: nodes.filter((n) => n.status === 'COVERED').length, zeroTestNodes: zeroTestNodes.slice(0, 12), nodes: nodes.slice(0, 24), brSummary: brGap ? { totalActive: brGap.activeRules.length, covered: brGap.coveredCount, uncovered: brGap.uncovered.slice(0, 12) } : null }
  };
}

const normPlanKey = (s, fb) => String(s || '').trim().toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || fb;
export async function resolveConvMeta(env = process.env) {
  const cid = String(env.ANTIGRAVITY_CONVERSATION_ID || '').trim(), convId = cid ? cid.slice(0, 6).toLowerCase() : '', addr = String(env.ANTIGRAVITY_LS_ADDRESS || '').trim(), tok = String(env.ANTIGRAVITY_CSRF_TOKEN || '').trim();
  if (!addr || !tok || !cid) return { convId, convTitle: '' };
  try {
    const r = await fetch(`http://${addr}/product.v1.ConversationService/GetConversation`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Connect-Protocol-Version': '1', 'x-antigravity-csrf-token': tok }, body: JSON.stringify({ conversationId: cid }), signal: AbortSignal.timeout(800) });
    if (!r.ok) return { convId, convTitle: '' };
    const j = await r.json(), c = j?.conversation || j || {};
    return { convId, convTitle: redactSecrets(String(c.annotations?.title || c.state?.summary || '').trim()).slice(0, 48) };
  } catch { return { convId, convTitle: '' }; }
}
function writeImpactHighlight(wsRoot, out, opts = {}) {
  const telDir = path.join(wsRoot, '.brain', 'telemetry'), statePath = path.join(telDir, 'audit-state.json'), nowMs = Date.now();
  if (opts.readonly || !fs.existsSync(telDir)) return;
  const bs = out.blindSpots || {}, bsDet = { u: Number(bs.unresolvedInternalCount || 0), d: Number(bs.dynamicImportCount || 0), l: Number(bs.skippedLargeCount || 0), x: Number(bs.unsupportedExtCount || 0), t: out.truncated ? 1 : 0 }, bCount = bsDet.u + bsDet.d + bsDet.l + bsDet.x + bsDet.t;
  if (bCount > 0) bsDet.s = [...(bs.unresolvedInternal || []).map((i) => `u:${path.posix.basename(String(i.file || ''))}`), ...(bs.dynamicImports || []).map((i) => `d:${path.posix.basename(String(i.file || ''))}`), ...(bs.skippedLargeFiles || []).map((i) => `l:${path.posix.basename(String(i.file || ''))}`), ...Object.keys(bs.unsupportedExtSummary || {}).map((e) => `x:${e}`)].filter((v, idx, a) => v.length > 2 && a.indexOf(v) === idx).map((v) => redactSecrets(v)).slice(0, 6);
  const touched = (out.touchedNodes || []).filter((n) => n && n !== 'unknown').map((n) => redactSecrets(String(n))).slice(0, 6);
  const cands = out.omissionCandidates || [], pickNodes = (fn, ex) => [...new Set(cands.filter(fn).map((c) => c.node).filter((n) => n && n !== 'unknown' && !ex.includes(n)))].map((n) => redactSecrets(String(n))).slice(0, 6);
  const ripple = pickNodes((c) => (c.confidence || 'EXACT') === 'EXACT', touched), heuristic = pickNodes((c) => c.confidence === 'HEURISTIC', [...touched, ...ripple]);
  const untested = (out.nodeTestCoverage?.zeroTestNodes || (out.untestedTargetSeam ? touched : []) || []).map((n) => redactSecrets(String(n))).slice(0, 8);
  const fbLbl = out.mode === 'discover' ? 'Rà tổng thể' : (out.mode === 'post' ? 'Vừa sửa' : (touched[0] || path.posix.basename((out.files || [])[0] || 'plan')));
  const convId = normPlanKey(opts.convId, '').slice(0, 6), convTitle = redactSecrets(String(opts.convTitle || '').trim()).slice(0, 48);
  const planLabel = redactSecrets(String(opts.label || '').trim()).slice(0, 48) || fbLbl, planKey = normPlanKey(opts.planKey || ((out.mode === 'pre' && convId) ? `${convId}-${planLabel}` : planLabel), out.mode || 'pre');
  const subP = {}; for (const [sk, ok, lim] of [['touchedSubs', 'affectedSubFeatures', 12], ['rippleSubs', 'rippleSubs', 12], ['heuristicSubs', 'heuristicSubs', 12], ['sharedGroups', 'sharedGroups', 6]]) if (Array.isArray(out[ok]) && out[ok].length) subP[sk] = out[ok].map((x) => redactSecrets(String(x))).slice(0, lim);
  const entry = { planKey, planLabel, ...(convId ? { convId } : {}), ...(convTitle ? { convTitle } : {}), mode: out.mode || 'pre', touchedNodes: touched, rippleNodes: ripple, heuristicNodes: heuristic, untestedNodes: untested, ...subP, unmappedCount: Number(out.archDrift?.unmappedFiles?.length || (out.verticalDrifts || []).filter((d) => d.type === 'UNMAPPED_P1_CODE').length || 0), blindSpotCount: bCount, ...(bCount > 0 ? { blindSpotDetail: bsDet } : {}), updatedAt: new Date(nowMs + 25200000).toISOString().slice(11, 16), updatedAtMs: nowMs };
  try { withFileLock(statePath + '.lock', () => {
    const prev = readJsonSafe(statePath) || {}, pIh = prev.impactHighlight, oldLbl = pIh?.planLabel || (pIh?.mode === 'post' ? 'Vừa sửa' : (pIh?.mode === 'discover' ? 'Rà tổng thể' : 'Phiên trước'));
    const rawOld = Array.isArray(pIh?.plans) ? pIh.plans : (pIh?.touchedNodes ? [{ planKey: pIh.planKey || normPlanKey(oldLbl, pIh.mode || 'prev'), planLabel: oldLbl, ...pIh }] : []);
    if (out.mode === 'pre' && convId && rawOld.some((x) => x && x.convId === convId && x.mode === 'post' && (!x.updatedAtMs || nowMs - Number(x.updatedAtMs) <= 86400000))) return;
    const mPre = (out.mode === 'post' && !opts.label && !opts.planKey) ? (['pre', 'post'].map((m) => rawOld.find((x) => x && x.mode === m && x.planKey !== 'thay-doi-cuc-bo' && x.planKey !== 'prev' && (!convId || !x.convId || x.convId === convId) && (!touched.length || (x.touchedNodes || []).some((n) => touched.includes(n))))).find(Boolean) || null) : null;
    if (mPre) { const preSnap = _auditIntent?.buildPreSnap?.(mPre) || null; Object.assign(entry, { planKey: mPre.planKey, planLabel: mPre.planLabel, ...(!entry.convId && mPre.convId ? { convId: mPre.convId } : {}), ...(!entry.convTitle && mPre.convTitle ? { convTitle: mPre.convTitle } : {}), ...(preSnap ? { preSnap } : {}) }); }
    const effConv = normPlanKey(entry.convId || convId, '').slice(0, 6), seenKey = new Set([entry.planKey]), seenConv = new Set(effConv ? [effConv] : []);
    const plans = [entry, ...rawOld.filter((x) => x && x.planKey !== entry.planKey && !(effConv && x.convId === effConv) && !(out.mode === 'post' && (x.planKey === 'thay-doi-cuc-bo' || (x.planKey === 'prev' && x.mode === 'post'))) && (!x.updatedAtMs || nowMs - Number(x.updatedAtMs) <= 86400000)).map(({ plans: _drop, ...r }) => r).sort((a, b) => Number(b.updatedAtMs || 0) - Number(a.updatedAtMs || 0)).filter((x) => { const xk = String(x.planKey || ''), xc = normPlanKey(x.convId, '').slice(0, 6); if ((xk && seenKey.has(xk)) || (xc && seenConv.has(xc))) return false; if (xk) seenKey.add(xk); if (xc) seenConv.add(xc); return true; })].slice(0, 5);
    writeAtomic(statePath, JSON.stringify({ ...prev, schemaVersion: prev.schemaVersion || 1, impactHighlight: plans.length <= 1 ? entry : { ...entry, plans } }, null, 2));
  }); } catch {}
}

export function formatGateImpactWarnings(imp) {
  if (!imp) return [];
  return [
    ...(imp.omissionCandidates || []).slice(0, 5).map((c) => `IMPACT_OMISSION_RISK:${c.node}:${c.file}(${c.reason})`),
    ...(imp.undeclaredContracts || []).slice(0, 3).map((u) => `UNDECLARED_SHARED_CONTRACT:${u.token}:${u.nodes.join(',')}`),
    ...(imp.untestedTargetSeam && (imp.files || []).some((f) => EXEC_CODE_RE.test(f)) ? [`TEST_SHIELD_GAP:UNTESTED_SEAM:${(imp.touchedNodes || []).slice(0, 3).join(',') || 'target'}`] : [])
  ];
}

/** Discover hidden cross-node contracts, node test coverage, blindSpots & Level-1 archDraft/Drift. */
export function discoverContracts(wsRoot, opts = {}) {
  const t0 = Date.now(), prof = opts.prof || readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {};
  const { nodePaths, neighbors } = parseArchNodesAndEdges(wsRoot), { contracts } = parseSharedContracts(wsRoot);
  const blindMeta = { totalP1Files: 0, skippedLargeFiles: [], unsupportedExtMap: {}, truncated: false };
  let bufMap;
  if (opts.p1BufferMap instanceof Map) { bufMap = new Map(opts.p1BufferMap); supplementP1Extras(wsRoot, bufMap, prof, blindMeta); }
  else ({ bufMap } = buildPriorityBufferMap(wsRoot, prof, [], contracts, nodePaths, neighbors, blindMeta));
  const testMap = scanTestFiles(wsRoot, bufMap, prof), bufKeys = new Set(bufMap.keys()), testFileSet = new Set(testMap.keys());
  const allKeys = new Set([...bufKeys, ...testFileSet]), revAdj = new Map(), fwdAdj = new Map();
  const tracker = { resolvedInternal: 0, externalIgnored: 0, unresolvedInternal: [], dynamicImports: [], edgeConf: new Map() };
  const projCtx = buildProjContext(allKeys, bufMap, loadProjectAliases(wsRoot, prof));
  for (const [k, txt] of [...bufMap, ...testMap]) {
    const refs = extractImportsForFile(k, txt, allKeys, projCtx, tracker);
    fwdAdj.set(k, refs);
    for (const ref of refs) { if (!revAdj.has(ref)) revAdj.set(ref, new Set()); revAdj.get(ref).add(k); }
  }
  const contractPaired = new Set(), declaredTokens = new Set(contracts.map((c) => c.token).filter(Boolean));
  for (const c of contracts) for (let i = 0; i < c.files.length; i++) for (let j = i + 1; j < c.files.length; j++) contractPaired.add([c.files[i], c.files[j]].sort().join('|'));
  const nodeOfFile = new Map(), nodeFilesMap = new Map(), untestedNodes = [], draftGroups = new Map(), unmappedFiles = [];
  for (const f of bufKeys) {
    const dec = matchDeclaredNode(f, nodePaths), n = dec || mapFileToNode(f, nodePaths);
    nodeOfFile.set(f, n);
    if (!testFileSet.has(f)) {
      if (n && n !== 'unknown') { if (!nodeFilesMap.has(n)) nodeFilesMap.set(n, []); nodeFilesMap.get(n).push(f); }
      if (nodePaths.length > 0 && !dec && P1_CODE_RE.test(f)) unmappedFiles.push(f);
      const segs = f.split('/'), gId = (segs.length > 2 ? `${segs[0]}_${segs[1]}` : segs[0]).replace(/[^A-Za-z0-9_]/g, '_') || 'root';
      if (!draftGroups.has(gId)) draftGroups.set(gId, { id: gId, pathPrefix: segs.length > 2 ? `${segs[0]}/${segs[1]}` : segs[0], files: [] });
      draftGroups.get(gId).files.push(f);
    }
  }
  const pairCounts = new Map();
  if (!opts.skipGitLog && fs.existsSync(path.join(wsRoot, '.git'))) {
    const gl = spawnSync('git', ['log', '--no-renames', '--first-parent', '--name-only', '--pretty=format:__COMMIT__', '-n', '30'], { cwd: wsRoot, encoding: 'utf8', windowsHide: true, maxBuffer: 512 * 1024, timeout: 1500 });
    if (gl.status === 0 && gl.stdout) for (const blk of gl.stdout.split('__COMMIT__')) {
      const cFiles = [...new Set(blk.split(/\r?\n/).map(normRel).filter((f) => bufKeys.has(f) && !testFileSet.has(f)))];
      if (cFiles.length < 2 || cFiles.length > 15) continue;
      for (let i = 0; i < cFiles.length; i++) for (let j = i + 1; j < cFiles.length; j++) {
        const [a, b] = [cFiles[i], cFiles[j]].sort(), na = nodeOfFile.get(a) || 'unknown', nb = nodeOfFile.get(b) || 'unknown';
        if (na === nb || na === 'unknown' || nb === 'unknown' || contractPaired.has(`${a}|${b}`) || revAdj.get(a)?.has(b) || revAdj.get(b)?.has(a)) continue;
        const pk = `${a}|${b}`, rec = pairCounts.get(pk) || { files: [a, b], nodes: [na, nb], coChanges: 0 };
        rec.coChanges++; pairCounts.set(pk, rec);
      }
    }
  }
  const coChangePairs = [...pairCounts.values()].filter((p) => p.coChanges >= 3).sort((a, b) => b.coChanges - a.coChanges).slice(0, 10);
  const litMap = new Map(), litRx = [[/(?:var\(\s*|[\s{;])(--[a-z][a-z0-9_-]{3,})(?=\s*[,):])/g, (m) => m[1]], [/['"`](\/(?:api|v\d+)\/[a-zA-Z0-9/_-]+)['"`]/g, (m) => m[1]], [/ipc(?:Main\.handle|Renderer\.invoke)\(\s*['"]([^'"]+)['"]/g, (m) => m[1]], [/#([0-9a-fA-F]{6})\b/g, (m) => `#${m[1].toLowerCase()}`], ...SEAM_RX];
  for (const [f, txt] of bufMap) {
    if (f.endsWith('.md') || testFileSet.has(f)) continue;
    const node = nodeOfFile.get(f) || 'unknown'; if (node === 'unknown') continue;
    for (const [rx, fn] of litRx) { rx.lastIndex = 0; for (const m of txt.matchAll(rx)) { const tok = String(fn(m) || '').trim(); if (!tok || declaredTokens.has(tok)) continue; const rec = litMap.get(tok) || { token: tok, files: new Set(), nodes: new Set() }; rec.files.add(f); rec.nodes.add(node); litMap.set(tok, rec); } }
  }
  const literalSeams = [...litMap.values()].filter((r) => r.files.size >= 2 && r.files.size <= 8 && r.nodes.size >= 2).map((r) => ({ token: r.token, nodes: [...r.nodes], files: [...r.files] })).slice(0, 10);
  for (const [node, nFiles] of nodeFilesMap) if (bfsRelatedTests(nFiles, testFileSet, revAdj, 6).length === 0) untestedNodes.push({ node, fileCount: nFiles.length, sampleFiles: nFiles.slice(0, 3) });
  const draftNodes = [...draftGroups.values()].sort((a, b) => b.files.length - a.files.length).slice(0, 15).map((g) => ({ id: g.id, pathPrefix: g.pathPrefix, fileCount: g.files.length, sampleFiles: g.files.slice(0, 3) }));
  const draftIdSet = new Set(draftNodes.map((d) => d.id)), fileToDraft = new Map(); for (const g of draftGroups.values()) if (draftIdSet.has(g.id)) for (const f of g.files) fileToDraft.set(f, g.id);
  const dEdgeMap = new Map(), uEdgeMap = new Map();
  for (const [src, tgts] of fwdAdj) {
    if (testFileSet.has(src)) continue;
    const ds = fileToDraft.get(src), dtList = [...tgts].filter((t) => !testFileSet.has(t));
    const ns = matchDeclaredNode(src, nodePaths);
    for (const tgt of dtList) {
      const dt = fileToDraft.get(tgt); if (ds && dt && ds !== dt) { const ek = `${ds}->${dt}`; dEdgeMap.set(ek, (dEdgeMap.get(ek) || 0) + 1); }
      const nt = matchDeclaredNode(tgt, nodePaths); if (ns && nt && ns !== nt && !neighbors.get(ns)?.has(nt)) { const uk = `${ns}->${nt}`; uEdgeMap.set(uk, (uEdgeMap.get(uk) || 0) + 1); }
    }
  }
  const draftEdges = [...dEdgeMap.entries()].map(([k, w]) => { const [from, to] = k.split('->'); return { from, to, weight: w }; }).sort((a, b) => b.weight - a.weight).slice(0, 20);
  const undocumentedEdges = [...uEdgeMap.entries()].map(([k, w]) => { const [from, to] = k.split('->'); return { from, to, weight: w }; }).sort((a, b) => b.weight - a.weight).slice(0, 10);
  const archDraft = { nodes: draftNodes, edges: draftEdges, mermaid: ['flowchart LR', ...draftNodes.map((n) => `  ${n.id}["${n.pathPrefix} (${n.fileCount})"]`), ...draftEdges.map((e) => `  ${e.from} --> ${e.to}`)].join('\n'), nodeTableRows: draftNodes.map((n) => `| \`${n.id}\` | P1 | \`${n.pathPrefix}\` | Module (${n.fileCount} files) |`) };
  const draftContractRows = [...literalSeams.slice(0, 3).map((s) => `| \`${s.token}\` | Literal Seam | ${s.files.slice(0, 4).map((f) => `\`${f}\``).join(', ')} | \`F-xx\` (Chờ gắn test) |`), ...coChangePairs.slice(0, 2).map((p) => `| \`cochange_${path.posix.basename(p.files[0], path.extname(p.files[0]))}\` | Git Co-Change (${p.coChanges}x) | ${p.files.map((f) => `\`${f}\``).join(', ')} | \`F-xx\` (Chờ gắn test) |`)];
  const covRes = summarizeCovAndBlind(wsRoot, prof, bufMap, testMap, revAdj, blindMeta, tracker, nodePaths, contracts);
  return { ok: true, mode: 'discover', coChangePairs, literalSeams, untestedNodes: untestedNodes.slice(0, 10), draftContractRows, ...covRes, archDraft, archDrift: { unmappedFiles: unmappedFiles.slice(0, 30), undocumentedEdges }, elapsedMs: Date.now() - t0 };
}

/** Compute 3-channel cross-node impact, coverage/blindSpots, confidence & sub-file anchors. */
export function computeImpact(wsRoot, opts = {}) {
  if (opts.mode === 'discover' || opts.discover) return discoverContracts(wsRoot, opts);
  const t0 = Date.now(), mode = opts.mode === 'post' ? 'post' : 'pre';
  const prof = opts.prof || readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {};
  const p1List = (Array.isArray(prof.partition1Paths) ? prof.partition1Paths : []).map(normRel).filter(Boolean);
  let files = (Array.isArray(opts.files) ? opts.files : []).map(normRel).filter(Boolean);
  const emptyOut = { ok: true, mode, files: [], touchedNodes: [], matchedContracts: [], omissionCandidates: [], coEditedSiblings: [], undeclaredContracts: [], affectedFeatures: [], affectedRules: [], affectedBlueprints: [], verticalDrifts: [], relatedTests: [], untestedTargetSeam: false, confidence: 'EXACT', truncated: false };
  if (mode === 'post' && files.length === 0) {
    if (!fs.existsSync(path.join(wsRoot, '.git'))) return { ...emptyOut, elapsedMs: Date.now() - t0 };
    const gs = spawnSync('git', ['status', '--porcelain'], { cwd: wsRoot, encoding: 'utf8', windowsHide: true, timeout: 6000 });
    if (gs.status === 0 && gs.stdout) files = gs.stdout.split(/\r?\n/).filter((l) => l.length > 3).map((l) => {
      const p = l.slice(3).trim().replace(/^"(.*)"$/, '$1'); return normRel(p.includes(' -> ') ? p.split(' -> ').pop() : p);
    }).filter((f) => p1List.length === 0 || p1List.some((p1) => f === p1 || f.startsWith(p1 + '/')));
    if (files.length === 0 || files.length > 20) return { ...emptyOut, elapsedMs: Date.now() - t0 };
  }
  const { nodePaths, neighbors } = parseArchNodesAndEdges(wsRoot), { contracts } = parseSharedContracts(wsRoot);
  const blindMeta = { totalP1Files: 0, skippedLargeFiles: [], unsupportedExtMap: {}, truncated: false };
  let bufMap, truncated = false;
  if (opts.p1BufferMap) { bufMap = new Map(opts.p1BufferMap); supplementP1Extras(wsRoot, bufMap, prof, blindMeta); }
  else ({ bufMap, truncated } = buildPriorityBufferMap(wsRoot, prof, files, contracts, nodePaths, neighbors, blindMeta));
  const testMap = scanTestFiles(wsRoot, bufMap, prof), testFileSet = new Set(testMap.keys());
  const targetSet = new Set(files), touchedNodes = [...new Set(files.map((f) => mapFileToNode(f, nodePaths)))], bufKeys = new Set(bufMap.keys()), allKeys = new Set([...bufKeys, ...testFileSet]), revAdj = new Map();
  const tracker = { resolvedInternal: 0, externalIgnored: 0, unresolvedInternal: [], dynamicImports: [], edgeConf: new Map() };
  const projCtx = buildProjContext(allKeys, bufMap, loadProjectAliases(wsRoot, prof));
  for (const [k, txt] of [...bufMap, ...testMap]) for (const ref of extractImportsForFile(k, txt, allKeys, projCtx, tracker)) { if (!revAdj.has(ref)) revAdj.set(ref, new Set()); revAdj.get(ref).add(k); }
  const candMap = new Map(), coMap = new Map(), touchedSetNodes = new Set(touchedNodes);
  const addCand = (f, reason, hop, terms = [], prio = 2, conf = 'EXACT') => { if (testFileSet.has(f)) return; const p = candMap.get(f); if (!p || prio < p.prio) candMap.set(f, { file: f, node: mapFileToNode(f, nodePaths), reason, hop, confidence: conf, terms: [...new Set([...(p?.terms || []), ...terms])], prio }); else p.terms = [...new Set([...p.terms, ...terms])]; };
  const addCo = (f, reason, hop, terms = [], conf = 'EXACT') => { if (testFileSet.has(f)) return; const p = coMap.get(f); if (!p) coMap.set(f, { file: f, node: mapFileToNode(f, nodePaths), reason, hop, confidence: conf, terms: [...new Set(terms)] }); else p.terms = [...new Set([...p.terms, ...terms])]; };
  const hop1 = [], termOf = (p) => { const b = path.posix.basename(p); return b.replace(/\.[^.]+$/, '').length >= 3 ? b.replace(/\.[^.]+$/, '') : b; };
  for (const t of targetSet) for (const imp of (revAdj.get(t) || [])) {
    if (imp === t || testFileSet.has(imp)) continue;
    const ec = tracker.edgeConf.get(`${imp}->${t}`) || 'EXACT';
    if (targetSet.has(imp)) addCo(imp, 'REVERSE_IMPORT', 1, [termOf(t)], ec); else { addCand(imp, 'REVERSE_IMPORT', 1, [termOf(t)], 1, ec); hop1.push(imp); }
  }
  for (const b of hop1) for (const c of (revAdj.get(b) || [])) if (!targetSet.has(c) && !hop1.includes(c) && !testFileSet.has(c)) addCand(c, 'REVERSE_IMPORT', 2, [termOf(b)], 3, tracker.edgeConf.get(`${c}->${b}`) || 'EXACT');
  const matchedContracts = [], featSet = new Set(), testSet = new Set();
  for (const ct of contracts) {
    if (!ct.files.some((cf) => targetSet.has(cf))) continue;
    matchedContracts.push({ name: ct.name, type: ct.type, files: ct.files, features: ct.features, tests: ct.tests });
    ct.features.forEach((f) => featSet.add(f)); ct.tests.forEach((t) => testSet.add(t));
    for (const sf of ct.files) if (targetSet.has(sf)) addCo(sf, 'CONTRACT_SIBLING', 1, [ct.token], 'EXACT'); else addCand(sf, 'CONTRACT_SIBLING', 1, [ct.token], 0, 'EXACT');
  }
  for (const tf of bfsRelatedTests(targetSet, testFileSet, revAdj, 6)) testSet.add(tf);
  const { tokens: diffTokens, seamTokens } = extractDiffTokens(wsRoot, files, bufMap, mode), undeclaredContracts = [];
  for (const tok of diffTokens) {
    const needle = tok.replace(/^(?:ENV|SCHEMA|EVENT):/, ''), isPref = needle !== tok, nRx = isPref ? new RegExp(`(?<![\\w])${ESC_RE(needle)}(?![\\w])`) : null, hits = [];
    for (const [f, txt] of bufMap) {
      if (testFileSet.has(f)) continue;
      let m = false; if (f.endsWith('.md')) iterMdActiveLines(txt, (_, s) => { if (nRx ? nRx.test(s) : s.includes(tok)) m = true; }); else if (nRx ? nRx.test(txt) : txt.includes(tok)) m = true;
      if (m) hits.push(f);
    }
    if (hits.length > 0 && hits.length <= 15) {
      for (const f of hits) if (!targetSet.has(f) && !touchedSetNodes.has(mapFileToNode(f, nodePaths))) addCand(f, 'TOKEN_MIRROR', 1, [needle], 2, 'HEURISTIC');
      const codeHits = hits.filter((f) => !f.endsWith('.md')), hitNodes = [...new Set(codeHits.map((f) => mapFileToNode(f, nodePaths)).filter((n) => n && n !== 'unknown'))];
      if (seamTokens.has(tok) && hitNodes.length >= 2 && undeclaredContracts.length < 5 && !contracts.some((ct) => ct.token === tok || ct.token === needle || ct.name === tok)) undeclaredContracts.push({ token: tok, nodes: hitNodes, files: codeHits.slice(0, 8) });
    }
  }
  const sortFn = (a, b) => a.prio - b.prio || (Number(touchedSetNodes.has(a.node)) - Number(touchedSetNodes.has(b.node))) || a.file.localeCompare(b.file);
  const diffNeedles = diffTokens.map((dt) => dt.replace(/^(?:ENV|SCHEMA|EVENT):/, ''));
  const attachAnchors = (item) => {
    const txt = bufMap.get(item.file) ?? readSafe(path.join(wsRoot, item.file)), terms = [...new Set([...item.terms, ...diffNeedles.filter((dt) => txt.includes(dt))])];
    return { file: item.file, node: item.node, reason: item.reason, hop: item.hop, confidence: item.confidence || 'EXACT', ...(item.reason === 'TOKEN_MIRROR' ? { tokens: item.terms } : {}), anchors: extractSubFileAnchors(txt, terms, path.extname(item.file).toLowerCase()) };
  };
  const candsArr = [...candMap.values()].sort(sortFn).slice(0, 12), subImp = _auditIntent?.buildSubFeatureImpact?.(wsRoot, files, candsArr, bufMap, { mode, matchedContracts, prof, diffTestIds: opts.diffTestIds }) || {}, vLinks = subImp.vLinks || _auditIntent?.traceVerticalLinks?.(wsRoot, files, bufMap, { mode, matchedContracts, prof }) || {};
  for (const f of (vLinks.affectedFeatures || [])) featSet.add(f);
  for (const t of (vLinks.brTestAnchors || [])) testSet.add(t);
  const covRes = summarizeCovAndBlind(wsRoot, prof, bufMap, testMap, revAdj, blindMeta, tracker, nodePaths, contracts);
  const out = { ok: true, mode, files, touchedNodes, matchedContracts, omissionCandidates: candsArr.map(attachAnchors), coEditedSiblings: [...coMap.values()].slice(0, 12).map(attachAnchors), undeclaredContracts, affectedFeatures: [...featSet], affectedSubFeatures: subImp.touchedSubs || vLinks.affectedSubFeatures || [], rippleSubs: subImp.rippleSubs || [], heuristicSubs: subImp.heuristicSubs || [], sharedGroups: subImp.sharedGroups || vLinks.sharedGroups || [], affectedRules: vLinks.affectedRules || [], affectedBlueprints: vLinks.affectedBlueprints || [], verticalDrifts: vLinks.verticalDrifts || [], relatedTests: [...testSet], untestedTargetSeam: testSet.size === 0 && (candMap.size > 0 || matchedContracts.length > 0), ...covRes, truncated, elapsedMs: Date.now() - t0 };
  if (opts.recordStats === true && mode === 'post') recordImpactStats(wsRoot, out);
  if (!opts.readonly && ((mode === 'post' && opts.recordStats === true) || opts.recordHighlight === true)) writeImpactHighlight(wsRoot, out, opts);
  return out;
}
/** Validate Shared Contracts table rows against files, SSoT tokens, and test anchors. */
export function checkContractParity(wsRoot, prof = null, opts = {}) {
  try {
    const { contracts } = parseSharedContracts(wsRoot), findings = []; if (!contracts.length) return { ok: true, findings };
    const p = prof || readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {}, bufMap = opts.p1BufferMap instanceof Map ? opts.p1BufferMap : new Map();
    const testMap = scanTestFiles(wsRoot, bufMap, p), testIds = new Set();
    for (const txt of testMap.values()) for (const m of txt.matchAll(/\b((?:T|C)\d+|FH-\d+|BR-\d+)\b/gi)) testIds.add(m[1].toUpperCase());
    for (const ct of contracts) {
      const existing = ct.files.filter((f) => bufMap.has(f) || fs.existsSync(path.join(wsRoot, f)) || (findings.push({ severity: 'P2', ruleId: 'CONTRACT_STALE', file: '.brain/docs/system-architecture.md', detail: `Hợp đồng '${ct.name}' trỏ tệp không tồn tại: ${f}` }), false));
      const cTxt = existing[0] ? (bufMap.get(existing[0]) ?? readSafe(path.join(wsRoot, existing[0]))) : '';
      if (existing[0] && ct.token && !cTxt.includes(ct.token)) findings.push({ severity: 'P2', ruleId: 'CONTRACT_STALE', file: existing[0], detail: `Hợp đồng '${ct.name}' thiếu khóa '${ct.token}' trong SSoT ${existing[0]}` });
      if (!ct.tests.some((t) => testIds.has(t) || testMap.has(t) || fs.existsSync(path.join(wsRoot, t)))) findings.push({ severity: 'P2', ruleId: 'CONTRACT_NO_TEST_ANCHOR', file: '.brain/docs/system-architecture.md', detail: `Hợp đồng '${ct.name}' chưa có bài test bảo vệ hợp lệ` });
    }
    return { ok: findings.length === 0, findings };
  } catch { return { ok: true, findings: [] }; }
}
/** Check fast (<1ms) whether a workspace contains any real Partition 1 source code file (distinguishes Brownfield vs Greenfield). */
function hasAnyP1Code(wsRoot, prof) {
  const roots = (Array.isArray(prof?.partition1Paths) ? prof.partition1Paths : []).map(normRel).filter(Boolean);
  if (prof?.topology === 'A' && prof?.productDir) roots.push(normRel(prof.productDir));
  for (const r of [...new Set(roots)]) {
    const stack = [path.join(wsRoot, r)];
    while (stack.length) { const cur = stack.pop(); let st; try { st = fs.lstatSync(cur); } catch { continue; } if (st.isSymbolicLink()) continue; if (st.isFile()) { if (P1_CODE_RE.test(cur) && !isTestPath(cur)) return true; continue; } if (st.isDirectory()) for (const e of fs.readdirSync(cur, { withFileTypes: true })) if (!e.isSymbolicLink() && !SKIP_DIR_RE.test(e.name) && !/^(?:tests?|__tests__|spec)$/i.test(e.name)) stack.push(path.join(cur, e.name)); }
  }
  return false;
}
/** Evaluate full framework readiness (docs, Shared Contracts, verifyCommands, risk-tiered baseline tests) for Brownfield & upgraded repos. */
export function evaluateProjectReadiness(wsRoot, profIn = null, docAuditIn = null) {
  const prof = profIn || readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {}, ver = String(prof.frameworkVersion || ''), hasP1Code = hasAnyP1Code(wsRoot, prof);
  const isSelfFw = prof.frameworkRoot === '.' || fs.existsSync(path.join(wsRoot, 'resources', 'hooks-store', 'scripts', 'ai-native-cli.mjs'));
  const isLab = /(?:^|[/\\])(?:[^/\\]*-lab|sandbox-lab)(?:$|[/\\])/i.test(wsRoot);
  if (isSelfFw || isLab || !hasP1Code) return { schemaVersion: 1, status: 'READY', targetVersion: ver, verifiedVersion: ver, riskTier: hasP1Code ? 'standard' : 'greenfield', isBrownfield: hasP1Code, missing: [] };
  const mods = Array.isArray(prof.modules) ? prof.modules : [], isSoftware = mods.includes('mod-software') || prof.topology !== 'A';
  const fmRaw = readSafe(path.join(wsRoot, '.brain', 'docs', 'feature-map.md')), archRaw = readSafe(path.join(wsRoot, '.brain', 'docs', 'system-architecture.md'));
  const pRoots = [wsRoot, ...(prof.topology === 'A' && prof.productDir ? [path.join(wsRoot, prof.productDir)] : [])];
  const hasHighRisk = prof.productScope === 'commercial' || prof.productScope === 'public' || /\bBR-\d+\b/i.test(fmRaw) || pRoots.some((r) => ['auth', 'billing', 'prisma', 'migrations'].some((d) => fs.existsSync(path.join(r, d)) || fs.existsSync(path.join(r, 'src', d))));
  const riskTier = !isSoftware ? 'workflow_only' : (hasHighRisk ? 'high' : 'standard'), missing = [];
  if (docAuditIn) {
    for (const g of (docAuditIn.gaps || [])) missing.push({ code: 'DOC_GAP', label: `${path.posix.basename(String(g.doc || ''))} (${g.reason})` });
    for (const a of (docAuditIn.advisory || [])) if (a.status === 'UPGRADE_HINT') missing.push({ code: 'DOC_UPGRADE', label: `${path.posix.basename(String(a.doc || '').replace(/\/+$/, '')) || a.doc} (${a.reason})` });
  } else {
    if (!/```mermaid\b/i.test(archRaw)) missing.push({ code: 'DOC_GAP', label: 'system-architecture.md (thiếu sơ đồ Mermaid)' });
    if (!/\|\s*`?F-\d+/m.test(fmRaw)) missing.push({ code: 'DOC_GAP', label: 'feature-map.md (chưa có bảng tính năng)' });
    if (!readSafe(path.join(wsRoot, '.brain', 'docs', 'product-vision.md')).trim()) missing.push({ code: 'DOC_GAP', label: 'product-vision.md (chưa có tầm nhìn sản phẩm)' });
  }
  if (isSoftware) {
    const { nodePaths } = parseArchNodesAndEdges(wsRoot), uniqueNodes = new Set(nodePaths.map((x) => x.node));
    if (uniqueNodes.size >= 2 && !/(?:##\s+(?:\d+\.\s*)?(?:Hợp\s*Đồng\s*Dùng\s*Chung|Shared\s*Contracts)|không\s+áp\s+dụng\s+hợp\s+đồng\s+dùng\s+chung|single-surface|không\s+có\s+hợp\s+đồng\s+dùng\s+chung)/i.test(archRaw)) missing.push({ code: 'MISSING_SHARED_CONTRACTS', label: 'system-architecture.md (thiếu mục Hợp Đồng Dùng Chung cho >= 2 Node)' });
    if (!Object.entries(prof.verifyCommands || {}).some(([k, v]) => /^(?:unit|test|e2e|integration)$/i.test(k) && String(v || '').trim())) missing.push({ code: 'MISSING_VERIFY_TEST', label: 'project-profile.json (chưa cấu hình lệnh test trong verifyCommands)' });
    if (scanTestFiles(wsRoot, new Map(), prof).size === 0) missing.push({ code: 'MISSING_BASELINE_TESTS', label: riskTier === 'high' ? 'tests/ (chưa có 3–5 test xương sống + phủ 100% BR-xx/E2E)' : 'tests/ (chưa có 3–5 test xương sống)' });
    if (riskTier === 'high' && _auditIntent?.computeBrTestGaps && /\bBR-\d+\b/i.test(fmRaw)) {
      const brGap = _auditIntent.computeBrTestGaps(wsRoot, fmRaw, prof);
      if (brGap.activeRules.length > 0 && brGap.uncovered.length > 0) missing.push({ code: 'MISSING_BR_TESTS', label: `feature-map.md (chưa có test thật cho ${brGap.uncovered.slice(0, 5).join(', ')}${brGap.uncovered.length > 5 ? ` +${brGap.uncovered.length - 5}` : ''})` });
    }
  }
  const status = missing.length > 0 ? 'NEEDS_UPGRADE' : 'READY';
  return { schemaVersion: 1, status, targetVersion: ver, verifiedVersion: status === 'READY' ? ver : '', riskTier, isBrownfield: true, missing };
}
/** Persist .brain/telemetry/readiness.json atomically under file lock (skips dryRun/readonly and pure Greenfield when absent). */
export function syncReadinessState(wsRoot, profIn = null, opts = {}) {
  if (opts.dryRun || opts.readonly) return null;
  const rPath = path.join(wsRoot, '.brain', 'telemetry', 'readiness.json'), res = evaluateProjectReadiness(wsRoot, profIn, opts.docAudit || null);
  if (!res.isBrownfield && !fs.existsSync(rPath)) return res;
  try { withFileLock(rPath + '.lock', () => {
    const prev = readJsonSafe(rPath) || {}, next = { ...res, ...(opts.lastNotifiedConvId !== undefined ? { lastNotifiedConvId: opts.lastNotifiedConvId } : (prev.lastNotifiedConvId ? { lastNotifiedConvId: prev.lastNotifiedConvId } : {})), updatedAtMs: Date.now() };
    writeAtomic(rPath, JSON.stringify(next, null, 2));
  }); } catch {}
  return res;
}
export async function runImpactCommand(wsRoot, args = {}) {
  const mode = args.mode === 'post' ? 'post' : (args.mode === 'discover' ? 'discover' : 'pre'), ro = Boolean(args.readonly);
  const label = typeof args.label === 'string' ? args.label : '', planKey = typeof args.planKey === 'string' ? args.planKey : (typeof args.key === 'string' ? args.key : '');
  const ovId = String(args.conv || '').trim().slice(0, 6).toLowerCase(), ovTitle = redactSecrets(String(args.convTitle || args.session || '').trim()).slice(0, 48), envId = String(process.env.ANTIGRAVITY_CONVERSATION_ID || '').trim().slice(0, 6).toLowerCase();
  const autoConv = (!ro && !ovTitle && (!ovId || ovId === envId)) ? await resolveConvMeta() : { convId: '', convTitle: '' }, conv = { convId: ovId || autoConv.convId, convTitle: ovTitle || (autoConv.convId && (!ovId || ovId === autoConv.convId) ? autoConv.convTitle : '') };
  if (mode === 'discover') { const d = discoverContracts(wsRoot, { readonly: ro }); if (!ro) writeImpactHighlight(wsRoot, d, { readonly: ro, label, planKey, ...conv }); return d; }
  const rawFiles = typeof args.files === 'string' ? args.files : (Array.isArray(args._) ? args._.slice(1).join(',') : '');
  return computeImpact(wsRoot, { mode, files: rawFiles.split(',').map((s) => s.trim()).filter(Boolean), readonly: ro, recordHighlight: !ro, label, planKey, ...conv });
}
