/**
 * One-click installers for optional language servers.
 *
 * Servers are installed into a persistent per-user data directory (outside the
 * plugin folder) so plugin upgrades, reinstalls and `npm install` inside the
 * plugin never wipe them. Each npm-backed language gets its own isolated
 * directory with its own `package.json` so installing Python can never prune
 * TypeScript or Vue and vice versa. Go and Rust binaries are copied into the
 * same persistent data directory's `bin/` folder.
 */
import { spawn } from 'node:child_process';
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const INSTALL_TIMEOUT_MS = 5 * 60 * 1000;
const LOCK_STALE_MS = 10 * 60 * 1000;
const LOCK_POLL_MS = 400;

const INSTALLERS = {
  typescript: {
    label: 'TypeScript / JavaScript',
    kind: 'npm',
    args: [
      'install',
      '--omit=dev',
      '--no-audit',
      '--no-fund',
      '--save',
      '--package-lock=false',
      'typescript-language-server@5.3.0',
      'typescript@5.9.3',
    ],
    verify: [
      'node_modules/typescript-language-server/lib/cli.mjs',
      'node_modules/typescript/lib/tsserver.js',
    ],
    successMessage: '已安装 TypeScript / JavaScript 语言服务器',
  },
  python: {
    label: 'Python',
    kind: 'npm',
    args: [
      'install',
      '--omit=dev',
      '--no-audit',
      '--no-fund',
      '--save',
      '--package-lock=false',
      'pyright@1.1.414',
    ],
    verify: ['node_modules/pyright/langserver.index.js'],
    successMessage: '已安装 Python 语言服务器',
  },
  vue: {
    label: 'Vue',
    kind: 'npm',
    args: [
      'install',
      '--omit=dev',
      '--no-audit',
      '--no-fund',
      '--save',
      '--package-lock=false',
      '@vue/language-server@2.2.12',
      'typescript@5.9.3',
    ],
    verify: [
      'node_modules/@vue/language-server/bin/vue-language-server.js',
      'node_modules/typescript/lib/tsserver.js',
    ],
    successMessage: '已安装 Vue 语言服务器',
  },
  go: {
    label: 'Go',
    kind: 'go',
    binary: 'gopls',
    packageArgs: ['install', 'golang.org/x/tools/gopls@latest'],
    missingMessage: '未检测到 Go 工具链，请先安装 Go 后再试。',
    successMessage: '已安装 gopls',
  },
  rust: {
    label: 'Rust',
    kind: 'rust',
    binary: 'rust-analyzer',
    missingMessage: '未检测到 Rust 工具链，请先安装 Rust 后再试。',
    successMessage: '已安装 rust-analyzer',
  },
};

/**
 * Persistent directory for on-demand language servers, shared across plugin
 * versions and reinstalls. Honors SIDEBENCH_LSP_HOME for tests / overrides.
 */
export function defaultLspHome(env = process.env) {
  const override = String(env?.SIDEBENCH_LSP_HOME || '').trim();
  if (override) return path.resolve(override);
  const home = env?.USERPROFILE || env?.HOME || os.homedir();
  if (process.platform === 'win32') {
    const base = env?.APPDATA || (home ? path.join(home, 'AppData', 'Roaming') : '');
    return path.join(base || path.join(os.tmpdir()), 'antigravity-sidebench', 'lsp');
  }
  if (process.platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'antigravity-sidebench', 'lsp');
  }
  const base = env?.XDG_DATA_HOME || path.join(home, '.local', 'share');
  return path.join(base, 'antigravity-sidebench', 'lsp');
}

export function isInstallableLanguage(language) {
  return Boolean(INSTALLERS[String(language || '').trim().toLowerCase()]);
}

export function installableLanguages() {
  return Object.keys(INSTALLERS);
}

function isFile(file) {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

function tail(text, max = 300) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const joined = lines.slice(-3).join(' ');
  return joined.length > max ? `${joined.slice(0, max - 1)}…` : joined;
}

function defaultNpmCli() {
  const nodeDir = path.dirname(process.execPath);
  const candidates = [
    path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(nodeDir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ];
  for (const candidate of candidates) {
    if (isFile(candidate)) return candidate;
  }
  return '';
}

function isScriptCommand(command) {
  return /\.(?:mjs|cjs|js)$/i.test(String(command || ''));
}

function runProcess(command, args, { cwd, env, timeoutMs = INSTALL_TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    let file = command;
    let argv = args;
    let shell = false;
    if (isScriptCommand(command)) {
      file = process.execPath;
      argv = [command, ...args];
    } else if (process.platform === 'win32' && /\.(?:cmd|bat)$/i.test(String(command || ''))) {
      shell = true;
    }
    let stdout = '';
    let stderr = '';
    let settled = false;
    let child = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      try {
        child?.kill();
      } catch {
        /* ignore */
      }
      finish({ ok: false, code: null, stdout, stderr, timedOut: true });
    }, timeoutMs);
    try {
      child = spawn(file, argv, {
        cwd,
        env: { ...process.env, ...(env || {}) },
        shell,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      finish({ ok: false, code: null, stdout, stderr, error: error?.message || String(error) });
      return;
    }
    child.stdout?.on('data', (chunk) => {
      stdout = `${stdout}${chunk}`.slice(-8000);
    });
    child.stderr?.on('data', (chunk) => {
      stderr = `${stderr}${chunk}`.slice(-8000);
    });
    child.on('error', (error) => {
      finish({
        ok: false,
        code: null,
        stdout,
        stderr,
        error: error?.message || String(error),
        missing: error?.code === 'ENOENT',
      });
    });
    child.on('close', (code) => {
      finish({ ok: code === 0, code, stdout, stderr });
    });
  });
}

function fail(language, label, message) {
  return { ok: false, language, label, message };
}

function summarizeError(result, prefix) {
  if (result.timedOut) return '安装超时，请检查网络连接后重试。';
  const detail = tail(result.stderr || result.stdout || result.error || '');
  if (detail) return `${prefix}：${detail}`;
  return `${prefix}（退出码 ${result.code ?? '未知'}）。`;
}

function binaryName(name) {
  return process.platform === 'win32' ? `${name}.exe` : name;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

/**
 * Cross-process file lock so concurrent MCP server instances cannot run
 * `npm install` against the same directory at the same time.
 */
async function withFileLock(lockDir, fn, timeoutMs = INSTALL_TIMEOUT_MS) {
  mkdirSync(path.dirname(lockDir), { recursive: true });
  const startedAt = Date.now();
  let fd = null;
  while (fd === null) {
    try {
      fd = openSync(lockDir, 'wx');
      writeFileSync(fd, JSON.stringify({ pid: process.pid, at: Date.now() }), 'utf8');
      closeSync(fd);
      fd = null;
      break;
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      let stale = false;
      try {
        const age = Date.now() - statSync(lockDir).mtimeMs;
        let pid = 0;
        try {
          pid = Number(JSON.parse(readFileSync(lockDir, 'utf8'))?.pid) || 0;
        } catch {
          /* partial write */
        }
        stale = age > LOCK_STALE_MS || (pid > 0 && !isProcessAlive(pid) && age > 5_000);
      } catch {
        /* lock disappeared */
      }
      if (stale) {
        try { unlinkSync(lockDir); } catch { /* ignore */ }
        continue;
      }
      if (Date.now() - startedAt > timeoutMs) {
        throw new Error('等待其他安装任务超时，请稍后重试。');
      }
      await sleep(LOCK_POLL_MS);
    }
  }
  try {
    return await fn();
  } finally {
    try { unlinkSync(lockDir); } catch { /* ignore */ }
  }
}

function ensurePackageJson(dir) {
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'package.json');
  if (!existsSync(file)) {
    writeFileSync(file, `${JSON.stringify({
      name: `sidebench-lsp-${path.basename(dir).toLowerCase()}`,
      private: true,
      version: '1.0.0',
    }, null, 2)}\n`, 'utf8');
  }
}

async function installNpm(language, def, lspHome, ctx) {
  const targetDir = path.join(lspHome, language);
  ensurePackageJson(targetDir);
  const npmCli = ctx.npmCli || defaultNpmCli();
  const command = npmCli || (process.platform === 'win32' ? 'npm.cmd' : 'npm');
  return withFileLock(
    path.join(lspHome, '.locks', `${language}.lock`),
    async () => {
      const result = await runProcess(command, def.args, {
        cwd: targetDir,
        env: ctx.env,
        timeoutMs: ctx.timeoutMs,
      });
      if (!result.ok) {
        if (result.missing) return fail(language, def.label, '未找到 npm，请确认已安装 Node.js 后再试。');
        return fail(language, def.label, summarizeError(result, '安装失败'));
      }
      const missing = (def.verify || []).filter(
        (rel) => !isFile(path.join(targetDir, ...rel.split('/'))),
      );
      if (missing.length) {
        return fail(language, def.label, '安装命令已完成，但未找到可用的语言服务器。');
      }
      return { ok: true, language, label: def.label, message: def.successMessage, path: targetDir };
    },
    ctx.timeoutMs,
  );
}

async function installGo(language, def, lspHome, ctx) {
  const go = ctx.goBin || 'go';
  const gobinRes = await runProcess(go, ['env', 'GOBIN'], {
    cwd: lspHome,
    env: ctx.env,
    timeoutMs: Math.min(ctx.timeoutMs || 30_000, 30_000),
  });
  if (!gobinRes.ok) {
    if (gobinRes.missing) return fail(language, def.label, def.missingMessage);
    return fail(language, def.label, summarizeError(gobinRes, '读取 Go 环境失败'));
  }
  const gopathRes = await runProcess(go, ['env', 'GOPATH'], {
    cwd: lspHome,
    env: ctx.env,
    timeoutMs: Math.min(ctx.timeoutMs || 30_000, 30_000),
  });
  const gobin = String(gobinRes.stdout || '').trim();
  const gopath = String(gopathRes.stdout || '').trim().split(path.delimiter).filter(Boolean)[0] || '';
  const installRes = await runProcess(go, def.packageArgs, {
    cwd: lspHome,
    env: ctx.env,
    timeoutMs: ctx.timeoutMs,
  });
  if (!installRes.ok) {
    if (installRes.missing) return fail(language, def.label, def.missingMessage);
    return fail(language, def.label, summarizeError(installRes, '安装 gopls 失败'));
  }
  const exe = binaryName(def.binary);
  const candidates = [];
  if (gobin && gobin !== 'off') candidates.push(path.join(gobin, exe));
  if (gopath) candidates.push(path.join(gopath, 'bin', exe));
  candidates.push(path.join(os.homedir(), 'go', 'bin', exe));
  const source = candidates.find(isFile);
  if (!source) return fail(language, def.label, '安装命令已完成，但未找到 gopls 可执行文件。');
  const targetDir = path.join(lspHome, 'bin');
  mkdirSync(targetDir, { recursive: true });
  const target = path.join(targetDir, exe);
  try {
    copyFileSync(source, target);
  } catch (error) {
    return fail(language, def.label, `写入 gopls 失败：${error?.message || error}`);
  }
  return { ok: true, language, label: def.label, message: def.successMessage, path: target };
}

async function installRust(language, def, lspHome, ctx) {
  const rustup = ctx.rustupBin || 'rustup';
  const addRes = await runProcess(rustup, ['component', 'add', 'rust-analyzer'], {
    cwd: lspHome,
    env: ctx.env,
    timeoutMs: ctx.timeoutMs,
  });
  if (!addRes.ok) {
    if (addRes.missing) return fail(language, def.label, def.missingMessage);
    return fail(language, def.label, summarizeError(addRes, '安装 rust-analyzer 失败'));
  }
  const whichRes = await runProcess(rustup, ['which', 'rust-analyzer'], {
    cwd: lspHome,
    env: ctx.env,
    timeoutMs: Math.min(ctx.timeoutMs || 30_000, 30_000),
  });
  if (!whichRes.ok) {
    return fail(language, def.label, summarizeError(whichRes, '定位 rust-analyzer 失败'));
  }
  const source = String(whichRes.stdout || '').trim().split(/\r?\n/)[0]?.trim() || '';
  if (!source || !isFile(source)) {
    return fail(language, def.label, '安装命令已完成，但未找到 rust-analyzer 可执行文件。');
  }
  const exe = binaryName(def.binary);
  const targetDir = path.join(lspHome, 'bin');
  mkdirSync(targetDir, { recursive: true });
  const target = path.join(targetDir, exe);
  try {
    copyFileSync(source, target);
  } catch (error) {
    return fail(language, def.label, `写入 rust-analyzer 失败：${error?.message || error}`);
  }
  return { ok: true, language, label: def.label, message: def.successMessage, path: target };
}

/** Serialize same-language installs in this process as well. */
const inflight = new Map();

export async function installLanguageServer({
  language,
  lspHome = '',
  npmCli = '',
  goBin = '',
  rustupBin = '',
  env = null,
  timeoutMs = INSTALL_TIMEOUT_MS,
} = {}) {
  const key = String(language || '').trim().toLowerCase();
  const def = INSTALLERS[key];
  if (!def) return fail(key, '', '该语言暂不支持一键安装语言服务器。');
  const root = path.resolve(lspHome || defaultLspHome(env || process.env));
  const lockKey = `${key}|${root.toLowerCase()}`;
  if (inflight.has(lockKey)) {
    return inflight.get(lockKey);
  }
  const ctx = { npmCli, goBin, rustupBin, env, timeoutMs };
  const promise = (async () => {
    try {
      mkdirSync(root, { recursive: true });
      if (def.kind === 'npm') return await installNpm(key, def, root, ctx);
      if (def.kind === 'go') return await installGo(key, def, root, ctx);
      if (def.kind === 'rust') return await installRust(key, def, root, ctx);
      return fail(key, def.label, '该语言暂不支持一键安装语言服务器。');
    } catch (error) {
      return fail(key, def.label, `安装失败：${error?.message || error}`);
    }
  })();
  inflight.set(lockKey, promise);
  try {
    return await promise;
  } finally {
    inflight.delete(lockKey);
  }
}
