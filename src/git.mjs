/**
 * Git helpers for antigravity-sidebench (sandboxed to Antigravity project folders).
 * v1: status, stage, unstage, commit, pull, push, revert worktree file.
 * Reserved for extension: diff, log, checkout (stubs documented in server).
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { realpath, readFile as readFileFs, rm, stat as statFs } from 'node:fs/promises';

/**
 * @param {string} cwd
 * @param {string[]} args
 * @param {{ allowFail?: boolean, timeoutMs?: number, env?: Record<string, string> }} opts
 */
export function runGit(cwd, args, opts = {}) {
  const timeoutMs = Number.isFinite(opts.timeoutMs) ? opts.timeoutMs : 30_000;
  return new Promise((resolve, reject) => {
    const proc = spawn('git', args, {
      cwd,
      windowsHide: true,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        GCM_INTERACTIVE: 'never',
        GIT_EDITOR: 'true',
        GIT_MERGE_AUTOEDIT: 'no',
        ...(process.env.GIT_SSH_COMMAND ? {} : { GIT_SSH_COMMAND: 'ssh -o BatchMode=yes -o ConnectTimeout=10' }),
        ...(opts.env || {}),
      },
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = timeoutMs > 0
      ? setTimeout(() => {
        if (settled) return;
        settled = true;
        try { proc.kill(); } catch { /* ignore */ }
        reject(new Error('Git 操作超时：远端响应缓慢或需要身份认证，请检查网络连接或先在终端中完成登录。'));
      }, timeoutMs)
      : null;
    proc.stdout?.on('data', (d) => { stdout += String(d); });
    proc.stderr?.on('data', (d) => { stderr += String(d); });
    proc.on('error', (err) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      reject(new Error(`无法运行 git：${err.message}`));
    });
    proc.on('close', (code) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (code !== 0 && !opts.allowFail) {
        const raw = (stderr || stdout).trim() || `git 退出码 ${code}`;
        reject(new Error(friendlyGitError(raw)));
      } else {
        resolve({ code: code ?? 1, stdout, stderr });
      }
    });
  });
}

function friendlyGitError(raw) {
  const text = String(raw || '').trim();
  if (/There is no tracking information for the current branch/i.test(text)) {
    return `当前分支未关联远端分支（无 upstream）。请先在终端执行 git branch --set-upstream-to=origin/<分支名> 关联远端。`;
  }
  if (/CONFLICT|Automatic merge failed/i.test(text)) {
    return `拉取产生合并冲突，请在本地解决冲突后再提交（或执行 git merge --abort 取消合并）。\n${text.slice(0, 400)}`;
  }
  if (/would be overwritten by merge|Your local changes to the following files/i.test(text)) {
    return `本地有未提交的修改会被此次拉取覆盖，请先提交或暂存这些改动。\n${text.slice(0, 300)}`;
  }
  if (/could not read Username|Authentication failed|Invalid username or password|Permission denied \(publickey\)/i.test(text)) {
    return `远端身份认证失败，请先在终端中执行一次 git fetch/push 完成登录。\n${text}`;
  }
  if (/Could not resolve host|Temporary failure in name resolution/i.test(text)) {
    return `无法解析远端仓库域名，请检查网络或代理设置。\n${text}`;
  }
  if (/Failed to connect|Connection timed out|Operation timed out/i.test(text)) {
    return `连接远端仓库超时，请检查网络连接。\n${text}`;
  }
  return text;
}

/**
 * @param {string} folder - registered Antigravity folder
 * @returns {Promise<string|null>} repository root or null
 */
export async function gitTopLevel(folder) {
  try {
    const { stdout, code } = await runGit(folder, ['rev-parse', '--show-toplevel'], { allowFail: true });
    if (code !== 0) return null;
    const top = stdout.trim();
    return top ? path.normalize(top) : null;
  } catch {
    return null;
  }
}

/**
 * Repo must overlap at least one registered project folder (same machine path rules).
 * @param {string} repoRoot
 * @param {string[]} allowedRoots
 */
export async function assertRepoAllowed(repoRoot, allowedRoots) {
  let realRepo;
  try {
    realRepo = path.normalize(await realpath(repoRoot));
  } catch {
    throw new Error('Git 仓库路径无效。');
  }
  const sep = path.sep;
  const ok = allowedRoots.some((root) => {
    const r = root.toLowerCase();
    const repo = realRepo.toLowerCase();
    return repo === r || repo.startsWith(`${r}${sep}`) || r.startsWith(`${repo}${sep}`);
  });
  if (!ok) throw new Error('该 Git 仓库不在任何项目文件夹范围内。');
  return realRepo;
}

/**
 * @param {string} porcelainLine
 */
function parsePorcelainLine(porcelainLine) {
  if (porcelainLine.length < 4) return null;
  const index = porcelainLine[0];
  const worktree = porcelainLine[1];
  let rel = porcelainLine.slice(3);
  if (rel.includes(' -> ')) rel = rel.split(' -> ').pop().trim();
  return { index, worktree, rel };
}

/**
 * Map repo-relative path -> { added, removed } from `git diff --numstat` output.
 * Rename entries keep the new path, matching parsePorcelainLine().
 */
function parseNumstatMap(stdout) {
  /** @type {Map<string, { added: number, removed: number }>} */
  const map = new Map();
  for (const line of (stdout ?? '').split('\n')) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    const addedRaw = parts[0];
    const removedRaw = parts[1];
    let rel = parts.slice(2).join('\t').trim();
    if (rel.includes('=>')) {
      const brace = rel.match(/\{(.*?)\s*=>\s*(.*?)\}/);
      rel = brace ? rel.replace(/\{(.*?)\s*=>\s*(.*?)\}/, '$2') : rel.split('=>').pop().trim();
    }
    rel = rel.replace(/^"|"$/g, '');
    const added = addedRaw === '-' ? 0 : Number.parseInt(addedRaw, 10);
    const removed = removedRaw === '-' ? 0 : Number.parseInt(removedRaw, 10);
    if (!Number.isFinite(added) || !Number.isFinite(removed)) continue;
    map.set(rel.split('\\').join('/').toLowerCase(), { added, removed });
  }
  return map;
}

/**
 * 未跟踪文件没有 diff，整份文件都算新增。为避免卡顿限制文件数与体积。
 * @returns {Promise<number|null>} 行数；二进制/超大/读不到时返回 null
 */
async function countUntrackedLines(absPath) {
  const MAX_BYTES = 512 * 1024;
  try {
    const info = await statFs(absPath);
    if (!info.isFile() || info.size > MAX_BYTES) return null;
    const bytes = await readFileFs(absPath);
    if (bytes.includes(0)) return null;
    const text = bytes.toString('utf8');
    if (!text) return 0;
    const lines = text.split('\n');
    return text.endsWith('\n') ? lines.length - 1 : lines.length;
  } catch {
    return null;
  }
}

/**
 * @typedef {{ abs: string, index: string, worktree: string, kind: 'staged'|'modified'|'untracked'|'deleted'|'other',
 *   worktreeAdded?: number, worktreeRemoved?: number, stagedAdded?: number, stagedRemoved?: number }} GitChange
 */

/**
 * @param {string} repoRoot
 * @returns {Promise<{ branch: string, changes: GitChange[], dirtyCount: number, upstream: string, ahead: number, behind: number }>}
 */
export async function gitStatusSnapshot(repoRoot) {
  // 默认会把未跟踪目录折叠成一条（如 `?? docs/`），导致改动文件数与
  // `git diff` / 文件树看到的数量不一致；-uall 展开每个未跟踪文件。
  // `--branch` 同时在首行 `## branch...upstream [ahead X, behind Y]` 给出领先/落后计数，省去额外 git 进程。
  const [{ stdout }, { stdout: remotesOut }] = await Promise.all([
    runGit(repoRoot, ['-c', 'core.quotepath=false', 'status', '--porcelain=v1', '--branch', '-uall']),
    runGit(repoRoot, ['remote'], { allowFail: true }),
  ]);
  const remotes = String(remotesOut || '').split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
  let branch = 'HEAD';
  let upstream = '';
  let ahead = 0;
  let behind = 0;
  let behindCommits = [];
  const changes = [];
  for (const rawLine of stdout.split('\n').filter(Boolean)) {
    const line = rawLine.replace(/\r$/, '');
    if (line.startsWith('## ')) {
      const header = line.slice(3);
      const parts = header.split('...');
      branch = (parts[0] || 'HEAD').replace(/^No commits yet on\s+/, '');
      if (parts[1]) upstream = parts[1].replace(/\s*\[.*\]$/, '').trim();
      const aheadMatch = header.match(/ahead\s+(\d+)/);
      const behindMatch = header.match(/behind\s+(\d+)/);
      if (aheadMatch) ahead = Number.parseInt(aheadMatch[1], 10) || 0;
      if (behindMatch) behind = Number.parseInt(behindMatch[1], 10) || 0;
      continue;
    }
    const row = parsePorcelainLine(line);
    if (!row) continue;
    const abs = path.normalize(path.join(repoRoot, row.rel));
    let kind = 'other';
    if (row.index === '?' && row.worktree === '?') kind = 'untracked';
    else if (row.worktree === 'D' || row.index === 'D') kind = 'deleted';
    else if (row.index !== ' ' && row.index !== '?') kind = 'staged';
    else if (row.worktree === 'M' || row.worktree === 'A') kind = 'modified';
    changes.push({
      abs,
      index: row.index,
      worktree: row.worktree,
      kind,
    });
  }
  const dirtyCount = changes.length;

  // 行数统计：未暂存 = 索引 vs 工作区；已暂存 = HEAD vs 索引。
  // 未跟踪文件不在 diff 里，整份文件计为新增行。
  if (changes.length) {
    const [worktree, cached] = await Promise.all([
      runGit(repoRoot, ['-c', 'core.quotepath=false', 'diff', '--numstat'], { allowFail: true }),
      runGit(repoRoot, ['-c', 'core.quotepath=false', 'diff', '--numstat', '--cached'], { allowFail: true }),
    ]);
    const worktreeMap = parseNumstatMap(worktree.stdout);
    const cachedMap = parseNumstatMap(cached.stdout);
    let untrackedCounted = 0;
    for (const change of changes) {
      let rel;
      try {
        rel = pathToRepoRelative(repoRoot, change.abs).toLowerCase();
      } catch {
        continue;
      }
      if (change.kind === 'untracked') {
        if (untrackedCounted >= 100) continue;
        const lines = await countUntrackedLines(change.abs);
        if (lines !== null) {
          untrackedCounted += 1;
          change.worktreeAdded = lines;
          change.worktreeRemoved = 0;
        }
        continue;
      }
      const wt = worktreeMap.get(rel);
      if (wt) {
        change.worktreeAdded = wt.added;
        change.worktreeRemoved = wt.removed;
      }
      const st = cachedMap.get(rel);
      if (st) {
        change.stagedAdded = st.added;
        change.stagedRemoved = st.removed;
      }
    }
  }

  if (behind > 0) {
    const logRes = await runGit(
      repoRoot,
      ['log', '-3', '--pretty=format:%h%x1f%s', `HEAD..${upstream}`],
      { allowFail: true },
    );
    if (logRes.code === 0) {
      behindCommits = logRes.stdout.split('\n').filter(Boolean).map((entry) => {
        const [hash, ...rest] = entry.split('\x1f');
        return { hash, subject: rest.join('\x1f') };
      });
    }
  }
  const remote = upstream ? upstream.split('/')[0] : (remotes[0] || '');
  return { branch, upstream, remote, hasRemote: remotes.length > 0, ahead, behind, behindCommits, changes, dirtyCount };
}

/**
 * Read-only upstream comparison from locally known refs (no network access).
 */
export async function gitUpstreamInfo(repoRoot, branchName = '') {
  const [{ stdout: branchOut }, { stdout: remotesOut }] = await Promise.all([
    branchName
      ? Promise.resolve({ stdout: branchName })
      : runGit(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD'], { allowFail: true }),
    runGit(repoRoot, ['remote'], { allowFail: true }),
  ]);
  const branch = branchOut.trim() || 'HEAD';
  const remotes = remotesOut.split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
  const upstreamRes = await runGit(
    repoRoot,
    ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'],
    { allowFail: true },
  );
  const upstream = upstreamRes.code === 0 ? upstreamRes.stdout.trim() : '';
  let ahead = 0;
  let behind = 0;
  let behindCommits = [];
  if (upstream) {
    const { stdout, code } = await runGit(
      repoRoot,
      ['rev-list', '--left-right', '--count', `HEAD...${upstream}`],
      { allowFail: true },
    );
    if (code === 0) {
      const [l, r] = stdout.trim().split(/\s+/).map((n) => Number.parseInt(n, 10));
      ahead = Number.isFinite(l) ? l : 0;
      behind = Number.isFinite(r) ? r : 0;
    }
    if (behind > 0) {
      const logRes = await runGit(
        repoRoot,
        ['log', '-3', '--pretty=format:%h%x1f%s', `HEAD..${upstream}`],
        { allowFail: true },
      );
      if (logRes.code === 0) {
        behindCommits = logRes.stdout.split('\n').filter(Boolean).map((line) => {
          const [hash, ...rest] = line.split('\x1f');
          return { hash, subject: rest.join('\x1f') };
        });
      }
    }
  }
  const remote = upstream ? upstream.split('/')[0] : (remotes[0] || '');
  return {
    branch,
    upstream,
    remote,
    hasRemote: remotes.length > 0,
    ahead,
    behind,
    behindCommits,
  };
}

/**
 * @param {string} repoRoot
 * @param {string[]} relOrAbsPaths - paths inside repo
 */
export async function gitStage(repoRoot, relOrAbsPaths) {
  const args = ['add', '--', ...relOrAbsPaths.map((p) => pathToRepoRelative(repoRoot, p))];
  await runGit(repoRoot, args);
}

export async function gitUnstage(repoRoot, relOrAbsPaths) {
  const rel = relOrAbsPaths.map((p) => pathToRepoRelative(repoRoot, p));
  await runGit(repoRoot, ['restore', '--staged', '--', ...rel]);
}

/**
 * @param {string} message
 */
export async function gitCommit(repoRoot, message) {
  const msg = message.trim();
  if (!msg) throw new Error('提交说明不能为空。');
  if (msg.length > 5000) throw new Error('提交说明过长（上限 5000 字符）。');
  await runGit(repoRoot, ['commit', '-m', msg]);
}

export async function gitFetch(repoRoot, { prune = true, timeoutMs = 45_000 } = {}) {
  const args = ['fetch', '--quiet', ...(prune ? ['--prune'] : [])];
  const { stdout, stderr } = await runGit(repoRoot, args, { timeoutMs });
  return { output: `${stdout}\n${stderr}`.trim() };
}

export async function gitPull(repoRoot) {
  const beforeRes = await runGit(repoRoot, ['rev-parse', 'HEAD'], { allowFail: true });
  const headBefore = beforeRes.code === 0 ? beforeRes.stdout.trim() : '';
  const { stdout, stderr } = await runGit(repoRoot, ['pull', '--no-rebase', '--no-edit'], {
    timeoutMs: 120_000,
  });
  const afterRes = await runGit(repoRoot, ['rev-parse', 'HEAD'], { allowFail: true });
  const headAfter = afterRes.code === 0 ? afterRes.stdout.trim() : '';
  let changedCommits = 0;
  let changedFiles = 0;
  if (headBefore && headAfter && headBefore !== headAfter) {
    const countRes = await runGit(repoRoot, ['rev-list', '--count', `${headBefore}..${headAfter}`], { allowFail: true });
    changedCommits = Number.parseInt(countRes.stdout.trim(), 10) || 0;
    const filesRes = await runGit(repoRoot, ['diff', '--name-only', headBefore, headAfter], { allowFail: true });
    changedFiles = filesRes.stdout.split('\n').filter(Boolean).length;
  }
  const up = await gitUpstreamInfo(repoRoot);
  const output = `${stdout || ''}\n${stderr || ''}`.trim();
  const upToDate = Boolean(headBefore && headBefore === headAfter && up.behind === 0);
  return {
    pulled: !upToDate && (Boolean(headBefore !== headAfter) || changedCommits > 0),
    upToDate,
    changedCommits,
    changedFiles,
    headBefore,
    headAfter,
    output: output.length > 600 ? `${output.slice(0, 600)}…` : output,
    ...up,
  };
}

export async function gitPush(repoRoot) {
  const { stdout, stderr } = await runGit(repoRoot, ['push'], { timeoutMs: 120_000 });
  const up = await gitUpstreamInfo(repoRoot);
  const output = `${stdout || ''}\n${stderr || ''}`.trim();
  return {
    output: output.length > 600 ? `${output.slice(0, 600)}…` : output,
    ...up,
  };
}

/** Discard worktree changes for one file (not unstage). */
export async function gitRevertWorktree(repoRoot, absPath) {
  const rel = pathToRepoRelative(repoRoot, absPath);
  await runGit(repoRoot, ['restore', '--worktree', '--source=HEAD', '--', rel]);
}

/**
 * Discard worktree changes for many files at once.
 * Tracked files are restored from HEAD; untracked files are deleted.
 * A path that cannot be restored (e.g. staged-new with no HEAD entry) is
 * reported instead of aborting the whole batch.
 * @param {string} repoRoot
 * @param {{ abs: string, untracked?: boolean }[]} entries
 */
export async function gitRevertWorktreeMany(repoRoot, entries) {
  let restored = 0;
  let deleted = 0;
  /** @type {string[]} */
  const failed = [];
  for (const entry of entries) {
    try {
      if (entry.untracked) {
        await rm(entry.abs, { force: true });
        deleted += 1;
        continue;
      }
      const rel = pathToRepoRelative(repoRoot, entry.abs);
      await runGit(repoRoot, ['restore', '--worktree', '--source=HEAD', '--', rel]);
      restored += 1;
    } catch {
      failed.push(entry.abs);
    }
  }
  return { restored, deleted, failed };
}

/**
 * @param {string} repoRoot
 * @param {string} filePath
 */
export function pathToRepoRelative(repoRoot, filePath) {
  const abs = path.isAbsolute(filePath) ? path.normalize(filePath) : path.join(repoRoot, filePath);
  const rel = path.relative(repoRoot, abs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('路径不在该 Git 仓库内。');
  }
  return rel.split(path.sep).join('/');
}

/**
 * Map abs path -> short badge for file tree (M, U, A, D, …)
 * @param {GitChange[]} changes
 * @param {string} abs
 */
export function gitBadgeForFile(changes, abs) {
  const norm = path.normalize(abs).toLowerCase();
  const hit = changes.find((c) => c.abs.toLowerCase() === norm);
  if (!hit) return '';
  if (hit.index === '?' && hit.worktree === '?') return 'U';
  if (hit.index !== ' ' && hit.index !== '?') return 'S'; // staged (index)
  if (hit.worktree === 'M') return 'M';
  if (hit.worktree === 'D') return 'D';
  return '•';
}

/** @typedef {'worktree'|'staged'|'commit'} GitDiffMode */

const MAX_DIFF_FILE_BYTES = 2 * 1024 * 1024;

function countLines(text) {
  if (!text) return 0;
  const t = text.endsWith('\n') ? text.slice(0, -1) : text;
  return t ? t.split('\n').length : 0;
}

function normalizeEol(text) {
  return typeof text === 'string' ? text.replace(/\r\n/g, '\n').replace(/\r/g, '\n') : text;
}

export function parseNumstat(stdout) {
  const lines = (stdout ?? '').split('\n').map((s) => s.trim()).filter(Boolean);
  if (!lines.length) return null;
  let added = 0;
  let removed = 0;
  let found = false;
  for (const line of lines) {
    const parts = line.split('\t');
    if (parts.length < 2) continue;
    found = true;
    if (parts[0] === '-' || parts[1] === '-') return { added: 0, removed: 0, binary: true };
    added += Number.parseInt(parts[0], 10) || 0;
    removed += Number.parseInt(parts[1], 10) || 0;
  }
  return found ? { added, removed, binary: false } : null;
}

export async function gitDiffNumstat(repoRoot, rel, mode = 'worktree') {
  const args = mode === 'staged'
    ? ['diff', '--numstat', '--cached', '--', rel]
    : ['diff', '--numstat', 'HEAD', '--', rel];
  const { stdout } = await runGit(repoRoot, args, { allowFail: true });
  return parseNumstat(stdout);
}

/**
 * 生成 git 原生 unified diff（只含变更行与上下文），供 diff2html 渲染。
 * 这是「折叠未改动」的正确做法：git 默认 -U3 只输出 3 行上下文。
 */
export async function gitUnifiedPatch(repoRoot, opts = {}) {
  const mode = opts.mode ?? 'worktree';
  const rel = opts.rel || '';
  const baseArgs = mode === 'staged'
    ? ['diff', '--cached', '--no-color', '-U3']
    : ['diff', 'HEAD', '--no-color', '-U3'];
  const args = [...baseArgs];
  if (rel) args.push('--', rel);
  const { stdout } = await runGit(repoRoot, args, { allowFail: true });
  return normalizeEol(stdout ?? '');
}

/**
 * Left/right content for Monaco diff editor.
 * @param {string} repoRoot
 * @param {string} absPath
 * @param {{ mode?: GitDiffMode, commit?: string }} opts
 */
export async function gitFileDiffSides(repoRoot, absPath, opts = {}) {
  const mode = opts.mode ?? 'worktree';
  const rel = pathToRepoRelative(repoRoot, absPath);
  let original = '';
  let modified = '';
  let originalLabel = 'HEAD（已提交）';
  let modifiedLabel = '工作区';

  if (mode === 'commit' && opts.commit) {
    const commit = opts.commit;
    const { code: afterCode, stdout: after } = await runGit(repoRoot, ['show', `${commit}:${rel}`], {
      allowFail: true,
    });
    const { code: beforeCode, stdout: before } = await runGit(repoRoot, ['show', `${commit}^:${rel}`], {
      allowFail: true,
    });
    original = beforeCode === 0 ? before : '';
    modified = afterCode === 0 ? after : '';
    originalLabel = `${commit.slice(0, 7)}^`;
    modifiedLabel = commit.slice(0, 7);
    return { original: normalizeEol(original), modified: normalizeEol(modified), originalLabel, modifiedLabel, rel };
  }

  if (mode === 'staged') {
    modifiedLabel = '暂存区';
    const { code: idxCode, stdout: idx } = await runGit(repoRoot, ['show', `:0:${rel}`], { allowFail: true });
    modified = idxCode === 0 ? idx : '';
    const { code: headCode, stdout: head } = await runGit(repoRoot, ['show', `HEAD:${rel}`], { allowFail: true });
    original = headCode === 0 ? head : '';
    return { original: normalizeEol(original), modified: normalizeEol(modified), originalLabel, modifiedLabel, rel };
  }

  // worktree (default): compare HEAD vs disk
  modifiedLabel = '工作区';
  const { code: headCode, stdout: head } = await runGit(repoRoot, ['show', `HEAD:${rel}`], { allowFail: true });
  original = headCode === 0 ? head : '';
  try {
    modified = await readFileFs(absPath, 'utf8');
  } catch {
    modified = '';
  }
  if (headCode !== 0) {
    original = '';
    originalLabel = '(空 / 新文件)';
  }
  return { original: normalizeEol(original), modified: normalizeEol(modified), originalLabel, modifiedLabel, rel };
}

/**
 * All changed files in a repo with original/modified sides (for全量 Diff 页面).
 * @param {string} repoRoot
 * @param {{ mode?: 'worktree'|'staged' }} opts
 */
export async function gitAllDiffSides(repoRoot, opts = {}) {
  const mode = opts.mode ?? 'worktree';
  const snap = await gitStatusSnapshot(repoRoot);
  const selected = snap.changes.filter((ch) => {
    if (mode === 'staged') return ch.index !== ' ' && ch.index !== '?';
    // "全部改动" = 所有未提交内容（含暂存、未暂存、新增、删除），与 HEAD 比较。
    return true;
  });
  const files = [];
  for (const ch of selected) {
    try {
      const sides = await gitFileDiffSides(repoRoot, ch.abs, { mode });
      const stat = await gitDiffNumstat(repoRoot, sides.rel, mode);
      let added = stat?.added ?? 0;
      let removed = stat?.removed ?? 0;
      if (!stat) {
        if (ch.kind === 'untracked') added = countLines(sides.modified);
        else if (ch.kind === 'deleted') removed = countLines(sides.original);
      }
      let patch = '';
      if (ch.kind === 'untracked') {
        const lines = (sides.modified || '').split('\n').filter((_, i, a) => i < a.length - 1 || a[i] !== '');
        patch = `diff --git a/${sides.rel} b/${sides.rel}\nnew file mode 100644\n--- /dev/null\n+++ b/${sides.rel}\n@@ -0,0 +1,${lines.length} @@\n${lines.map((l) => `+${l}`).join('\n')}\n`;
      } else if (ch.kind === 'deleted') {
        const lines = (sides.original || '').split('\n').filter((_, i, a) => i < a.length - 1 || a[i] !== '');
        patch = `diff --git a/${sides.rel} b/${sides.rel}\ndeleted file mode 100644\n--- a/${sides.rel}\n+++ /dev/null\n@@ -1,${lines.length} +0,0 @@\n${lines.map((l) => `-${l}`).join('\n')}\n`;
      } else {
        patch = await gitUnifiedPatch(repoRoot, { rel: sides.rel, mode });
      }
      const bytes = Buffer.byteLength(`${sides.original}\n${sides.modified}`, 'utf8');
      if (bytes > MAX_DIFF_FILE_BYTES) {
        files.push({
          abs: ch.abs,
          rel: sides.rel,
          original: '',
          modified: '',
          originalLabel: sides.originalLabel,
          modifiedLabel: sides.modifiedLabel,
          status: ch.index !== ' ' && ch.index !== '?' ? ch.index : ch.worktree,
          kind: ch.kind,
          added,
          removed,
          skipped: `文件过大（${(bytes / 1024 / 1024).toFixed(1)} MB），已跳过`,
        });
        continue;
      }
      files.push({
        abs: ch.abs,
        rel: sides.rel,
        original: sides.original,
        modified: sides.modified,
        patch,
        originalLabel: sides.originalLabel,
        modifiedLabel: sides.modifiedLabel,
        status: ch.index !== ' ' && ch.index !== '?' ? ch.index : ch.worktree,
        kind: ch.kind,
        added,
        removed,
      });
    } catch {
      /* skip unreadable / binary */
    }
  }
  const totalAdded = files.reduce((n, f) => n + (f.added ?? 0), 0);
  const totalRemoved = files.reduce((n, f) => n + (f.removed ?? 0), 0);
  const combinedPatch = files.map((f) => f.patch || '').filter(Boolean).join('\n');
  return { repoRoot, branch: snap.branch, mode, files, patch: combinedPatch, added: totalAdded, removed: totalRemoved };
}

/**
 * @param {string} repoRoot
 * @param {number|{ limit?: number, scope?: 'local'|'remote'|'all' }} [options]
 */
export async function gitLog(repoRoot, options = 50) {
  const opts = typeof options === 'number' ? { limit: options } : (options || {});
  const limit = Math.max(1, Math.min(300, Number(opts.limit) || 50));
  const scope = ['local', 'remote', 'all'].includes(opts.scope) ? opts.scope : 'local';
  const up = await gitUpstreamInfo(repoRoot);

  let revArgs = ['HEAD'];
  if (scope === 'remote') {
    revArgs = up.upstream
      ? [up.upstream]
      : ['--exclude=refs/remotes/*/HEAD', '--remotes'];
  } else if (scope === 'all') {
    revArgs = ['--exclude=refs/remotes/*/HEAD', '--all'];
  }

  const { stdout, code } = await runGit(repoRoot, [
    'log',
    `-${limit}`,
    '--date=iso-strict',
    '--pretty=format:%H%x1f%an%x1f%ad%x1f%D%x1f%s',
    ...revArgs,
  ], { allowFail: true });

  if (code !== 0 && scope !== 'local') {
    // e.g. repository with no remote-tracking refs yet
    return { commits: [], upstream: up.upstream, scope };
  }

  const commits = stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const parts = line.split('\x1f');
      const [hash, author, date, decorations, ...rest] = parts;
      const refs = String(decorations || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => s.replace(/^HEAD ->\s*/, '').replace(/^tag:\s*/, ''));
      return {
        hash,
        author,
        date,
        subject: rest.join('\x1f') || '',
        refs: [...new Set(refs)],
      };
    });

  // Mark which commits are already reachable from local HEAD (no network).
  const headRes = await runGit(repoRoot, ['rev-list', '-n', '500', 'HEAD'], { allowFail: true });
  const localHashes = new Set(
    (headRes.code === 0 ? headRes.stdout : '').split('\n').map((s) => s.trim()).filter(Boolean),
  );
  for (const c of commits) c.inLocal = localHashes.has(c.hash);

  return { commits, upstream: up.upstream, scope };
}

/**
 * @param {string} repoRoot
 * @param {string} commit
 */
export async function gitShowCommit(repoRoot, commit) {
  const { stdout: meta } = await runGit(repoRoot, [
    'show',
    '-s',
    '--date=iso-strict',
    '--pretty=format:%H%x1f%an%x1f%ad%x1f%s',
    commit,
  ]);
  const parts = meta.trim().split('\x1f');
  const [hash, author, date, ...rest] = parts;
  const { stdout: nameStat } = await runGit(repoRoot, ['show', '--name-status', '--pretty=format:', commit]);
  const files = [];
  for (const line of nameStat.split('\n').filter(Boolean)) {
    const m = line.match(/^([AMDRTUX?]+)\s+(.+)$/);
    if (m) files.push({ status: m[1], path: m[2] });
  }
  const { stdout: patch } = await runGit(repoRoot, ['show', commit, '--no-color']);
  return {
    hash,
    author,
    date,
    subject: rest.join('\x1f'),
    files,
    patch,
  };
}

export async function gitListBranches(repoRoot) {
  const { stdout } = await runGit(repoRoot, ['branch', '--no-color']);
  const branches = [];
  let current = '';
  for (const line of stdout.split('\n').filter(Boolean)) {
    const cur = line.startsWith('*');
    const name = line.replace(/^\*\s+/, '').trim();
    if (cur) current = name;
    branches.push({ name, current: cur });
  }
  const { stdout: remoteOut } = await runGit(
    repoRoot,
    ['for-each-ref', '--format=%(refname:short)', 'refs/remotes'],
    { allowFail: true },
  );
  const remoteBranches = remoteOut
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => s && !s.endsWith('/HEAD'));
  const up = await gitUpstreamInfo(repoRoot);
  return { current, branches, remoteBranches, upstream: up.upstream, ahead: up.ahead, behind: up.behind, hasRemote: up.hasRemote };
}

export async function gitCheckout(repoRoot, branch) {
  const name = branch.trim();
  if (!name) throw new Error('分支名不能为空。');
  await runGit(repoRoot, ['checkout', name]);
}


/* ------------------------------------------------ editor gutter baseline */

const GUTTER_BASELINE_MAX_BYTES = 4 * 1024 * 1024;

/** Run git and capture stdout as raw bytes (blob contents may be binary). */
function runGitBytes(cwd, args) {
  return new Promise((resolve) => {
    const proc = spawn('git', args, {
      cwd,
      windowsHide: true,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
    });
    const chunks = [];
    proc.stdout?.on('data', (d) => chunks.push(d));
    proc.stderr?.on('data', () => {});
    proc.on('error', () => resolve({ code: 1, bytes: Buffer.alloc(0) }));
    proc.on('close', (code) => resolve({ code: code ?? 1, bytes: Buffer.concat(chunks) }));
  });
}

function decodeBaselineBlob(bytes) {
  if (bytes.includes(0)) return { binary: true, text: '' };
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { binary: false, text: normalizeEol(text) };
  } catch {
    return { binary: true, text: '' };
  }
}

/**
 * Baselines for the editor's per-line change markers, matching VS Code:
 * - the primary baseline is the index (":0:path"), i.e. unstaged changes;
 * - staged changes are HEAD vs index, shown as secondary markers.
 * Untracked, ignored, conflicted and binary files report enabled: false.
 * @param {string} absPath absolute file path inside a registered project folder
 * @param {string[]} allowedRoots
 */
export async function gitGutterBaseline(absPath, allowedRoots) {
  const none = (reason) => ({ abs: absPath, enabled: false, reason });
  let safe;
  try {
    safe = await realpath(absPath);
  } catch {
    return none('missing');
  }
  const repoRoot = await gitTopLevel(path.dirname(safe));
  if (!repoRoot) return none('no-repo');
  let root;
  try {
    root = await assertRepoAllowed(repoRoot, allowedRoots);
  } catch {
    return none('no-repo');
  }
  let rel;
  try {
    rel = pathToRepoRelative(root, safe);
  } catch {
    return none('outside');
  }
  if (rel === '.git' || rel.startsWith('.git/')) return none('git-dir');

  const staged = await runGit(root, ['--literal-pathspecs', 'ls-files', '--stage', '-z', '--', rel], { allowFail: true });
  const entries = String(staged.stdout || '').split('\0').filter(Boolean);
  if (!entries.length) {
    const ignored = await runGit(root, ['check-ignore', '-q', '--', rel], { allowFail: true });
    return { ...none(ignored.code === 0 ? 'ignored' : 'untracked'), repoRoot: root };
  }
  // "<mode> <sha> <stage>\t<path>"
  const stages = entries.map((entry) => entry.split(' ')[2]?.[0]);
  if (stages.some((stage) => stage !== '0')) {
    return { ...none('conflicted'), repoRoot: root };
  }
  if (entries.some((entry) => entry.startsWith('160000 '))) {
    return { ...none('submodule'), repoRoot: root };
  }

  const indexBlob = await runGitBytes(root, ['--literal-pathspecs', 'show', `:0:${rel}`]);
  if (indexBlob.code !== 0) return { ...none('untracked'), repoRoot: root };
  if (indexBlob.bytes.length > GUTTER_BASELINE_MAX_BYTES) return { ...none('too-large'), repoRoot: root };
  const index = decodeBaselineBlob(indexBlob.bytes);

  const headBlob = await runGitBytes(root, ['--literal-pathspecs', 'show', `HEAD:${rel}`]);
  const headExists = headBlob.code === 0;
  if (headExists && headBlob.bytes.length > GUTTER_BASELINE_MAX_BYTES) return { ...none('too-large'), repoRoot: root };
  const head = headExists ? decodeBaselineBlob(headBlob.bytes) : { binary: false, text: '' };

  if (index.binary || head.binary) return { ...none('binary'), repoRoot: root };
  return {
    abs: absPath,
    enabled: true,
    repoRoot: root,
    rel,
    index: index.text,
    head: head.text,
    headExists,
  };
}
