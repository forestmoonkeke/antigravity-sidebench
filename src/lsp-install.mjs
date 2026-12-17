/**
 * One-click installers for optional language servers.
 *
 * NPM-backed servers (TypeScript, Python, Vue) install into the plugin's own
 * node_modules on demand so no system PATH lookup is needed and nothing ships
 * inside the plugin package. Go and Rust use their official toolchains
 * (`go install`, `rustup`), then copy the resulting binary into the plugin's
 * `bin/` directory where the resolver looks for it.
 */
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MODULE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INSTALL_TIMEOUT_MS = 5 * 60 * 1000;

const INSTALLERS = {
  typescript: {
    label: 'TypeScript / JavaScript',
    kind: 'npm',
    args: [
      'install',
      '--omit=dev',
      '--no-save',
      '--no-package-lock',
      '--no-audit',
      '--no-fund',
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
      '--no-save',
      '--no-package-lock',
      '--no-audit',
      '--no-fund',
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
      '--no-save',
      '--no-package-lock',
      '--no-audit',
      '--no-fund',
      '@vue/language-server@2.2.12',
    ],
    verify: ['node_modules/@vue/language-server/bin/vue-language-server.js'],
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

async function installNpm(language, def, pluginRoot, ctx) {
  const npmCli = ctx.npmCli || defaultNpmCli();
  const command = npmCli || (process.platform === 'win32' ? 'npm.cmd' : 'npm');
  const result = await runProcess(command, def.args, {
    cwd: pluginRoot,
    env: ctx.env,
    timeoutMs: ctx.timeoutMs,
  });
  if (!result.ok) {
    if (result.missing) return fail(language, def.label, '未找到 npm，请确认已安装 Node.js 后再试。');
    return fail(language, def.label, summarizeError(result, '安装失败'));
  }
  const missing = (def.verify || []).filter((rel) => !isFile(path.join(pluginRoot, ...rel.split('/'))));
  if (missing.length) {
    return fail(language, def.label, '安装命令已完成，但未找到可用的语言服务器。');
  }
  return { ok: true, language, label: def.label, message: def.successMessage };
}

async function installGo(language, def, pluginRoot, ctx) {
  const go = ctx.goBin || 'go';
  const gobinRes = await runProcess(go, ['env', 'GOBIN'], {
    cwd: pluginRoot,
    env: ctx.env,
    timeoutMs: Math.min(ctx.timeoutMs || 30_000, 30_000),
  });
  if (!gobinRes.ok) {
    if (gobinRes.missing) return fail(language, def.label, def.missingMessage);
    return fail(language, def.label, summarizeError(gobinRes, '读取 Go 环境失败'));
  }
  const gopathRes = await runProcess(go, ['env', 'GOPATH'], {
    cwd: pluginRoot,
    env: ctx.env,
    timeoutMs: Math.min(ctx.timeoutMs || 30_000, 30_000),
  });
  const gobin = String(gobinRes.stdout || '').trim();
  const gopath = String(gopathRes.stdout || '').trim().split(path.delimiter).filter(Boolean)[0] || '';
  const installRes = await runProcess(go, def.packageArgs, {
    cwd: pluginRoot,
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
  const targetDir = path.join(pluginRoot, 'bin');
  mkdirSync(targetDir, { recursive: true });
  const target = path.join(targetDir, exe);
  try {
    copyFileSync(source, target);
  } catch (error) {
    return fail(language, def.label, `写入 gopls 失败：${error?.message || error}`);
  }
  return { ok: true, language, label: def.label, message: def.successMessage, path: target };
}

async function installRust(language, def, pluginRoot, ctx) {
  const rustup = ctx.rustupBin || 'rustup';
  const addRes = await runProcess(rustup, ['component', 'add', 'rust-analyzer'], {
    cwd: pluginRoot,
    env: ctx.env,
    timeoutMs: ctx.timeoutMs,
  });
  if (!addRes.ok) {
    if (addRes.missing) return fail(language, def.label, def.missingMessage);
    return fail(language, def.label, summarizeError(addRes, '安装 rust-analyzer 失败'));
  }
  const whichRes = await runProcess(rustup, ['which', 'rust-analyzer'], {
    cwd: pluginRoot,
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
  const targetDir = path.join(pluginRoot, 'bin');
  mkdirSync(targetDir, { recursive: true });
  const target = path.join(targetDir, exe);
  try {
    copyFileSync(source, target);
  } catch (error) {
    return fail(language, def.label, `写入 rust-analyzer 失败：${error?.message || error}`);
  }
  return { ok: true, language, label: def.label, message: def.successMessage, path: target };
}

const inflight = new Map();

export async function installLanguageServer({
  language,
  pluginRoot = MODULE_ROOT,
  npmCli = '',
  goBin = '',
  rustupBin = '',
  env = null,
  timeoutMs = INSTALL_TIMEOUT_MS,
} = {}) {
  const key = String(language || '').trim().toLowerCase();
  const def = INSTALLERS[key];
  if (!def) return fail(key, '', '该语言暂不支持一键安装语言服务器。');
  if (inflight.has(key)) {
    return { ok: false, busy: true, language: key, label: def.label, message: '正在安装中，请稍候。' };
  }
  const ctx = { npmCli, goBin, rustupBin, env, timeoutMs };
  const root = path.resolve(pluginRoot || MODULE_ROOT);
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
  inflight.set(key, promise);
  try {
    return await promise;
  } finally {
    inflight.delete(key);
  }
}
