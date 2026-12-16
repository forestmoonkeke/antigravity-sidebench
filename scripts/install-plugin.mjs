/**
 * Build from source and copy the plugin into the local Antigravity plugins folder.
 *
 *   npm run install-plugin
 *   npm run install-plugin -- --no-build
 *   npm run install-plugin -- --install-deps
 *
 * Target directory (first match wins):
 *   1. SIDEBENCH_PLUGIN_DIR
 *   2. ~/.gemini/config/plugins/antigravity-sidebench
 *
 * Writes package.json with UTF-8 **without** BOM so Volta / Node toolchains in the
 * plugin folder do not fail to parse the manifest (PowerShell Set-Content breaks this).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

const args = process.argv.slice(2);
const noBuild = args.includes('--no-build');
const installDeps = args.includes('--install-deps');
const pluginId = pkg.name || 'antigravity-sidebench';

function defaultPluginDir() {
  return path.join(os.homedir(), '.gemini', 'config', 'plugins', pluginId);
}

function resolvePluginDir() {
  const fromEnv = process.env.SIDEBENCH_PLUGIN_DIR?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  return defaultPluginDir();
}

function run(cmd, cmdArgs, cwd = root) {
  const result = spawnSync(cmd, cmdArgs, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) {
    throw new Error(`${cmd} ${cmdArgs.join(' ')} failed with exit ${result.status ?? 'unknown'}`);
  }
}

function copyFile(rel, destRoot) {
  const from = path.join(root, rel);
  if (!fs.existsSync(from)) {
    console.warn(`skipped missing ${rel}`);
    return false;
  }
  const dest = path.join(destRoot, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(from, dest);
  return true;
}

function copyDist(destRoot) {
  const distSrc = path.join(root, 'dist');
  const distDest = path.join(destRoot, 'dist');
  fs.mkdirSync(distDest, { recursive: true });
  for (const name of ['app.html', 'server.mjs']) {
    const from = path.join(distSrc, name);
    if (!fs.existsSync(from)) throw new Error(`dist/${name} is missing — run build first.`);
    fs.copyFileSync(from, path.join(distDest, name));
  }
}

function writeRuntimePackageJson(destRoot) {
  const runtimePkg = {
    name: pkg.name,
    version: pkg.version,
    description: pkg.description,
    license: pkg.license,
    author: pkg.author,
    type: pkg.type,
    engines: pkg.engines,
    repository: pkg.repository,
    homepage: pkg.homepage,
    dependencies: pkg.dependencies,
  };
  const dest = path.join(destRoot, 'package.json');
  fs.writeFileSync(dest, `${JSON.stringify(runtimePkg, null, 2)}\n`, { encoding: 'utf8' });
}

function needsRuntimeDeps(destRoot) {
  const deps = Object.keys(pkg.dependencies || {});
  return deps.some((name) => {
    const pkgJson = path.join(destRoot, 'node_modules', ...name.split('/'), 'package.json');
    return !fs.existsSync(pkgJson);
  });
}

const destRoot = resolvePluginDir();
console.log(`Plugin target: ${destRoot}`);

if (!noBuild) {
  console.log('Building…');
  run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build']);
} else if (!fs.existsSync(path.join(root, 'dist', 'app.html'))) {
  throw new Error('dist/app.html is missing — drop --no-build or run `npm run build` first.');
}

fs.mkdirSync(destRoot, { recursive: true });

for (const file of ['plugin.json', 'mcp_config.json', 'README.md', 'README.en.md', 'LICENSE']) {
  copyFile(file, destRoot);
}
copyFile(path.join('assets', 'logo.svg'), destRoot);
copyDist(destRoot);
writeRuntimePackageJson(destRoot);

if (installDeps || needsRuntimeDeps(destRoot)) {
  console.log('Installing runtime dependencies (npm install --omit=dev)…');
  run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--omit=dev'], destRoot);
} else {
  console.log('Keeping existing node_modules (pass --install-deps to reinstall).');
}

const appBytes = fs.statSync(path.join(destRoot, 'dist', 'app.html')).size;
const serverBytes = fs.statSync(path.join(destRoot, 'dist', 'server.mjs')).size;
console.log(
  `Installed v${pkg.version}: dist/app.html ${(appBytes / 1024).toFixed(0)} KB, dist/server.mjs ${(serverBytes / 1024).toFixed(0)} KB`,
);
console.log('Reload Antigravity or toggle the plugin to pick up changes.');
