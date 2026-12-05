// AI-Native Lean Core - Lazy Git/GitHub Advisor & Zero-Git Diagnostics (<= 500 lines, 0 npm deps)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { normSlash, readJsonSafe, writeAtomic, withFileLock, resolveGitContext, scanSecretsInText, sanitizeLocalPaths } from './core-utils.mjs';

const GUIDE_REF = 'checkpoint/references/git-vibecoder-guide.md';
const MAIN_BRANCHES = new Set(['main', 'master', 'HEAD']);

const runCmd = (cwd, cmd, args, timeout = 8000, raw = false) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', windowsHide: true, timeout });
  const out = String(r.stdout || '');
  return { code: r.status ?? (r.error ? 127 : 1), stdout: raw ? out.trimEnd() : out.trim(), stderr: (r.stderr || '').trim(), errCode: r.error?.code || '' };
};

export const isDraftBranchName = (branch) => {
  const b = String(branch || '').trim();
  return Boolean(b && !MAIN_BRANCHES.has(b));
};

function detectProviderFromUrl(urlRaw) {
  const u = String(urlRaw || '').toLowerCase();
  if (!u) return '';
  if (u.includes('github.com')) return 'github';
  if (u.includes('gitlab.com')) return 'gitlab';
  return 'other';
}

const ERROR_CATALOG = {
  GIT_NOT_INSTALLED: { actionMode: 'USER_ACTION_REQUIRED', title: 'Máy chưa cài công cụ lưu mốc (Git)', plainReason: 'Máy tính hiện chưa có phần mềm Git để lưu phiên bản.', section: '1. Cài đặt Git lần đầu', nextHint: 'Hỏi xác nhận 1 câu rồi trợ lý tự chạy ngầm winget install --id Git.Git -e (Windows) hoặc kích hoạt hộp thoại xcode-select --install (macOS); nếu không cài được thì gửi link tải đồ họa git-scm.com/downloads rồi mở lại Antigravity.' },
  NOT_A_GIT_REPO: { actionMode: 'AUTO_FIXABLE', title: 'Thư mục chưa bật lưu mốc', plainReason: 'Thư mục dự án chưa được khởi tạo kho lưu lịch sử.', section: '2. Bật lưu mốc cục bộ', nextHint: 'Trợ lý có thể tự chạy git init và tạo .gitignore an toàn rồi lưu mốc ngay.' },
  GIT_IDENTITY_MISSING: { actionMode: 'AUTO_FIXABLE', title: 'Chưa khai báo tên & email ký bản lưu', plainReason: 'Git cần tên và email của bạn để ghi người tạo trên từng bản lưu.', section: '2. Khai báo người tạo', nextHint: 'Hỏi bạn tên + email 1 lần rồi tự cấu hình user.name và user.email.' },
  NO_COMMITS_YET: { actionMode: 'AUTO_FIXABLE', title: 'Chưa có bản lưu nào', plainReason: 'Kho lưu mới tạo chưa có bất kỳ mốc nào để quay lại hoặc đẩy lên mạng.', section: '2. Tạo bản lưu đầu tiên', nextHint: 'Chạy /checkpoint để tạo bản lưu đầu tiên.' },
  NO_REMOTE_ORIGIN: { actionMode: 'USER_ACTION_REQUIRED', title: 'Chưa nối kho sao lưu trên mạng (GitHub)', plainReason: 'Bản lưu hiện mới nằm trên máy bạn, chưa liên kết kho GitHub để sao lưu đa máy.', section: '3. Nối kho GitHub', nextHint: 'Nếu đã đăng nhập gh, hỏi xác nhận tên/quyền riêng tư rồi trợ lý chạy ngầm gh repo create --private; nếu chưa, mời người dùng tạo kho trống trên github.com (không tích Add a README file) và dán link vào chat.' },
  GH_NOT_AUTH: { actionMode: 'USER_ACTION_REQUIRED', title: 'Chưa đăng nhập GitHub CLI', plainReason: 'Công cụ gh đã có trên máy nhưng chưa kết nối tài khoản GitHub.', section: '3A. Đăng nhập gh 1 mã 8 ký tự', nextHint: 'Hỏi người dùng đồng ý kết nối GitHub rồi trợ lý chạy ngầm gh auth login --web và gửi mã 8 ký tự để người dùng nhập lên trình duyệt.' },
  AUTH_FAILED: { actionMode: 'USER_ACTION_REQUIRED', title: 'Hết hạn hoặc sai quyền truy cập GitHub', plainReason: 'Phiên đăng nhập GitHub đã hết hạn hoặc tài khoản không có quyền ghi vào kho này.', section: '4. Đăng nhập lại GitHub', nextHint: 'Hỏi người dùng xác nhận đăng nhập lại rồi trợ lý chạy ngầm gh auth login --web (hoặc mời người dùng đăng nhập trên cửa sổ Git hiện lên).' },
  REMOTE_AHEAD_CONFLICT: { actionMode: 'USER_ACTION_REQUIRED', title: 'Trên mạng có bản mới hơn máy hiện tại', plainReason: 'Kho GitHub đang có thay đổi từ máy khác hoặc trên web mà máy này chưa kéo về.', section: '5. Đồng bộ 2 máy bị lệch', nextHint: 'Kéo bản mới từ mạng về gộp an toàn trước khi đẩy tiếp.' },
  UNRELATED_HISTORIES: { actionMode: 'USER_ACTION_REQUIRED', title: 'Kho GitHub tạo sẵn file làm lệch lịch sử', plainReason: 'Kho trên mạng đã có sẵn README hoặc giấy phép ngay lúc tạo nên không khớp lịch sử trên máy.', section: '5. Xử lý bẫy tạo README sẵn', nextHint: 'Chọn gộp lịch sử ban đầu hoặc tạo kho GitHub mới trống hoàn toàn.' },
  MERGE_CONFLICT: { actionMode: 'USER_ACTION_REQUIRED', title: 'Xung đột nội dung khi gộp bản nháp', plainReason: 'Cùng một đoạn nội dung được sửa khác nhau giữa bản nháp và bản chính.', section: '6. Xử lý xung đột gộp bản nháp', nextHint: 'Trợ lý liệt kê tệp xung đột bằng tiếng Việt để bạn chọn giữ bản nháp hay bản chính (ưu tiên bảo toàn .brain/*).' },
  PUSH_SECRET_BLOCKED: { actionMode: 'USER_ACTION_REQUIRED', title: 'GitHub chặn vì phát hiện khóa bí mật', plainReason: 'Trong lịch sử bản lưu có chứa API key hoặc mật khẩu nên GitHub từ chối nhận để bảo vệ bạn.', section: '5. Gỡ khóa bí mật bị lộ', nextHint: 'Đổi/thu hồi khóa bị lộ, đưa vào .env rồi làm sạch lịch sử trước khi đẩy lại.' },
  LARGE_FILE_BLOCKED: { actionMode: 'USER_ACTION_REQUIRED', title: 'Tệp vượt giới hạn dung lượng 100 MB', plainReason: 'Có tệp video/dữ liệu quá 100 MB không thể đưa trực tiếp lên GitHub.', section: '5. Loại trừ tệp quá lớn', nextHint: 'Chuyển tệp nặng sang sandbox-data/ hoặc .gitignore.' },
  DETACHED_HEAD: { actionMode: 'USER_ACTION_REQUIRED', title: 'Đang đứng ở mốc lịch sử rời (chưa gắn nhánh)', plainReason: 'Bạn đang xem một mốc cũ tách khỏi nhánh chính nên chưa thể đẩy thẳng lên mạng.', section: '6. Quay về nhánh chính hoặc tách bản nháp', nextHint: 'Chọn quay về nhánh chính hoặc lưu tiếp thành một bản nháp mới.' },
  DIRTY_TREE: { actionMode: 'AUTO_FIXABLE', title: 'Có thay đổi chưa lưu mốc', plainReason: 'Trong thư mục có tệp vừa sửa chưa được đóng gói thành bản lưu.', section: '2. Đóng gói trước khi chuyển', nextHint: 'Chạy /checkpoint để lưu gọn thay đổi hiện tại trước khi chuyển đổi.' },
  ON_DRAFT_BRANCH: { actionMode: 'AUTO_FIXABLE', title: 'Đang làm trên bản nháp tách riêng', plainReason: 'Bạn đang thử nghiệm trên nhánh nháp riêng, bản chính đang chạy vẫn được giữ nguyên.', section: '6. Áp dụng hoặc Hủy bản nháp', nextHint: 'Khi xong việc, mở sẵn môi trường kiểm thử rồi chọn "Áp dụng vào bản chính" hoặc "Hủy bản nháp".' },
  FILE_LOCK_BLOCKED: { actionMode: 'USER_ACTION_REQUIRED', title: 'Tệp đang bị bản xem thử hoặc ứng dụng khóa', plainReason: 'Trên Windows có cửa sổ xem thử hoặc tiến trình nền đang giữ khóa tệp nên chưa thể chuyển/gộp nhánh an toàn.', section: '6. Xử lý khóa tệp Windows trước khi chuyển nhánh', nextHint: 'Trợ lý dừng bản xem thử nền (cấm git checkout -f; hỏi xác nhận trước khi chạy ngầm git merge --abort nếu đang gộp dở); chỉ nhờ người dùng đóng ứng dụng ngoài đang mở tệp rồi thử lại.' },
  SSL_PROXY_CONFLICT: { actionMode: 'USER_ACTION_REQUIRED', title: 'Chứng chỉ proxy/mạng HTTPS chưa được tin cậy', plainReason: 'Môi trường proxy hoặc phần mềm quét HTTPS đang dùng chứng chỉ gốc chưa khớp kho chứng chỉ mặc định của Git/gh.', section: '5. Xử lý lỗi chứng chỉ proxy/SSL', nextHint: 'Hỏi xác nhận 1 câu rồi trợ lý chạy ngầm Git với OpenSSL (đọc tệp chứng chỉ proxy sẵn có) hoặc tắt tạm VPN/quét HTTPS rồi thử lại.' }
};

const isP0DocOnlyPath = (rel) => /^(?:\.brain\/|AGENTS\.md$)/i.test(normSlash(String(rel || '').trim()).replace(/^\.\//, ''));

export function detectReviewSurface(wsRoot, prof = {}, changedFiles = []) {
  const cleaned = changedFiles.map((f) => normSlash(String(f || '').trim())).filter(Boolean);
  if (cleaned.length > 0 && cleaned.every(isP0DocOnlyPath)) {
    return { surface: 'DOCS_ONLY', previewCommand: '', openHint: 'Trả bảng đối chiếu Delta 5–8 dòng tiếng Việt đời thường, không bật dev server.', requiresDaemonStopBeforeSwitch: false };
  }
  const prodBase = (prof?.topology === 'A' && prof?.productDir) ? path.resolve(wsRoot, String(prof.productDir)) : wsRoot;
  const bases = path.resolve(prodBase).toLowerCase() !== path.resolve(wsRoot).toLowerCase() && fs.existsSync(prodBase) ? [prodBase, wsRoot] : [wsRoot];
  const hasExtManifest = bases.some((b) => ['', 'extension', 'src', 'public'].some((sub) => {
    const m = readJsonSafe(path.join(b, sub, 'manifest.json'));
    return Boolean(m && m.manifest_version !== undefined);
  }));
  const pkg = readJsonSafe(bases.map((b) => path.join(b, 'package.json')).find((p) => fs.existsSync(p)) || '') || {};
  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  if (hasExtManifest) {
    return { surface: 'CHROME_EXTENSION', previewCommand: pkg.scripts?.build ? 'npm run build' : '', openHint: 'Build sẵn thư mục unpacked, đưa đường dẫn copy và 3 bước bấm Reload trên chrome://extensions.', requiresDaemonStopBeforeSwitch: false };
  }
  if (bases.some((b) => fs.existsSync(path.join(b, 'tauri.conf.json')) || fs.existsSync(path.join(b, 'src-tauri', 'tauri.conf.json'))) || deps.electron || Object.keys(deps).some((k) => k.startsWith('@tauri-apps/'))) {
    const previewCommand = pkg.scripts?.['dev:desktop'] ? 'npm run dev:desktop' : (pkg.scripts?.tauri ? 'npm run tauri dev' : (pkg.scripts?.dev ? 'npm run dev' : (pkg.scripts?.start ? 'npm start' : '')));
    return { surface: 'DESKTOP_APP', previewCommand, openHint: 'Kiểm bản cài thật đang chạy (Tray), mở bản dev cô lập (--user-data-dir/port riêng) kèm checklist thao tác.', requiresDaemonStopBeforeSwitch: true };
  }
  if (pkg.scripts?.dev || pkg.scripts?.start || deps.vite || deps.next || deps.react || deps.vue || deps.svelte || deps.astro) {
    const previewCommand = pkg.scripts?.dev ? 'npm run dev' : (pkg.scripts?.start ? 'npm start' : '');
    return { surface: 'WEB_DEV', previewCommand, openHint: 'Mở preview nền cô lập (sandbox-data/seed tạm nếu có Auth/DB), kiểm HTTP 200, gửi URL đúng route + ảnh 1440x900/390x844.', requiresDaemonStopBeforeSwitch: true };
  }
  const staticFile = bases.flatMap((b) => ['index.html', 'cockpit.html'].filter((f) => fs.existsSync(path.join(b, f))))[0];
  if (staticFile) {
    return { surface: 'STATIC_HTML', previewCommand: '', openHint: `Mở trực tiếp ${staticFile} kèm ảnh chụp 1440x900 & 390x844 và checklist bấm thử.`, requiresDaemonStopBeforeSwitch: false };
  }
  return { surface: 'CLI_OR_LIB', previewCommand: pkg.scripts?.test ? 'npm test' : '', openHint: 'Trả Biên lai thực chứng Trước -> Sau, ví dụ đầu vào/đầu ra thật và vùng test chưa phủ (0 bật server thừa).', requiresDaemonStopBeforeSwitch: false };
}

export function classifyGitError(stderrOrCode, ctx = {}) {
  const raw = String(stderrOrCode || '').trim();
  const low = raw.toLowerCase();
  let code = ERROR_CATALOG[raw] ? raw : '';
  if (!code) {
    if (/not found|enoent|not recognized|is not a git/i.test(low) && /\bgit\b/.test(low)) code = 'GIT_NOT_INSTALLED';
    else if (/sec_e_untrusted_root|schannel:|certificate signed by unknown authority|x509:\s*certificate|ssl certificate problem|self[- ]signed certificate|unable to get local issuer certificate|unable to verify the first certificate/i.test(low)) code = 'SSL_PROXY_CONFLICT';
    else if (/not a git repository/i.test(low)) code = 'NOT_A_GIT_REPO';
    else if (/author identity unknown|unable to auto-detect email|please tell me who you are|empty ident name/i.test(low)) code = 'GIT_IDENTITY_MISSING';
    else if (/does not have any commits|src refspec .* does not match any|needed a single revision|invalid_ref_or_empty_p1/i.test(low)) code = 'NO_COMMITS_YET';
    else if (/does not appear to be a git repository|no configured push destination|no_upstream_branch|could not read from remote/i.test(low) && !/authentication|permission|403|401/i.test(low)) code = 'NO_REMOTE_ORIGIN';
    else if (/gh_not_auth|not logged into any github hosts|to get started with github cli/i.test(low)) code = 'GH_NOT_AUTH';
    else if (/unable to unlink|unlink of file .* failed|index\.lock|\bebusy\b|\beperm\b|resource busy or locked|being used by another process|(?:unable to (?:create|unlink)|failed to remove|cannot lock).*permission denied|permission denied.*(?:unlink|checkout|merge|remove|lock)/i.test(low)) code = 'FILE_LOCK_BLOCKED';
    else if (/authentication failed|invalid username or password|permission denied|remote: permission .* denied|403|401|could not authenticate|bad credentials|token expired/i.test(low)) code = 'AUTH_FAILED';
    else if (/refusing to merge unrelated histories/i.test(low)) code = 'UNRELATED_HISTORIES';
    else if (/non-fast-forward|fetch first|failed to push some refs|ff_merge_failed|updates were rejected/i.test(low)) code = 'REMOTE_AHEAD_CONFLICT';
    else if (/conflict|fix conflicts|unmerged files/i.test(low)) code = 'MERGE_CONFLICT';
    else if (/gh013|repository rule violations|push protection|secrets? detected/i.test(low)) code = 'PUSH_SECRET_BLOCKED';
    else if (/exceeds github's file size limit|gh001|large files detected|100\.00 mb/i.test(low)) code = 'LARGE_FILE_BLOCKED';
    else if (/detached\s+head|head\s+detached|you are not currently on a branch/i.test(low)) code = 'DETACHED_HEAD';
    else if (/local changes .* would be overwritten|dirty_framework_tree|uncommitted changes/i.test(low)) code = 'DIRTY_TREE';
    else code = ctx.fallbackCode || 'NO_REMOTE_ORIGIN';
  }
  const meta = ERROR_CATALOG[code] || ERROR_CATALOG.NO_REMOTE_ORIGIN;
  const actionMode = (code === 'NO_REMOTE_ORIGIN' && ctx.ghAuthenticated) ? 'AUTO_FIXABLE' : meta.actionMode;
  const nextHint = (code === 'NO_REMOTE_ORIGIN' && ctx.ghAuthenticated)
    ? 'Bạn đã đăng nhập gh: hỏi kho riêng tư (Private) hay công khai rồi trợ lý tự chạy gh repo create --private --source=. --push.'
    : meta.nextHint;
  return { code, actionMode, title: meta.title, plainReason: meta.plainReason, guideRef: GUIDE_REF, section: meta.section, nextHint };
}

function readGitMetaFast(gitCwd) {
  const dotGit = path.join(gitCwd, '.git'), readUtf = (p) => fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
  let gitDir = '';
  try { const st = fs.statSync(dotGit); gitDir = st.isDirectory() ? dotGit : (st.isFile() ? path.resolve(gitCwd, readUtf(dotGit).match(/^gitdir:\s*(.+)$/im)?.[1]?.trim() || '') : ''); } catch { return null; }
  if (!gitDir || !fs.existsSync(gitDir)) return null;
  let commonDir = gitDir;
  try { const cdP = path.join(gitDir, 'commondir'); if (fs.existsSync(cdP)) commonDir = path.resolve(gitDir, fs.readFileSync(cdP, 'utf8').trim()); } catch {}
  const packed = [path.join(gitDir, 'packed-refs'), path.join(commonDir, 'packed-refs')].map((p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } }).join('\n');
  const packedRefs = new Set();
  for (const ln of packed.split(/\r?\n/)) { if (ln && ln[0] !== '#' && ln[0] !== '^') { const sp = ln.trim().split(/\s+/); if (sp[1]) packedRefs.add(sp[1]); } }
  const hasRef = (r) => fs.existsSync(path.join(gitDir, r)) || fs.existsSync(path.join(commonDir, r)) || packedRefs.has(r);
  let branch = '', detachedHead = false, hasCommits = false, hasRemote = false, provider = '', cfgName = '', cfgEmail = '';
  try {
    const rawHead = readUtf(path.join(gitDir, 'HEAD')).trim(), m = rawHead.match(/^ref:\s*(refs\/heads\/(.+))$/);
    if (m) { branch = m[2].trim(); hasCommits = hasRef(m[1].trim()); }
    else if (/^[0-9a-f]{40,}$/i.test(rawHead)) { hasCommits = true; detachedHead = true; branch = 'HEAD'; }
  } catch {}
  try {
    const cfgP = [path.join(commonDir, 'config'), path.join(gitDir, 'config')].find((p) => fs.existsSync(p)), cfg = cfgP ? fs.readFileSync(cfgP, 'utf8') : '';
    const urlVal = (cfg.match(/\[remote\s+"origin"\]([\s\S]*?)(?=\r?\n\[|$)/i)?.[1] || '').match(/^\s*url\s*=\s*(.+)$/im)?.[1]?.trim() || '';
    if (urlVal) { hasRemote = true; provider = detectProviderFromUrl(urlVal); }
    const uSec = cfg.match(/\[user\]([\s\S]*?)(?=\r?\n\[|$)/i)?.[1] || '';
    cfgName = uSec.match(/^\s*name\s*=\s*(.+)$/im)?.[1]?.trim() || ''; cfgEmail = uSec.match(/^\s*email\s*=\s*(.+)$/im)?.[1]?.trim() || '';
  } catch {}
  return { hasRepo: true, branch, detachedHead, hasCommits, hasRemote, provider, cfgName, cfgEmail, hasBranch: (b) => hasRef(`refs/heads/${b}`) };
}

let _gitPathKey = null, _gitBinOk = false;
const hasGitBin = (cwd) => { const pk = process.env.PATH || process.env.Path || ''; if (pk !== _gitPathKey) { _gitPathKey = pk; _gitBinOk = runCmd(cwd, 'git', ['--version'], 6000).code === 0; } return _gitBinOk; };

export function diagnoseGitState(wsRoot, opts = {}) {
  const nowMs = Number(opts.nowMs ?? Date.now()), prof = opts.prof || readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {}, { gitCwd } = resolveGitContext(wsRoot, prof);
  const statePath = path.join(wsRoot, '.brain', 'telemetry', 'git-guide-state.json'), prev = readJsonSafe(statePath) || {};
  let gitInstalled = opts.mockEnv?.gitInstalled !== undefined ? Boolean(opts.mockEnv.gitInstalled) : undefined;
  const meta = gitInstalled !== false ? readGitMetaFast(gitCwd) : null;
  let hasRepo = Boolean(meta?.hasRepo), identityConfigured = false, hasCommits = Boolean(meta?.hasCommits);
  let branch = meta?.branch || '', detachedHead = Boolean(meta?.detachedHead), hasRemote = Boolean(meta?.hasRemote), provider = meta?.provider || '';
  if (meta?.hasRepo) {
    if (meta.cfgName && meta.cfgEmail) identityConfigured = true;
    else { const idR = runCmd(gitCwd, 'git', ['config', '--get-regexp', '^user\\.(name|email)$'], 4500); if (idR.errCode === 'ENOENT') gitInstalled = false; else { gitInstalled ??= true; identityConfigured = /^user\.name\s+.+/im.test(idR.stdout) && /^user\.email\s+.+/im.test(idR.stdout); } }
  } else if (gitInstalled !== false) {
    gitInstalled = (gitInstalled === true) ? true : hasGitBin(wsRoot);
    if (gitInstalled && runCmd(gitCwd, 'git', ['rev-parse', '--is-inside-work-tree'], 4500).stdout === 'true') {
      hasRepo = true;
      const idR = runCmd(gitCwd, 'git', ['config', '--get-regexp', '^user\\.(name|email)$'], 4500);
      identityConfigured = /^user\.name\s+.+/im.test(idR.stdout) && /^user\.email\s+.+/im.test(idR.stdout);
      hasCommits = runCmd(gitCwd, 'git', ['rev-parse', '--verify', '--quiet', 'HEAD'], 4500).code === 0;
      const sym = runCmd(gitCwd, 'git', ['symbolic-ref', '--quiet', '--short', 'HEAD'], 4500);
      if (sym.code === 0 && sym.stdout) branch = sym.stdout; else if (hasCommits) { detachedHead = true; branch = 'HEAD'; }
      const rem = runCmd(gitCwd, 'git', ['remote', 'get-url', 'origin'], 4500);
      if (rem.code === 0 && rem.stdout) { hasRemote = true; provider = detectProviderFromUrl(rem.stdout); }
    }
  }

  let ghInstalled = Boolean(prev.ghInstalled), ghAuthenticated = Boolean(prev.ghAuthenticated);
  if (opts.mockEnv?.ghInstalled !== undefined) { ghInstalled = Boolean(opts.mockEnv.ghInstalled); ghAuthenticated = Boolean(opts.mockEnv.ghAuthenticated); }
  else if (!opts.skipGh) { const ghA = runCmd(wsRoot, 'gh', ['auth', 'status'], 8000); ghInstalled = ghA.errCode === 'ENOENT' || ghA.code === 127 ? false : (ghA.errCode === 'ETIMEDOUT' ? Boolean(prev.ghInstalled) : true); ghAuthenticated = ghInstalled && ghA.code === 0; }

  const isDraftBranch = isDraftBranchName(branch), changedSet = new Set(Array.isArray(opts.targetFiles) ? opts.targetFiles.map((f) => normSlash(String(f || '').trim())).filter(Boolean) : []);
  if (!changedSet.size && gitInstalled !== false && hasRepo) {
    const st = runCmd(gitCwd, 'git', ['status', '--porcelain'], 8000, true);
    if (st.errCode === 'ENOENT') gitInstalled = false;
    else {
      gitInstalled ??= true;
      if (st.code === 0 && st.stdout) st.stdout.split(/\r?\n/).forEach((l) => { if (l.length < 4) return; const p = normSlash(l.slice(3).trim().split(' -> ').pop().replace(/^"|"$/g, '')); if (p && p !== '.brain/' && !p.startsWith('.brain/telemetry/') && p !== '.brain/active-context.md') changedSet.add(p); });
      if (hasCommits && isDraftBranch) {
        const base = ['main', 'master'].find((b) => (meta ? meta.hasBranch(b) : runCmd(gitCwd, 'git', ['rev-parse', '--verify', '--quiet', b], 1500).code === 0));
        const df = base ? runCmd(gitCwd, 'git', ['diff', '--name-only', `${base}...HEAD`], 2500) : { code: 1, stdout: '' };
        if (df.code === 0 && df.stdout) df.stdout.split(/\r?\n/).forEach((l) => { const p = normSlash(l.trim()); if (p) changedSet.add(p); });
      }
    }
  }
  if (gitInstalled === undefined) gitInstalled = hasGitBin(wsRoot);
  const state = !gitInstalled ? 'NO_GIT' : (!hasRepo ? 'NO_REPO' : (!identityConfigured ? 'NEEDS_IDENTITY' : (!hasCommits ? 'LOCAL_NO_COMMIT' : (!hasRemote ? 'LOCAL_ONLY' : 'CLOUD_READY'))));
  const issues = [];
  const stateErr = { NO_GIT: 'GIT_NOT_INSTALLED', NO_REPO: 'NOT_A_GIT_REPO', NEEDS_IDENTITY: 'GIT_IDENTITY_MISSING', LOCAL_NO_COMMIT: 'NO_COMMITS_YET' }[state];
  if (stateErr) issues.push(classifyGitError(stateErr));
  else if (state === 'LOCAL_ONLY') issues.push(classifyGitError('NO_REMOTE_ORIGIN', { ghAuthenticated }));
  if (detachedHead) issues.push(classifyGitError('DETACHED_HEAD'));
  if (isDraftBranch) issues.push(classifyGitError('ON_DRAFT_BRANCH'));
  const snoozed = Boolean(prev.remotePromptSnoozed), shownCount = Number(prev.remotePromptShownCount || 0), shouldNudgeCloudBackup = Boolean(state === 'LOCAL_ONLY' && !snoozed && shownCount < 1);
  const changed = [...changedSet], changedCount = changed.length, isDocsOnlyScope = changedCount > 0 && changed.every(isP0DocOnlyPath);
  const locks = readJsonSafe(path.join(wsRoot, '.brain', 'telemetry', 'locks.json')) || {};
  const activeLocksCount = opts.activeLocksCount !== undefined ? Number(opts.activeLocksCount) : Object.values(locks.activeBuildLocks || {}).filter((l) => l && Number(l.expiresAtEpochMs || 0) > nowMs).length;
  const p1Roots = (Array.isArray(prof.partition1Paths) ? prof.partition1Paths : []).map((x) => normSlash(x).replace(/^\/+|\/+$/g, '')).filter(Boolean);
  const p1Changed = changed.filter((f) => p1Roots.length === 0 ? !isP0DocOnlyPath(f) : p1Roots.some((r) => f === r || f.startsWith(r + '/')));
  const isTier23Scope = Boolean(opts.tier23 || /^(?:2|3|tier2|tier3)$/i.test(String(opts.tier || '')) || p1Changed.length >= 5);
  const hasDeployRunbook = fs.existsSync(path.join(wsRoot, '.brain', 'docs', 'deploy-runbook.md'));
  const wantDraft = Boolean(prof.productScope === 'commercial' || hasDeployRunbook || opts.draftSuggest || isTier23Scope || opts.untestedTargetSeam);
  const draftReason = prof.productScope === 'commercial' || hasDeployRunbook ? 'COMMERCIAL_OR_LIVE' : (opts.untestedTargetSeam ? 'UNTESTED_SEAM' : (isTier23Scope ? 'TIER23_P1_SCOPE' : (opts.draftSuggest ? 'USER_OR_PLAN_REQUEST' : '')));
  const draftSkipReason = !wantDraft ? '' : (isDocsOnlyScope ? 'DOCS_ONLY_NO_P1' : (activeLocksCount > 1 ? 'PARALLEL_LOCKS_ACTIVE' : ''));
  const draftSuggestion = Boolean(hasRepo && hasCommits && !isDraftBranch && wantDraft && !draftSkipReason && (changedCount === 0 || p1Changed.length > 0));
  const reviewHandover = (isDraftBranch || opts.draftSuggest || draftSuggestion) ? { ...detectReviewSurface(wsRoot, prof, changed), isDocsOnlyDraft: Boolean(isDraftBranch && isDocsOnlyScope), changedCount } : undefined;

  const nextState = {
    schemaVersion: 1, gitInstalled, ghInstalled, ghAuthenticated, identityConfigured,
    remotePromptSnoozed: snoozed, remotePromptShownCount: shownCount,
    lastErrorCode: opts.lastErrorCode !== undefined ? String(opts.lastErrorCode || '') : (issues[0]?.code || ''),
    lastCheckedAtMs: nowMs
  };
  if (opts.writeState !== false) {
    try {
      withFileLock(statePath + '.lock', () => {
        const cur = readJsonSafe(statePath) || {};
        writeAtomic(statePath, JSON.stringify({ ...cur, ...nextState, remotePromptSnoozed: cur.remotePromptSnoozed ?? snoozed, remotePromptShownCount: cur.remotePromptShownCount ?? shownCount }, null, 2));
      });
    } catch {}
  }

  return {
    ok: true, state, hasGit: gitInstalled, hasRepo, identityConfigured, hasCommits, hasRemote,
    provider, branch, isDraftBranch, detachedHead, ghInstalled, ghAuthenticated,
    remotePromptSnoozed: snoozed, remotePromptShownCount: shownCount,
    shouldNudgeCloudBackup, draftSuggestion, ...(draftReason && draftSuggestion ? { draftReason } : {}), ...(draftSkipReason ? { draftSkipReason } : {}), ...(reviewHandover ? { reviewHandover } : {}), issues, guideRef: GUIDE_REF
  };
}

export function runGitCheckCommand(wsRoot, args = {}) {
  if (args.handoffPack) {
    return packMachineHandoff(wsRoot, {
      sessionFile: typeof args.sessionFile === 'string' ? args.sessionFile : '',
      artifacts: args.artifacts,
      wip: Boolean(args.wip),
      branch: typeof args.branch === 'string' ? args.branch : '',
      fast: Boolean(args.fast)
    });
  }
  if (args.handoffStatus) return readHandoffStatus(wsRoot);
  if (args.handoffAck) return ackMachineHandoff(wsRoot, typeof args.handoffAck === 'string' ? args.handoffAck : '');
  const statePath = path.join(wsRoot, '.brain', 'telemetry', 'git-guide-state.json');
  const mutateState = (fn) => withFileLock(statePath + '.lock', () => {
    const cur = readJsonSafe(statePath) || { schemaVersion: 1, remotePromptSnoozed: false, remotePromptShownCount: 0 };
    const nx = fn(cur);
    writeAtomic(statePath, JSON.stringify(nx, null, 2));
    return nx;
  });
  if (args.snooze) mutateState((c) => ({ ...c, remotePromptSnoozed: true, lastCheckedAtMs: Date.now() }));
  if (args.unsnooze) mutateState((c) => ({ ...c, remotePromptSnoozed: false, lastCheckedAtMs: Date.now() }));
  if (args.markPrompted) mutateState((c) => ({ ...c, remotePromptShownCount: Number(c.remotePromptShownCount || 0) + 1, lastCheckedAtMs: Date.now() }));
  const targetFiles = Array.isArray(args.files) ? args.files : (typeof args.files === 'string' && args.files.trim() ? args.files.split(',').map((s) => s.trim()).filter(Boolean) : undefined);
  return diagnoseGitState(wsRoot, {
    skipGh: Boolean(args.fast), draftSuggest: Boolean(args.draftSuggest),
    tier: args.tier, tier23: Boolean(args.tier23), untestedTargetSeam: Boolean(args.untestedSeam || args.untestedTargetSeam),
    targetFiles, writeState: true
  });
}

export function attachGitErr(res, fallbackCode, errTxt = '') {
  if (!res || res.ok !== false) return res;
  return { ...res, gitGuidance: classifyGitError(errTxt || res.stderr || res.status || res.error, { fallbackCode }) };
}

export function attachCheckpointPostGit(wsRoot, res, args = {}) {
  if (!res || !res.ok) return res;
  const d = diagnoseGitState(wsRoot, { writeState: true, skipGh: true, lastErrorCode: '' });
  return {
    ...res,
    ...(!args.push && d.shouldNudgeCloudBackup ? { cloudBackupNudge: { needed: true, message: 'Bản lưu này mới nằm trên máy. Gợi ý nối kho GitHub riêng tư, hoặc nếu người dùng chọn "Để sau" thì trợ lý tự chạy ngầm git-check --snooze.', guideRef: d.guideRef } } : {}),
    ...(d.isDraftBranch ? { draftBranch: d.branch, ...(d.reviewHandover ? { reviewHandover: d.reviewHandover } : {}) } : {})
  };
}

const GIT_NET_CMDS = new Set(['push', 'fetch', 'pull', 'ls-remote', 'clone', 'remote', 'submodule']);
export function withGitSslArgs(args = [], env = process.env, platform = process.platform, existsFn = fs.existsSync) {
  if (platform !== 'win32' || !Array.isArray(args) || args.some((a) => /http\.sslbackend/i.test(String(a)))) return args;
  const sub = args.find((a, i) => !String(a).startsWith('-') && !(i > 0 && /^-(?:C|c)$/.test(String(args[i - 1])))) || '';
  const ca = String(env.GIT_SSL_CAINFO || '').trim(), hasProxy = Boolean(env.https_proxy || env.http_proxy || env.HTTPS_PROXY || env.HTTP_PROXY);
  return (GIT_NET_CMDS.has(sub) && hasProxy && ca && existsFn(ca)) ? ['-c', 'http.sslBackend=openssl', ...args] : args;
}
export async function fetchPublicGhIssues(repo, fetchImpl = globalThis.fetch) {
  if (!repo || typeof fetchImpl !== 'function') return [];
  try {
    const res = await fetchImpl(`https://api.github.com/repos/${repo}/issues?labels=fleet-feedback&state=open&per_page=30`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'AI-Native-Framework' } });
    const arr = res?.ok ? await res.json() : [];
    return Array.isArray(arr) ? arr.filter((it) => !it.pull_request).map((it) => ({ number: it.number, id: String(it.title || '').match(/\[([A-Z0-9_.-]+)\]/)?.[1] || `GH_ISSUE_${it.number}`, tier: String(it.title || '').match(/\[(FIX|UPGRADE|REVOLUTION)\]/i)?.[1]?.toUpperCase() || 'FIX', title: String(it.title || '').replace(/^\[[^\]]+\]\s*(?:\[[^\]]+\]\s*)?/, '').trim(), detail: String(it.body || '').slice(0, 220), url: it.html_url || it.url || '', updatedAt: it.updated_at || it.updatedAt || '' })) : [];
  } catch { return []; }
}

const HANDOFF_REL = '.brain/handoff';
const HANDOFF_ACK_REL = '.brain/telemetry/handoff-ack.json';
const MAX_SESSION_BYTES = 32768;
const MAX_HANDOFF_TOTAL_BYTES = 102400;
const HANDOFF_TEXT_RE = /\.(?:md|markdown|txt)$/i;
const RAW_TRANSCRIPT_RE = /(?:^|[\\/])transcript(?:_full)?\.jsonl?$/i;

function parseEnvKeyList(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const keys = [];
  try {
    for (const ln of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
      const m = ln.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
      if (m && !keys.includes(m[1])) keys.push(m[1]);
    }
  } catch {}
  return keys;
}

function collectEnvKeys(wsRoot, prof, files) {
  const roots = [wsRoot, ...(prof?.topology === 'A' && prof?.productDir ? [path.resolve(wsRoot, String(prof.productDir))] : [])];
  const out = [];
  for (const r of roots) for (const fn of files) for (const k of parseEnvKeyList(path.join(r, fn))) if (!out.includes(k)) out.push(k);
  return out;
}

function detectRuntimeMeta(wsRoot, prof) {
  const prod = (prof?.topology === 'A' && prof?.productDir) ? path.resolve(wsRoot, String(prof.productDir)) : wsRoot;
  const pkg = readJsonSafe(path.join(prod, 'package.json')) || readJsonSafe(path.join(wsRoot, 'package.json')) || {};
  const pm = pkg.packageManager || (fs.existsSync(path.join(prod, 'pnpm-lock.yaml')) ? 'pnpm' : (fs.existsSync(path.join(prod, 'yarn.lock')) ? 'yarn' : (fs.existsSync(path.join(prod, 'bun.lockb')) ? 'bun' : (fs.existsSync(path.join(prod, 'package-lock.json')) ? 'npm' : ''))));
  return { node: pkg.engines?.node || process.version, ...(pm ? { packageManager: String(pm) } : {}) };
}

function buildDefaultSessionMd(wsRoot, gitCwd, hasRepo, envKeys) {
  const ac = fs.existsSync(path.join(wsRoot, '.brain', 'active-context.md')) ? fs.readFileSync(path.join(wsRoot, '.brain', 'active-context.md'), 'utf8') : '';
  const feat = ac.match(/^current_feature\s*:\s*"?([^"\r\n]+)"?/m)?.[1]?.trim() || path.basename(wsRoot);
  const mode = ac.match(/^current_mode\s*:\s*"?([^"\r\n]+)"?/m)?.[1]?.trim() || '/build';
  const st = hasRepo ? sanitizeLocalPaths(runCmd(gitCwd, 'git', ['status', '--short'], 4500, true).stdout || '(clean)') : '(no-git)';
  return [
    `# Bàn Giao Phiên Đa Máy: ${path.basename(wsRoot)}`, '',
    `## 1. Mục tiêu & Hiện trạng`, `- Công việc hiện tại: ${feat} (${mode})`, '',
    `## 2. Quyết định đã chốt`, `- Đồng bộ qua gói bàn giao gọn (PA1) để tiếp nối trên máy mới.`, '',
    `## 3. Hướng đã bác bỏ`, `- Không đẩy trực tiếp .env, dữ liệu sandbox-data/ hay log thô lên Git.`, '',
    `## 4. Bản đồ tệp & Môi trường`, `- Biến .env cần có: ${envKeys.length ? envKeys.join(', ') : '(không có)'}`,
    '```text', st.slice(0, 2000), '```', '',
    `## 5. Bước kế tiếp ngay lập tức`, `- Đọc .brain/docs/* và tiếp tục xử lý công việc đang mở.`, '',
    `## 6. Câu hỏi mở`, `- Chưa có.`
  ].join('\n') + '\n';
}

export function ackMachineHandoff(wsRoot, handoffId, opts = {}) {
  const id = String(handoffId || '').trim();
  if (!id) return { ok: false, error: 'MISSING_HANDOFF_ID' };
  const ackPath = path.join(wsRoot, HANDOFF_ACK_REL);
  const now = Number(opts.nowMs ?? Date.now());
  return withFileLock(ackPath + '.lock', () => {
    const cur = readJsonSafe(ackPath) || { schemaVersion: 1, acked: {}, lastNotified: {} };
    const acked = { ...(cur.acked || {}), [id]: { ackedAtMs: now, role: opts.role || 'target', ...(opts.convId ? { convId: String(opts.convId) } : {}) } };
    const kept = Object.fromEntries(Object.entries(acked).sort((a, b) => Number(b[1]?.ackedAtMs || 0) - Number(a[1]?.ackedAtMs || 0)).slice(0, 20));
    writeAtomic(ackPath, JSON.stringify({ schemaVersion: 1, acked: kept, lastNotified: cur.lastNotified || {} }, null, 2));
    return { ok: true, handoffId: id, status: 'RESUMED' };
  });
}

export function packMachineHandoff(wsRoot, opts = {}) {
  const prof = opts.prof || readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {};
  const { gitCwd, relPrefix } = resolveGitContext(wsRoot, prof);
  if (relPrefix !== '') {
    return { ok: false, error: 'TOPOLOGY_A_BRAIN_OUTSIDE_REPO', message: 'Kho Git chỉ nằm trong thư mục con productDir, .brain/ nằm ngoài repo nên không thể đóng gói trọn bộ.' };
  }
  const nowMs = Number(opts.nowMs ?? Date.now());
  const d = new Date(nowMs), p2 = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}`;
  const diag = diagnoseGitState(wsRoot, { prof, skipGh: Boolean(opts.fast ?? true), writeState: false });
  const commitSha = (diag.hasRepo && diag.hasCommits) ? runCmd(gitCwd, 'git', ['rev-parse', 'HEAD'], 4500).stdout : '';
  const porcelain = diag.hasRepo ? runCmd(gitCwd, 'git', ['status', '--porcelain'], 4500, true).stdout : '';
  const sourceBranch = diag.branch || 'main', isDirty = Boolean(porcelain);
  const wipMode = (opts.wip || isDirty || diag.isDraftBranch) ? 'draft' : 'clean';
  const targetBranch = opts.branch ? String(opts.branch).trim() : (wipMode === 'clean' ? sourceBranch : (diag.isDraftBranch ? sourceBranch : `draft/handoff-${stamp}`));
  const envKeys = collectEnvKeys(wsRoot, prof, ['.env.example', '.env.sample', '.env.template']);

  let sessionRaw = '';
  if (typeof opts.sessionText === 'string' && opts.sessionText.trim()) sessionRaw = opts.sessionText;
  else if (opts.sessionFile) {
    const sf = path.isAbsolute(opts.sessionFile) ? opts.sessionFile : path.resolve(wsRoot, opts.sessionFile);
    if (!fs.existsSync(sf)) return { ok: false, error: 'HANDOFF_SESSION_NOT_FOUND', file: opts.sessionFile };
    sessionRaw = fs.readFileSync(sf, 'utf8');
  } else {
    const existingSes = path.join(wsRoot, HANDOFF_REL, 'session.md');
    sessionRaw = fs.existsSync(existingSes) ? fs.readFileSync(existingSes, 'utf8') : buildDefaultSessionMd(wsRoot, gitCwd, diag.hasRepo, envKeys);
  }
  const sessionClean = sanitizeLocalPaths(sessionRaw);
  const sesHits = scanSecretsInText(sessionClean, { includeKv: true });
  if (sesHits.length > 0) return { ok: false, error: 'HANDOFF_SECRET_BLOCKED', file: 'session.md', hits: sesHits };
  const sesBytes = Buffer.byteLength(sessionClean, 'utf8');
  if (sesBytes > MAX_SESSION_BYTES) return { ok: false, error: 'HANDOFF_SIZE_EXCEEDED', file: 'session.md', bytes: sesBytes, limit: MAX_SESSION_BYTES };

  const rawList = Array.isArray(opts.artifacts) ? opts.artifacts : (typeof opts.artifacts === 'string' && opts.artifacts.trim() ? opts.artifacts.split(',').map((s) => s.trim()).filter(Boolean) : []);
  const stagedArtifacts = [], seenNames = new Set();
  let artBytes = 0;
  for (const raw of rawList) {
    const abs = path.isAbsolute(raw) ? raw : path.resolve(wsRoot, raw);
    if (RAW_TRANSCRIPT_RE.test(abs)) return { ok: false, error: 'HANDOFF_RAW_TRANSCRIPT_BLOCKED', file: normSlash(raw) };
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return { ok: false, error: 'HANDOFF_ARTIFACT_NOT_FOUND', file: normSlash(raw) };
    if (!HANDOFF_TEXT_RE.test(abs)) return { ok: false, error: 'HANDOFF_BINARY_BLOCKED', file: normSlash(raw) };
    const buf = fs.readFileSync(abs);
    if (buf.includes(0)) return { ok: false, error: 'HANDOFF_BINARY_BLOCKED', file: normSlash(raw) };
    const txt = sanitizeLocalPaths(buf.toString('utf8'));
    const hits = scanSecretsInText(txt, { includeKv: true });
    if (hits.length > 0) return { ok: false, error: 'HANDOFF_SECRET_BLOCKED', file: normSlash(raw), hits };
    let name = path.basename(abs);
    while (seenNames.has(name.toLowerCase())) name = `dup-${seenNames.size}-${name}`;
    seenNames.add(name.toLowerCase());
    const bytes = Buffer.byteLength(txt, 'utf8');
    artBytes += bytes;
    stagedArtifacts.push({ name, txt, rel: `${HANDOFF_REL}/artifacts/${name}` });
  }

  const handoffId = `ho-${stamp}-${crypto.randomBytes(2).toString('hex')}`;
  const runtime = detectRuntimeMeta(wsRoot, prof);
  const hasPartition2Data = Boolean(fs.existsSync(path.join(wsRoot, 'sandbox-data')) && fs.readdirSync(path.join(wsRoot, 'sandbox-data')).length > 0);
  const curatedFiles = [`${HANDOFF_REL}/session.md`, ...stagedArtifacts.map((a) => a.rel)];
  const latestObj = {
    schemaVersion: 1, handoffId, status: 'READY_TO_RESUME', branch: targetBranch, sourceBranch,
    commitSha, wipMode, envKeys, runtime, hasPartition2Data, curatedFiles, createdAtUtc: new Date(nowMs).toISOString()
  };
  const latestTxt = JSON.stringify(latestObj, null, 2) + '\n';
  const totalBytes = sesBytes + artBytes + Buffer.byteLength(latestTxt, 'utf8');
  if (totalBytes > MAX_HANDOFF_TOTAL_BYTES) {
    return { ok: false, error: 'HANDOFF_SIZE_EXCEEDED', bytes: totalBytes, limit: MAX_HANDOFF_TOTAL_BYTES };
  }

  const handoffDir = path.join(wsRoot, HANDOFF_REL), artDir = path.join(handoffDir, 'artifacts');
  fs.mkdirSync(handoffDir, { recursive: true });
  if (fs.existsSync(artDir)) fs.rmSync(artDir, { recursive: true, force: true });
  writeAtomic(path.join(handoffDir, 'session.md'), sessionClean);
  for (const a of stagedArtifacts) writeAtomic(path.join(artDir, a.name), a.txt);
  writeAtomic(path.join(handoffDir, 'latest.json'), latestTxt);
  ackMachineHandoff(wsRoot, handoffId, { role: 'source', convId: opts.convId || '', nowMs });
  return { ok: true, ...latestObj, totalBytes, gitState: diag.state, guideRef: GUIDE_REF };
}

export function readHandoffStatus(wsRoot) {
  const latest = readJsonSafe(path.join(wsRoot, HANDOFF_REL, 'latest.json'));
  if (!latest || !latest.handoffId) return { ok: true, status: 'NONE' };
  const ack = readJsonSafe(path.join(wsRoot, HANDOFF_ACK_REL)) || {};
  const prof = readJsonSafe(path.join(wsRoot, '.brain', 'project-profile.json')) || {};
  const { gitCwd } = resolveGitContext(wsRoot, prof);
  const currentBranch = readGitMetaFast(gitCwd)?.branch || '';
  const presentKeys = new Set(collectEnvKeys(wsRoot, prof, ['.env', '.env.local']));
  const missingEnvKeys = (Array.isArray(latest.envKeys) ? latest.envKeys : []).filter((k) => !presentKeys.has(k));
  const isAcked = Boolean(ack.acked?.[latest.handoffId]);
  const isStale = Boolean(!isAcked && currentBranch && latest.branch && currentBranch !== latest.branch);
  const status = isAcked ? 'RESUMED' : (isStale ? 'STALE_HANDOFF' : (latest.status || 'READY_TO_RESUME'));
  return {
    ok: true, status, handoffId: latest.handoffId, targetBranch: latest.branch || '', currentBranch,
    wipMode: latest.wipMode || 'clean', missingEnvKeys, hasPartition2Data: Boolean(latest.hasPartition2Data),
    runtime: latest.runtime || {}, curatedFiles: latest.curatedFiles || [], createdAtUtc: latest.createdAtUtc || ''
  };
}
