/**
 * antigravity-sidebench MCP server — file tree, editor, terminal and Git for Antigravity projects.
 *
 * Design: no "current workspace" concept. The editor shows ALL folders from
 * every Antigravity project, grouped by project name. Files are addressed by
 * their absolute OS path; the sandbox check verifies that the path falls under
 * one of the known project folders.
 */

import { readFile, writeFile, mkdir, readdir, stat, realpath, rename, rm, open } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  assertRepoAllowed,
  gitCommit,
  gitFetch,
  gitPull,
  gitPush,
  gitRevertWorktree,
  gitRevertWorktreeMany,
  gitStage,
  gitStatusSnapshot,
  gitTopLevel,
  gitUnstage,
  gitFileDiffSides,
  gitDiffNumstat,
  gitUnifiedPatch,
  gitAllDiffSides,
  gitLog,
  gitShowCommit,
  gitListBranches,
  gitCheckout,
  gitGutterBaseline,
} from './git.mjs';
import {
  createTerminalSession,
  listTerminalSessions,
  terminalWrite,
  terminalRead,
  terminalResize,
  terminalClose,
} from './terminal.mjs';
import { readPwshTerminalFont } from './terminal-font.mjs';
import { buildUniqueTerminalFolders, normalizeTerminalFolderKey } from './terminal-folders.mjs';
import {
  clearLspFailures,
  closeAllLspSessions,
  languageInfo,
  lspDefinition,
  lspDiagnostics,
  lspDocumentSymbols,
  lspHover,
  lspReferences,
  lspStatus,
  pruneLanguageServers,
  lspSync,
  resolveLanguageCommand,
  isLanguageServerDisabled,
  languageServerKeys,
  setDisabledLanguageServers,
  stopLanguageServersForLanguage,
} from './lsp.mjs';
import { installLanguageServer, isInstallableLanguage } from './lsp-install.mjs';

const HTML_PATH = fileURLToPath(new URL('../dist/app.html', import.meta.url));
const UI_URI = 'ui://antigravity-sidebench/app.html';
const MAX_TEXT_BYTES = 8_000_000;
const MAX_TEXT_LABEL = `${MAX_TEXT_BYTES / 1_000_000} MB`;
// The tree shows everything — `node_modules`, `.git`, `dist`, virtualenvs and
// friends included. Folders are read on demand, one level at a time, so the
// only remaining guards are generous and reported as `truncated`.
const MAX_TREE_DEPTH = 32;
const MAX_TREE_ENTRIES = 60_000;
const MAX_DIR_ENTRIES = 5_000;
// Ctrl+P 索引跳过的依赖/构建目录：这些目录几乎不会有人用快速打开去找源码，
// 却往往占掉索引的绝大多数条目（一个 node_modules 就上万）。只影响索引，
// 左侧文件树依旧完整展示；需要搜依赖时可设 SIDEBENCH_INDEX_ALL=1 关掉跳过。
const INDEX_SKIP_DIRS = new Set([
  // 依赖
  'node_modules', 'bower_components', 'jspm_packages', 'vendor', 'pods', 'site-packages',
  // 构建产物
  'dist', 'out', 'build', 'obj', 'target', 'coverage',
  '.next', '.nuxt', '.output', '.svelte-kit', '.angular', '.nx', '.turbo', '.parcel-cache',
  '.vercel', '.netlify', '.expo', '.dart_tool', '.gradle', '.terraform', 'deriveddata',
  // 缓存与虚拟环境
  '.git', '.hg', '.svn', '.cache', '.yarn', '.pnpm-store', '.nyc_output',
  '__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.tox',
  '.venv', 'venv', 'virtualenv',
]);
const INDEX_INCLUDE_ALL = /^(?:1|true|yes|on)$/i.test(process.env.SIDEBENCH_INDEX_ALL?.trim() || '');
// 一页只回一小段：宿主的 JSON-RPC 单行有上限，整份索引直接返回会撑爆一帧并断开连接。
// 按字节切页，客户端拿 next 游标循环取完为止。
const INDEX_PAGE_BYTES = 128 * 1024;
const INDEX_PAGE_ENTRIES = 4_000;
// 翻页期间目录遍历结果缓存，避免每一页都重新扫盘；过期后下次 Ctrl+P 重新建立。
const INDEX_CACHE_TTL_MS = 60_000;
// 代码搜索（双击 Shift）：每次只回一小段命中，客户端按 next 游标继续取。
// 单次查询总量封顶，避免一个过于宽泛的关键词把整个项目逐行扫完。
const SEARCH_MAX_HITS = 2_000;
const SEARCH_PAGE_HITS = 200;
const SEARCH_PAGE_FILES = 800;
const SEARCH_PER_FILE_HITS = 20;
const SEARCH_LINE_CHARS = 400;
const SEARCH_LINE_LEAD = 120;
// 搜索快照用于在替换前核对文件是否被外部改动；替换快照用于一键撤回。
const SEARCH_SNAPSHOT_TTL_MS = 10 * 60_000;
const SEARCH_SNAPSHOT_LIMIT = 25;
const REPLACE_MAX_FILES = 1_000;
const REPLACE_MAX_HITS = 100_000;
const REPLACE_SNAPSHOT_LIMIT = 20;
const REPLACE_SNAPSHOT_MAX_BYTES = 64 * 1024 * 1024;
const WORD_CHAR_RE = /[\p{L}\p{N}_]/u;
const TEXT_EXTENSIONS = new Set([
  '.txt', '.md', '.mdx', '.markdown',
  '.json', '.jsonc', '.json5', '.yaml', '.yml', '.toml', '.ini',
  '.env', '.example',
  '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.vue', '.svelte',
  '.html', '.css', '.scss', '.less', '.svg', '.xml',
  '.py', '.pyi', '.go', '.rs', '.java', '.kt',
  '.c', '.h', '.cpp', '.hpp', '.cs', '.php', '.rb',
  '.sh', '.ps1', '.bat', '.sql', '.graphql', '.gql', '.proto',
  '.lock',
]);

// Binary image formats the panel can preview (SVG stays text-editable and is
// handled by the editor, so it is not part of this set).
const IMAGE_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico', '.avif',
]);
const MAX_IMAGE_BYTES = 10_000_000;
const MAX_IMAGE_LABEL = `${MAX_IMAGE_BYTES / 1_000_000} MB`;
// Used by `read_image`, which also serves SVG so README previews can inline
// relative images instead of only raster formats.
const IMAGE_MIME = new Map([
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
  ['.bmp', 'image/bmp'],
  ['.ico', 'image/x-icon'],
  ['.avif', 'image/avif'],
  ['.svg', 'image/svg+xml'],
]);

// Remote images referenced by a README are fetched by the server (the panel
// iframe cannot reach the network). Only public http(s) hosts are allowed and
// the body is capped, so a document cannot turn the panel into an SSRF proxy.
const MAX_REMOTE_IMAGE_BYTES = 5_000_000;
const MAX_REMOTE_IMAGE_LABEL = '5 MB';
const REMOTE_IMAGE_TIMEOUT_MS = 8_000;
const REMOTE_IMAGE_MAX_REDIRECTS = 3;
const REMOTE_IMAGE_CACHE_LIMIT = 200;
/** url → { url, mime, bytes, base64 } */
const remoteImageCache = new Map();

/* ------------------------------------------------------------------ settings */

const SETTINGS_MAX_BYTES = 64 * 1024;

/** 面板设置目录：SIDEBENCH_DATA_DIR 优先，否则用各平台的用户数据目录。 */
function userDataDir() {
  const override = process.env.SIDEBENCH_DATA_DIR?.trim();
  if (override) return override;
  const home = process.env.USERPROFILE || process.env.HOME || '';
  if (process.platform === 'win32') {
    const base = process.env.APPDATA || (home ? path.join(home, 'AppData', 'Roaming') : '');
    return base ? path.join(base, 'antigravity-sidebench') : '';
  }
  if (process.platform === 'darwin') {
    return home ? path.join(home, 'Library', 'Application Support', 'antigravity-sidebench') : '';
  }
  const base = process.env.XDG_CONFIG_HOME || (home ? path.join(home, '.config') : '');
  return base ? path.join(base, 'antigravity-sidebench') : '';
}

function settingsFilePath() {
  const dir = userDataDir();
  return dir ? path.join(dir, 'settings.json') : '';
}

/** 读取已保存的面板设置；文件不存在时返回 null。 */
async function readStoredSettings() {
  const file = settingsFilePath();
  if (!file) return null;
  let raw;
  try {
    raw = await readFile(file, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
  if (Buffer.byteLength(raw) > SETTINGS_MAX_BYTES) throw new Error('设置文件过大');
  const parsed = JSON.parse(raw);
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
}

/** 原子写入（临时文件 + rename），避免半写状态。 */
async function writeStoredSettings(settings) {
  const file = settingsFilePath();
  if (!file) throw new Error('无法确定设置存储目录');
  const body = `${JSON.stringify(settings, null, 2)}\n`;
  if (Buffer.byteLength(body) > SETTINGS_MAX_BYTES) throw new Error('设置数据过大');
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, body, 'utf8');
  await rename(tmp, file);
  return file;
}

/* ------------------------------------------------------------------ diagnostics */

const DIAG_MAX_BYTES = 256 * 1024;

/** 追加一条面板诊断记录；超过上限时只保留最近 40 条。 */
async function appendClientDiag(payload) {
  const dir = userDataDir();
  if (!dir) throw new Error('无法确定日志目录');
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, 'diag.jsonl');
  let existing = '';
  try {
    existing = await readFile(file, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  let next = `${existing}${JSON.stringify({ at: new Date().toISOString(), ...payload })}\n`;
  if (Buffer.byteLength(next) > DIAG_MAX_BYTES) {
    next = `${next.trim().split('\n').slice(-40).join('\n')}\n`;
  }
  await writeFile(file, next, 'utf8');
  return file;
}

/* ------------------------------------------------------------------ projects */

function projectsDir() {
  const home = process.env.USERPROFILE || process.env.HOME;
  return home ? path.join(home, '.gemini', 'config', 'projects') : '';
}

/**
 * Returns every Antigravity project with its folder list.
 * Projects are sorted by name; each project lists all its registered folders.
 * Antigravity's project files are only read, never modified.
 */
async function loadAllProjects() {
  const dir = projectsDir();
  if (!dir) return [];

  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  const projects = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const filePath = path.join(dir, entry.name);
    try {
      const raw = JSON.parse(await readFile(filePath, 'utf8'));
      const folders = [];

      for (const resource of raw?.projectResources?.resources ?? []) {
        const uri = resource?.folderUri ?? resource?.gitFolder?.folderUri;
        if (!uri?.startsWith('file:')) continue;
        try {
          const folder = await realpath(fileURLToPath(uri));
          if ((await stat(folder)).isDirectory()) {
            folders.push(folder);
          }
        } catch { /* moved or deleted */ }
      }

      if (!folders.length) continue;

      projects.push({
        id: raw?.id ?? entry.name.replace(/\.json$/, ''),
        name: raw?.name || path.basename(folders[0]),
        folders,
      });
    } catch { /* malformed file */ }
  }

  projects.sort((a, b) => a.name.localeCompare(b.name, 'zh'));
  return projects;
}

/**
 * 项目选择：sidebench 自己的 settings.json 里记录用户取消勾选的项目 ID。
 * 缺省或为空时全部启用（兼容旧用户）。取消勾选的项目仍会被发现，随时可以重新勾选。
 */
function normalizeDisabledProjectIds(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  const seen = new Set();
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const id = String(item).trim();
    if (!id || id.length > 500 || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

async function readDisabledProjectIds() {
  try {
    const settings = await readStoredSettings();
    return normalizeDisabledProjectIds(settings?.disabledProjectIds);
  } catch {
    // 设置文件损坏时按全部启用处理，不影响项目加载。
    return [];
  }
}

/**
 * Projects enabled in sidebench: every discovered Antigravity project except
 * the ones the user unchecked in the project selection settings.
 */
async function loadProjects() {
  const projects = await loadAllProjects();
  const disabled = new Set(await readDisabledProjectIds());
  if (!disabled.size) return projects;
  return projects.filter((project) => !disabled.has(String(project.id)));
}

/** Every discovered project with its enabled flag, for the project selection UI. */
async function describeAllProjects() {
  const projects = await loadAllProjects();
  const disabled = new Set(await readDisabledProjectIds());
  return projects.map(({ id, name, folders }) => ({
    id,
    name,
    folders,
    enabled: !disabled.has(String(id)),
  }));
}

/**
 * 语言服务器开关：sidebench 自己的 settings.json 里记录用户关闭的语言。
 * 缺省或为空时全部开启。关闭只停止 sidebench 自己启动的语言服务器进程，不删除已安装文件。
 */
function normalizeDisabledLanguageServers(value) {
  if (!Array.isArray(value)) return [];
  const known = new Set(languageServerKeys());
  const out = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const key = item.trim().toLowerCase();
    if (!known.has(key) || out.includes(key)) continue;
    out.push(key);
  }
  return out;
}

async function readDisabledLanguageServers() {
  try {
    const settings = await readStoredSettings();
    return normalizeDisabledLanguageServers(settings?.disabledLanguageServers);
  } catch {
    return [];
  }
}

async function applyDisabledLanguageServersFromDisk() {
  setDisabledLanguageServers(await readDisabledLanguageServers());
}

/** Status of every language server sidebench can use, for the settings page. */
async function describeLanguageServers() {
  const projects = await loadProjects();
  const roots = [...new Set(projects.flatMap((p) => p.folders))];
  const status = lspStatus({ roots, abs: '' });
  return languageServerKeys().map((key) => {
    const item = status.languages[key] || {};
    const running = (status.sessions || []).filter((session) => session.key === key);
    return {
      key,
      label: item.label || key,
      installed: Boolean(item.available),
      source: item.source || '',
      command: item.command || '',
      installable: Boolean(item.installable),
      installHint: item.installHint || '',
      enabled: !isLanguageServerDisabled(key),
      running: running.length,
    };
  });
}

/** Shut down language servers whose workspace root no enabled project covers. */
async function pruneLspForEnabledProjects() {
  try {
    const projects = await loadProjects();
    return pruneLanguageServers([...new Set(projects.flatMap((p) => p.folders))]);
  } catch {
    return [];
  }
}

/* ----------------------------------------------------------------- file tree */

/**
 * One directory level: sub-folders and every file (binary or not). The panel
 * asks for a folder only when it is expanded, so a large `node_modules` costs
 * nothing until someone opens it.
 */
async function listChildren(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return { items: [], truncated: false };
  }
  entries.sort((a, b) =>
    a.isDirectory() === b.isDirectory()
      ? a.name.localeCompare(b.name)
      : a.isDirectory() ? -1 : 1,
  );

  const items = [];
  let truncated = false;
  for (const entry of entries) {
    if (items.length >= MAX_DIR_ENTRIES) {
      truncated = true;
      break;
    }
    // Symlinks stay out of the tree: following them could loop, or point at
    // files outside the project folder the sandbox allows.
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      items.push({ abs: full, type: 'directory' });
      continue;
    }
    if (!entry.isFile()) continue;
    // Every file is listed, binaries and oversized files included, so the tree
    // never looks like it lost something. `readable` only tells the panel
    // whether the editor can open it.
    // Unknown extensions are classified by content when the user opens them.
    const kind = fileKind(entry.name) || 'auto';
    let size;
    let readable = false;
    try {
      const info = await stat(full);
      size = info.size;
      const limit = kind === 'image' ? MAX_IMAGE_BYTES : MAX_TEXT_BYTES;
      readable = info.size <= limit;
    } catch { /* unreadable, still list it */ }
    items.push({
      abs: full,
      type: 'file',
      ...(size === undefined ? {} : { size }),
      readable,
      ...(kind ? { kind } : {}),
    });
  }

  return { items, truncated };
}

/** Run `worker` over `list` with a small concurrency pool. */
async function mapLimit(list, limit, worker) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, list.length) }, async () => {
    while (cursor < list.length) {
      const index = cursor;
      cursor += 1;
      await worker(list[index], index);
    }
  });
  await Promise.all(runners);
}

/**
 * Every openable file under `root`, used to build the Ctrl+P index on demand.
 * 依赖/构建/缓存目录整棵跳过（见 INDEX_SKIP_DIRS）；SIDEBENCH_INDEX_ALL=1 时全量遍历。
 */
async function listFilesRecursive(root) {
  const paths = [];
  let truncated = false;

  async function visit(dir, depth) {
    if (depth > MAX_TREE_DEPTH) {
      truncated = true;
      return;
    }
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (paths.length >= MAX_TREE_ENTRIES) {
        truncated = true;
        return;
      }
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        // 依赖/构建/缓存目录整棵跳过：它们占条目绝大多数，却不是要编辑的源码。
        if (!INDEX_INCLUDE_ALL && INDEX_SKIP_DIRS.has(entry.name.toLowerCase())) continue;
        await visit(full, depth + 1);
        continue;
      }
      if (entry.isFile() && fileKind(entry.name)) paths.push(full);
    }
  }

  await visit(root, 0);

  // Sizes are only needed to drop oversized files, so stat them in parallel
  // instead of paying one round trip per file.
  const files = [];
  await mapLimit(paths, 64, async (full) => {
    try {
      const info = await stat(full);
      const kind = fileKind(full);
      const limit = kind === 'image' ? MAX_IMAGE_BYTES : MAX_TEXT_BYTES;
      // 只回路径与类型：体积只用于这里过滤，客户端不需要，少一份就少一截帧。
      if (info.size <= limit) files.push({ abs: full, kind });
    } catch { /* skip */ }
  });
  files.sort((a, b) => a.abs.localeCompare(b.abs));
  return { files, truncated };
}

/** `text` (editor), `image` (preview) or empty for files the panel cannot open. */
function fileKind(name) {
  const ext = path.extname(String(name).toLowerCase());
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  const base = String(name).toLowerCase().split(/[\\/]/).pop();
  if (base === '.env' || base.startsWith('.env.')) return 'text';
  if (TEXT_EXTENSIONS.has(ext) || ext === '') return 'text';
  return '';
}

/* ------------------------------------------------------------- code search */

function normalizePathKey(absPath) {
  return String(absPath ?? '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

/** 把单个 glob 模式转为针对项目内相对路径（正斜杠）的正则。 */
function globToRegExp(pattern) {
  let p = String(pattern ?? '').trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (!p) return null;
  if (p.startsWith('/')) p = p.slice(1);
  if (p.endsWith('/')) p += '**';
  let body = '';
  for (let i = 0; i < p.length; i += 1) {
    const ch = p[i];
    if (ch === '*') {
      if (p[i + 1] === '*') {
        if (p[i + 2] === '/') {
          body += '(?:.*/)?';
          i += 2;
        } else {
          body += '.*';
          i += 1;
        }
      } else {
        body += '[^/]*';
      }
      continue;
    }
    if (ch === '?') {
      body += '[^/]';
      continue;
    }
    if (ch === '[') {
      const end = p.indexOf(']', i + 1);
      if (end !== -1) {
        let cls = p.slice(i + 1, end);
        if (cls.startsWith('!')) cls = `^${cls.slice(1)}`;
        body += `[${cls}]`;
        i = end;
        continue;
      }
    }
    body += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  const anchored = p.includes('/') ? `^${body}$` : `(?:^|/)${body}$`;
  return new RegExp(anchored, process.platform === 'win32' ? 'i' : '');
}

/** 解析包含 / 排除 glob：多个模式用空格、逗号或分号分隔，! 开头表示排除。 */
function parseGlobFilter(glob) {
  const tokens = String(glob ?? '')
    .split(/[\s,;]+/)
    .map((token) => token.trim())
    .filter(Boolean);
  const includes = [];
  const excludes = [];
  for (const token of tokens) {
    if (token.startsWith('!')) {
      const re = globToRegExp(token.slice(1));
      if (re) excludes.push(re);
    } else {
      const re = globToRegExp(token);
      if (re) includes.push(re);
    }
  }
  return { includes, excludes, raw: tokens.join(', ') };
}

function matchGlobFilter(rel, filter) {
  if (!filter || (!filter.includes.length && !filter.excludes.length)) return true;
  const pathNorm = String(rel || '').replace(/\\/g, '/');
  if (filter.excludes.some((re) => re.test(pathNorm))) return false;
  if (filter.includes.length && !filter.includes.some((re) => re.test(pathNorm))) return false;
  return true;
}

function isWordCharAt(text, index) {
  if (index < 0 || index >= text.length) return false;
  return WORD_CHAR_RE.test(text[index]);
}

function hasWordBoundaries(line, start, length) {
  if (start > 0 && isWordCharAt(line, start - 1)) return false;
  const end = start + length;
  if (end < line.length && WORD_CHAR_RE.test(line[end])) return false;
  return true;
}

/** 正则模式下忽略转义序列与字符类里的大写字母，避免 \D 或 [A-Z] 误触发智能大小写。 */
function smartCaseSensitive(needle, isRegex) {
  if (!isRegex) return /[A-Z]/.test(needle);
  const stripped = String(needle).replace(/\\./g, '').replace(/\[[^\]]*\]/g, '');
  return /[A-Z]/.test(stripped);
}

function buildSearchSpec({ query, caseSensitive, wholeWord, regex, glob } = {}) {
  const needle = String(query ?? '').trim();
  if (needle.length < 2) throw new Error('请至少输入 2 个字符。');
  const isRegex = Boolean(regex);
  const effectiveCase = typeof caseSensitive === 'boolean'
    ? caseSensitive
    : smartCaseSensitive(needle, isRegex);
  let regexObj = null;
  if (isRegex) {
    try {
      regexObj = new RegExp(needle, effectiveCase ? 'g' : 'gi');
    } catch (error) {
      throw new Error(`正则表达式无效：${error?.message || String(error)}`);
    }
  }
  return {
    needle,
    caseSensitive: effectiveCase,
    wholeWord: Boolean(wholeWord),
    regex: isRegex,
    regexObj,
    globFilter: parseGlobFilter(glob),
    globRaw: String(glob ?? '').trim(),
  };
}

/**
 * 解析搜索范围对应的可搜索文本文件，带所属项目与相对根目录路径。
 * 复用 Ctrl+P 的索引缓存与跳过规则：node_modules、dist 等依赖/构建目录不进搜索。
 */
async function searchTargets(projects, scope, projectId) {
  const selected = scope === 'all'
    ? projects
    : [projects.find((item) => item.id === projectId)];
  if (!selected.length || !selected[0]) {
    if (scope === 'all') return [];
    throw new Error('未找到当前项目，请重新加载后再试。');
  }
  const seen = new Set();
  const entries = [];
  for (const project of selected) {
    const folders = [...new Set(project.folders)];
    for (const folder of folders) {
      const entry = await indexedFolder(folder);
      const root = folder.replace(/[\\/]+$/, '');
      for (const file of entry.files) {
        if (file.kind !== 'text') continue;
        const key = normalizePathKey(file.abs);
        if (seen.has(key)) continue;
        seen.add(key);
        const rel = file.abs.length > root.length + 1
          ? file.abs.slice(root.length + 1).replace(/\\/g, '/')
          : path.basename(file.abs);
        entries.push({
          abs: file.abs,
          projectId: project.id,
          project: project.name,
          root,
          rel,
        });
      }
    }
  }
  entries.sort((a, b) => a.abs.localeCompare(b.abs));
  return entries;
}

/** 命中行过长时以命中位置为中心截一段，`start` 仍是命中词在该段内的偏移。 */
function searchSnippet(line, index) {
  if (line.length <= SEARCH_LINE_CHARS) return { text: line, start: index };
  let from = Math.max(0, index - SEARCH_LINE_LEAD);
  if (from + SEARCH_LINE_CHARS > line.length) from = Math.max(0, line.length - SEARCH_LINE_CHARS);
  let text = line.slice(from, from + SEARCH_LINE_CHARS);
  let start = index - from;
  if (from > 0) {
    text = `…${text}`;
    start += 1;
  }
  if (from + SEARCH_LINE_CHARS < line.length) text = `${text}…`;
  return { text, start };
}

/** 在一行文本里找出全部匹配（可限制条数）。 */
function findLineMatches(line, spec, limit = Infinity) {
  const matches = [];
  if (!line) return matches;
  if (spec.regex) {
    const re = new RegExp(spec.regexObj.source, spec.regexObj.flags);
    let match;
    while ((match = re.exec(line)) !== null) {
      const length = match[0].length;
      if (length === 0) {
        re.lastIndex += 1;
        continue;
      }
      if (!spec.wholeWord || hasWordBoundaries(line, match.index, length)) {
        matches.push({ start: match.index, length, raw: match });
        if (matches.length >= limit) break;
      }
    }
    return matches;
  }
  const needle = spec.caseSensitive ? spec.needle : spec.needle.toLowerCase();
  const target = spec.caseSensitive ? line : line.toLowerCase();
  let from = 0;
  while (matches.length < limit) {
    const at = target.indexOf(needle, from);
    if (at === -1) break;
    const length = spec.needle.length;
    if (!spec.wholeWord || hasWordBoundaries(line, at, length)) {
      matches.push({ start: at, length });
    }
    from = at + Math.max(1, spec.needle.length);
  }
  return matches;
}

/**
 * 在一个文本文件里查找匹配。
 * 只统计前 maxHits 处命中；二进制、非 UTF-8、超大文件直接跳过。
 */
async function searchInFile(abs, spec, { meta = null, maxHits = SEARCH_PER_FILE_HITS } = {}) {
  let info;
  try {
    info = await stat(abs);
  } catch {
    return { hits: [], version: '' };
  }
  if (!info.isFile() || info.size > MAX_TEXT_BYTES) return { hits: [], version: '' };

  let bytes;
  try {
    bytes = await readFile(abs);
  } catch {
    return { hits: [], version: '' };
  }
  if (bytes.includes(0)) return { hits: [], version: '' };

  let content;
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { hits: [], version: '' };
  }

  const version = hash(bytes);
  const hits = [];
  const lines = content.split('\n');
  for (let index = 0; index < lines.length && hits.length < maxHits; index += 1) {
    const line = lines[index].replace(/\r$/, '');
    if (!line) continue;
    const lineMatches = findLineMatches(line, spec, maxHits - hits.length);
    for (const match of lineMatches) {
      const snippet = searchSnippet(line, match.start);
      hits.push({
        abs,
        line: index + 1,
        column: match.start + 1,
        length: match.length,
        text: snippet.text,
        start: snippet.start,
        ...(meta ? {
          projectId: meta.projectId,
          project: meta.project,
          root: meta.root,
          rel: meta.rel,
        } : {}),
      });
    }
  }
  return { hits, version };
}

const searchSnapshots = new Map();
const latestSearchIdByKey = new Map();

function searchSnapshotKey(scope, projectId, spec) {
  return JSON.stringify({
    scope: scope === 'all' ? 'all' : 'project',
    projectId: scope === 'all' ? '' : String(projectId || ''),
    query: spec.needle,
    caseSensitive: spec.caseSensitive,
    wholeWord: spec.wholeWord,
    regex: spec.regex,
    glob: spec.globRaw,
  });
}

function pruneSearchSnapshots() {
  const now = Date.now();
  for (const [id, snap] of searchSnapshots) {
    if (now - snap.at > SEARCH_SNAPSHOT_TTL_MS) {
      searchSnapshots.delete(id);
      if (latestSearchIdByKey.get(snap.key) === id) latestSearchIdByKey.delete(snap.key);
    }
  }
  while (searchSnapshots.size > SEARCH_SNAPSHOT_LIMIT) {
    const oldestId = searchSnapshots.keys().next().value;
    const oldest = searchSnapshots.get(oldestId);
    searchSnapshots.delete(oldestId);
    if (oldest && latestSearchIdByKey.get(oldest.key) === oldestId) {
      latestSearchIdByKey.delete(oldest.key);
    }
  }
}

function getOrCreateSearchSnapshot(searchId, key) {
  pruneSearchSnapshots();
  if (searchId) {
    const found = searchSnapshots.get(searchId);
    if (!found) throw new Error('搜索状态已过期，请重新搜索后再试。');
    found.at = Date.now();
    return found;
  }
  const latestId = latestSearchIdByKey.get(key);
  if (latestId && searchSnapshots.has(latestId)) {
    const found = searchSnapshots.get(latestId);
    found.at = Date.now();
    return found;
  }
  const id = randomUUID();
  const snap = { id, at: Date.now(), key, files: new Map() };
  searchSnapshots.set(id, snap);
  latestSearchIdByKey.set(key, id);
  return snap;
}

/* ------------------------------------------------------------- replace */

function decodeTextBytes(bytes) {
  if (bytes.includes(0)) return null;
  let content;
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  const hadBom = bytes.length >= 3
    && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  return { content, hadBom };
}

function encodeTextContent(content, hadBom) {
  return new TextEncoder().encode(`${hadBom ? '\uFEFF' : ''}${content}`);
}

/** 展开正则替换模板中的 $1、$&、$$、$<name> 等占位符。 */
function expandReplacement(template, match, line, offset) {
  const start = typeof match?.index === 'number' ? match.index : offset;
  return String(template).replace(/\$(\$|&|`|'|<([^>]+)>|\d{1,2})/g, (all, token, groupName) => {
    if (token === '$') return '$';
    if (token === '&') return match[0] ?? '';
    if (token === '`') return line.slice(0, start);
    if (token === "'") return line.slice(start + (match[0]?.length ?? 0));
    if (groupName !== undefined) {
      const value = match.groups?.[groupName];
      return value === undefined ? all : value;
    }
    const n = Number(token);
    if (n > 0 && n < match.length) return match[n] ?? '';
    if (token.length === 2) {
      const first = Number(token[0]);
      if (first > 0 && first < match.length) return (match[first] ?? '') + token[1];
    }
    return all;
  });
}

function replaceLinePlain(line, spec, replaceWith, limit = REPLACE_MAX_HITS) {
  const needle = spec.caseSensitive ? spec.needle : spec.needle.toLowerCase();
  const target = spec.caseSensitive ? line : line.toLowerCase();
  const len = spec.needle.length;
  let out = '';
  let last = 0;
  let from = 0;
  let count = 0;
  while (from <= target.length) {
    const at = target.indexOf(needle, from);
    if (at === -1) break;
    if (!spec.wholeWord || hasWordBoundaries(line, at, len)) {
      out += line.slice(last, at) + replaceWith;
      last = at + len;
      count += 1;
      if (count > limit) throw new Error(`替换命中数超过 ${REPLACE_MAX_HITS} 处，请缩小范围。`);
    }
    from = at + Math.max(1, len);
  }
  if (!count) return { line, count: 0 };
  out += line.slice(last);
  return { line: out, count };
}

function replaceLineRegex(line, spec, replaceWith, limit = REPLACE_MAX_HITS) {
  const re = new RegExp(spec.regexObj.source, spec.regexObj.flags);
  let out = '';
  let last = 0;
  let count = 0;
  let match;
  while ((match = re.exec(line)) !== null) {
    const len = match[0].length;
    if (len === 0) {
      re.lastIndex += 1;
      continue;
    }
    if (spec.wholeWord && !hasWordBoundaries(line, match.index, len)) {
      re.lastIndex = match.index + Math.max(1, len);
      continue;
    }
    out += line.slice(last, match.index) + expandReplacement(replaceWith, match, line, match.index);
    last = match.index + len;
    count += 1;
    if (count > limit) throw new Error(`替换命中数超过 ${REPLACE_MAX_HITS} 处，请缩小范围。`);
  }
  if (!count) return { line, count: 0 };
  out += line.slice(last);
  return { line: out, count };
}

/** 按行替换全文，保留原始换行符（CRLF / LF）与 BOM。 */
function replaceAllInContent(content, spec, replaceWith, limit = REPLACE_MAX_HITS) {
  const parts = content.split('\n');
  let hits = 0;
  for (let i = 0; i < parts.length; i += 1) {
    const raw = parts[i];
    const hasCr = raw.endsWith('\r');
    const line = hasCr ? raw.slice(0, -1) : raw;
    if (!line) continue;
    const replaced = spec.regex
      ? replaceLineRegex(line, spec, replaceWith, limit - hits)
      : replaceLinePlain(line, spec, replaceWith, limit - hits);
    if (!replaced.count) continue;
    parts[i] = hasCr ? `${replaced.line}\r` : replaced.line;
    hits += replaced.count;
  }
  return { content: parts.join('\n'), hits };
}

function replaceSingleMatchInContent(content, spec, replaceWith, target) {
  const { line: lineNo, column, length } = target;
  const parts = content.split('\n');
  const index = lineNo - 1;
  if (index < 0 || index >= parts.length) return { content, hits: 0 };
  const raw = parts[index];
  const hasCr = raw.endsWith('\r');
  const line = hasCr ? raw.slice(0, -1) : raw;
  const expectedStart = column - 1;
  const matches = findLineMatches(line, spec);
  const match = matches.find((item) => item.start === expectedStart && item.length === length);
  if (!match) return { content, hits: 0 };
  const replacement = spec.regex
    ? expandReplacement(replaceWith, match.raw, line, match.start)
    : String(replaceWith);
  const nextLine = line.slice(0, match.start) + replacement + line.slice(match.start + match.length);
  parts[index] = hasCr ? `${nextLine}\r` : nextLine;
  return { content: parts.join('\n'), hits: 1 };
}

const replaceSnapshots = new Map();
let replaceSnapshotBytes = 0;

function pruneReplaceSnapshots() {
  while (
    replaceSnapshots.size > REPLACE_SNAPSHOT_LIMIT
    || (replaceSnapshots.size > 1 && replaceSnapshotBytes > REPLACE_SNAPSHOT_MAX_BYTES)
  ) {
    const oldestId = replaceSnapshots.keys().next().value;
    if (!oldestId) break;
    const oldest = replaceSnapshots.get(oldestId);
    replaceSnapshots.delete(oldestId);
    replaceSnapshotBytes -= oldest?.bytes ?? 0;
  }
  if (replaceSnapshotBytes < 0) replaceSnapshotBytes = 0;
}

function addReplaceSnapshot(items) {
  const id = randomUUID();
  const bytes = items.reduce(
    (sum, item) => sum + Buffer.byteLength(item.beforeContent ?? '', 'utf8'),
    0,
  );
  replaceSnapshots.set(id, { id, at: Date.now(), items, bytes });
  replaceSnapshotBytes += bytes;
  pruneReplaceSnapshots();
  return id;
}

/* ------------------------------------------------------ remote images (SSRF) */

function isPrivateAddress(address) {
  const family = isIP(address);
  if (family === 4) {
    return /^(?:0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address);
  }
  if (family === 6) {
    const lower = String(address).toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (/^f[cd][0-9a-f]{2}:/.test(lower)) return true;
    if (/^fe[89ab][0-9a-f]:/.test(lower)) return true;
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
  }
  return false;
}

/** Reject loopback/LAN hosts so a README cannot probe the local network. */
async function assertPublicHost(hostname) {
  const host = String(hostname || '').replace(/^\[|\]$/g, '');
  if (!host) throw new Error('图片地址无效。');
  if (isIP(host)) {
    if (isPrivateAddress(host)) throw new Error('该图片地址位于本地网络，已跳过加载。');
    return;
  }
  let addresses;
  try {
    addresses = await lookup(host, { all: true });
  } catch {
    throw new Error('无法解析图片地址。');
  }
  if (!addresses.length) throw new Error('无法解析图片地址。');
  for (const entry of addresses) {
    if (isPrivateAddress(entry.address)) throw new Error('该图片地址位于本地网络，已跳过加载。');
  }
}

/** Read a response body, aborting as soon as it exceeds `limit`. */
async function readCappedBody(response, limit) {
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) throw new Error(`外部图片超过 ${MAX_REMOTE_IMAGE_LABEL}。`);
      chunks.push(Buffer.from(value));
    }
  } finally {
    try {
      await reader.cancel();
    } catch { /* already closed */ }
  }
  return Buffer.concat(chunks);
}

async function fetchRemoteImage(rawUrl) {
  const key = String(rawUrl || '');
  const cached = remoteImageCache.get(key);
  if (cached) return cached;

  let start;
  try {
    start = new URL(key);
  } catch {
    throw new Error('图片地址无效。');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REMOTE_IMAGE_TIMEOUT_MS);
  try {
    let current = start;
    for (let hop = 0; hop <= REMOTE_IMAGE_MAX_REDIRECTS; hop += 1) {
      if (current.protocol !== 'http:' && current.protocol !== 'https:') {
        throw new Error('只支持 http(s) 图片地址。');
      }
      await assertPublicHost(current.hostname);
      const response = await fetch(current, {
        redirect: 'manual',
        signal: controller.signal,
        headers: { accept: 'image/*', 'user-agent': 'antigravity-sidebench/0.0.6' },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) throw new Error('图片地址重定向无效。');
        current = new URL(location, current);
        continue;
      }
      if (!response.ok) throw new Error(`图片获取失败（HTTP ${response.status}）。`);
      const mime = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!mime.startsWith('image/')) throw new Error('该地址不是图片。');
      const declared = Number(response.headers.get('content-length') || 0);
      if (declared > MAX_REMOTE_IMAGE_BYTES) throw new Error(`外部图片超过 ${MAX_REMOTE_IMAGE_LABEL}。`);
      const bytes = await readCappedBody(response, MAX_REMOTE_IMAGE_BYTES);
      const asset = {
        url: current.href,
        mime,
        bytes: bytes.length,
        base64: bytes.toString('base64'),
      };
      if (remoteImageCache.size >= REMOTE_IMAGE_CACHE_LIMIT) remoteImageCache.clear();
      remoteImageCache.set(key, asset);
      return asset;
    }
    throw new Error('图片地址重定向过多。');
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('图片加载超时。');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------- path / sandbox util */

function hash(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

/**
 * Verify that `absPath` is within one of the project folders.
 * Returns the resolved path if safe, throws otherwise.
 */
async function safeAbsPath(absPath, allowedRoots, { mustExist = false } = {}) {
  if (!path.isAbsolute(absPath)) {
    throw new Error('请提供绝对路径。');
  }

  let realTarget;
  try {
    realTarget = await realpath(absPath);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    if (mustExist) throw new Error('文件不存在，可能已被移动或删除。');
    // Not yet existing: check the nearest existing ancestor.
    let ancestor = path.dirname(absPath);
    while (true) {
      try {
        const realAncestor = await realpath(ancestor);
        if (!allowedRoots.some((r) => realAncestor === r || realAncestor.startsWith(`${r}${path.sep}`))) {
          throw new Error('路径超出了所有项目文件夹的范围。');
        }
        return absPath; // safe, just not yet created
      } catch (ancestorError) {
        if (ancestorError.code !== 'ENOENT') throw ancestorError;
        const parent = path.dirname(ancestor);
        if (parent === ancestor) throw new Error('无法找到有效的父目录。');
        ancestor = parent;
      }
    }
  }

  if (!allowedRoots.some((r) => realTarget === r || realTarget.startsWith(`${r}${path.sep}`))) {
    throw new Error('路径超出了所有项目文件夹的范围。');
  }
  return realTarget;
}

/* ----------------------------------------------------------------- file ops */

const BINARY_PAGE_BYTES = 2048;

function binaryPage(abs, bytes, offset, total) {
  return {
    abs,
    kind: 'binary',
    content: '',
    version: '',
    bytes: total,
    offset,
    base64: bytes.subarray(0, BINARY_PAGE_BYTES).toString('base64'),
  };
}

async function readBinaryPage(absPath, allowedRoots, offset) {
  const safe = await safeAbsPath(absPath, allowedRoots, { mustExist: true });
  const before = await stat(safe);
  if (!before.isFile()) throw new Error('请选择一个文件，而不是目录。');
  const handle = await open(safe, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw new Error('请选择一个文件，而不是目录。');
    if (info.size > MAX_TEXT_BYTES) throw new Error(`文件超过 ${MAX_TEXT_LABEL} 的编辑器上限。`);
    if (offset > info.size || (offset === info.size && info.size !== 0)) {
      throw new Error('文件已发生变化，请刷新后重新打开。');
    }
    const buffer = Buffer.alloc(Math.min(BINARY_PAGE_BYTES, info.size - offset));
    let read = 0;
    while (read < buffer.length) {
      const { bytesRead } = await handle.read(buffer, read, buffer.length - read, offset + read);
      if (!bytesRead) break;
      read += bytesRead;
    }
    return binaryPage(safe, buffer.subarray(0, read), offset, info.size);
  } finally {
    await handle.close();
  }
}

async function readDocument(absPath, allowedRoots, { preview = false } = {}) {
  const safe = await safeAbsPath(absPath, allowedRoots, { mustExist: true });
  const info = await stat(safe);
  if (!info.isFile()) throw new Error('请选择一个文件，而不是目录。');
  if (info.size > MAX_TEXT_BYTES) throw new Error(`文件超过 ${MAX_TEXT_LABEL} 的编辑器上限。`);
  const bytes = await readFile(safe);
  if (bytes.includes(0)) {
    if (preview) return binaryPage(safe, bytes, 0, info.size);
    throw new Error('该文件看起来是二进制文件，无法作为文本编辑。');
  }
  let content;
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    if (preview) return binaryPage(safe, bytes, 0, info.size);
    throw new Error('文件不是有效的 UTF-8 文本。');
  }
  return { abs: safe, content, version: hash(bytes), bytes: info.size };
}

/* ------------------------------------------------------------------- git */

async function gitInfoForFolder(folder, allowedRoots, cache) {
  const top = await gitTopLevel(folder);
  if (!top) return null;
  try {
    const repoRoot = await assertRepoAllowed(top, allowedRoots);
    if (cache.has(repoRoot)) return cache.get(repoRoot);
    const snap = await gitStatusSnapshot(repoRoot);
    const info = {
      repoRoot,
      branch: snap.branch,
      changes: snap.changes,
      dirtyCount: snap.dirtyCount,
      upstream: snap.upstream,
      remote: snap.remote,
      hasRemote: snap.hasRemote,
      ahead: snap.ahead,
      behind: snap.behind,
      behindCommits: snap.behindCommits,
    };
    cache.set(repoRoot, info);
    return info;
  } catch {
    return null;
  }
}

async function resolveRepoFromArg(repoRoot, folder, allowedRoots) {
  let root = repoRoot;
  if (!root && folder) root = await gitTopLevel(folder);
  if (!root) throw new Error('未找到 Git 仓库。');
  return assertRepoAllowed(root, allowedRoots);
}

const agentAndModel = { ui: { visibility: ['app', 'model'] } };

const server = new McpServer({ name: 'antigravity-sidebench', version: '0.0.1' });

server.registerResource('editor-app', UI_URI, {}, async (uri) => ({
  contents: [{ uri: uri.href, mimeType: 'text/html;profile=mcp-app', text: await readFile(HTML_PATH, 'utf8') }],
}));

const paneMeta = {
  ui: { resourceUri: UI_URI },
  'com.google.antigravity/ui': {
    entrypoints: [
      { type: 'global', title: 'antigravity-sidebench' },
    ],
  },
};

const appOnly = { ui: { visibility: ['app'] } };

/** Open the editor and load all projects. */
server.registerTool('open_editor', {
  title: '打开 antigravity-sidebench',
  description: '在 Antigravity 全局侧栏打开 antigravity-sidebench：项目文件、Git 与终端。',
  inputSchema: {},
  _meta: paneMeta,
}, async () => {
  const projects = await loadProjects();
  return {
    content: [{ type: 'text', text: `antigravity-sidebench 已打开，共 ${projects.length} 个项目。` }],
    structuredContent: {
      projects: projects.map(({ id, name, folders }) => ({ id, name, folders })),
    },
  };
});

/**
 * Load every project with the root level of each folder.
 * Deeper levels are fetched by `list_dir` when the panel expands them.
 */
server.registerTool('load_all', {
  title: '加载所有项目文件',
  description: '读取 Antigravity 中所有项目、文件夹及其根级内容；子目录按需展开。',
  inputSchema: {},
  _meta: appOnly,
}, async () => {
  try {
    const projects = await loadProjects();
    const allProjects = await describeAllProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    // 兜底：已停用项目遗留的语言服务器在这里也一并关掉。
    pruneLanguageServers([...new Set(allowedRoots)]);
    const gitCache = new Map();
    const groups = await Promise.all(
      projects.map(async (project) => {
        const folderTrees = await Promise.all(
          project.folders.map(async (folder) => {
            const { items, truncated } = await listChildren(folder);
            const git = await gitInfoForFolder(folder, allowedRoots, gitCache);
            return {
              folder,
              items,
              ...(truncated ? { truncated: true } : {}),
              ...(git ? { git } : {}),
            };
          }),
        );
        return { id: project.id, name: project.name, folders: folderTrees };
      }),
    );
    return {
      content: [{ type: 'text', text: '项目文件已加载。' }],
      structuredContent: { groups, allProjects },
    };
  } catch (error) {
    return {
      isError: true,
      content: [{ type: 'text', text: error?.message || String(error) }],
    };
  }
});

/** One directory level, fetched when the panel expands that folder. */
server.registerTool('list_dir', {
  title: '读取目录',
  description: '读取文件夹下的直接子文件夹、可编辑文本文件与可预览图片，用于按需展开文件树。',
  inputSchema: { abs: z.string().min(1).max(2000) },
  _meta: appOnly,
}, async ({ abs }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const safe = await safeAbsPath(abs, allowedRoots, { mustExist: true });
    const info = await stat(safe);
    if (!info.isDirectory()) throw new Error('该路径不是文件夹。');
    const { items, truncated } = await listChildren(safe);
    return {
      content: [{ type: 'text', text: `已读取 ${items.length} 项。` }],
      structuredContent: {
        abs: safe,
        items,
        ...(truncated ? { truncated: true } : {}),
      },
    };
  } catch (error) {
    return {
      isError: true,
      content: [{ type: 'text', text: error?.message || String(error) }],
    };
  }
});

/** folder → 已遍历的可编辑文件；翻页与二次打开都复用这份缓存。 */
const indexFolderCache = new Map();

async function indexedFolder(folder) {
  const cached = indexFolderCache.get(folder);
  if (cached && Date.now() - cached.at < INDEX_CACHE_TTL_MS) return cached;
  const { files, truncated } = await listFilesRecursive(folder);
  const entry = { at: Date.now(), files, truncated };
  indexFolderCache.set(folder, entry);
  return entry;
}

/** 解析 `<文件夹序号>:<文件序号>` 进度；无效时报错。 */
function parseIndexCursor(cursor, folderCount) {
  if (!cursor) return { folderIndex: 0, fileIndex: 0 };
  const match = /^(\d{1,9}):(\d{1,9})$/.exec(String(cursor).trim());
  if (!match) throw new Error('无效的索引位置。');
  const folderIndex = Number(match[1]);
  const fileIndex = Number(match[2]);
  if (folderIndex > folderCount) throw new Error('无效的索引位置。');
  return { folderIndex, fileIndex };
}

/**
 * Every editable file of every project folder, fetched for Ctrl+P on demand.
 * The index can be tens of megabytes on a machine with a few `node_modules`,
 * far beyond what one JSON-RPC frame may carry, so it is returned in pages:
 * pass the `next` cursor back to continue where the last page stopped.
 */
server.registerTool('index_files', {
  title: '建立文件索引',
  description: '分页递归列出所有项目文件夹中的可编辑文本文件与可预览图片（跳过依赖与构建目录），供快速打开使用；按返回的 next 继续取下一页。',
  inputSchema: {
    cursor: z.string().max(64).optional(),
  },
  _meta: appOnly,
}, async ({ cursor } = {}) => {
  try {
    const projects = await loadProjects();
    // 同一文件夹可能被多个项目登记，只遍历一次，客户端再按项目归类。
    const folders = [...new Set(projects.flatMap((project) => project.folders))];
    let { folderIndex, fileIndex } = parseIndexCursor(cursor, folders.length);

    const page = [];
    let bytes = 0;
    let total = 0;
    // 每页按 JSON 体积切分；单个文件再长也至少占一格，保证游标一定前进。
    while (folderIndex < folders.length && bytes < INDEX_PAGE_BYTES) {
      const folder = folders[folderIndex];
      const entry = await indexedFolder(folder);
      const slice = [];
      while (fileIndex < entry.files.length) {
        const file = entry.files[fileIndex];
        const cost = file.abs.length + 32;
        if (slice.length && bytes + cost > INDEX_PAGE_BYTES) break;
        if (slice.length >= INDEX_PAGE_ENTRIES) break;
        slice.push(file);
        bytes += cost;
        fileIndex += 1;
      }
      if (slice.length) {
        page.push({ folder, files: slice, ...(entry.truncated ? { truncated: true } : {}) });
        total += slice.length;
      }
      if (fileIndex < entry.files.length) break;
      folderIndex += 1;
      fileIndex = 0;
    }

    const next = folderIndex < folders.length ? `${folderIndex}:${fileIndex}` : null;
    return {
      content: [{
        type: 'text',
        text: next ? `已索引 ${total} 个文件，继续取下一页。` : `已索引 ${total} 个文件。`,
      }],
      structuredContent: { folders: page, next, done: !next },
    };
  } catch (error) {
    return {
      isError: true,
      content: [{ type: 'text', text: error?.message || String(error) }],
    };
  }
});

/**
 * 双击 Shift 的代码内容搜索：搜当前项目或所有项目，支持智能大小写、全字、正则与 glob。
 * 游标是 `<已扫描文件序号>:<已返回命中数>`，客户端按 next 继续取下一页。
 */
server.registerTool('search_code', {
  title: '搜索代码内容',
  description: '在当前项目或所有项目的可编辑文本文件中搜索，支持智能大小写、全字、正则与包含/排除 glob；分页返回文件、行号、列号与命中行内容；按返回的 next 继续取下一页。',
  inputSchema: {
    projectId: z.string().min(1).max(200).optional(),
    scope: z.enum(['project', 'all']).optional(),
    query: z.string().trim().min(2).max(200),
    cursor: z.string().max(64).optional(),
    searchId: z.string().max(128).optional(),
    caseSensitive: z.boolean().optional(),
    wholeWord: z.boolean().optional(),
    regex: z.boolean().optional(),
    glob: z.string().max(1000).optional(),
  },
  _meta: appOnly,
}, async ({ projectId, scope = 'project', query, cursor, searchId, caseSensitive, wholeWord, regex, glob } = {}) => {
  try {
    const needle = String(query ?? '').trim();
    if (needle.length < 2) throw new Error('请至少输入 2 个字符。');
    const spec = buildSearchSpec({ query: needle, caseSensitive, wholeWord, regex, glob });

    const projects = await loadProjects();
    const effectiveScope = scope === 'all' ? 'all' : 'project';
    let targets = await searchTargets(projects, effectiveScope, projectId);
    if (spec.globFilter.includes.length || spec.globFilter.excludes.length) {
      targets = targets.filter((target) => matchGlobFilter(target.rel, spec.globFilter));
    }
    const snap = getOrCreateSearchSnapshot(
      searchId,
      searchSnapshotKey(effectiveScope, projectId, spec),
    );

    let fileIndex = 0;
    let hitsBefore = 0;
    if (cursor) {
      const match = /^(\d{1,9}):(\d{1,9})$/.exec(String(cursor).trim());
      if (!match) throw new Error('无效的搜索位置。');
      fileIndex = Number(match[1]);
      hitsBefore = Number(match[2]);
      if (fileIndex > targets.length) throw new Error('无效的搜索位置。');
    }
    if (hitsBefore >= SEARCH_MAX_HITS) throw new Error('结果已达上限，请细化关键词。');

    const pageLimit = Math.min(SEARCH_PAGE_HITS, SEARCH_MAX_HITS - hitsBefore);
    const results = [];
    let scanned = 0;
    let limited = false;

    // 以文件为分页边界：一个文件的全部命中一起返回，游标才不会丢行。
    while (fileIndex < targets.length && results.length < pageLimit) {
      if (scanned >= SEARCH_PAGE_FILES) break;
      if (hitsBefore + results.length >= SEARCH_MAX_HITS) {
        limited = true;
        break;
      }
      const target = targets[fileIndex];
      const { hits, version } = await searchInFile(target.abs, spec, {
        meta: {
          projectId: target.projectId,
          project: target.project,
          root: target.root,
          rel: target.rel,
        },
      });
      if (version) {
        snap.files.set(normalizePathKey(target.abs), { abs: target.abs, version });
      }
      fileIndex += 1;
      scanned += 1;
      for (const hit of hits) {
        if (hitsBefore + results.length >= SEARCH_MAX_HITS) {
          limited = true;
          break;
        }
        results.push(hit);
      }
    }

    const done = fileIndex >= targets.length;
    const total = hitsBefore + results.length;
    const next = done || limited ? null : `${fileIndex}:${total}`;
    return {
      content: [{
        type: 'text',
        text: next
          ? `找到 ${total} 处匹配，继续取下一页。`
          : `找到 ${total} 处匹配${limited ? '（结果过多，请细化关键词）' : ''}。`,
      }],
      structuredContent: {
        results,
        next,
        done,
        total,
        limited,
        scanned,
        files: targets.length,
        searchId: snap.id,
        scope: effectiveScope,
      },
    };
  } catch (error) {
    return {
      isError: true,
      content: [{ type: 'text', text: error?.message || String(error) }],
    };
  }
});

/**
 * 跨项目全局替换：支持单条 / 按文件 / 全部替换，写前校验哈希并生成可撤回快照。
 * dryRun 只统计受影响文件与命中数，并返回确认后再次调用使用的 expectedVersions。
 */
server.registerTool('replace_in_files', {
  title: '在文件中替换',
  description: '按搜索条件在单条命中、指定文件或搜索范围内替换文本；写前校验文件哈希，跳过外部已改动文件，并生成可撤回快照。',
  inputSchema: {
    scope: z.enum(['project', 'all']).optional(),
    projectId: z.string().min(1).max(200).optional(),
    query: z.string().trim().min(2).max(200),
    replaceWith: z.string().max(2000),
    caseSensitive: z.boolean().optional(),
    wholeWord: z.boolean().optional(),
    regex: z.boolean().optional(),
    glob: z.string().max(1000).optional(),
    mode: z.enum(['single', 'file', 'all']).optional(),
    abs: z.string().min(1).max(2000).optional(),
    line: z.number().int().min(1).optional(),
    column: z.number().int().min(1).optional(),
    length: z.number().int().min(0).optional(),
    searchId: z.string().max(128).optional(),
    expectedVersions: z.record(z.string(), z.string().length(64)).optional(),
    skipPaths: z.array(z.string().max(2000)).max(500).optional(),
    dryRun: z.boolean().optional(),
  },
  _meta: appOnly,
}, async (args = {}) => {
  try {
    const {
      scope = 'project',
      projectId,
      query,
      replaceWith = '',
      caseSensitive,
      wholeWord,
      regex,
      glob,
      searchId,
      expectedVersions,
      skipPaths = [],
      dryRun = false,
    } = args;
    const mode = args.mode || 'all';
    const spec = buildSearchSpec({ query, caseSensitive, wholeWord, regex, glob });
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const effectiveScope = scope === 'all' ? 'all' : 'project';
    const skipSet = new Set(skipPaths.map((item) => normalizePathKey(item)));
    const expectedMap = new Map(
      Object.entries(expectedVersions || {}).map(([key, value]) => [normalizePathKey(key), value]),
    );

    // 查找搜索快照用于外部修改校验（仅当提供了 searchId 时要求快照存在）。
    let snapshot = null;
    if (searchId) {
      snapshot = getOrCreateSearchSnapshot(
        searchId,
        searchSnapshotKey(effectiveScope, projectId, spec),
      );
    } else {
      pruneSearchSnapshots();
      const latestId = latestSearchIdByKey.get(searchSnapshotKey(effectiveScope, projectId, spec));
      snapshot = latestId ? searchSnapshots.get(latestId) ?? null : null;
    }

    const targets = [];
    if (mode === 'single' || mode === 'file') {
      if (!args.abs) throw new Error('请指定要替换的文件。');
      if (mode === 'single' && (!args.line || !args.column || args.length == null)) {
        throw new Error('单条替换缺少位置信息。');
      }
      const safe = await safeAbsPath(args.abs, allowedRoots, { mustExist: true });
      targets.push({
        abs: safe,
        single: mode === 'single'
          ? { line: args.line, column: args.column, length: args.length }
          : null,
        meta: null,
      });
    } else {
      let allTargets = await searchTargets(projects, effectiveScope, projectId);
      if (spec.globFilter.includes.length || spec.globFilter.excludes.length) {
        allTargets = allTargets.filter((target) => matchGlobFilter(target.rel, spec.globFilter));
      }
      if (allTargets.length > REPLACE_MAX_FILES) {
        throw new Error(`匹配范围超过 ${REPLACE_MAX_FILES} 个文件，请缩小范围或使用更精确的过滤条件。`);
      }
      for (const target of allTargets) targets.push({ ...target, single: null });
    }

    const skipped = [];
    const plannedFiles = [];
    const changedFiles = [];
    const rollbackItems = [];
    const planVersions = {};
    let totalHits = 0;
    let totalWritten = 0;

    for (const target of targets) {
      if (skipSet.has(normalizePathKey(target.abs))) {
        skipped.push({ abs: target.abs, reason: 'skipped' });
        continue;
      }
      let bytes;
      try {
        bytes = await readFile(target.abs);
      } catch {
        skipped.push({ abs: target.abs, reason: 'missing' });
        continue;
      }
      if (bytes.length > MAX_TEXT_BYTES) {
        // 全量替换时静默跳过本就不可搜索的超大文件，避免报告大量无关文件。
        if (mode !== 'all') skipped.push({ abs: target.abs, reason: 'too-large' });
        continue;
      }
      const decoded = decodeTextBytes(bytes);
      if (!decoded) {
        if (mode !== 'all') skipped.push({ abs: target.abs, reason: 'invalid' });
        continue;
      }
      const currentVersion = hash(bytes);
      const key = normalizePathKey(target.abs);
      const expected = expectedMap.get(key) || snapshot?.files.get(key)?.version || '';
      if (expected && currentVersion !== expected) {
        skipped.push({ abs: target.abs, reason: 'modified' });
        continue;
      }
      const replaced = target.single
        ? replaceSingleMatchInContent(decoded.content, spec, replaceWith, target.single)
        : replaceAllInContent(decoded.content, spec, replaceWith);
      if (!replaced.hits) {
        if (mode === 'single') skipped.push({ abs: target.abs, reason: 'not-found' });
        continue;
      }
      if (totalHits + replaced.hits > REPLACE_MAX_HITS) {
        throw new Error(`替换命中数超过 ${REPLACE_MAX_HITS} 处，请缩小范围。`);
      }
      const nextBytes = encodeTextContent(replaced.content, decoded.hadBom);
      if (nextBytes.byteLength > MAX_TEXT_BYTES) {
        skipped.push({ abs: target.abs, reason: 'too-large' });
        continue;
      }
      const afterVersion = hash(nextBytes);
      planVersions[target.abs] = currentVersion;
      plannedFiles.push({ abs: target.abs, hits: replaced.hits });
      totalHits += replaced.hits;

      if (!dryRun) {
        try {
          await writeFile(target.abs, nextBytes);
        } catch {
          skipped.push({ abs: target.abs, reason: 'write-failed' });
          totalHits -= replaced.hits;
          plannedFiles.pop();
          delete planVersions[target.abs];
          continue;
        }
        changedFiles.push({ abs: target.abs, version: afterVersion, hits: replaced.hits });
        rollbackItems.push({
          abs: target.abs,
          beforeContent: decoded.content,
          hadBom: decoded.hadBom,
          beforeVersion: currentVersion,
          afterVersion,
          hits: replaced.hits,
        });
        totalWritten += replaced.hits;
      }
    }

    if (dryRun) {
      return {
        content: [{ type: 'text', text: `将在 ${plannedFiles.length} 个文件中替换 ${totalHits} 处匹配。` }],
        structuredContent: {
          dryRun: true,
          filesCount: plannedFiles.length,
          hitsCount: totalHits,
          files: plannedFiles,
          expectedVersions: planVersions,
          skipped,
        },
      };
    }

    let snapshotId = null;
    if (rollbackItems.length) snapshotId = addReplaceSnapshot(rollbackItems);
    let text;
    if (changedFiles.length) {
      text = `已在 ${changedFiles.length} 个文件中替换 ${totalWritten} 处匹配${skipped.length ? `，跳过 ${skipped.length} 个文件` : ''}。`;
    } else if (skipped.length) {
      text = `没有替换任何内容，跳过 ${skipped.length} 个文件。`;
    } else {
      text = '没有匹配的内容。';
    }
    return {
      content: [{ type: 'text', text }],
      structuredContent: {
        dryRun: false,
        snapshotId,
        filesCount: changedFiles.length,
        hitsCount: totalWritten,
        changedFiles,
        skipped,
      },
    };
  } catch (error) {
    return {
      isError: true,
      content: [{ type: 'text', text: error?.message || String(error) }],
    };
  }
});

server.registerTool('revert_replace', {
  title: '撤回替换',
  description: '按快照撤回上一次替换；若文件在替换后又被外部修改则跳过并报告。',
  inputSchema: {
    snapshotId: z.string().min(1).max(128),
  },
  _meta: appOnly,
}, async ({ snapshotId } = {}) => {
  try {
    const snap = replaceSnapshots.get(snapshotId);
    if (!snap) throw new Error('替换快照不存在或已过期。');
    const allowedRoots = await allowedRootsNow();
    const restored = [];
    const skipped = [];
    for (const item of snap.items) {
      let safe;
      try {
        safe = await safeAbsPath(item.abs, allowedRoots, { mustExist: true });
      } catch {
        skipped.push({ abs: item.abs, reason: 'missing' });
        continue;
      }
      let bytes;
      try {
        bytes = await readFile(safe);
      } catch {
        skipped.push({ abs: safe, reason: 'missing' });
        continue;
      }
      if (hash(bytes) !== item.afterVersion) {
        skipped.push({ abs: safe, reason: 'modified' });
        continue;
      }
      const beforeBytes = encodeTextContent(item.beforeContent, item.hadBom);
      try {
        await writeFile(safe, beforeBytes);
      } catch {
        skipped.push({ abs: safe, reason: 'write-failed' });
        continue;
      }
      restored.push({ abs: safe, version: hash(beforeBytes), hits: item.hits });
    }
    replaceSnapshots.delete(snapshotId);
    replaceSnapshotBytes -= snap.bytes ?? 0;
    if (replaceSnapshotBytes < 0) replaceSnapshotBytes = 0;
    let text;
    if (restored.length) {
      text = `已撤回 ${restored.length} 个文件的替换${skipped.length ? `，跳过 ${skipped.length} 个已改动文件` : ''}。`;
    } else {
      text = `未能撤回任何文件${skipped.length ? `：${skipped.length} 个文件已被外部修改或删除` : ''}。`;
    }
    return {
      content: [{ type: 'text', text }],
      structuredContent: { ok: restored.length > 0, snapshotId, restored, skipped },
    };
  } catch (error) {
    return {
      isError: true,
      content: [{ type: 'text', text: error?.message || String(error) }],
    };
  }
});

/* --------------------------------------------------------------- LSP (app-only) */

async function lspContextFor(abs, { mustExist = true } = {}) {
  const projects = await loadProjects();
  const roots = [...new Set(projects.flatMap((p) => p.folders))];
  let safe = '';
  if (abs) {
    safe = await safeAbsPath(abs, roots, { mustExist });
  }
  let root = '';
  if (safe) {
    const target = normalizePathKey(safe);
    for (const folder of roots) {
      const key = normalizePathKey(folder);
      if (target === key || target.startsWith(`${key}/`)) {
        if (folder.length > root.length) root = folder;
      }
    }
  }
  return {
    safe,
    roots,
    root: root || (safe ? path.dirname(safe) : (roots[0] || '')),
  };
}

server.registerTool('lsp_status', {
  title: '语言服务状态',
  description: '检测本机可用的语言服务器，以及当前文件对应的语言与降级提示。',
  inputSchema: {
    abs: z.string().min(1).max(2000).optional(),
  },
  _meta: appOnly,
}, async ({ abs } = {}) => {
  try {
    if (abs) {
      const ctx = await lspContextFor(abs);
      return {
        content: [{ type: 'text', text: '已检测语言服务状态。' }],
        structuredContent: lspStatus({ roots: ctx.roots, abs: ctx.safe }),
      };
    }
    const projects = await loadProjects();
    const roots = [...new Set(projects.flatMap((p) => p.folders))];
    return {
      content: [{ type: 'text', text: '已检测语言服务状态。' }],
      structuredContent: lspStatus({ roots, abs: '' }),
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('lsp_install_server', {
  title: '安装语言服务器',
  description: '按当前文件语言一键安装可选语言服务器。',
  inputSchema: {
    abs: z.string().min(1).max(2000),
    language: z.string().min(1).max(40).optional(),
  },
  _meta: appOnly,
}, async ({ abs, language } = {}) => {
  try {
    const ctx = await lspContextFor(abs);
    const info = languageInfo(ctx.safe);
    const key = String(language || info.key || '').trim().toLowerCase();
    if (!key) throw new Error('当前文件不支持安装语言服务器。');
    if (!isInstallableLanguage(key)) throw new Error('该语言暂不支持一键安装语言服务器。');
    if (info.key && key !== info.key) throw new Error('所选语言与当前文件不匹配。');
    if (resolveLanguageCommand(key, ctx.roots)) {
      // An existing session may have crashed or been started before files changed.
      clearLspFailures(key);
      return {
        content: [{ type: 'text', text: '语言服务器已可用。' }],
        structuredContent: {
          ok: true,
          alreadyInstalled: true,
          language: key,
          message: '语言服务器已可用。',
        },
      };
    }
    const result = await installLanguageServer({ language: key });
    if (result.ok) clearLspFailures(key);
    return {
      content: [{ type: 'text', text: result.message || (result.ok ? '安装完成。' : '安装失败。') }],
      structuredContent: result,
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('lsp_servers_list', {
  title: '语言服务器列表',
  description: '列出 sidebench 可用的语言服务器：是否已安装、是否开启、正在运行的数量。',
  inputSchema: {},
  _meta: appOnly,
}, async () => {
  try {
    await applyDisabledLanguageServersFromDisk();
    const servers = await describeLanguageServers();
    return {
      content: [{ type: 'text', text: `共 ${servers.length} 个语言服务器。` }],
      structuredContent: { servers },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('lsp_server_set_enabled', {
  title: '开启或关闭语言服务器',
  description: '在 sidebench 设置中开启或关闭某个语言服务器。关闭会停止 sidebench 自己启动的该语言服务器及其子进程，但不删除已安装文件；开启后在需要时再启动。',
  inputSchema: {
    language: z.string().min(1).max(40),
    enabled: z.boolean(),
  },
  _meta: appOnly,
}, async ({ language, enabled }) => {
  try {
    const key = String(language || '').trim().toLowerCase();
    if (!languageServerKeys().includes(key)) throw new Error('未知的语言服务器。');
    let previous = {};
    try {
      previous = (await readStoredSettings()) || {};
    } catch {
      previous = {};
    }
    const disabled = new Set(normalizeDisabledLanguageServers(previous?.disabledLanguageServers));
    if (enabled) disabled.delete(key);
    else disabled.add(key);
    const nextDisabled = normalizeDisabledLanguageServers([...disabled]);
    await writeStoredSettings({ ...previous, disabledLanguageServers: nextDisabled, updatedAt: Date.now() });
    setDisabledLanguageServers(nextDisabled);
    let stopped = [];
    if (!enabled) stopped = stopLanguageServersForLanguage(key);
    else clearLspFailures(key);
    const servers = await describeLanguageServers();
    return {
      content: [{ type: 'text', text: enabled ? '语言服务器已开启。' : '语言服务器已关闭。' }],
      structuredContent: { ok: true, language: key, enabled: Boolean(enabled), stopped: stopped.length, servers },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('lsp_server_install', {
  title: '安装语言服务器',
  description: '从设置页安装某个语言的语言服务器，安装到 sidebench 自己的数据目录。',
  inputSchema: {
    language: z.string().min(1).max(40),
  },
  _meta: appOnly,
}, async ({ language }) => {
  try {
    const key = String(language || '').trim().toLowerCase();
    if (!isInstallableLanguage(key)) throw new Error('该语言暂不支持一键安装语言服务器。');
    const projects = await loadProjects();
    const roots = [...new Set(projects.flatMap((p) => p.folders))];
    if (resolveLanguageCommand(key, roots)) {
      clearLspFailures(key);
      return {
        content: [{ type: 'text', text: '语言服务器已可用。' }],
        structuredContent: { ok: true, alreadyInstalled: true, language: key, message: '语言服务器已可用。', servers: await describeLanguageServers() },
      };
    }
    const result = await installLanguageServer({ language: key });
    if (result.ok) clearLspFailures(key);
    return {
      content: [{ type: 'text', text: result.message || (result.ok ? '安装完成。' : '安装失败。') }],
      structuredContent: { ...result, servers: await describeLanguageServers() },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('lsp_sync', {
  title: '同步编辑器缓冲区',
  description: '向语言服务器同步打开、编辑、保存与关闭文件的缓冲区内容。',
  inputSchema: {
    abs: z.string().min(1).max(2000),
    action: z.enum(['open', 'change', 'save', 'close']),
    text: z.string().max(MAX_TEXT_BYTES).optional(),
  },
  _meta: appOnly,
}, async ({ abs, action, text } = {}) => {
  try {
    const ctx = await lspContextFor(abs, { mustExist: action !== 'close' });
    const result = await lspSync({
      abs: ctx.safe,
      action,
      text,
      roots: ctx.roots,
      root: ctx.root,
    });
    return {
      content: [{ type: 'text', text: result.lsp ? '已同步到语言服务器。' : '当前语言未启用语言服务器。' }],
      structuredContent: result,
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('lsp_document_symbols', {
  title: '文档大纲',
  description: '获取文件的文档大纲符号；有语言服务器时走 LSP，否则降级为内置单文件解析。',
  inputSchema: {
    abs: z.string().min(1).max(2000),
    text: z.string().max(MAX_TEXT_BYTES).optional(),
  },
  _meta: appOnly,
}, async ({ abs, text } = {}) => {
  try {
    const ctx = await lspContextFor(abs);
    const result = await lspDocumentSymbols({
      abs: ctx.safe,
      text,
      roots: ctx.roots,
      root: ctx.root,
    });
    return {
      content: [{
        type: 'text',
        text: result.lsp
          ? `已读取 ${result.symbols.length} 个大纲符号。`
          : `已返回内置大纲（${result.symbols.length} 个符号）。`,
      }],
      structuredContent: result,
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('lsp_definition', {
  title: '转到定义',
  description: '通过语言服务器查询光标位置的符号定义（支持跨文件）。',
  inputSchema: {
    abs: z.string().min(1).max(2000),
    line: z.number().int().min(1),
    column: z.number().int().min(1),
    text: z.string().max(MAX_TEXT_BYTES).optional(),
  },
  _meta: appOnly,
}, async ({ abs, line, column, text } = {}) => {
  try {
    const ctx = await lspContextFor(abs);
    const result = await lspDefinition({
      abs: ctx.safe,
      line,
      column,
      text,
      roots: ctx.roots,
      root: ctx.root,
    });
    return {
      content: [{ type: 'text', text: result.lsp ? `找到 ${result.locations.length} 个定义。` : '当前语言未启用语言服务器。' }],
      structuredContent: result,
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('lsp_references', {
  title: '查找引用',
  description: '通过语言服务器查询光标位置符号的引用列表。',
  inputSchema: {
    abs: z.string().min(1).max(2000),
    line: z.number().int().min(1),
    column: z.number().int().min(1),
    text: z.string().max(MAX_TEXT_BYTES).optional(),
  },
  _meta: appOnly,
}, async ({ abs, line, column, text } = {}) => {
  try {
    const ctx = await lspContextFor(abs);
    const result = await lspReferences({
      abs: ctx.safe,
      line,
      column,
      text,
      roots: ctx.roots,
      root: ctx.root,
    });
    return {
      content: [{ type: 'text', text: result.lsp ? `找到 ${result.references.length} 处引用。` : '当前语言未启用语言服务器。' }],
      structuredContent: result,
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('lsp_hover', {
  title: '悬停信息',
  description: '通过语言服务器读取光标位置符号的悬停文档与类型信息。',
  inputSchema: {
    abs: z.string().min(1).max(2000),
    line: z.number().int().min(1),
    column: z.number().int().min(1),
    text: z.string().max(MAX_TEXT_BYTES).optional(),
  },
  _meta: appOnly,
}, async ({ abs, line, column, text } = {}) => {
  try {
    const ctx = await lspContextFor(abs);
    const result = await lspHover({
      abs: ctx.safe,
      line,
      column,
      text,
      roots: ctx.roots,
      root: ctx.root,
    });
    return {
      content: [{ type: 'text', text: result.hover ? '已读取悬停信息。' : '没有悬停信息。' }],
      structuredContent: result,
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('lsp_diagnostics', {
  title: '诊断信息',
  description: '读取语言服务器发布到指定文件或当前项目的诊断问题。',
  inputSchema: {
    abs: z.string().min(1).max(2000).optional(),
    all: z.boolean().optional(),
    text: z.string().max(MAX_TEXT_BYTES).optional(),
    waitMs: z.number().int().min(0).max(2000).optional(),
  },
  _meta: appOnly,
}, async ({ abs, all = false, text, waitMs = 0 } = {}) => {
  try {
    if (!all && !abs) throw new Error('请指定文件或启用 all。');
    if (all) {
      const projects = await loadProjects();
      const roots = [...new Set(projects.flatMap((p) => p.folders))];
      const result = await lspDiagnostics({ all: true, roots });
      return {
        content: [{ type: 'text', text: `读取到 ${result.diagnostics.length} 条诊断。` }],
        structuredContent: result,
      };
    }
    const ctx = await lspContextFor(abs);
    const result = await lspDiagnostics({
      abs: ctx.safe,
      text,
      waitMs,
      roots: ctx.roots,
      root: ctx.root,
    });
    return {
      content: [{ type: 'text', text: `读取到 ${result.diagnostics.length} 条诊断。` }],
      structuredContent: result,
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

/**
 * Lightweight change check used by the panel's automatic refresh.
 * For each open file it reports whether the file still exists and a content
 * hash; for each listed directory it reports a signature of its entries
 * (names, types and sizes), which changes when files are added, removed or
 * renamed. Paths outside the project folders are reported as unavailable.
 */
server.registerTool('fs_snapshot', {
  title: '检查文件变化',
  description: '返回已打开文件的内容哈希与已列出目录的条目签名，供面板自动刷新使用。',
  inputSchema: {
    files: z.array(z.string().min(1).max(2000)).max(200).optional(),
    dirs: z.array(z.string().min(1).max(2000)).max(500).optional(),
  },
  _meta: appOnly,
}, async ({ files = [], dirs = [] }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const fileResults = [];
    for (const abs of files) {
      try {
        const safe = await safeAbsPath(abs, allowedRoots, { mustExist: true });
        const info = await stat(safe);
        if (!info.isFile()) {
          fileResults.push({ abs, exists: false });
          continue;
        }
        const bytes = info.size > Math.max(MAX_TEXT_BYTES, MAX_IMAGE_BYTES) ? null : await readFile(safe);
        fileResults.push({
          abs,
          exists: true,
          size: info.size,
          version: bytes ? hash(bytes) : "large:" + info.size + ":" + info.mtimeMs,
        });
      } catch {
        fileResults.push({ abs, exists: false });
      }
    }
    const dirResults = [];
    for (const abs of dirs) {
      try {
        const safe = await safeAbsPath(abs, allowedRoots, { mustExist: true });
        // Only names and entry types: adding, removing or renaming changes them,
        // and this avoids a stat per entry on every poll.
        const entries = await readdir(safe, { withFileTypes: true });
        const signature = hash(JSON.stringify(
          entries
            .filter((entry) => !entry.isSymbolicLink())
            .map((entry) => [entry.name, entry.isDirectory() ? 'd' : 'f'])
            .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
        ));
        dirResults.push({ abs, exists: true, signature });
      } catch {
        dirResults.push({ abs, exists: false, signature: '' });
      }
    }
    return {
      content: [{ type: 'text', text: '已检查文件变化。' }],
      structuredContent: { snapshot: true, files: fileResults, dirs: dirResults },
    };
  } catch (error) {
    return {
      isError: true,
      content: [{ type: 'text', text: error?.message || String(error) }],
    };
  }
});

server.registerTool('read_file', {
  title: '读取文件',
  description: '读取绝对路径所指的 UTF-8 文本文件，并返回版本哈希。',
  inputSchema: {
    abs: z.string().min(1).max(2000),
    preview: z.boolean().optional(),
    binaryOffset: z.number().int().min(0).optional(),
  },
  _meta: appOnly,
}, async ({ abs, preview = false, binaryOffset }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const doc = preview && binaryOffset !== undefined
      ? await readBinaryPage(abs, allowedRoots, binaryOffset)
      : await readDocument(abs, allowedRoots, { preview });
    return {
      content: [{ type: 'text', text: `已打开 ${doc.abs}` }],
      structuredContent: doc,
    };
  } catch (error) {
    return {
      isError: true,
      content: [{ type: 'text', text: error?.message || String(error) }],
    };
  }
});

// Reads an image (or an SVG referenced by a README) as base64 for in-panel preview.
server.registerTool('read_image', {
  title: '读取图片',
  description: '读取项目文件夹内的图片，返回 base64 数据供面板预览。',
  inputSchema: { abs: z.string().min(1).max(2000) },
  _meta: appOnly,
}, async ({ abs }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const safe = await safeAbsPath(abs, allowedRoots, { mustExist: true });
    const info = await stat(safe);
    if (!info.isFile()) throw new Error('请选择一张图片，而不是文件夹。');
    const mime = IMAGE_MIME.get(path.extname(safe).toLowerCase());
    if (!mime) throw new Error('该文件不是可预览的图片格式。');
    if (info.size > MAX_IMAGE_BYTES) {
      throw new Error(`图片超过 ${MAX_IMAGE_LABEL}，暂不支持预览。`);
    }
    const bytes = await readFile(safe);
    return {
      content: [{ type: 'text', text: `已打开 ${safe}` }],
      structuredContent: {
        abs: safe,
        mime,
        bytes: info.size,
        base64: bytes.toString('base64'),
      },
    };
  } catch (error) {
    return {
      isError: true,
      content: [{ type: 'text', text: error?.message || String(error) }],
    };
  }
});

// Downloads a README image through the server: the sandboxed panel has no
// network access, so the host process fetches public images instead.
server.registerTool('read_remote_image', {
  title: '读取外部图片',
  description: '下载 README 引用的 http(s) 图片，返回 base64 数据供面板预览。',
  inputSchema: { url: z.string().min(1).max(2000) },
  _meta: appOnly,
}, async ({ url }) => {
  try {
    const asset = await fetchRemoteImage(url);
    return {
      content: [{ type: 'text', text: `已读取 ${asset.url}` }],
      structuredContent: asset,
    };
  } catch (error) {
    return {
      isError: true,
      content: [{ type: 'text', text: error?.message || String(error) }],
    };
  }
});

server.registerTool('save_file', {
  title: '保存文件',
  description: '保存文本文件；仅当文件版本未被外部修改时才写入。',
  inputSchema: {
    abs: z.string().min(1).max(2000),
    content: z.string().max(MAX_TEXT_BYTES),
    expectedVersion: z.string().length(64),
    // Only set after the user explicitly chose to overwrite the disk version
    // (or to recreate a file deleted on disk) in the save-conflict dialog.
    force: z.boolean().optional(),
  },
  _meta: appOnly,
}, async ({ abs, content, expectedVersion, force = false }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const safe = await safeAbsPath(abs, allowedRoots, { mustExist: !force });
    let before = null;
    try {
      before = await readFile(safe);
    } catch (error) {
      if (!(force && error.code === 'ENOENT')) throw error;
    }
    if (!force && hash(before) !== expectedVersion) {
      throw new Error('文件在编辑期间已被外部修改。请重新加载后再保存。');
    }
    const data = new TextEncoder().encode(content);
    if (data.byteLength > MAX_TEXT_BYTES) throw new Error(`文件超过 ${MAX_TEXT_LABEL} 的编辑器上限。`);
    await writeFile(safe, data);
    const doc = await readDocument(safe, allowedRoots);
    return {
      content: [{ type: 'text', text: `已保存 ${safe}` }],
      structuredContent: doc,
    };
  } catch (error) {
    return {
      isError: true,
      content: [{ type: 'text', text: error?.message || String(error) }],
    };
  }
});

server.registerTool('create_file', {
  title: '新建文件',
  description: '在项目文件夹内创建新的 UTF-8 文本文件，不覆盖已有文件。',
  inputSchema: {
    abs: z.string().min(1).max(2000),
    content: z.string().max(MAX_TEXT_BYTES).optional(),
  },
  _meta: appOnly,
}, async ({ abs, content = '' }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const target = await safeAbsPath(abs, allowedRoots);
    await mkdir(path.dirname(target), { recursive: true });
    // safeAbsPath with the final path again after mkdir to handle new symlinks.
    await writeFile(target, new TextEncoder().encode(content), { flag: 'wx' });
    const doc = await readDocument(target, allowedRoots);
    return {
      content: [{ type: 'text', text: `已创建 ${target}` }],
      structuredContent: doc,
    };
  } catch (error) {
    return {
      isError: true,
      content: [{ type: 'text', text: error?.message || String(error) }],
    };
  }
});

/** Shared helper for app-only file-tree mutations. */
function fileMutation(handler) {
  return async (args) => {
    try {
      return await handler(args);
    } catch (error) {
      return {
        isError: true,
        content: [{ type: 'text', text: error?.message || String(error) }],
      };
    }
  };
}

async function allowedRootsNow() {
  const projects = await loadProjects();
  return projects.flatMap((p) => p.folders);
}

async function assertDistinctPaths(from, to) {
  const a = path.resolve(from).toLowerCase();
  const b = path.resolve(to).toLowerCase();
  if (a === b || b.startsWith(`${a}${path.sep.toLowerCase()}`)) {
    throw new Error('目标位置不能位于源目录内部。');
  }
}

server.registerTool('create_dir', {
  title: '新建文件夹',
  description: '在项目文件夹内新建目录，不覆盖已有目录。',
  inputSchema: { abs: z.string().min(1).max(2000) },
  _meta: appOnly,
}, fileMutation(async ({ abs }) => {
  const target = await safeAbsPath(abs, await allowedRootsNow());
  await mkdir(target, { recursive: false });
  return {
    content: [{ type: 'text', text: `已创建 ${target}` }],
    structuredContent: { abs: target },
  };
}));

server.registerTool('rename_path', {
  title: '重命名',
  description: '重命名项目内的文件或文件夹。',
  inputSchema: {
    abs: z.string().min(1).max(2000),
    nextAbs: z.string().min(1).max(2000),
  },
  _meta: appOnly,
}, fileMutation(async ({ abs, nextAbs }) => {
  const roots = await allowedRootsNow();
  const from = await safeAbsPath(abs, roots, { mustExist: true });
  const to = await safeAbsPath(nextAbs, roots);
  if (path.dirname(from) !== path.dirname(to)) throw new Error('重命名只能修改名称，不能移动位置。');
  if (from === to) throw new Error('名称没有变化。');
  await assertDistinctPaths(from, to);
  await rename(from, to);
  return {
    content: [{ type: 'text', text: `已重命名为 ${to}` }],
    structuredContent: { abs: to },
  };
}));

server.registerTool('move_path', {
  title: '移动文件',
  description: '将项目内的文件或文件夹移动到另一个目录。',
  inputSchema: {
    abs: z.string().min(1).max(2000),
    targetDir: z.string().min(1).max(2000),
  },
  _meta: appOnly,
}, fileMutation(async ({ abs, targetDir }) => {
  const roots = await allowedRootsNow();
  const from = await safeAbsPath(abs, roots, { mustExist: true });
  const dir = await safeAbsPath(targetDir, roots, { mustExist: true });
  if (!(await stat(dir)).isDirectory()) throw new Error('目标不是文件夹。');
  const to = path.join(dir, path.basename(from));
  await assertDistinctPaths(from, to);
  if (from === to) return {
    content: [{ type: 'text', text: '文件已在该目录中。' }],
    structuredContent: { abs: from, moved: false },
  };
  await rename(from, to);
  return {
    content: [{ type: 'text', text: `已移动到 ${to}` }],
    structuredContent: { abs: to, moved: true },
  };
}));

server.registerTool('delete_path', {
  title: '删除文件',
  description: '删除项目内的文件或文件夹；文件夹会递归删除。',
  inputSchema: { abs: z.string().min(1).max(2000) },
  _meta: appOnly,
}, fileMutation(async ({ abs }) => {
  const target = await safeAbsPath(abs, await allowedRootsNow(), { mustExist: true });
  await rm(target, { recursive: true, force: false });
  return {
    content: [{ type: 'text', text: `已删除 ${target}` }],
    structuredContent: { abs: target },
  };
}));

server.registerTool('reveal_path', {
  title: '在资源管理器中显示',
  description: '在系统文件管理器中显示项目内的文件或文件夹。',
  inputSchema: { abs: z.string().min(1).max(2000) },
  _meta: appOnly,
}, fileMutation(async ({ abs }) => {
  const target = await safeAbsPath(abs, await allowedRootsNow(), { mustExist: true });
  const { spawn } = await import('node:child_process');
  if (process.platform === 'win32') {
    spawn('explorer.exe', [`/select,${target}`], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', ['-R', target], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [path.dirname(target)], { detached: true, stdio: 'ignore' }).unref();
  }
  return {
    content: [{ type: 'text', text: `已在文件管理器中显示 ${target}` }],
    structuredContent: { abs: target },
  };
}));

/* Git tools (UI + Agent): status, stage, diff, log, branches, etc. */

const repoRootSchema = z.string().min(1).max(2000).optional();
const folderSchema = z.string().min(1).max(2000).optional();

server.registerTool('git_status', {
  title: 'Git 状态',
  description: '获取指定项目文件夹或 Git 仓库根的 branch 与改动文件列表（porcelain）。',
  inputSchema: {
    repoRoot: repoRootSchema,
    folder: folderSchema,
  },
  _meta: agentAndModel,
}, async ({ repoRoot, folder }) => {
  try {
    if (!repoRoot && !folder) throw new Error('请提供 repoRoot 或 folder。');
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const root = await resolveRepoFromArg(repoRoot, folder, allowedRoots);
    const snap = await gitStatusSnapshot(root);
    return {
      content: [{ type: 'text', text: `${root} @ ${snap.branch} · ${snap.dirtyCount} 个改动` }],
      structuredContent: { repoRoot: root, ...snap },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('git_stage', {
  title: 'Git 暂存',
  description: '暂存指定文件的改动（git add）。paths 为绝对路径数组。',
  inputSchema: {
    repoRoot: z.string().min(1).max(2000),
    paths: z.array(z.string().min(1).max(2000)).min(1).max(500),
  },
  _meta: agentAndModel,
}, async ({ repoRoot, paths }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const root = await assertRepoAllowed(repoRoot, allowedRoots);
    for (const p of paths) await safeAbsPath(p, allowedRoots, { mustExist: false });
    await gitStage(root, paths);
    const snap = await gitStatusSnapshot(root);
    return {
      content: [{ type: 'text', text: `已暂存 ${paths.length} 个路径。` }],
      structuredContent: { repoRoot: root, ...snap },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('git_unstage', {
  title: 'Git 取消暂存',
  description: '从暂存区移除文件（git restore --staged）。',
  inputSchema: {
    repoRoot: z.string().min(1).max(2000),
    paths: z.array(z.string().min(1).max(2000)).min(1).max(500),
  },
  _meta: agentAndModel,
}, async ({ repoRoot, paths }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const root = await assertRepoAllowed(repoRoot, allowedRoots);
    for (const p of paths) await safeAbsPath(p, allowedRoots, { mustExist: false });
    await gitUnstage(root, paths);
    const snap = await gitStatusSnapshot(root);
    return {
      content: [{ type: 'text', text: `已取消暂存 ${paths.length} 个路径。` }],
      structuredContent: { repoRoot: root, ...snap },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('git_commit', {
  title: 'Git 提交',
  description: '在已暂存改动上创建本地提交（git commit -m）。',
  inputSchema: {
    repoRoot: z.string().min(1).max(2000),
    message: z.string().min(1).max(5000),
  },
  _meta: agentAndModel,
}, async ({ repoRoot, message }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const root = await assertRepoAllowed(repoRoot, allowedRoots);
    await gitCommit(root, message);
    const snap = await gitStatusSnapshot(root);
    return {
      content: [{ type: 'text', text: `已提交：${message.trim().slice(0, 80)}` }],
      structuredContent: { repoRoot: root, ...snap },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('git_pull', {
  title: 'Git 拉取',
  description: '从远程拉取当前分支（git pull --no-rebase，不使用 force），返回是否拉取到新提交、更新数量及最新 ahead/behind 状态。',
  inputSchema: { repoRoot: z.string().min(1).max(2000) },
  _meta: agentAndModel,
}, async ({ repoRoot }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const root = await assertRepoAllowed(repoRoot, allowedRoots);
    const pull = await gitPull(root);
    const snap = await gitStatusSnapshot(root);
    let summary = '';
    if (pull.pulled) {
      summary = `拉取成功：更新了 ${pull.changedCommits} 个新提交（${pull.changedFiles} 个文件）`;
    } else if (pull.upToDate) {
      summary = pull.behind > 0
        ? `远端分支 ${pull.upstream} 有 ${pull.behind} 个提交，但当前分支未能直接合并更新`
        : '已是最新：远端没有需要拉取的新提交';
    } else {
      summary = '拉取完成';
    }
    if (pull.ahead > 0) summary += `；本地领先远端 ${pull.ahead} 个提交`;
    return {
      content: [{ type: 'text', text: summary }],
      structuredContent: { repoRoot: root, ...pull, branch: snap.branch, changes: snap.changes, dirtyCount: snap.dirtyCount, summary },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('git_fetch', {
  title: 'Git 获取远端更新',
  description: '从远程执行 git fetch（不合并到本地工作区），返回最新的领先/落后提交数与远端新提交预览。',
  inputSchema: {
    repoRoot: z.string().min(1).max(2000),
    timeoutMs: z.number().int().min(5000).max(120000).optional(),
  },
  _meta: agentAndModel,
}, async ({ repoRoot, timeoutMs }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const root = await assertRepoAllowed(repoRoot, allowedRoots);
    await gitFetch(root, timeoutMs ? { timeoutMs } : {});
    const snap = await gitStatusSnapshot(root);
    return {
      content: [{ type: 'text', text: snap.behind > 0 ? `远端有 ${snap.behind} 个新提交可拉取` : '远端状态已刷新' }],
      structuredContent: { repoRoot: root, ...snap, fetched: true },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('git_remote_status', {
  title: 'Git 远端同步状态',
  description: '读取当前分支相对上游分支的领先（ahead）与落后（behind）提交数，不访问网络。',
  inputSchema: { repoRoot: z.string().min(1).max(2000) },
  _meta: appOnly,
}, async ({ repoRoot }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const root = await assertRepoAllowed(repoRoot, allowedRoots);
    const snap = await gitStatusSnapshot(root);
    return {
      content: [{ type: 'text', text: `ahead ${snap.ahead}, behind ${snap.behind}` }],
      structuredContent: { repoRoot: root, ...snap },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('git_push', {
  title: 'Git 推送',
  description: '推送到远程（git push，不使用 force）。',
  inputSchema: { repoRoot: z.string().min(1).max(2000) },
  _meta: agentAndModel,
}, async ({ repoRoot }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const root = await assertRepoAllowed(repoRoot, allowedRoots);
    const push = await gitPush(root);
    const snap = await gitStatusSnapshot(root);
    const summary = `推送成功${snap.ahead === 0 && snap.behind === 0 ? '，本地与远端已同步' : ''}`;
    return {
      content: [{ type: 'text', text: summary }],
      structuredContent: { repoRoot: root, ...snap, summary },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('git_revert', {
  title: 'Git 丢弃工作区改动',
  description: '丢弃文件的工作区改动，恢复为 HEAD（未跟踪文件会被删除）。传 paths 可一次丢弃多个文件（危险，需 UI 确认）。',
  inputSchema: {
    abs: z.string().min(1).max(2000).optional(),
    repoRoot: z.string().min(1).max(2000).optional(),
    paths: z.array(z.string().min(1).max(2000)).min(1).max(500).optional(),
  },
  _meta: agentAndModel,
}, async ({ abs, repoRoot, paths }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);

    if (paths?.length) {
      if (!repoRoot) throw new Error('缺少仓库路径。');
      const root = await assertRepoAllowed(repoRoot, allowedRoots);
      const before = await gitStatusSnapshot(root);
      const untrackedKeys = new Set(
        (before.changes ?? [])
          .filter((c) => c.kind === 'untracked')
          .map((c) => path.normalize(c.abs).toLowerCase()),
      );
      const entries = [];
      for (const target of paths) {
        // 删除过的文件不存在于磁盘，因此不能要求 mustExist。
        const safe = await safeAbsPath(target, allowedRoots);
        if (path.relative(root, safe).startsWith('..')) {
          throw new Error('文件不在该 Git 仓库内。');
        }
        entries.push({ abs: safe, untracked: untrackedKeys.has(path.normalize(safe).toLowerCase()) });
      }
      const result = await gitRevertWorktreeMany(root, entries);
      const snap = await gitStatusSnapshot(root);
      const done = result.restored + result.deleted;
      const parts = [`已丢弃 ${done} 个文件的改动`];
      if (result.deleted) parts.push(`删除 ${result.deleted} 个未跟踪文件`);
      if (result.failed.length) parts.push(`${result.failed.length} 个文件未能丢弃`);
      return {
        content: [{ type: 'text', text: parts.join('，') }],
        structuredContent: {
          repoRoot: root,
          restored: result.restored,
          deleted: result.deleted,
          failed: result.failed,
          ...snap,
        },
      };
    }

    if (!abs) throw new Error('缺少文件路径。');
    const safe = await safeAbsPath(abs, allowedRoots, { mustExist: true });
    // git rev-parse 的 cwd 必须是目录；传文件路径会导致 spawn 失败误报“不在仓库”。
    const root = await gitTopLevel(path.dirname(safe));
    if (!root) throw new Error('文件不在 Git 仓库内。');
    const repo = await assertRepoAllowed(root, allowedRoots);
    await gitRevertWorktree(repo, safe);
    const snap = await gitStatusSnapshot(repo);
    return {
      content: [{ type: 'text', text: `已撤销工作区改动：${safe}` }],
      structuredContent: { repoRoot: repo, abs: safe, ...snap },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('git_diff', {
  title: 'Git 文件 Diff',
  description: '返回用于并排预览的 original/modified 文本（工作区、暂存区或某次提交）。',
  inputSchema: {
    repoRoot: z.string().min(1).max(2000),
    abs: z.string().min(1).max(2000),
    mode: z.enum(['worktree', 'staged', 'commit']).optional(),
    commit: z.string().min(1).max(80).optional(),
  },
  _meta: agentAndModel,
}, async ({ repoRoot, abs, mode = 'worktree', commit }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const root = await assertRepoAllowed(repoRoot, allowedRoots);
    await safeAbsPath(abs, allowedRoots, { mustExist: false });
    const sides = await gitFileDiffSides(root, abs, {
      mode,
      commit: mode === 'commit' ? commit : undefined,
    });
    const stat = mode === 'commit'
      ? null
      : await gitDiffNumstat(root, sides.rel, mode === 'staged' ? 'staged' : 'worktree');
    let patch = '';
    if (mode === 'commit' && commit) {
      const { stdout } = await import('./git.mjs').then((m) => m.runGit(root,
        ['show', '--format=', '--no-color', '-U3', commit, '--', sides.rel], { allowFail: true }));
      patch = stdout ?? '';
    } else {
      patch = await gitUnifiedPatch(root, { rel: sides.rel, mode: mode === 'staged' ? 'staged' : 'worktree' });
    }
    return {
      content: [{ type: 'text', text: `Diff ${sides.rel}` }],
      structuredContent: {
        repoRoot: root, abs, mode, ...sides, patch,
        added: stat?.added ?? 0,
        removed: stat?.removed ?? 0,
      },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('git_gutter_baseline', {
  title: 'Git 行内改动基准',
  description: '返回编辑器行内改动标记所需的基准内容：索引（暂存区）与 HEAD 中的文件内容。未跟踪、忽略、冲突或二进制文件返回 enabled: false。',
  inputSchema: { abs: z.string().min(1).max(2000) },
  _meta: appOnly,
}, async ({ abs }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const safe = await safeAbsPath(abs, allowedRoots, { mustExist: false });
    const data = await gitGutterBaseline(safe, allowedRoots);
    return {
      content: [{ type: 'text', text: data.enabled ? `已读取 ${data.rel} 的改动基准` : '此文件没有可显示的行内改动。' }],
      structuredContent: { ...data, abs },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('git_diff_all', {
  title: 'Git 全量 Diff',
  description: '返回仓库所有改动文件的 original/modified 文本（工作区或暂存区），用于多文件 Diff 页面。',
  inputSchema: {
    repoRoot: z.string().min(1).max(2000),
    mode: z.enum(['worktree', 'staged']).optional(),
  },
  _meta: agentAndModel,
}, async ({ repoRoot, mode = 'worktree' }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const root = await assertRepoAllowed(repoRoot, allowedRoots);
    const data = await gitAllDiffSides(root, { mode });
    return {
      content: [{ type: 'text', text: `${data.files.length} files · ${data.mode}` }],
      structuredContent: data,
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('git_log', {
  title: 'Git 提交历史',
  description: '列出提交记录（hash、作者、时间、说明、分支/tag 标记）。scope 可选 local（当前分支）、remote（远端跟踪分支）或 all（本地+远端）。',
  inputSchema: {
    repoRoot: z.string().min(1).max(2000),
    limit: z.number().int().min(1).max(200).optional(),
    scope: z.enum(['local', 'remote', 'all']).optional(),
  },
  _meta: agentAndModel,
}, async ({ repoRoot, limit = 50, scope = 'local' }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const root = await assertRepoAllowed(repoRoot, allowedRoots);
    const data = await gitLog(root, { limit, scope });
    return {
      content: [{ type: 'text', text: `${data.commits.length} commits` }],
      structuredContent: { repoRoot: root, commits: data.commits, scope: data.scope, upstream: data.upstream },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('git_show', {
  title: 'Git 查看提交',
  description: '单次提交的元数据、变更文件列表与完整 patch。',
  inputSchema: {
    repoRoot: z.string().min(1).max(2000),
    commit: z.string().min(1).max(80),
  },
  _meta: agentAndModel,
}, async ({ repoRoot, commit }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const root = await assertRepoAllowed(repoRoot, allowedRoots);
    const info = await gitShowCommit(root, commit);
    return {
      content: [{ type: 'text', text: info.subject || commit }],
      structuredContent: { repoRoot: root, ...info },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('git_branches', {
  title: 'Git 分支列表',
  description: '列出本地分支与当前分支。',
  inputSchema: { repoRoot: z.string().min(1).max(2000) },
  _meta: agentAndModel,
}, async ({ repoRoot }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const root = await assertRepoAllowed(repoRoot, allowedRoots);
    const data = await gitListBranches(root);
    return {
      content: [{ type: 'text', text: `当前分支 ${data.current}` }],
      structuredContent: { repoRoot: root, ...data },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('git_checkout', {
  title: 'Git 切换分支',
  description: 'checkout 到指定本地分支（危险操作需用户知情）。',
  inputSchema: {
    repoRoot: z.string().min(1).max(2000),
    branch: z.string().min(1).max(200),
  },
  _meta: agentAndModel,
}, async ({ repoRoot, branch }) => {
  try {
    const projects = await loadProjects();
    const allowedRoots = projects.flatMap((p) => p.folders);
    const root = await assertRepoAllowed(repoRoot, allowedRoots);
    await gitCheckout(root, branch);
    const snap = await gitStatusSnapshot(root);
    const branches = await gitListBranches(root);
    return {
      content: [{ type: 'text', text: `已切换到 ${branch}` }],
      structuredContent: { repoRoot: root, ...snap, ...branches },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

/* Terminal (UI only — same as local pwsh, not exposed to Agent) */

server.registerTool('terminal_font', {
  title: '终端字体',
  description: '读取本机 Windows Terminal / 控制台配置，供侧栏 xterm 与 pwsh 对齐。',
  inputSchema: {},
  _meta: appOnly,
}, async () => {
  const font = await readPwshTerminalFont();
  return {
    content: [{ type: 'text', text: `${font.face} ${font.size}px` }],
    structuredContent: font,
  };
});

server.registerTool('terminal_folders', {
  title: '终端可选文件夹',
  description: '列出所有 Antigravity 项目注册文件夹（路径去重），含侧栏展示用 label。',
  inputSchema: {},
  _meta: appOnly,
}, async () => {
  const projects = await loadProjects();
  const folders = buildUniqueTerminalFolders(projects);
  return {
    content: [{ type: 'text', text: `${folders.length} 个文件夹` }],
    structuredContent: { folders },
  };
});

server.registerTool('terminal_list', {
  title: '终端会话列表',
  description: '列出当前 MCP 进程内的交互式终端会话。',
  inputSchema: {},
  _meta: appOnly,
}, async () => {
  const sessions = listTerminalSessions();
  return {
    content: [{ type: 'text', text: `${sessions.length} 个终端` }],
    structuredContent: { sessions },
  };
});

server.registerTool('terminal_create', {
  title: '新建终端',
  description: '在指定项目文件夹内启动本机 pwsh；须由用户选择 cwd。',
  inputSchema: {
    cwd: z.string().min(1).max(2000),
    displayName: z.string().min(1).max(200).optional(),
    cols: z.number().int().min(20).max(400).optional(),
    rows: z.number().int().min(5).max(200).optional(),
  },
  _meta: appOnly,
}, async ({ cwd, displayName, cols = 120, rows = 30 }) => {
  try {
    const projects = await loadProjects();
    const start = await realpath(cwd.trim());
    const startKey = normalizeTerminalFolderKey(start);
    const folders = buildUniqueTerminalFolders(projects);
    /** @type {typeof folders[number] | undefined} */
    let match;
    for (const f of folders) {
      const registryKey = normalizeTerminalFolderKey(f.path);
      if (registryKey === startKey) {
        match = f;
        break;
      }
      try {
        const resolved = await realpath(f.path);
        if (normalizeTerminalFolderKey(resolved) === startKey) {
          match = f;
          break;
        }
      } catch {
        /* skip unreachable registry path */
      }
    }
    if (!match) {
      throw new Error('请选择已注册的项目文件夹作为终端起始目录。');
    }
    const name = displayName?.trim() || match.label;
    const session = createTerminalSession({ cwd: start, displayName: name, cols, rows });
    const stream = terminalRead(session.id, 0);
    return {
      content: [{ type: 'text', text: `已启动终端 ${session.id.slice(0, 8)}` }],
      structuredContent: { session, ...stream },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('terminal_read', {
  title: '读取终端输出',
  description: '按序号拉取自上次读取以来的终端输出（base64）。',
  inputSchema: {
    id: z.string().uuid(),
    since: z.number().int().min(0).optional(),
  },
  _meta: appOnly,
}, async ({ id, since = 0 }) => {
  try {
    const data = terminalRead(id, since);
    return {
      content: [{ type: 'text', text: `${data.chunks.length} chunk(s)` }],
      structuredContent: data,
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('terminal_write', {
  title: '写入终端输入',
  description: '向终端会话发送键盘输入（UTF-8 经 base64）。',
  inputSchema: {
    id: z.string().uuid(),
    data: z.string().min(1),
  },
  _meta: appOnly,
}, async ({ id, data }) => {
  try {
    const result = terminalWrite(id, data);
    return {
      content: [{ type: 'text', text: 'ok' }],
      structuredContent: result,
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('terminal_resize', {
  title: '调整终端尺寸',
  description: '设置 PTY 列数与行数。',
  inputSchema: {
    id: z.string().uuid(),
    cols: z.number().int().min(20).max(400),
    rows: z.number().int().min(5).max(200),
  },
  _meta: appOnly,
}, async ({ id, cols, rows }) => {
  try {
    const result = terminalResize(id, cols, rows);
    return {
      content: [{ type: 'text', text: 'ok' }],
      structuredContent: result,
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('terminal_close', {
  title: '关闭终端',
  description: '结束终端会话并释放 PTY。',
  inputSchema: { id: z.string().uuid() },
  _meta: appOnly,
}, async ({ id }) => {
  try {
    const result = terminalClose(id);
    return {
      content: [{ type: 'text', text: 'closed' }],
      structuredContent: result,
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

/* 面板外观设置：侧栏 iframe 的同源存储不可靠，改由本机文件持久化。 */

server.registerTool('settings_load', {
  title: '读取面板设置',
  description: '读取本机保存的面板外观设置（字体、字号、主题、密度、编辑器与终端选项）。',
  inputSchema: {},
  _meta: appOnly,
}, async () => {
  try {
    const settings = await readStoredSettings();
    return {
      content: [{ type: 'text', text: settings ? '已读取面板设置。' : '尚无已保存的面板设置。' }],
      structuredContent: { settings },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

server.registerTool('settings_save', {
  title: '保存面板设置',
  description: '把面板外观设置写入本机用户数据目录，重启后继续生效。',
  inputSchema: { settings: z.record(z.string(), z.unknown()) },
  _meta: appOnly,
}, async ({ settings }) => {
  try {
    const next = { ...settings };
    if (Object.prototype.hasOwnProperty.call(next, 'disabledProjectIds')) {
      next.disabledProjectIds = normalizeDisabledProjectIds(next.disabledProjectIds);
    } else {
      // 旧版本面板保存外观设置时不带项目选择，保留磁盘上已有的选择。
      try {
        const previous = await readStoredSettings();
        if (Array.isArray(previous?.disabledProjectIds)) {
          next.disabledProjectIds = normalizeDisabledProjectIds(previous.disabledProjectIds);
        }
      } catch { /* 旧设置损坏时忽略 */ }
    }
    if (Object.prototype.hasOwnProperty.call(next, 'disabledLanguageServers')) {
      next.disabledLanguageServers = normalizeDisabledLanguageServers(next.disabledLanguageServers);
    } else {
      // 面板保存外观设置时不带语言服务器开关，保留磁盘上已有的开关。
      try {
        const previous = await readStoredSettings();
        if (Array.isArray(previous?.disabledLanguageServers)) {
          next.disabledLanguageServers = normalizeDisabledLanguageServers(previous.disabledLanguageServers);
        }
      } catch { /* 旧设置损坏时忽略 */ }
    }
    const file = await writeStoredSettings(next);
    if (Array.isArray(next.disabledLanguageServers)) {
      setDisabledLanguageServers(next.disabledLanguageServers);
      for (const key of next.disabledLanguageServers) stopLanguageServersForLanguage(key);
    }
    const stopped = await pruneLspForEnabledProjects();
    return {
      content: [{ type: 'text', text: '设置已保存。' }],
      structuredContent: { ok: true, path: file, stoppedLanguageServers: stopped.length },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

/* 排查面板内渲染问题：由侧栏主动上报一次几何快照（仅补全框可见时）。 */

server.registerTool('client_diag', {
  title: '面板诊断日志',
  description: '记录一次面板内的补全框几何与样式信息，写入本机诊断日志。',
  inputSchema: { payload: z.record(z.string(), z.unknown()) },
  _meta: appOnly,
}, async ({ payload }) => {
  try {
    const file = await appendClientDiag(payload);
    return {
      content: [{ type: 'text', text: '诊断已记录。' }],
      structuredContent: { ok: true, path: file },
    };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error?.message || String(error) }] };
  }
});

await applyDisabledLanguageServersFromDisk();

const transport = new StdioServerTransport();
transport.onclose = () => closeAllLspSessions();
await server.connect(transport);
