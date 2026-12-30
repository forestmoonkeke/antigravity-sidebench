/**
 * Server-side LSP bridge for antigravity-sidebench.
 *
 * The panel runs inside a sandboxed iframe with no network access and a tight
 * bundle budget, so language servers are spawned by the local MCP server and
 * reached through app-only tools. When no server is installed for a language,
 * document outlines fall back to a lightweight single-file parser.
 */

import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { defaultLspHome, isInstallableLanguage } from './lsp-install.mjs';
import {
  extractImportAtCursor,
  findExportedSymbolLine,
  resolveImportPath,
} from './import-resolver.mjs';

const LSP_INIT_TIMEOUT_MS = 15_000;
const LSP_REQUEST_TIMEOUT_MS = 12_000;
const DIAGNOSTICS_WAIT_MAX_MS = 2_000;
const FAILURE_CACHE_TTL_MS = 15_000;

/**
 * Persistent per-user directory for one-click installed language servers, plus
 * legacy plugin-local paths kept as a read-only fallback for existing installs.
 */
const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LSP_HOME = defaultLspHome();
const LSP_HOME_BIN_DIR = path.join(LSP_HOME, 'bin');
const PLUGIN_NODE_MODULES = path.join(PLUGIN_ROOT, 'node_modules');
const PLUGIN_BIN_DIR = path.join(PLUGIN_ROOT, 'bin');

function lspNodeModulesDirs(key) {
  const dirs = [];
  if (key) dirs.push(path.join(LSP_HOME, key, 'node_modules'));
  if (key === 'typescript' || key === 'vue') {
    // Both TypeScript and Vue bundles install TypeScript 5.9.3.
    for (const other of ['typescript', 'vue']) {
      if (other !== key) dirs.push(path.join(LSP_HOME, other, 'node_modules'));
    }
  }
  dirs.push(PLUGIN_NODE_MODULES);
  return [...new Set(dirs)];
}

const LANGUAGE_DEFS = {
  typescript: {
    label: 'TypeScript / JavaScript',
    installHint: '点击大纲面板的「一键安装」安装 typescript-language-server，或设置 SIDEBENCH_LSP_TYPESCRIPT',
    candidates: [
      {
        name: 'typescript-language-server',
        args: ['--stdio'],
        projectNodeEntry: 'node_modules/typescript-language-server/lib/cli.mjs',
      },
    ],
  },
  vue: {
    label: 'Vue',
    installHint: '点击大纲面板的「一键安装」安装 @vue/language-server，或设置 SIDEBENCH_LSP_VUE',
    candidates: [
      {
        name: 'vue-language-server',
        args: ['--stdio'],
        projectNodeEntry: 'node_modules/@vue/language-server/bin/vue-language-server.js',
      },
    ],
  },
  python: {
    label: 'Python',
    installHint: '点击大纲面板的「一键安装」安装 pyright，或设置 SIDEBENCH_LSP_PYTHON',
    candidates: [
      {
        name: 'pyright-langserver',
        args: ['--stdio'],
        projectNodeEntry: 'node_modules/pyright/langserver.index.js',
        projectExecs: [
          '.venv/Scripts/pyright-langserver.exe',
          '.venv/bin/pyright-langserver',
          'venv/Scripts/pyright-langserver.exe',
          'venv/bin/pyright-langserver',
        ],
      },
      {
        name: 'pylsp',
        args: [],
        projectExecs: [
          '.venv/Scripts/pylsp.exe',
          '.venv/bin/pylsp',
          'venv/Scripts/pylsp.exe',
          'venv/bin/pylsp',
        ],
      },
    ],
  },
  go: {
    label: 'Go',
    installHint: '点击大纲面板的「一键安装」运行 go install 安装 gopls，或设置 SIDEBENCH_LSP_GO',
    candidates: [{ name: 'gopls', args: [], projectExecs: [] }],
  },
  rust: {
    label: 'Rust',
    installHint: '点击大纲面板的「一键安装」通过 rustup 安装 rust-analyzer，或设置 SIDEBENCH_LSP_RUST',
    candidates: [{ name: 'rust-analyzer', args: [], projectExecs: [] }],
  },
};

const LSP_BY_EXT = {
  '.js': { key: 'typescript', languageId: 'javascript' },
  '.jsx': { key: 'typescript', languageId: 'javascriptreact' },
  '.mjs': { key: 'typescript', languageId: 'javascript' },
  '.cjs': { key: 'typescript', languageId: 'javascript' },
  '.ts': { key: 'typescript', languageId: 'typescript' },
  '.tsx': { key: 'typescript', languageId: 'typescriptreact' },
  '.vue': { key: 'vue', languageId: 'vue' },
  '.py': { key: 'python', languageId: 'python' },
  '.pyi': { key: 'python', languageId: 'python' },
  '.go': { key: 'go', languageId: 'go' },
  '.rs': { key: 'rust', languageId: 'rust' },
};

const SYMBOL_KIND_MAP = {
  1: 'file',
  2: 'module',
  3: 'namespace',
  4: 'package',
  5: 'class',
  6: 'method',
  7: 'property',
  8: 'field',
  9: 'constructor',
  10: 'enum',
  11: 'interface',
  12: 'function',
  13: 'variable',
  14: 'constant',
  15: 'string',
  16: 'number',
  17: 'boolean',
  18: 'array',
  19: 'object',
  20: 'key',
  21: 'null',
  22: 'enumMember',
  23: 'struct',
  24: 'event',
  25: 'operator',
  26: 'typeParameter',
};

function stripBom(text) {
  return String(text ?? '').replace(/^\uFEFF/, '');
}

function isFile(file) {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

/**
 * Vue language server 3.x delegates TypeScript work to a client-hosted
 * tsserver through custom notifications, which this bridge does not proxy.
 * Keep using the self-contained 2.x server even if a project has 3.x installed.
 */
function isUnsupportedVueServer(packageDir) {
  try {
    const pkg = JSON.parse(stripBom(readFileSync(path.join(packageDir, 'package.json'), 'utf8')));
    return Number.parseInt(String(pkg.version || '').split('.')[0], 10) >= 3;
  } catch {
    return false;
  }
}

function normalizePathKey(absPath) {
  return String(absPath ?? '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

function uriToPath(uri) {
  if (typeof uri !== 'string' || !uri) return '';
  try {
    return path.normalize(fileURLToPath(uri));
  } catch {
    if (uri.startsWith('file://')) {
      try {
        return path.normalize(decodeURIComponent(uri.replace(/^file:\/\/\/?/i, '/')));
      } catch {
        return '';
      }
    }
    return '';
  }
}

function pathToUri(abs) {
  return pathToFileURL(abs).href;
}

export function languageInfo(abs) {
  const ext = path.extname(String(abs || '')).toLowerCase();
  const lsp = LSP_BY_EXT[ext] || null;
  const def = lsp ? LANGUAGE_DEFS[lsp.key] : null;
  return {
    ext,
    key: lsp?.key || '',
    languageId: lsp?.languageId || '',
    label: def?.label || '',
    supportedLsp: Boolean(lsp),
    installable: Boolean(lsp) && isInstallableLanguage(lsp.key),
    installHint: def?.installHint || '',
  };
}

/* ----------------------------------------------------------- discovery */

function splitCommandLine(input) {
  const out = [];
  let cur = '';
  let quote = '';
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) quote = '';
      else cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (cur) {
        out.push(cur);
        cur = '';
      }
      continue;
    }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

function hasBinExtension(name) {
  return /\.[a-z0-9]+$/i.test(name);
}

/**
 * Locate an executable inside project folders, the persistent LSP home or the
 * legacy plugin folder — never by scanning the user's PATH.
 */
function findExecutable(name, roots, projectExecs = [], key = '') {
  for (const root of roots) {
    for (const rel of projectExecs) {
      const full = path.join(root, ...rel.split('/'));
      if (isFile(full)) return { file: full, source: 'project' };
    }
  }
  const binNames = process.platform === 'win32' && !hasBinExtension(name)
    ? [`${name}.cmd`, `${name}.exe`, `${name}.bat`, name]
    : [name];
  for (const root of roots) {
    for (const bin of binNames) {
      const full = path.join(root, 'node_modules', '.bin', bin);
      if (isFile(full)) return { file: full, source: 'project-bin' };
    }
  }
  for (const nmDir of lspNodeModulesDirs(key)) {
    for (const bin of binNames) {
      const full = path.join(nmDir, '.bin', bin);
      if (isFile(full)) return { file: full, source: 'installed' };
    }
  }
  for (const binDir of [LSP_HOME_BIN_DIR, PLUGIN_BIN_DIR]) {
    for (const bin of binNames) {
      const full = path.join(binDir, bin);
      if (isFile(full)) return { file: full, source: 'installed' };
    }
  }
  return null;
}

function needsShell(file) {
  return process.platform === 'win32' && /\.(cmd|bat)$/i.test(String(file || ''));
}

/** Locate tsserver from the opened project or the on-demand installed TypeScript. */
function findTsserverPath(roots = [], key = 'typescript') {
  for (const root of [...new Set((roots || []).filter(Boolean))]) {
    const entry = path.join(root, 'node_modules', 'typescript', 'lib', 'tsserver.js');
    if (isFile(entry)) return { file: entry, source: 'project' };
  }
  for (const nmDir of lspNodeModulesDirs(key)) {
    const entry = path.join(nmDir, 'typescript', 'lib', 'tsserver.js');
    if (isFile(entry)) return { file: entry, source: 'installed' };
  }
  return null;
}

/** Resolve the command for a language from env override, project packages or plugin-installed packages. */
export function resolveLanguageCommand(key, roots = []) {
  const def = LANGUAGE_DEFS[key];
  if (!def) return null;
  const cleanRoots = [...new Set(roots.filter(Boolean))];
  const tsserver = key === 'typescript' || key === 'vue' ? findTsserverPath(cleanRoots, key) : null;
  const withInit = (spec) => {
    if (!spec) return spec;
    const init = { ...(spec.initializationOptions || {}) };
    if (key === 'typescript' && tsserver) {
      init.tsserver = { ...(init.tsserver || {}), path: tsserver.file };
    }
    if (key === 'vue') {
      if (tsserver) init.typescript = { ...(init.typescript || {}), tsdk: path.dirname(tsserver.file) };
      init.vue = { ...(init.vue || {}), hybridMode: false };
    }
    if (!Object.keys(init).length) return spec;
    return { ...spec, initializationOptions: init };
  };
  const override = process.env[`SIDEBENCH_LSP_${key.toUpperCase()}`]?.trim();
  if (override) {
    const tokens = splitCommandLine(override);
    if (tokens.length) {
      const [cmd, ...rest] = tokens;
      if (/\.(?:mjs|cjs|js)$/i.test(cmd) && isFile(cmd)) {
        return withInit({
          command: process.execPath,
          args: [cmd, ...rest],
          shell: false,
          source: 'env',
          display: override,
        });
      }
      return withInit({
        command: cmd,
        args: rest,
        shell: needsShell(cmd),
        source: 'env',
        display: override,
      });
    }
  }
  for (const candidate of def.candidates || []) {
    for (const root of cleanRoots) {
      if (!candidate.projectNodeEntry) continue;
      const entry = path.join(root, ...candidate.projectNodeEntry.split('/'));
      if (isFile(entry)) {
        if (key === 'vue'
          && isUnsupportedVueServer(path.join(root, 'node_modules', '@vue', 'language-server'))) {
          continue;
        }
        return withInit({
          command: process.execPath,
          args: [entry, ...(candidate.args || [])],
          shell: false,
          source: 'project',
          display: candidate.name,
        });
      }
    }
    if (candidate.projectNodeEntry) {
      for (const nmDir of lspNodeModulesDirs(key)) {
        const entry = path.join(
          nmDir,
          ...candidate.projectNodeEntry.replace(/^node_modules\//, '').split('/'),
        );
        if (isFile(entry)) {
          if (key === 'vue'
            && isUnsupportedVueServer(path.join(nmDir, '@vue', 'language-server'))) {
            continue;
          }
          return withInit({
            command: process.execPath,
            args: [entry, ...(candidate.args || [])],
            shell: false,
            source: nmDir.startsWith(`${LSP_HOME}${path.sep}`) ? 'installed' : 'plugin',
            display: candidate.name,
          });
        }
      }
    }
    const found = findExecutable(candidate.name, cleanRoots, candidate.projectExecs || [], key);
    if (found) {
      return withInit({
        command: found.file,
        args: [...(candidate.args || [])],
        shell: needsShell(found.file),
        source: found.source,
        display: candidate.name,
      });
    }
  }
  return null;
}

/* ------------------------------------------------------------- LSP client */

function severityName(value) {
  if (value === 1) return 'error';
  if (value === 2) return 'warning';
  if (value === 3) return 'info';
  return 'hint';
}

function lspPosition(line, column) {
  return {
    line: Math.max(0, (Number(line) || 1) - 1),
    character: Math.max(0, (Number(column) || 1) - 1),
  };
}

function lineSnippet(abs, lineNo) {
  try {
    const raw = stripBom(readFileSync(abs, 'utf8'));
    const line = raw.split(/\r?\n/)[Math.max(0, lineNo - 1)] || '';
    return line.replace(/\r$/, '').trim().slice(0, 240);
  } catch {
    return '';
  }
}

function normalizeLocations(raw, { withSnippet = false } = {}) {
  const list = Array.isArray(raw) ? raw : (raw ? [raw] : []);
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const uri = item.uri || item.targetUri;
    const range = item.targetSelectionRange || item.targetRange || item.range;
    if (!uri || !range?.start) continue;
    const abs = uriToPath(uri);
    if (!abs) continue;
    const startRange = item.targetSelectionRange || range;
    const loc = {
      abs,
      line: (startRange.start?.line ?? 0) + 1,
      column: (startRange.start?.character ?? 0) + 1,
      endLine: (startRange.end?.line ?? startRange.start?.line ?? 0) + 1,
      endColumn: (startRange.end?.character ?? startRange.start?.character ?? 0) + 1,
    };
    if (withSnippet) loc.text = lineSnippet(abs, loc.line);
    out.push(loc);
  }
  return out;
}

function normalizeDocumentSymbols(raw) {
  if (!Array.isArray(raw)) return [];
  const mapSymbol = (item) => {
    if (!item || typeof item !== 'object') return null;
    const range = item.range || item.location?.range;
    if (!range) return null;
    const selection = item.selectionRange || range;
    const name = String(item.name ?? '');
    const sym = {
      name,
      detail: String(item.detail ?? ''),
      kind: SYMBOL_KIND_MAP[item.kind] || 'symbol',
      line: (range.start?.line ?? 0) + 1,
      column: (range.start?.character ?? 0) + 1,
      endLine: (range.end?.line ?? range.start?.line ?? 0) + 1,
      endColumn: (range.end?.character ?? range.start?.character ?? 0) + 1,
      selectionLine: (selection.start?.line ?? range.start?.line ?? 0) + 1,
      selectionColumn: (selection.start?.character ?? range.start?.character ?? 0) + 1,
      children: Array.isArray(item.children) ? item.children.map(mapSymbol).filter(Boolean) : [],
    };
    if (item.location?.uri) {
      const abs = uriToPath(item.location.uri);
      if (abs) sym.abs = abs;
    }
    return sym;
  };
  return raw.map(mapSymbol).filter(Boolean);
}

function normalizeHover(result) {
  if (!result) return null;
  const contents = result.contents;
  let text = '';
  if (typeof contents === 'string') {
    text = contents;
  } else if (Array.isArray(contents)) {
    text = contents
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object') return String(part.value ?? '');
        return '';
      })
      .filter(Boolean)
      .join('\n\n');
  } else if (contents && typeof contents === 'object') {
    text = String(contents.value ?? '');
  }
  if (!text.trim()) return null;
  const range = result.range;
  const out = { text };
  if (range?.start) {
    out.line = (range.start.line ?? 0) + 1;
    out.column = (range.start.character ?? 0) + 1;
    out.endLine = (range.end?.line ?? range.start.line ?? 0) + 1;
    out.endColumn = (range.end?.character ?? range.start.character ?? 0) + 1;
  }
  return out;
}


/* ------------------------------------------------ process tree shutdown */

/**
 * Stop a language server that sidebench started, together with every child it
 * spawned (tsserver, typingsInstaller, a shell wrapper on Windows...).
 * Only the given pid and its descendants are touched: processes are located by
 * parent pid, never by executable name, so Antigravity's own language_server.exe
 * and its tsserver processes are never affected.
 */
function listProcessTable() {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-Command',
        'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId)" }',
      ], { encoding: 'utf8', windowsHide: true, timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] });
      return out.split(/\r?\n/).map((line) => line.trim().split(/\s+/).map(Number)).filter((pair) => pair.length === 2 && pair.every(Number.isFinite));
    }
    const out = execFileSync('ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] });
    return out.split(/\r?\n/).map((line) => line.trim().split(/\s+/).map(Number)).filter((pair) => pair.length === 2 && pair.every(Number.isFinite));
  } catch {
    return null;
  }
}

function descendantPids(pid, table) {
  if (!table) return [];
  const children = new Map();
  for (const [child, parent] of table) {
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(child);
  }
  const out = [];
  const queue = [pid];
  const seen = new Set([pid]);
  while (queue.length) {
    const current = queue.shift();
    for (const child of children.get(current) || []) {
      if (seen.has(child) || child === process.pid) continue;
      seen.add(child);
      out.push(child);
      queue.push(child);
    }
  }
  return out;
}

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

function killProcessTree(proc) {
  const pid = proc?.pid;
  if (!pid) {
    try { proc?.kill(); } catch { /* ignore */ }
    return;
  }
  // Snapshot descendants before the parent exits, otherwise they are re-parented
  // and can no longer be traced back to the server sidebench started.
  const descendants = descendantPids(pid, listProcessTable());
  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: 8000, stdio: 'ignore' });
    } catch {
      try { proc.kill(); } catch { /* ignore */ }
    }
  } else {
    try { proc.kill('SIGTERM'); } catch { /* ignore */ }
  }
  for (const child of descendants.reverse()) {
    try {
      if (pidAlive(child)) process.kill(child, process.platform === 'win32' ? 'SIGKILL' : 'SIGTERM');
    } catch { /* already gone */ }
  }
  if (process.platform !== 'win32') {
    // Give the tree a moment, then force-kill anything still alive.
    const targets = [pid, ...descendants];
    const timer = setTimeout(() => {
      for (const target of targets) {
        try { if (pidAlive(target)) process.kill(target, 'SIGKILL'); } catch { /* gone */ }
      }
    }, 1500);
    timer.unref?.();
  }
}

class LspSession {
  constructor({ key, root, spec }) {
    this.key = key;
    this.root = root;
    this.spec = spec;
    this.proc = null;
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = Buffer.alloc(0);
    this.ready = null;
    this.closed = false;
    this.stderrTail = '';
    this.diagnostics = new Map();
    this.diagWaiters = new Map();
    this.docs = new Map();
  }

  async start() {
    if (!this.ready) this.ready = this._start();
    return this.ready;
  }

  async _start() {
    const { command, args, shell } = this.spec;
    const child = spawn(command, args, {
      cwd: this.root || process.cwd(),
      env: { ...process.env },
      shell: Boolean(shell),
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.proc = child;
    if (this.closed) {
      // Disposed (for example the language was turned off) before the process existed.
      killProcessTree(child);
      throw new Error('语言服务器已关闭。');
    }
    child.stdout.on('data', (chunk) => this._onData(chunk));
    child.stderr.on('data', (chunk) => {
      this.stderrTail = `${this.stderrTail}${chunk.toString('utf8')}`.slice(-2000);
    });
    child.on('error', (error) => {
      this._failAll(new Error(`语言服务器启动失败：${error?.message || error}`));
    });
    child.on('exit', (code) => {
      this.closed = true;
      const detail = this.stderrTail.trim().slice(-300);
      this._failAll(new Error(`语言服务器已退出${code != null ? `（${code}）` : ''}${detail ? `：${detail}` : ''}`));
      removeSession(this);
    });
    child.stdin.on('error', () => { /* ignore EPIPE while shutting down */ });

    const rootPath = this.root || process.cwd();
    const rootUri = pathToUri(rootPath);
    const initResult = await this.request('initialize', {
      processId: process.pid,
      rootPath,
      rootUri,
      workspaceFolders: [{ uri: rootUri, name: path.basename(rootPath) }],
      capabilities: {
        textDocument: {
          synchronization: { dynamicRegistration: false, didSave: true, willSave: false, willSaveWaitUntil: false },
          hover: { contentFormat: ['markdown', 'plaintext'] },
          definition: { linkSupport: false },
          references: { dynamicRegistration: false },
          documentSymbol: {
            hierarchicalDocumentSymbolSupport: true,
            symbolKind: { valueSet: Object.keys(SYMBOL_KIND_MAP).map(Number) },
          },
          publishDiagnostics: { relatedInformation: true, versionSupport: true },
        },
        workspace: {
          workspaceFolders: true,
          configuration: true,
          didChangeConfiguration: { dynamicRegistration: false },
        },
        window: { workDoneProgress: false },
      },
      initializationOptions: this.spec?.initializationOptions || {},
      trace: 'off',
    }, LSP_INIT_TIMEOUT_MS);
    this.notify('initialized', {});
    return initResult || {};
  }

  _send(payload) {
    if (!this.proc || this.closed || this.proc.stdin.destroyed) {
      throw new Error('语言服务器未连接。');
    }
    const body = Buffer.from(JSON.stringify(payload), 'utf8');
    const header = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'ascii');
    this.proc.stdin.write(Buffer.concat([header, body]));
  }

  request(method, params, timeoutMs = LSP_REQUEST_TIMEOUT_MS) {
    return new Promise((resolve, reject) => {
      const id = this.nextId;
      this.nextId += 1;
      const timer = setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        reject(new Error(`语言服务器请求超时：${method}`));
      }, timeoutMs);
      this.pending.set(id, { method, resolve, reject, timer });
      try {
        this._send({ jsonrpc: '2.0', id, method, params });
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  notify(method, params) {
    try {
      this._send({ jsonrpc: '2.0', method, params });
    } catch {
      /* server already gone */
    }
  }

  _onData(chunk) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    this.buffer = Buffer.concat([this.buffer, buf]);
    while (this.buffer.length) {
      const headerEnd = this.buffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) break;
      const headerText = this.buffer.slice(0, headerEnd).toString('ascii');
      const match = /content-length:\s*(\d+)/i.exec(headerText);
      if (!match) {
        this.buffer = this.buffer.slice(headerEnd + 4);
        continue;
      }
      const length = Number(match[1]);
      const total = headerEnd + 4 + length;
      if (this.buffer.length < total) break;
      const body = this.buffer.slice(headerEnd + 4, total).toString('utf8');
      this.buffer = this.buffer.slice(total);
      let message;
      try {
        message = JSON.parse(body);
      } catch {
        continue;
      }
      this._handleMessage(message);
    }
  }

  _handleMessage(message) {
    if (!message || typeof message !== 'object') return;
    if (message.id !== undefined && message.method) {
      this._handleServerRequest(message);
      return;
    }
    if (message.id !== undefined && (message.result !== undefined || message.error !== undefined)) {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) {
        pending.reject(new Error(message.error.message || `LSP 错误 ${message.error.code}`));
      } else {
        pending.resolve(message.result ?? null);
      }
      return;
    }
    if (message.method) this._handleNotification(message);
  }

  _handleServerRequest(message) {
    let result = null;
    if (message.method === 'workspace/configuration') {
      result = (message.params?.items ?? []).map(() => ({}));
    } else if (message.method === 'workspace/workspaceFolders') {
      result = this.root
        ? [{ uri: pathToUri(this.root), name: path.basename(this.root) }]
        : [];
    } else if (message.method === 'workspace/applyEdit') {
      result = { applied: false };
    }
    try {
      this._send({ jsonrpc: '2.0', id: message.id, result });
    } catch {
      /* ignore */
    }
  }

  _handleNotification(message) {
    if (message.method !== 'textDocument/publishDiagnostics') return;
    const uri = message.params?.uri;
    if (!uri) return;
    const raw = Array.isArray(message.params.diagnostics) ? message.params.diagnostics : [];
    const items = raw.map((diag) => ({
      abs: uriToPath(uri),
      line: (diag.range?.start?.line ?? 0) + 1,
      column: (diag.range?.start?.character ?? 0) + 1,
      endLine: (diag.range?.end?.line ?? 0) + 1,
      endColumn: (diag.range?.end?.character ?? 0) + 1,
      severity: severityName(diag.severity),
      message: String(diag.message ?? ''),
      source: String(diag.source ?? ''),
      code: diag.code ?? '',
    }));
    this.diagnostics.set(uri, { items, at: Date.now() });
    const waiters = this.diagWaiters.get(uri);
    if (waiters) {
      this.diagWaiters.delete(uri);
      for (const resolve of waiters) resolve(items);
    }
  }

  _failAll(error) {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
    for (const waiters of this.diagWaiters.values()) {
      for (const resolve of waiters) resolve([]);
    }
    this.diagWaiters.clear();
  }

  ensureDocument(abs, languageId, text) {
    const uri = pathToUri(abs);
    const existing = this.docs.get(uri);
    let content = text;
    if (typeof content !== 'string') {
      if (existing) content = existing.text;
      else {
        try {
          content = stripBom(readFileSync(abs, 'utf8'));
        } catch {
          return;
        }
      }
    }
    if (!existing) {
      const version = 1;
      this.docs.set(uri, { abs, languageId, version, text: content });
      this.diagnostics.delete(uri);
      this.notify('textDocument/didOpen', {
        textDocument: { uri, languageId, version, text: content },
      });
      return;
    }
    if (existing.languageId !== languageId) existing.languageId = languageId;
    if (existing.text !== content) {
      existing.version += 1;
      existing.text = content;
      this.diagnostics.delete(uri);
      this.notify('textDocument/didChange', {
        textDocument: { uri, version: existing.version },
        contentChanges: [{ text: content }],
      });
    }
  }

  sendDidSave(abs, text) {
    const uri = pathToUri(abs);
    const existing = this.docs.get(uri);
    if (existing && typeof text === 'string' && existing.text !== text) {
      existing.version += 1;
      existing.text = text;
      this.diagnostics.delete(uri);
      this.notify('textDocument/didChange', {
        textDocument: { uri, version: existing.version },
        contentChanges: [{ text }],
      });
    }
    const params = existing && typeof text === 'string'
      ? { textDocument: { uri }, text }
      : { textDocument: { uri } };
    this.notify('textDocument/didSave', params);
  }

  closeDocument(abs) {
    const uri = pathToUri(abs);
    if (!this.docs.has(uri)) return false;
    this.docs.delete(uri);
    this.diagnostics.delete(uri);
    this.notify('textDocument/didClose', { textDocument: { uri } });
    return true;
  }

  waitForDiagnostics(uri, waitMs = 0) {
    const existing = this.diagnostics.get(uri);
    const wait = Math.max(0, Math.min(DIAGNOSTICS_WAIT_MAX_MS, Number(waitMs) || 0));
    if (existing) return Promise.resolve(existing.items);
    if (wait <= 0) return Promise.resolve([]);
    return new Promise((resolve) => {
      let done = false;
      const finish = (items) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const set = this.diagWaiters.get(uri);
        if (set) {
          set.delete(finish);
          if (!set.size) this.diagWaiters.delete(uri);
        }
        resolve(items);
      };
      const set = this.diagWaiters.get(uri) ?? new Set();
      set.add(finish);
      this.diagWaiters.set(uri, set);
      const timer = setTimeout(() => finish(this.diagnostics.get(uri)?.items ?? []), wait);
    });
  }

  requestDocumentSymbols(abs, languageId, text) {
    this.ensureDocument(abs, languageId, text);
    return this.request('textDocument/documentSymbol', {
      textDocument: { uri: pathToUri(abs) },
    });
  }

  documentText(abs) {
    return this.docs.get(pathToUri(abs))?.text ?? '';
  }

  async requestDefinition(abs, languageId, text, line, column) {
    this.ensureDocument(abs, languageId, text);
    return this.request('textDocument/definition', {
      textDocument: { uri: pathToUri(abs) },
      position: lspPosition(line, column),
    });
  }

  async requestReferences(abs, languageId, text, line, column) {
    this.ensureDocument(abs, languageId, text);
    return this.request('textDocument/references', {
      textDocument: { uri: pathToUri(abs) },
      position: lspPosition(line, column),
      context: { includeDeclaration: true },
    });
  }

  async requestHover(abs, languageId, text, line, column) {
    this.ensureDocument(abs, languageId, text);
    return this.request('textDocument/hover', {
      textDocument: { uri: pathToUri(abs) },
      position: lspPosition(line, column),
    });
  }

  allDiagnostics() {
    const out = [];
    for (const entry of this.diagnostics.values()) out.push(...entry.items);
    return out;
  }

  dispose() {
    this.closed = true;
    this._failAll(new Error('语言服务器已关闭。'));
    const proc = this.proc;
    this.proc = null;
    if (!proc || proc.exitCode != null || proc.signalCode != null) return;
    try {
      killProcessTree(proc);
    } catch {
      try { proc.kill(); } catch { /* ignore */ }
    }
  }
}

/* -------------------------------------------------------- session manager */

const sessions = new Map();
const sessionPromises = new Map();
const failureCache = new Map();

function sessionKey(key, root) {
  return `${key}|${normalizePathKey(root || '')}`;
}

function removeSession(session) {
  const foundKey = [...sessions.entries()].find(([, value]) => value === session)?.[0];
  if (foundKey) sessions.delete(foundKey);
}

/** Languages the user turned off in sidebench settings (persisted in settings.json). */
let disabledLanguages = new Set();
/** Sessions that are starting but not yet registered. */
const startingSessions = new Set();

export function setDisabledLanguageServers(keys = []) {
  disabledLanguages = new Set((keys || []).map((k) => String(k || '').trim().toLowerCase()).filter((k) => LANGUAGE_DEFS[k]));
  return [...disabledLanguages];
}

export function isLanguageServerDisabled(key) {
  return disabledLanguages.has(String(key || '').trim().toLowerCase());
}

export function languageServerKeys() {
  return Object.keys(LANGUAGE_DEFS);
}

/** Stop every running (or starting) sidebench session for one language. */
export function stopLanguageServersForLanguage(language) {
  const key = String(language || '').trim().toLowerCase();
  const stopped = [];
  for (const [skey, session] of [...sessions.entries()]) {
    if (session.key !== key) continue;
    sessions.delete(skey);
    try { session.dispose(); } catch { /* already gone */ }
    stopped.push({ key: session.key, root: session.root });
  }
  for (const session of [...startingSessions]) {
    if (session.key !== key) continue;
    try { session.dispose(); } catch { /* already gone */ }
  }
  for (const skey of [...sessionPromises.keys()]) {
    if (skey.startsWith(`${key}|`)) sessionPromises.delete(skey);
  }
  clearLspFailures(key);
  return stopped;
}

function disabledResult(key, info, roots) {
  const installed = Boolean(resolveLanguageCommand(key, roots));
  return {
    session: null,
    installHint: info.installHint,
    reason: 'disabled',
    installed,
    error: installed ? `${info.label} 语言服务器已在设置中关闭` : '',
  };
}

async function ensureSession(key, root, roots = []) {
  const info = LANGUAGE_DEFS[key];
  if (!info) return { session: null, installHint: '', reason: 'unsupported' };
  if (disabledLanguages.has(key)) {
    stopLanguageServersForLanguage(key);
    return disabledResult(key, info, roots);
  }
  const spec = resolveLanguageCommand(key, roots);
  if (!spec) {
    return { session: null, installHint: info.installHint, reason: 'missing' };
  }
  const skey = sessionKey(key, root);
  const existing = sessions.get(skey);
  if (existing && !existing.closed) {
    try {
      await existing.start();
      return { session: existing, spec, installHint: info.installHint };
    } catch {
      existing.dispose();
      sessions.delete(skey);
    }
  }
  const failKey = `${skey}|${spec.command}|${(spec.args || []).join(' ')}`;
  const cachedFailure = failureCache.get(failKey);
  if (cachedFailure && Date.now() - cachedFailure.at < FAILURE_CACHE_TTL_MS) {
    return { session: null, spec, installHint: info.installHint, error: cachedFailure.error, reason: 'failed' };
  }
  let promise = sessionPromises.get(skey);
  if (!promise) {
    const session = new LspSession({ key, root, spec });
    startingSessions.add(session);
    promise = (async () => {
      try {
        await session.start();
        if (session.closed || disabledLanguages.has(key)) {
          session.dispose();
          throw new Error('语言服务器已关闭。');
        }
        sessions.set(skey, session);
        failureCache.delete(failKey);
        return session;
      } finally {
        startingSessions.delete(session);
      }
    })();
    sessionPromises.set(skey, promise);
    promise.finally(() => {
      if (sessionPromises.get(skey) === promise) sessionPromises.delete(skey);
    }).catch(() => {});
  }
  try {
    const session = await promise;
    return { session, spec, installHint: info.installHint };
  } catch (error) {
    if (disabledLanguages.has(key)) return disabledResult(key, info, roots);
    const message = error?.message || String(error);
    failureCache.set(failKey, { at: Date.now(), error: message });
    return { session: null, spec, installHint: info.installHint, error: message, reason: 'failed' };
  }
}

export function closeAllLspSessions() {
  for (const session of sessions.values()) session.dispose();
  sessions.clear();
  sessionPromises.clear();
}

/**
 * Shut down language servers whose workspace root is no longer covered by any
 * enabled project folder, so their child processes (tsserver etc.) release memory.
 * A root stays alive while any enabled folder equals it or contains it, which
 * keeps servers for folders shared by several projects.
 */
export function pruneLanguageServers(allowedRoots = []) {
  const allowed = [...new Set((allowedRoots || []).map((root) => normalizePathKey(root)).filter(Boolean))];
  const covered = (root) => {
    const key = normalizePathKey(root || '');
    if (!key) return allowed.length > 0;
    return allowed.some((folder) => key === folder || key.startsWith(`${folder}/`));
  };
  const stopped = [];
  for (const [skey, session] of [...sessions.entries()]) {
    if (covered(session.root)) continue;
    sessions.delete(skey);
    try {
      session.dispose();
    } catch {
      /* already gone */
    }
    stopped.push({ key: session.key, root: session.root });
  }
  return stopped;
}

/** Drop cached spawn failures after a language server was installed or repaired. */
export function clearLspFailures(key = '') {
  const prefix = String(key || '').trim().toLowerCase();
  if (!prefix) {
    failureCache.clear();
    return;
  }
  for (const failKey of [...failureCache.keys()]) {
    if (failKey.startsWith(`${prefix}|`)) failureCache.delete(failKey);
  }
}

process.on('exit', () => closeAllLspSessions());
process.stdin.on('end', () => closeAllLspSessions());

/* ------------------------------------------------------ fallback outline */

function stripJsNoise(line) {
  let out = '';
  let quote = '';
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    const next = line[i + 1];
    if (quote) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '/' && next === '/') break;
    if (ch === '/' && next === '*') {
      const end = line.indexOf('*/', i + 2);
      if (end === -1) break;
      i = end + 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }
    out += ch;
  }
  return out;
}

function findBraceEndLine(lines, startIdx) {
  let depth = 0;
  let seen = false;
  for (let i = startIdx; i < lines.length; i += 1) {
    const clean = stripJsNoise(lines[i]);
    for (let j = 0; j < clean.length; j += 1) {
      const ch = clean[j];
      if (ch === '{') {
        depth += 1;
        seen = true;
      } else if (ch === '}') {
        depth -= 1;
        if (seen && depth <= 0) return i;
      }
    }
    if (!seen && i === startIdx && !/\b(?:class|interface|enum|namespace|module|function|struct|trait|impl|union|fn)\b/.test(lines[i])) {
      return startIdx;
    }
  }
  return Math.max(startIdx, lines.length - 1);
}

function findIndentEndLine(lines, startIdx, indent) {
  let last = startIdx;
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    const text = lines[i];
    if (!text.trim()) continue;
    const cur = text.replace(/\t/g, '    ').match(/^ */)[0].length;
    if (cur <= indent) break;
    last = i;
  }
  return last;
}

function parseJsLikeSymbols(content, lineOffset = 0) {
  const lines = content.split(/\r?\n/);
  const roots = [];
  const classStack = [];
  const controlWords = new Set([
    'if', 'for', 'while', 'switch', 'catch', 'with', 'function', 'return', 'else', 'try', 'do',
  ]);
  const topPatterns = [
    { re: /^\s*(?:export\s+(?:default\s+)?)?(?:declare\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/, kind: 'class' },
    { re: /^\s*(?:export\s+(?:default\s+)?)?(?:declare\s+)?interface\s+([A-Za-z_$][\w$]*)/, kind: 'interface' },
    { re: /^\s*(?:export\s+)?type\s+([A-Za-z_$][\w$]*)\s*(?:<[^=]*>)?\s*=/, kind: 'type' },
    { re: /^\s*(?:export\s+)?(?:declare\s+)?(?:const\s+)?enum\s+([A-Za-z_$][\w$]*)/, kind: 'enum' },
    { re: /^\s*(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/, kind: 'function' },
    { re: /^\s*(?:export\s+)?(?:declare\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>)/, kind: 'function' },
    { re: /^\s*(?:export\s+)?(?:declare\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)/, kind: 'variable' },
  ];
  const methodRe = /^(\s+)(?:(?:public|private|protected|static|readonly|abstract|override|async|get|set|declare)\s+)*([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\([^)]*\)\s*(?::\s*[^{;]+)?\{/;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineNo = lineOffset + i + 1;
    while (classStack.length && classStack[classStack.length - 1].endLine < lineNo) classStack.pop();
    if (!line.trim() || /^\s*(?:\/\/|\/\*|\*)/.test(line)) continue;

    if (classStack.length === 0) {
      let matched = null;
      for (const { re, kind } of topPatterns) {
        const m = re.exec(line);
        if (m) {
          matched = { m, kind };
          break;
        }
      }
      if (matched) {
        const { m, kind } = matched;
        const name = m[1];
        const nameIndex = line.indexOf(name, m.index);
        const endIdx = kind === 'variable' ? i : findBraceEndLine(lines, i);
        const sym = {
          name,
          detail: kind === 'variable' && /\bconst\b/.test(line) ? 'const' : '',
          kind,
          line: lineNo,
          column: Math.max(1, (line.match(/^\s*/)?.[0].length ?? 0) + 1),
          endLine: lineOffset + endIdx + 1,
          endColumn: (lines[endIdx]?.length ?? line.length) + 1,
          selectionLine: lineNo,
          selectionColumn: nameIndex >= 0 ? nameIndex + 1 : 1,
          children: [],
        };
        roots.push(sym);
        if (kind === 'class' || kind === 'interface' || kind === 'enum') {
          classStack.push({ sym, endLine: lineOffset + endIdx + 1 });
        }
        continue;
      }
    }

    if (classStack.length) {
      const mm = methodRe.exec(line);
      if (!mm) continue;
      const name = mm[2];
      if (controlWords.has(name)) continue;
      const indent = mm[1].length;
      if (indent <= 0) continue;
      const nameIndex = line.indexOf(name, mm.index);
      const endIdx = findBraceEndLine(lines, i);
      const parent = classStack[classStack.length - 1].sym;
      parent.children.push({
        name,
        detail: '',
        kind: name === 'constructor' ? 'constructor' : 'method',
        line: lineNo,
        column: indent + 1,
        endLine: lineOffset + endIdx + 1,
        endColumn: (lines[endIdx]?.length ?? line.length) + 1,
        selectionLine: lineNo,
        selectionColumn: nameIndex >= 0 ? nameIndex + 1 : 1,
        children: [],
      });
    }
  }
  return roots;
}

function parseVueSymbols(content, lineOffset = 0) {
  const lines = content.split(/\r?\n/);
  const roots = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const open = /^\s*<(template|script|style)\b/.exec(line);
    if (!open) continue;
    const tag = open[1];
    const closeRe = new RegExp(`</${tag}>`);
    let end = i;
    if (!closeRe.test(line)) {
      for (let j = i + 1; j < lines.length; j += 1) {
        if (closeRe.test(lines[j])) {
          end = j;
          break;
        }
      }
    }
    const tagIndex = line.indexOf(`<${tag}`);
    const sym = {
      name: `<${tag}>`,
      detail: '',
      kind: 'section',
      line: lineOffset + i + 1,
      column: 1,
      endLine: lineOffset + end + 1,
      endColumn: (lines[end]?.length ?? line.length) + 1,
      selectionLine: lineOffset + i + 1,
      selectionColumn: tagIndex >= 0 ? tagIndex + 1 : 1,
      children: [],
    };
    roots.push(sym);
    if (tag === 'script') {
      const inner = lines.slice(i + 1, end).join('\n');
      sym.children.push(...parseJsLikeSymbols(inner, lineOffset + i + 1));
    }
    i = end;
  }
  return roots;
}

function parsePythonSymbols(content, lineOffset = 0) {
  const lines = content.split(/\r?\n/);
  const roots = [];
  const stack = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const indentRaw = line.match(/^[ \t]*/)?.[0] ?? '';
    const indent = indentRaw.replace(/\t/g, '    ').length;
    const cls = /^\s*class\s+([A-Za-z_]\w*)/.exec(line);
    const def = /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/.exec(line);
    const m = cls || def;
    if (!m) continue;
    const name = m[1];
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const parent = stack[stack.length - 1];
    const kind = cls ? 'class' : (parent?.sym.kind === 'class' ? 'method' : 'function');
    const lineNo = lineOffset + i + 1;
    const nameIndex = line.indexOf(name, m.index);
    const endIdx = findIndentEndLine(lines, i, indent);
    const sym = {
      name,
      detail: cls ? '' : (kind === 'method' ? 'method' : 'def'),
      kind,
      line: lineNo,
      column: indentRaw.length + 1,
      endLine: lineOffset + endIdx + 1,
      endColumn: (lines[endIdx]?.length ?? line.length) + 1,
      selectionLine: lineNo,
      selectionColumn: nameIndex >= 0 ? nameIndex + 1 : 1,
      children: [],
    };
    if (parent) parent.sym.children.push(sym);
    else roots.push(sym);
    stack.push({ sym, indent });
  }
  return roots;
}

function parseGoSymbols(content, lineOffset = 0) {
  const lines = content.split(/\r?\n/);
  const roots = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    let m;
    if ((m = /^\s*func\s+(\([^)]*\)\s*)?([A-Za-z_]\w*)\s*\(/.exec(line))) {
      const name = m[2];
      const lineNo = lineOffset + i + 1;
      const nameIndex = line.indexOf(name, m.index);
      const endIdx = findBraceEndLine(lines, i);
      roots.push({
        name,
        detail: m[1]?.trim() || '',
        kind: m[1] ? 'method' : 'function',
        line: lineNo,
        column: 1,
        endLine: lineOffset + endIdx + 1,
        endColumn: (lines[endIdx]?.length ?? line.length) + 1,
        selectionLine: lineNo,
        selectionColumn: nameIndex >= 0 ? nameIndex + 1 : 1,
        children: [],
      });
    } else if ((m = /^\s*type\s+([A-Za-z_]\w*)\s+(struct|interface)\b/.exec(line))) {
      const name = m[1];
      const lineNo = lineOffset + i + 1;
      const nameIndex = line.indexOf(name, m.index);
      const endIdx = findBraceEndLine(lines, i);
      roots.push({
        name,
        detail: m[2],
        kind: m[2] === 'interface' ? 'interface' : 'struct',
        line: lineNo,
        column: 1,
        endLine: lineOffset + endIdx + 1,
        endColumn: (lines[endIdx]?.length ?? line.length) + 1,
        selectionLine: lineNo,
        selectionColumn: nameIndex >= 0 ? nameIndex + 1 : 1,
        children: [],
      });
    }
  }
  return roots;
}

function parseRustSymbols(content, lineOffset = 0) {
  const lines = content.split(/\r?\n/);
  const roots = [];
  const implStack = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineNo = lineOffset + i + 1;
    while (implStack.length && implStack[implStack.length - 1].endLine < lineNo) implStack.pop();
    let m;
    if ((m = /^\s*(?:unsafe\s+)?impl(?:<[^>]*>)?\s+(.+?)\s*(?:for\s+(.+?))?\s*\{/.exec(line))) {
      const name = `impl ${m[2] || m[1]}`;
      const endIdx = findBraceEndLine(lines, i);
      const sym = {
        name,
        detail: 'impl',
        kind: 'impl',
        line: lineNo,
        column: 1,
        endLine: lineOffset + endIdx + 1,
        endColumn: (lines[endIdx]?.length ?? line.length) + 1,
        selectionLine: lineNo,
        selectionColumn: line.indexOf('impl') + 1,
        children: [],
      };
      roots.push(sym);
      implStack.push({ sym, endLine: lineOffset + endIdx + 1 });
      continue;
    }
    if ((m = /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait|union|mod)\s+([A-Za-z_]\w*)/.exec(line))) {
      const rawKind = /\b(struct|enum|trait|union|mod)\b/.exec(m[0])?.[1] || 'struct';
      const kind = rawKind === 'union' ? 'struct' : rawKind;
      const name = m[1];
      const endIdx = findBraceEndLine(lines, i);
      roots.push({
        name,
        detail: rawKind,
        kind,
        line: lineNo,
        column: 1,
        endLine: lineOffset + endIdx + 1,
        endColumn: (lines[endIdx]?.length ?? line.length) + 1,
        selectionLine: lineNo,
        selectionColumn: line.indexOf(name, m.index) + 1,
        children: [],
      });
      continue;
    }
    if ((m = /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:default\s+)?(?:const\s+)?(?:async\s+)?(?:unsafe\s+)?(?:extern\s+"[^"]*"\s+)?fn\s+([A-Za-z_]\w*)/.exec(line))) {
      const name = m[1];
      const endIdx = findBraceEndLine(lines, i);
      const sym = {
        name,
        detail: implStack.length ? 'method' : 'fn',
        kind: implStack.length ? 'method' : 'function',
        line: lineNo,
        column: 1,
        endLine: lineOffset + endIdx + 1,
        endColumn: (lines[endIdx]?.length ?? line.length) + 1,
        selectionLine: lineNo,
        selectionColumn: line.indexOf(name, m.index) + 1,
        children: [],
      };
      if (implStack.length) implStack[implStack.length - 1].sym.children.push(sym);
      else roots.push(sym);
    }
  }
  return roots;
}

function parseMarkdownSymbols(content, lineOffset = 0) {
  const lines = content.split(/\r?\n/);
  const roots = [];
  const stack = [];
  for (let i = 0; i < lines.length; i += 1) {
    const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(lines[i]);
    if (!m) continue;
    const level = m[1].length;
    const name = m[2].trim();
    const lineNo = lineOffset + i + 1;
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    const sym = {
      name,
      detail: `H${level}`,
      kind: 'heading',
      line: lineNo,
      column: 1,
      endLine: lineNo,
      endColumn: lines[i].length + 1,
      selectionLine: lineNo,
      selectionColumn: lines[i].indexOf(name) + 1,
      children: [],
    };
    if (stack.length) stack[stack.length - 1].sym.children.push(sym);
    else roots.push(sym);
    stack.push({ sym, level });
  }
  return roots;
}

function parseCssSymbols(content, lineOffset = 0) {
  const lines = content.split(/\r?\n/);
  const roots = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*(?:\/\/|\/\*|\*)/.test(line)) continue;
    const m = /^\s*([^{}@][^{}]*?)\s*\{/.exec(line);
    if (!m) continue;
    const name = m[1].trim().replace(/\s+/g, ' ').slice(0, 120);
    if (!name || name.includes(';')) continue;
    const endIdx = findBraceEndLine(lines, i);
    const lineNo = lineOffset + i + 1;
    roots.push({
      name,
      detail: 'selector',
      kind: 'selector',
      line: lineNo,
      column: line.indexOf(m[1]) + 1,
      endLine: lineOffset + endIdx + 1,
      endColumn: (lines[endIdx]?.length ?? line.length) + 1,
      selectionLine: lineNo,
      selectionColumn: line.indexOf(m[1]) + 1,
      children: [],
    });
  }
  return roots;
}

function parseJsonSymbols(content, lineOffset = 0) {
  const lines = content.split(/\r?\n/);
  const roots = [];
  const stack = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const m = /^(\s*)"([^"\n]+)"\s*:/.exec(line);
    if (!m) continue;
    const indent = m[1].length;
    const name = m[2];
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const lineNo = lineOffset + i + 1;
    const sym = {
      name,
      detail: 'key',
      kind: 'key',
      line: lineNo,
      column: indent + 1,
      endLine: lineNo,
      endColumn: line.length + 1,
      selectionLine: lineNo,
      selectionColumn: line.indexOf('"', indent) + 2,
      children: [],
    };
    if (stack.length) stack[stack.length - 1].sym.children.push(sym);
    else roots.push(sym);
    stack.push({ sym, indent });
  }
  return roots;
}

function parseHtmlSymbols(content, lineOffset = 0) {
  const lines = content.split(/\r?\n/);
  const roots = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const id = /<([a-zA-Z][\w-]*)\b[^>]*\bid=["']([^"']+)["']/.exec(line);
    const heading = /<h([1-6])\b[^>]*>(.*?)<\/h\1>/.exec(line);
    const lineNo = lineOffset + i + 1;
    if (heading) {
      const name = heading[2].replace(/<[^>]+>/g, '').trim() || `h${heading[1]}`;
      roots.push({
        name,
        detail: `H${heading[1]}`,
        kind: 'heading',
        line: lineNo,
        column: heading.index + 1,
        endLine: lineNo,
        endColumn: line.length + 1,
        selectionLine: lineNo,
        selectionColumn: line.indexOf(name, heading.index) + 1,
        children: [],
      });
      continue;
    }
    if (id) {
      const name = `${id[1]}#${id[2]}`;
      roots.push({
        name,
        detail: id[1],
        kind: 'property',
        line: lineNo,
        column: id.index + 1,
        endLine: lineNo,
        endColumn: line.length + 1,
        selectionLine: lineNo,
        selectionColumn: line.indexOf(id[2], id.index) + 1,
        children: [],
      });
    }
  }
  return roots;
}

export function fallbackDocumentSymbols(abs, content) {
  const ext = path.extname(String(abs || '')).toLowerCase();
  const text = stripBom(String(content ?? ''));
  if (['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx'].includes(ext)) return parseJsLikeSymbols(text);
  if (ext === '.vue') return parseVueSymbols(text);
  if (['.py', '.pyi'].includes(ext)) return parsePythonSymbols(text);
  if (ext === '.go') return parseGoSymbols(text);
  if (ext === '.rs') return parseRustSymbols(text);
  if (['.md', '.mdx', '.markdown'].includes(ext)) return parseMarkdownSymbols(text);
  if (['.css', '.scss', '.less'].includes(ext)) return parseCssSymbols(text);
  if (['.json', '.jsonc'].includes(ext)) return parseJsonSymbols(text);
  if (['.html', '.htm'].includes(ext)) return parseHtmlSymbols(text);
  return [];
}

/* ----------------------------------------------------------- public API */

/** Detect tsserver from the opened project or the on-demand installed TypeScript. */
function probeTsserver(roots = []) {
  return findTsserverPath(roots, 'typescript');
}

export function lspStatus({ roots = [], abs = '' } = {}) {
  const languages = {};
  for (const key of Object.keys(LANGUAGE_DEFS)) {
    const def = LANGUAGE_DEFS[key];
    const spec = resolveLanguageCommand(key, roots);
    languages[key] = {
      key,
      label: def.label,
      available: Boolean(spec),
      command: spec?.display || '',
      source: spec?.source || '',
      installable: isInstallableLanguage(key),
      installHint: def.installHint,
      enabled: !disabledLanguages.has(key),
    };
  }
  const tsserver = probeTsserver(roots);
  const active = [...sessions.values()].map((session) => ({
    key: session.key,
    root: session.root,
    command: session.spec?.display || '',
    documents: session.docs.size,
    pid: session.proc?.pid || null,
  }));
  const file = abs ? languageInfo(abs) : null;
  return { languages, tsserverDetected: Boolean(tsserver), tsserver: tsserver || null, sessions: active, file, lspHome: LSP_HOME };
}

export async function lspSync({
  abs,
  action,
  text,
  roots = [],
  root = '',
}) {
  const info = languageInfo(abs);
  if (!info.supportedLsp) {
    return { ok: true, lsp: false, language: '', installHint: '' };
  }
  const res = await ensureSession(info.key, root, roots);
  if (!res.session) {
    return {
      ok: true,
      lsp: false,
      language: info.key,
      installHint: info.installHint,
      missing: res.reason === 'missing' || (res.reason === 'disabled' && !res.installed),
      disabled: res.reason === 'disabled',
      error: res.error || '',
    };
  }
  const session = res.session;
  if (action === 'close') {
    session.closeDocument(abs);
  } else if (action === 'save') {
    if (typeof text === 'string') session.ensureDocument(abs, info.languageId, text);
    session.sendDidSave(abs, text);
  } else {
    session.ensureDocument(abs, info.languageId, text);
  }
  return {
    ok: true,
    lsp: true,
    language: info.key,
    server: session.spec?.display || '',
    installHint: info.installHint,
  };
}

export async function lspDocumentSymbols({
  abs,
  text,
  roots = [],
  root = '',
}) {
  const info = languageInfo(abs);
  const content = typeof text === 'string'
    ? text
    : (() => {
      try {
        return stripBom(readFileSync(abs, 'utf8'));
      } catch {
        return '';
      }
    })();
  if (info.supportedLsp) {
    const res = await ensureSession(info.key, root, roots);
    if (res.session) {
      try {
        const raw = await res.session.requestDocumentSymbols(abs, info.languageId, text);
        return {
          language: info.key,
          languageLabel: info.label,
          installable: info.installable,
          lsp: true,
          source: 'lsp',
          server: res.session.spec?.display || '',
          installHint: info.installHint,
          symbols: normalizeDocumentSymbols(raw),
        };
      } catch (error) {
        return {
          language: info.key,
          languageLabel: info.label,
          installable: info.installable,
          lsp: false,
          source: 'fallback',
          server: res.session.spec?.display || '',
          installHint: info.installHint,
          missing: false,
          error: error?.message || String(error),
          symbols: fallbackDocumentSymbols(abs, content),
        };
      }
    }
    return {
      language: info.key,
      languageLabel: info.label,
      installable: info.installable && !(res.reason === 'disabled' && res.installed),
      lsp: false,
      source: 'fallback',
      installHint: info.installHint,
      missing: res.reason === 'missing' || (res.reason === 'disabled' && !res.installed),
      disabled: res.reason === 'disabled',
      error: res.error || '',
      symbols: fallbackDocumentSymbols(abs, content),
    };
  }
  return {
    language: '',
    languageLabel: '',
    installable: false,
    lsp: false,
    source: 'fallback',
    installHint: '',
    symbols: fallbackDocumentSymbols(abs, content),
  };
}

function extractModuleSpecifierFromLine(line) {
  const src = String(line || '').trim();
  if (!src) return '';
  const fromMatch = /\bfrom\s+['"]([^'"]+)['"]/.exec(src);
  if (fromMatch && /^(?:import|export)\b/.test(src)) return fromMatch[1];
  const sideEffect = /^import\s+['"]([^'"]+)['"]/.exec(src);
  if (sideEffect) return sideEffect[1];
  const requireMatch = /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/.exec(src);
  if (requireMatch) return requireMatch[1];
  const dynamicMatch = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/.exec(src);
  if (dynamicMatch) return dynamicMatch[1];
  return '';
}

function findModuleSpecifierNearLine(text, lineNo) {
  const lines = String(text ?? '').split(/\r?\n/);
  const index = Math.max(0, Math.min(lines.length - 1, (Number(lineNo) || 1) - 1));
  const direct = extractModuleSpecifierFromLine(lines[index]);
  if (direct) return direct;
  // A multi-line import can put the definition cursor on a specifier line while
  // `from '...'` lives a few lines below it.
  const limit = Math.min(lines.length - 1, index + 16);
  for (let i = index + 1; i <= limit; i += 1) {
    const line = lines[i];
    const fromMatch = /\bfrom\s+['"]([^'"]+)['"]/.exec(line);
    if (fromMatch) return fromMatch[1];
    if (/;\s*$/.test(line) || /^\s*(?:import|export)\b/.test(line)) break;
  }
  return '';
}

function isImportAliasLocation(loc, sourceAbs, sourceText) {
  if (!loc || normalizePathKey(loc.abs) !== normalizePathKey(sourceAbs)) return false;
  return Boolean(findModuleSpecifierNearLine(sourceText, loc.line));
}

function safeReadText(abs) {
  try {
    return stripBom(readFileSync(abs, 'utf8'));
  } catch {
    return '';
  }
}

function resolveModuleFile(fromAbs, specifier, roots = []) {
  return resolveImportPath(fromAbs, specifier, roots);
}

/** Resolve target position inside a module file (respecting imported symbol name). */
function locationInResolvedFile(targetFile, symbol) {
  let pos = { line: 1, column: 1 };
  if (targetFile.endsWith('.vue')) {
    if (symbol) {
      const named = findExportedSymbolLine(targetFile, symbol);
      if (named.line > 1) pos = named;
    }
    if (pos.line === 1) {
      const content = safeReadText(targetFile);
      const scriptMatch = /<script[^>]*>/.exec(content);
      if (scriptMatch) pos = { line: content.slice(0, scriptMatch.index).split('\n').length, column: 1 };
    }
  } else if (symbol) {
    pos = findExportedSymbolLine(targetFile, symbol);
  }
  return {
    abs: targetFile,
    line: pos.line,
    column: pos.column,
    endLine: pos.line,
    endColumn: pos.column + 1,
    text: lineSnippet(targetFile, pos.line),
  };
}

/** Fallback/direct resolver for import specifiers using built-in alias rules. */
function resolveImportDefinitionDirect(abs, sourceText, line, column, roots = []) {
  const imp = extractImportAtCursor(sourceText, line, column);
  if (!imp?.specifier) return null;
  const targetFile = resolveModuleFile(abs, imp.specifier, roots);
  if (!targetFile) return null;
  return locationInResolvedFile(targetFile, imp.symbol);
}

function openImportedTargets(session, locations, sourceAbs, sourceText, roots = []) {
  let opened = false;
  const seen = new Set();
  for (const loc of locations) {
    if (!isImportAliasLocation(loc, sourceAbs, sourceText)) continue;
    const spec = findModuleSpecifierNearLine(sourceText, loc.line);
    const target = resolveModuleFile(sourceAbs, spec, roots);
    if (!target) continue;
    const targetKey = normalizePathKey(target);
    if (seen.has(targetKey)) continue;
    seen.add(targetKey);
    const targetInfo = languageInfo(target);
    if (!targetInfo.supportedLsp) continue;
    const content = safeReadText(target);
    if (!content) continue;
    session.ensureDocument(target, targetInfo.languageId || 'plaintext', content);
    opened = true;
  }
  return opened;
}

export async function lspDefinition({
  abs,
  line,
  column,
  text,
  roots = [],
  root = '',
}) {
  const info = languageInfo(abs);
  if (!info.supportedLsp) {
    return { ok: true, lsp: false, language: '', locations: [], installHint: '' };
  }
  const content = typeof text === 'string' ? text : safeReadText(abs);
  const impInfo = extractImportAtCursor(content, line, column);
  const directTarget = resolveImportDefinitionDirect(abs, content, line, column, roots);

  // Clicking directly on the module path string ('@/...') is an explicit file jump:
  // go straight to the resolved file without relying on LSP project config.
  if (directTarget && impInfo && !impInfo.symbol) {
    return {
      ok: true,
      lsp: true,
      language: info.key,
      server: '',
      locations: [directTarget],
    };
  }

  const res = await ensureSession(info.key, root, roots);
  if (res.session) {
    try {
      const raw = await res.session.requestDefinition(abs, info.languageId, text, line, column);
      let locations = normalizeLocations(raw, { withSnippet: true });
      const docText = typeof res.session.documentText === 'function'
        ? res.session.documentText(abs)
        : '';
      const sourceText = typeof text === 'string' ? text : (docText || content);
      if (locations.some((loc) => isImportAliasLocation(loc, abs, sourceText))) {
        if (openImportedTargets(res.session, locations, abs, sourceText, roots)) {
          const retryLocations = normalizeLocations(
            await res.session.requestDefinition(abs, info.languageId, text, line, column),
            { withSnippet: true },
          );
          if (retryLocations.length && !retryLocations.every((loc) => isImportAliasLocation(loc, abs, sourceText))) {
            locations = retryLocations;
          }
        }
      }
      // Keep real LSP results unless LSP only bounced back to the same import line.
      const onlySelfImport = locations.length > 0
        && locations.every((loc) => normalizePathKey(loc.abs) === normalizePathKey(abs) && loc.line === line);
      if (locations.length && !onlySelfImport) {
        return {
          ok: true,
          lsp: true,
          language: info.key,
          server: res.session.spec?.display || '',
          locations,
        };
      }
    } catch {
      /* fall through to built-in import resolver */
    }
  }
  if (directTarget) {
    return {
      ok: true,
      lsp: true,
      language: info.key,
      server: res.session?.spec?.display || '',
      locations: [directTarget],
    };
  }
  if (!res.session) {
    return {
      ok: true,
      lsp: false,
      language: info.key,
      locations: [],
      installHint: info.installHint,
      error: res.error || '',
    };
  }
  return {
    ok: true,
    lsp: true,
    language: info.key,
    server: res.session.spec?.display || '',
    locations: [],
  };
}

export async function lspReferences({
  abs,
  line,
  column,
  text,
  roots = [],
  root = '',
}) {
  const info = languageInfo(abs);
  if (!info.supportedLsp) {
    return { ok: true, lsp: false, language: '', references: [], installHint: '' };
  }
  const res = await ensureSession(info.key, root, roots);
  if (!res.session) {
    return {
      ok: true,
      lsp: false,
      language: info.key,
      references: [],
      installHint: info.installHint,
      error: res.error || '',
    };
  }
  try {
    const raw = await res.session.requestReferences(abs, info.languageId, text, line, column);
    return {
      ok: true,
      lsp: true,
      language: info.key,
      server: res.session.spec?.display || '',
      references: normalizeLocations(raw, { withSnippet: true }),
    };
  } catch (error) {
    return {
      ok: true,
      lsp: false,
      language: info.key,
      references: [],
      installHint: info.installHint,
      error: error?.message || String(error),
    };
  }
}

export async function lspHover({
  abs,
  line,
  column,
  text,
  roots = [],
  root = '',
}) {
  const info = languageInfo(abs);
  if (!info.supportedLsp) {
    return { ok: true, lsp: false, language: '', hover: null, installHint: '' };
  }
  const res = await ensureSession(info.key, root, roots);
  if (!res.session) {
    return {
      ok: true,
      lsp: false,
      language: info.key,
      hover: null,
      installHint: info.installHint,
      error: res.error || '',
    };
  }
  try {
    const raw = await res.session.requestHover(abs, info.languageId, text, line, column);
    return {
      ok: true,
      lsp: true,
      language: info.key,
      server: res.session.spec?.display || '',
      hover: normalizeHover(raw),
    };
  } catch (error) {
    return {
      ok: true,
      lsp: false,
      language: info.key,
      hover: null,
      installHint: info.installHint,
      error: error?.message || String(error),
    };
  }
}

export async function lspDiagnostics({
  abs,
  all = false,
  text,
  waitMs = 0,
  roots = [],
  root = '',
}) {
  if (all) {
    const allowedKeys = new Set(roots.map((item) => normalizePathKey(item)));
    const out = [];
    let anyLsp = false;
    for (const session of sessions.values()) {
      if (session.closed) continue;
      anyLsp = true;
      for (const item of session.allDiagnostics()) {
        const key = normalizePathKey(item.abs);
        if (!allowedKeys.size || [...allowedKeys].some((rootKey) => key === rootKey || key.startsWith(`${rootKey}/`))) {
          out.push(item);
        }
      }
    }
    out.sort((a, b) => a.abs.localeCompare(b.abs) || a.line - b.line || a.column - b.column);
    return { lsp: anyLsp, language: '', languageLabel: '', installable: false, diagnostics: out, installHint: '' };
  }
  const info = languageInfo(abs);
  if (!info.supportedLsp) {
    return { lsp: false, language: '', languageLabel: '', installable: false, diagnostics: [], installHint: '' };
  }
  const res = await ensureSession(info.key, root, roots);
  if (!res.session) {
    return {
      lsp: false,
      language: info.key,
      languageLabel: info.label,
      installable: info.installable && !(res.reason === 'disabled' && res.installed),
      diagnostics: [],
      installHint: info.installHint,
      missing: res.reason === 'missing' || (res.reason === 'disabled' && !res.installed),
      disabled: res.reason === 'disabled',
      error: res.error || '',
    };
  }
  const session = res.session;
  if (typeof text === 'string') session.ensureDocument(abs, info.languageId, text);
  const items = await session.waitForDiagnostics(pathToUri(abs), waitMs);
  const diagnostics = items.map((item) => ({ ...item, abs: item.abs || abs }));
  return {
    lsp: true,
    language: info.key,
    languageLabel: info.label,
    installable: info.installable,
    server: session.spec?.display || '',
    diagnostics,
    installHint: info.installHint,
  };
}
