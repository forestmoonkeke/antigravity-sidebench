/**
 * Checks for the language server settings: install state, disable/enable,
 * process-tree shutdown (children included), persistence, installed files kept.
 *   node scripts/test-lsp-settings.mjs
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mkdtemp, mkdir, writeFile, readFile, rm, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';

const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverPath = path.join(pluginRoot, 'dist', 'server.mjs');
let failures = 0;
const check = (label, condition, detail = '') => {
  if (condition) console.log('  PASS  ' + label);
  else { failures += 1; console.log('  FAIL  ' + label + (detail ? ' — ' + detail : '')); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; } };

const tmp = await mkdtemp(path.join(os.tmpdir(), 'sb-lspset-'));
const home = path.join(tmp, 'home');
const dataDir = path.join(tmp, 'data');
const lspHome = path.join(tmp, 'lsp');
const project = path.join(home, 'project-a');
const registry = path.join(home, '.gemini', 'config', 'projects');
await mkdir(registry, { recursive: true });
await mkdir(path.join(project, 'src'), { recursive: true });
await mkdir(dataDir, { recursive: true });
await writeFile(path.join(project, 'src', 'a.ts'), 'export const a = 1;\n');
await writeFile(path.join(registry, 'aaaa.json'), JSON.stringify({ id: 'aaaa', name: 'A', projectResources: { resources: [{ folderUri: pathToFileURL(project).href }] } }));
const projectFileBefore = await readFile(path.join(registry, 'aaaa.json'), 'utf8');

const pidLog = path.join(tmp, 'pids.log');
const installedCli = path.join(lspHome, 'typescript', 'node_modules', 'typescript-language-server', 'lib', 'cli.mjs');
await mkdir(path.dirname(installedCli), { recursive: true });
const tsLib = path.join(lspHome, 'typescript', 'node_modules', 'typescript', 'lib', 'tsserver.js');
await mkdir(path.dirname(tsLib), { recursive: true });
await writeFile(tsLib, '// fake tsserver\n');
await writeFile(installedCli, await readFile(path.join(pluginRoot, '..', 'sidebench-lsp-settings', 'mock-tree-lsp.mjs'), 'utf8'));

const agy = spawn(process.execPath, ['-e', "const {spawn}=require('node:child_process'); const c=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'}); console.log(c.pid); setInterval(()=>{},1000);"], { stdio: ['ignore', 'pipe', 'ignore'] });
const agyChildPid = await new Promise((resolve) => agy.stdout.once('data', (d) => resolve(Number(String(d).trim()))));

function startServer() {
  const client = new Client({ name: 'lsp-settings-test', version: '1.0.0' }, { capabilities: {} });
  const env = { ...process.env, USERPROFILE: home, HOME: home, SIDEBENCH_DATA_DIR: dataDir, SIDEBENCH_LSP_HOME: lspHome, PIDLOG: pidLog };
  for (const k of ['SIDEBENCH_LSP_TYPESCRIPT', 'SIDEBENCH_LSP_PYTHON', 'SIDEBENCH_LSP_VUE', 'SIDEBENCH_LSP_GO', 'SIDEBENCH_LSP_RUST']) delete env[k];
  const transport = new StdioClientTransport({ command: process.execPath, args: [serverPath], cwd: pluginRoot, env });
  return client.connect(transport).then(() => client);
}
const call = async (client, name, args = {}) => (await client.callTool({ name, arguments: args })).structuredContent;
const listOf = async (client) => (await call(client, 'lsp_servers_list')).servers || [];
const tsOf = async (client) => (await listOf(client)).find((s) => s.key === 'typescript');
const sample = path.join(project, 'src', 'a.ts');
async function loggedPids() {
  try {
    const text = await readFile(pidLog, 'utf8');
    return text.trim().split('\n').filter(Boolean).map((l) => l.split(' ')).reduce((acc, [k, v]) => { (acc[k] ||= []).push(Number(v)); return acc; }, {});
  } catch { return {}; }
}
async function waitDead(pids, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (pids.every((p) => !alive(p))) return true;
    await sleep(100);
  }
  return pids.every((p) => !alive(p));
}

let client = await startServer();
try {
  console.log('\nInstall state');
  let list = await listOf(client);
  check('list covers the five languages', ['typescript', 'python', 'vue', 'go', 'rust'].every((k) => list.some((s) => s.key === k)), JSON.stringify(list.map((s) => s.key)));
  let ts = await tsOf(client);
  check('installed TypeScript server is reported installed and enabled', ts?.installed === true && ts?.enabled === true && ts?.running === 0, JSON.stringify(ts));
  const py = list.find((s) => s.key === 'python');
  check('missing Python server is reported not installed', py?.installed === false && py?.installable === true, JSON.stringify(py));
  const badInstall = await client.callTool({ name: 'lsp_server_install', arguments: { language: 'markdown' } });
  check('settings install rejects unsupported language', badInstall.isError === true);
  const again = await call(client, 'lsp_server_install', { language: 'typescript' });
  check('settings install reports an already installed server without reinstalling', again?.ok === true && again?.alreadyInstalled === true, JSON.stringify(again));

  console.log('\nDisable stops sidebench language server and its children');
  const sym = await call(client, 'lsp_document_symbols', { abs: sample });
  check('enabled server starts when a file needs it', sym?.lsp === true, JSON.stringify(sym));
  await sleep(400);
  let pids = await loggedPids();
  const firstRun = [pids.server?.[0], pids.child?.[0], pids.grandchild?.[0]];
  check('mock server, its child and grandchild are running', firstRun.every((p) => p && alive(p)), JSON.stringify(pids));
  ts = await tsOf(client);
  check('list shows the running server', ts?.running === 1, JSON.stringify(ts));

  const off = await call(client, 'lsp_server_set_enabled', { language: 'typescript', enabled: false });
  check('disable reports stopped sessions', off?.ok === true && off?.enabled === false && off?.stopped === 1, JSON.stringify(off));
  check('disable stops the server process, its child and its grandchild', await waitDead(firstRun), JSON.stringify(firstRun.map((p) => [p, alive(p)])));
  check('Antigravity-like language service parent and its tsserver child are left alone', alive(agy.pid) && alive(agyChildPid));
  ts = await tsOf(client);
  check('disabled server stays installed', ts?.installed === true && ts?.enabled === false && ts?.running === 0, JSON.stringify(ts));
  check('installed files are not deleted by disabling', (await stat(installedCli)).isFile() && (await stat(tsLib)).isFile());
  const stored = JSON.parse(await readFile(path.join(dataDir, 'settings.json'), 'utf8'));
  check('disabled choice is saved in sidebench settings.json', JSON.stringify(stored.disabledLanguageServers) === JSON.stringify(['typescript']), JSON.stringify(stored));

  const symOff = await call(client, 'lsp_document_symbols', { abs: sample });
  await sleep(300);
  pids = await loggedPids();
  check('disabled server does not start again and outline falls back', symOff?.lsp === false && symOff?.disabled === true && symOff?.missing === false && Array.isArray(symOff?.symbols), JSON.stringify(symOff));
  check('no new server process was spawned while disabled', (pids.server || []).length === 1, JSON.stringify(pids));
  const syncOff = await call(client, 'lsp_sync', { abs: sample, action: 'open', text: 'export const a = 1;\n' });
  const diagOff = await call(client, 'lsp_diagnostics', { abs: sample });
  check('sync and diagnostics do not start a disabled server', syncOff?.lsp === false && diagOff?.lsp === false && diagOff?.disabled === true, JSON.stringify({ syncOff, diagOff }));

  console.log('\nAppearance save keeps the language switch');
  await call(client, 'settings_save', { settings: { uiFont: 'consolas', updatedAt: Date.now() } });
  const afterAppearance = JSON.parse(await readFile(path.join(dataDir, 'settings.json'), 'utf8'));
  check('settings_save without the switch preserves disabled languages', JSON.stringify(afterAppearance.disabledLanguageServers) === JSON.stringify(['typescript']) && afterAppearance.uiFont === 'consolas', JSON.stringify(afterAppearance));

  console.log('\nPersistence across restart');
  await client.close();
  client = await startServer();
  ts = await tsOf(client);
  check('after restart the server is still disabled and installed', ts?.enabled === false && ts?.installed === true, JSON.stringify(ts));
  const symRestart = await call(client, 'lsp_document_symbols', { abs: sample });
  await sleep(300);
  pids = await loggedPids();
  check('after restart a disabled server still does not start', symRestart?.lsp === false && (pids.server || []).length === 1, JSON.stringify({ symRestart, pids }));

  console.log('\nEnable allows it again');
  const on = await call(client, 'lsp_server_set_enabled', { language: 'typescript', enabled: true });
  check('enable succeeds', on?.ok === true && on?.enabled === true, JSON.stringify(on));
  ts = await tsOf(client);
  check('enable does not start the server before a file needs it', ts?.enabled === true && ts?.running === 0, JSON.stringify(ts));
  pids = await loggedPids();
  check('no process spawned just by enabling', (pids.server || []).length === 1, JSON.stringify(pids));
  const symOn = await call(client, 'lsp_document_symbols', { abs: sample });
  check('enabled server starts again when a file needs it, without reinstalling', symOn?.lsp === true, JSON.stringify(symOn));
  await sleep(400);
  pids = await loggedPids();
  const secondRun = [pids.server?.[1], pids.child?.[1], pids.grandchild?.[1]];
  check('second run has its own child processes', secondRun.every((p) => p && alive(p)), JSON.stringify(pids));
  const storedOn = JSON.parse(await readFile(path.join(dataDir, 'settings.json'), 'utf8'));
  check('enabled choice is saved', Array.isArray(storedOn.disabledLanguageServers) && storedOn.disabledLanguageServers.length === 0, JSON.stringify(storedOn));
  check('installed files still present after disable and enable', (await stat(installedCli)).isFile() && (await stat(tsLib)).isFile());

  const unknown = await client.callTool({ name: 'lsp_server_set_enabled', arguments: { language: 'cobol', enabled: false } });
  check('unknown language is rejected', unknown.isError === true);

  await call(client, 'lsp_server_set_enabled', { language: 'typescript', enabled: false });
  check('second disable also stops the new process tree', await waitDead(secondRun), JSON.stringify(secondRun.map((p) => [p, alive(p)])));
  check('Antigravity-like processes still alive after second disable', alive(agy.pid) && alive(agyChildPid));
  check('Antigravity project file unchanged', (await readFile(path.join(registry, 'aaaa.json'), 'utf8')) === projectFileBefore);
} finally {
  await client.close().catch(() => {});
  try { agy.kill(); } catch {}
  try { process.kill(agyChildPid); } catch {}
  const left = await loggedPids();
  for (const group of Object.values(left)) for (const p of group) { try { process.kill(p, 'SIGKILL'); } catch {} }
  await rm(tmp, { recursive: true, force: true });
}
console.log('');
console.log(failures ? failures + ' check(s) failed.' : 'All language server settings checks passed.');
process.exitCode = failures ? 1 : 0;
