/**
 * End-to-end test for the v2 server: all-projects multi-folder editor.
 * The server no longer has a "current workspace" concept. It reads
 * ~/.gemini/config/projects (overridden via USERPROFILE) and addresses all
 * files by absolute path.
 *
 *   node scripts/test.mjs
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mkdtemp, mkdir, writeFile, readFile, rm, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { defaultLspHome, installLanguageServer, isInstallableLanguage } from '../src/lsp-install.mjs';

const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverPath = path.join(pluginRoot, 'dist', 'server.mjs');

let failures = 0;
const check = (label, condition, detail = '') => {
  if (condition) {
    console.log(`  PASS  ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
  }
};

// ---- fixtures ---------------------------------------------------------------

// A fake HOME directory that only contains two Antigravity projects.
const fakeHome = await mkdtemp(path.join(os.tmpdir(), 'elf-home-'));
const dataDir = await mkdtemp(path.join(os.tmpdir(), 'elf-data-'));
const registry = path.join(fakeHome, '.gemini', 'config', 'projects');
await mkdir(registry, { recursive: true });

// Project A: one folder
const projectA = path.join(fakeHome, 'project-a');
await mkdir(path.join(projectA, 'src'), { recursive: true });
await writeFile(path.join(projectA, 'README.md'), '# Project A\n', 'utf8');
await writeFile(path.join(projectA, 'src', 'index.ts'), 'export const a = 1;\n', 'utf8');
await writeFile(path.join(projectA, 'src', 'app.vue'), '<template><div/></template>\n', 'utf8');
await writeFile(path.join(projectA, 'src', 'util.js'), 'export default 42\n', 'utf8');
await writeFile(path.join(projectA, 'binary.bin'), Buffer.from([0, 1, 2]));
await writeFile(path.join(projectA, 'logo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]));
await mkdir(path.join(projectA, 'assets'), { recursive: true });
await writeFile(
  path.join(projectA, 'assets', 'icon.svg'),
  '<svg xmlns="http://www.w3.org/2000/svg"><rect width="8" height="8"/></svg>\n',
  'utf8',
);
await writeFile(path.join(projectA, 'huge.png'), Buffer.alloc(11_000_000, 1));
await writeFile(path.join(projectA, 'big.txt'), 'x'.repeat(3_000_000), 'utf8');
await writeFile(path.join(projectA, 'huge.txt'), 'x'.repeat(8_500_000), 'utf8');
await writeFile(path.join(projectA, 'empty.txt'), '');
await writeFile(path.join(projectA, 'LICENSE'), 'MIT\n', 'utf8');
await writeFile(path.join(projectA, 'notes.dat'), 'plain text\n', 'utf8');
await writeFile(path.join(projectA, 'bom.txt'), Buffer.from([0xef, 0xbb, 0xbf, 0x68, 0x69, 0x0a]));
await writeFile(path.join(projectA, 'latin1.txt'), Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]));
await writeFile(path.join(projectA, 'null-bytes.bin'), Buffer.from('nul\u0000byte', 'utf8'));
await mkdir(path.join(projectA, 'node_modules', 'x'), { recursive: true });
await writeFile(path.join(projectA, 'node_modules', 'x', 'y.js'), '// vendored searchable\n', 'utf8');
await mkdir(path.join(projectA, 'dist'), { recursive: true });
await writeFile(path.join(projectA, 'dist', 'app.js'), '// built searchable\n', 'utf8');

// Code-search fixtures: mixed case, one file with more hits than the per-file
// cap, and enough files to force a second page.
await writeFile(path.join(projectA, 'src', 'search.txt'), 'alpha beta\nGamma alpha\nALPHA\n', 'utf8');
await writeFile(path.join(projectA, 'src', 'cap.txt'), `${Array.from({ length: 30 }, () => 'capmark').join('\n')}\n`, 'utf8');
await mkdir(path.join(projectA, 'src', 'bulk'), { recursive: true });
for (let i = 1; i <= 11; i += 1) {
  const name = `bulk-${String(i).padStart(2, '0')}.txt`;
  await writeFile(
    path.join(projectA, 'src', 'bulk', name),
    `${Array.from({ length: 20 }, () => 'needle in bulk').join('\n')}\n`,
    'utf8',
  );
}

// Project B: two folders, the second is shared with project A's folder
const projectB = path.join(fakeHome, 'project-b');
await mkdir(path.join(projectB, 'docs'), { recursive: true });
await writeFile(path.join(projectB, 'package.json'), '{"name":"b"}\n', 'utf8');
await writeFile(path.join(projectB, 'docs', 'guide.md'), '# Guide\n', 'utf8');

// Cross-project search / replace fixtures (distinct from words used by earlier checks).
await mkdir(path.join(projectA, 'src', 'replace', 'nested'), { recursive: true });
const planFile = path.join(projectA, 'src', 'replace', 'plan.txt');
const deepFile = path.join(projectA, 'src', 'replace', 'nested', 'deep.txt');
const crlfFile = path.join(projectA, 'src', 'replace', 'crlf.txt');
const mutableFile = path.join(projectA, 'src', 'replace', 'mutable.txt');
const betaReplaceFile = path.join(projectB, 'docs', 'replace-beta.md');
const planOriginal = 'widget widget WIDGET\nsubwidget widgetish widget\nwidget final\n';
const deepOriginal = 'widget nested\n';
const crlfOriginalBytes = Buffer.concat([
  Buffer.from([0xef, 0xbb, 0xbf]),
  Buffer.from('widget one\r\nwidget two\r\n', 'utf8'),
]);
const betaReplaceOriginal = '# Beta Widget\nwidget in beta\n';
const mutableOriginal = 'marker original\n';
await writeFile(planFile, planOriginal, 'utf8');
await writeFile(deepFile, deepOriginal, 'utf8');
await writeFile(crlfFile, crlfOriginalBytes);
await writeFile(mutableFile, mutableOriginal, 'utf8');
await writeFile(betaReplaceFile, betaReplaceOriginal, 'utf8');

// LSP fixtures: a small TypeScript pair, a Python file and a Markdown outline.
// Keep the contents free of words used by the search fixtures above.
await writeFile(
  path.join(projectA, 'src', 'lsp-sample.ts'),
  'export function sampleFn() {\n  return 1;\n}\nexport class SampleClass {}\n',
  'utf8',
);
await writeFile(
  path.join(projectA, 'src', 'other.ts'),
  'export function targetSymbol() {\n  return 2;\n}\n',
  'utf8',
);
await writeFile(
  path.join(projectA, 'src', 'demo.py'),
  'class Demo:\n    def run(self):\n        return 1\n',
  'utf8',
);
await writeFile(
  path.join(projectA, 'src', 'lsp-guide.md'),
  '# Sample Heading\n\n## Details\n',
  'utf8',
);
await writeFile(
  path.join(projectA, 'src', 'cross-a.ts'),
  "import { computeValue } from './cross-b';\n\nexport function useCompute() {\n  return computeValue(2);\n}\n",
  'utf8',
);
await writeFile(
  path.join(projectA, 'src', 'cross-b.ts'),
  'export function computeValue(n: number) {\n  return n * 2;\n}\n',
  'utf8',
);

const writeProject = (id, name, folders) => writeFile(
  path.join(registry, `${id}.json`),
  JSON.stringify({
    id,
    name,
    projectResources: {
      resources: folders.map((f) => ({ folderUri: pathToFileURL(f).href })),
    },
    settings: {},
    isWorkspaceOnly: false,
  }, null, 2),
  'utf8',
);

await writeProject('aaaa', 'alpha', [projectA]);
// Project "beta" has two folders: projectB AND projectA (shared)
await writeProject('bbbb', 'beta', [projectB, projectA]);

function gitExec(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    stdio: 'pipe',
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
}

let gitAvailable = true;
try {
  gitExec(projectA, ['init']);
  gitExec(projectA, ['config', 'user.email', 'test@test.local']);
  gitExec(projectA, ['config', 'user.name', 'test']);
  gitExec(projectA, ['add', '-A']);
  gitExec(projectA, ['commit', '-m', 'init']);
} catch (error) {
  gitAvailable = false;
  console.log('  (skip git fixture — git unavailable or init failed:', error?.stderr?.toString?.() || error?.message || error, ')');
}


const client = new Client({ name: 'test-host', version: '1.0.0' }, { capabilities: {} });
const mockLspPath = path.join(pluginRoot, 'scripts', 'mock-lsp.mjs');
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [serverPath],
  cwd: pluginRoot,
  env: {
    ...process.env,
    USERPROFILE: fakeHome,
    HOME: fakeHome,
    SIDEBENCH_DATA_DIR: dataDir,
    SIDEBENCH_LSP_TYPESCRIPT: `"${mockLspPath}"`,
    SIDEBENCH_LSP_PYTHON: 'sidebench-missing-lsp-binary',
  },
});

try {
  await client.connect(transport);

  console.log('\nMCP interface');
  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name);
  for (const expected of ['open_editor', 'load_all', 'list_dir', 'index_files', 'search_code', 'replace_in_files', 'revert_replace', 'read_file', 'read_image', 'read_remote_image', 'save_file', 'create_file',
    'create_dir', 'rename_path', 'move_path', 'delete_path', 'reveal_path',
    'lsp_status', 'lsp_install_server', 'lsp_sync', 'lsp_document_symbols', 'lsp_definition', 'lsp_references', 'lsp_hover', 'lsp_diagnostics',
    'terminal_list', 'terminal_folders', 'terminal_create', 'terminal_read', 'terminal_write', 'terminal_resize', 'terminal_close', 'terminal_font',
    'git_status', 'git_stage', 'git_unstage', 'git_commit', 'git_pull', 'git_fetch', 'git_remote_status', 'git_push', 'git_revert',
    'git_diff', 'git_diff_all', 'git_log', 'git_show', 'git_branches', 'git_checkout',
    'settings_load', 'settings_save', 'client_diag']) {
    check(`tool ${expected} registered`, names.includes(expected));
  }

  for (const appOnlyTool of [
    'search_code', 'replace_in_files', 'revert_replace',
    'lsp_status', 'lsp_install_server', 'lsp_sync', 'lsp_document_symbols', 'lsp_definition',
    'lsp_references', 'lsp_hover', 'lsp_diagnostics',
  ]) {
    const tool = tools.find((t) => t.name === appOnlyTool);
    check(`${appOnlyTool} stays app-only`,
      JSON.stringify(tool?._meta?.ui?.visibility) === JSON.stringify(['app']));
  }

  // Removed tools must be gone.
  for (const removed of ['list_files', 'list_projects', 'use_project', 'set_workspace', 'reset_workspace']) {
    check(`tool ${removed} removed`, !names.includes(removed));
  }

  const openEntrypoints = tools.find((t) => t.name === 'open_editor')
    ?._meta?.['com.google.antigravity/ui']?.entrypoints ?? [];
  check('open_editor has global entrypoint only',
    openEntrypoints.some((e) => e.type === 'global') === true
    && openEntrypoints.some((e) => e.type === 'aux_pane') === false,
  );

  const resourceResult = await client.readResource({ uri: 'ui://antigravity-sidebench/app.html' });
  check('ui resource mime type', resourceResult.contents[0].mimeType === 'text/html;profile=mcp-app');
  check('ui resource has no un-inlined marker', !resourceResult.contents[0].text.includes('<!-- APP_BUNDLE -->'));

  console.log('\nProject loading');
  const all = (await client.callTool({ name: 'load_all', arguments: {} })).structuredContent;
  check('two projects loaded', all.groups.length === 2, `got ${all.groups.length}`);

  const alpha = all.groups.find((g) => g.name === 'alpha');
  const beta = all.groups.find((g) => g.name === 'beta');
  check('alpha group exists', Boolean(alpha));
  check('beta group exists', Boolean(beta));

  check('alpha has 1 folder', alpha?.folders.length === 1);
  check('beta has 2 folders', beta?.folders.length === 2, `got ${beta?.folders.length}`);

  // The shared folder (projectA) must appear in BOTH groups.
  const alphaHasA = alpha?.folders.some((f) => f.folder === projectA);
  const betaHasA = beta?.folders.some((f) => f.folder === projectA);
  check('shared folder appears in alpha', alphaHasA);
  check('shared folder appears in beta', betaHasA);

  // load_all only returns one level; sub-folders are read with list_dir.
  const readmePath = path.join(projectA, 'README.md');
  const alphaItems = alpha?.folders[0]?.items ?? [];
  const betaItems = beta?.folders.find((f) => f.folder === projectA)?.items ?? [];
  const tsPath = path.join(projectA, 'src', 'index.ts');
  const vuePath = path.join(projectA, 'src', 'app.vue');
  const jsPath = path.join(projectA, 'src', 'util.js');
  const srcDir = path.join(projectA, 'src');
  check('alpha lists README.md', alphaItems.some((i) => i.abs === readmePath));
  check('alpha lists src folder', alphaItems.some((i) => i.abs === srcDir && i.type === 'directory'));
  check('alpha does not walk into src', !alphaItems.some((i) => i.abs === tsPath));
  check('beta also lists README.md (shared)', betaItems.some((i) => i.abs === readmePath));

  const srcListing = (await client.callTool({ name: 'list_dir', arguments: { abs: srcDir } })).structuredContent;
  const srcItems = srcListing.items ?? [];
  check('list_dir lists index.ts', srcItems.some((i) => i.abs === tsPath));
  check('list_dir lists app.vue', srcItems.some((i) => i.abs === vuePath));
  check('list_dir lists util.js', srcItems.some((i) => i.abs === jsPath));

  // The tree is complete: dependency and build-output folders are listed too.
  const allItems = all.groups.flatMap((g) => g.folders.flatMap((f) => f.items));
  const nodeModulesDir = path.join(projectA, 'node_modules');
  const distDir = path.join(projectA, 'dist');
  check('node_modules folder listed', allItems.some((i) => i.abs === nodeModulesDir && i.type === 'directory'));
  check('dist folder listed', allItems.some((i) => i.abs === distDir && i.type === 'directory'));

  // Every file is listed; binaries and oversized files are just not openable.
  const byAbs = new Map(allItems.map((i) => [i.abs, i]));
  const pngPath = path.join(projectA, 'logo.png');
  const bigPath = path.join(projectA, 'big.txt');
  const hugePath = path.join(projectA, 'huge.txt');
  check('tree lists binary files', byAbs.get(pngPath)?.type === 'file');
  check('image file is previewable', byAbs.get(pngPath)?.readable === true);
  check('image file is marked as image', byAbs.get(pngPath)?.kind === 'image');
  check('tree lets binary.bin open for preview', byAbs.get(path.join(projectA, 'binary.bin'))?.readable === true);
  check('unknown binary is classified on open', byAbs.get(path.join(projectA, 'binary.bin'))?.kind === 'auto');
  check('oversized image is not previewable', byAbs.get(path.join(projectA, 'huge.png'))?.readable === false);
  check('tree lists oversized files', byAbs.get(hugePath)?.type === 'file');
  check('oversized file is not readable', byAbs.get(hugePath)?.readable === false);
  check('multi-megabyte file is readable', byAbs.get(bigPath)?.readable === true);
  check('text file is readable', byAbs.get(readmePath)?.readable === true);

  const nmListing = (await client.callTool({ name: 'list_dir', arguments: { abs: nodeModulesDir } })).structuredContent;
  const nmX = (await client.callTool({ name: 'list_dir', arguments: { abs: path.join(nodeModulesDir, 'x') } })).structuredContent;
  check('list_dir lists node_modules/x', (nmListing.items ?? []).some((i) => i.abs === path.join(nodeModulesDir, 'x')));
  check('list_dir lists node_modules file', (nmX.items ?? []).some((i) => i.abs === path.join(nodeModulesDir, 'x', 'y.js')));
  const distListing = (await client.callTool({ name: 'list_dir', arguments: { abs: distDir } })).structuredContent;
  check('list_dir lists dist file', (distListing.items ?? []).some((i) => i.abs === path.join(distDir, 'app.js')));

  // Ctrl+P index covers files the loaded tree has not walked into. It is
  // returned in pages, so the client keeps asking until `next` is null.
  const indexPages = [];
  let indexCursor;
  do {
    const payload = (await client.callTool({
      name: 'index_files',
      arguments: indexCursor ? { cursor: indexCursor } : {},
    })).structuredContent;
    indexPages.push(payload);
    indexCursor = payload.next;
    if (indexPages.length > 50) throw new Error('index_files never finished paging');
  } while (indexCursor);
  const indexedFiles = indexPages.flatMap((page) => (page.folders ?? []).flatMap((f) => f.files ?? []));
  const indexed = indexedFiles.map((f) => f.abs);
  check('index_files reports done', indexPages.at(-1)?.done === true);
  check('index_files keeps one entry per file', new Set(indexed).size === indexed.length);
  check('index_files page payload stays small',
    indexPages.every((page) => Buffer.byteLength(JSON.stringify(page)) < 256 * 1024));
  const rejected = await client.callTool({ name: 'index_files', arguments: { cursor: 'nope' } });
  check('index_files rejects a bad cursor', rejected.isError === true);
  const svgAssetPath = path.join(projectA, 'assets', 'icon.svg');
  check('index_files includes index.ts', indexed.includes(tsPath));
  check('index_files skips node_modules', !indexed.includes(path.join(nodeModulesDir, 'x', 'y.js')));
  check('index_files skips build output', !indexed.includes(path.join(distDir, 'app.js')));
  check('index_files skips .git', !indexed.some((abs) => abs.includes(`${path.sep}.git${path.sep}`)));
  check('index_files excludes binary', !indexed.some((abs) => abs.endsWith('.bin')));
  check('index_files excludes oversized file', !indexed.includes(hugePath));
  check('index_files includes multi-megabyte file', indexed.includes(bigPath));
  check('index_files includes images', indexed.includes(pngPath));
  check('index_files marks image kind', indexedFiles.find((f) => f.abs === pngPath)?.kind === 'image');
  check('index_files includes svg assets', indexed.includes(svgAssetPath));

  console.log('\nCode search inside the current project');
  const searchFile = path.join(projectA, 'src', 'search.txt');
  const search = async (args) => client.callTool({ name: 'search_code', arguments: args });
  const alphaResult = (await search({ projectId: 'aaaa', query: 'alpha' })).structuredContent;
  const alphaHits = alphaResult?.results ?? [];
  check('search_code returns every hit for a lowercase query', alphaHits.length === 3, `got ${alphaHits.length}`);
  check('search_code reports line numbers', alphaHits.map((h) => h.line).join(',') === '1,2,3');
  check('search_code reports columns', alphaHits.map((h) => h.column).join(',') === '1,7,1');
  check('search_code reports hit length', alphaHits.every((h) => h.length === 5));
  check('search_code marks the hit offset', alphaHits[1]?.start === 6 && alphaHits[1]?.text === 'Gamma alpha');
  check('search_code keeps the hit file path', alphaHits.every((h) => h.abs === searchFile));
  check('search_code finishes in one page', alphaResult.done === true && alphaResult.next === null && alphaResult.total === 3);

  const lowerGamma = (await search({ projectId: 'aaaa', query: 'gamma' })).structuredContent;
  check('a lowercase query ignores case', lowerGamma?.results?.length === 1 && lowerGamma.results[0].line === 2);
  const upperGamma = (await search({ projectId: 'aaaa', query: 'Gamma' })).structuredContent;
  check('a query with an uppercase letter is case sensitive', upperGamma?.results?.length === 1);
  const upperAlpha = (await search({ projectId: 'aaaa', query: 'ALPHA' })).structuredContent;
  check('uppercase only matches the uppercase line', upperAlpha?.results?.length === 1 && upperAlpha.results[0].line === 3);

  const shared = (await search({ projectId: 'bbbb', query: 'alpha' })).structuredContent;
  check('project with a shared folder searches it once', shared?.results?.length === 3, `got ${shared?.results?.length}`);

  const skipped = (await search({ projectId: 'aaaa', query: 'searchable' })).structuredContent;
  check('search_code skips node_modules and build output', skipped?.results?.length === 0);

  const capped = (await search({ projectId: 'aaaa', query: 'capmark' })).structuredContent;
  check('search_code caps hits per file', capped?.results?.length === 20, `got ${capped?.results?.length}`);

  const firstPage = (await search({ projectId: 'aaaa', query: 'needle' })).structuredContent;
  check('search_code pages at 200 hits', firstPage?.results?.length === 200, `got ${firstPage?.results?.length}`);
  check('search_code hands out a cursor', typeof firstPage.next === 'string' && firstPage.next.length > 0);
  const secondPage = (await search({ projectId: 'aaaa', query: 'needle', cursor: firstPage.next })).structuredContent;
  check('search_code continues from the cursor', secondPage?.results?.length === 20, `got ${secondPage?.results?.length}`);
  check('search_code reports the total once done', secondPage.done === true && secondPage.next === null && secondPage.total === 220);
  check('search_code keeps searchId across pages', typeof firstPage.searchId === 'string' && firstPage.searchId.length > 0 && secondPage.searchId === firstPage.searchId);
  check('search_code page payload stays small',
    Buffer.byteLength(JSON.stringify(firstPage)) < 256 * 1024);
  // 参数不合规会在协议层就被拒（客户端抛错），这里两种表现都算通过。
  let shortQueryRejected = false;
  try {
    shortQueryRejected = (await search({ projectId: 'aaaa', query: 'a' })).isError === true;
  } catch {
    shortQueryRejected = true;
  }
  check('search_code rejects a short query', shortQueryRejected);
  check('search_code rejects a bad cursor', (await search({ projectId: 'aaaa', query: 'alpha', cursor: 'nope' })).isError === true);
  check('search_code rejects an unknown project', (await search({ projectId: 'zzzz', query: 'alpha' })).isError === true);

  {
    const replace = async (args) => client.callTool({ name: 'replace_in_files', arguments: args });
    const revert = async (snapshotId) => client.callTool({ name: 'revert_replace', arguments: { snapshotId } });

    console.log('\nCross-project search and match options');
    const allWidget = (await search({ scope: 'all', query: 'widget' })).structuredContent;
    const allWidgetHits = allWidget?.results ?? [];
    check('cross-project search finds hits in both projects',
      allWidgetHits.some((h) => h.abs === planFile && h.projectId === 'aaaa')
      && allWidgetHits.some((h) => h.abs === betaReplaceFile && h.projectId === 'bbbb'));
    check('cross-project hits carry project and relative path',
      allWidgetHits.every((h) => h.project && h.rel)
      && allWidgetHits.find((h) => h.abs === betaReplaceFile)?.project === 'beta'
      && allWidgetHits.find((h) => h.abs === betaReplaceFile)?.rel === 'docs/replace-beta.md');
    check('cross-project search dedupes shared folders', allWidget?.total === 12, `got ${allWidget?.total}`);
    check('cross-project search returns searchId', typeof allWidget?.searchId === 'string' && allWidget.searchId.length > 0);
    check('scope all ignores an unknown projectId',
      (await search({ scope: 'all', projectId: 'zzzz', query: 'widget' })).structuredContent?.total === 12);

    const wordHits = (await search({ scope: 'all', query: 'widget', wholeWord: true })).structuredContent;
    check('whole-word search excludes subword matches',
      wordHits?.total === 10
      && wordHits.results.filter((h) => h.abs === planFile).length === 5,
      `total ${wordHits?.total} plan ${wordHits?.results?.filter((h) => h.abs === planFile).length}`);
    const caseHits = (await search({ scope: 'all', query: 'widget', caseSensitive: true })).structuredContent;
    check('explicit caseSensitive only matches lowercase', caseHits?.total === 10, `got ${caseHits?.total}`);
    const insensitiveHits = (await search({ scope: 'all', query: 'WIDGET', caseSensitive: false })).structuredContent;
    check('explicit caseSensitive=false ignores uppercase query', insensitiveHits?.total === 12, `got ${insensitiveHits?.total}`);
    const caseWordHits = (await search({ scope: 'all', query: 'widget', wholeWord: true, caseSensitive: true })).structuredContent;
    check('whole-word + caseSensitive combines flags', caseWordHits?.total === 8, `got ${caseWordHits?.total}`);

    const regexHits = (await search({
      scope: 'project', projectId: 'aaaa', query: 'widg[eE]t', regex: true, wholeWord: true,
    })).structuredContent;
    check('regex search with character class stays case-insensitive',
      regexHits?.total === 8, `got ${regexHits?.total}`);
    const badRegex = await search({ projectId: 'aaaa', query: '[unclosed', regex: true });
    check('search_code rejects invalid regex',
      badRegex.isError === true && (badRegex.content?.[0]?.text ?? '').includes('正则表达式无效'));

    const globInclude = (await search({
      scope: 'all', query: 'widget', wholeWord: true, glob: 'src/replace/**',
    })).structuredContent;
    check('glob include limits search to matching paths',
      globInclude?.total === 8 && globInclude.results.every((h) => h.abs.startsWith(path.join(projectA, 'src', 'replace'))),
      `got ${globInclude?.total}`);
    const globExclude = (await search({
      scope: 'all', query: 'widget', wholeWord: true, glob: '!**/nested/**',
    })).structuredContent;
    check('glob exclude drops matching paths',
      globExclude?.total === 9 && !globExclude.results.some((h) => h.abs === deepFile),
      `got ${globExclude?.total}`);
    const globMd = (await search({
      scope: 'all', query: 'widget', wholeWord: true, glob: '**/*.md',
    })).structuredContent;
    check('glob basename extension matches any depth', globMd?.total === 2, `got ${globMd?.total}`);
    const globCombo = (await search({
      scope: 'project', projectId: 'aaaa', query: 'widget', wholeWord: true, glob: 'src/**/*.txt, !**/nested/**',
    })).structuredContent;
    check('glob include + exclude combine',
      globCombo?.total === 7 && !globCombo.results.some((h) => h.abs === deepFile),
      `got ${globCombo?.total}`);

    console.log('\nGlobal replace');
    // Single hit replace + undo
    {
      const hitSearch = (await search({ projectId: 'aaaa', query: 'widget', wholeWord: true })).structuredContent;
      const firstHit = hitSearch.results.find((h) => h.abs === planFile && h.line === 1 && h.column === 1);
      const single = (await replace({
        scope: 'project',
        projectId: 'aaaa',
        query: 'widget',
        wholeWord: true,
        replaceWith: 'gadget',
        mode: 'single',
        abs: planFile,
        line: firstHit.line,
        column: firstHit.column,
        length: firstHit.length,
        searchId: hitSearch.searchId,
      })).structuredContent;
      check('single replace reports one file and one hit',
        single?.filesCount === 1 && single?.hitsCount === 1 && Boolean(single?.snapshotId),
        JSON.stringify(single));
      check('single replace changes only that hit',
        (await readFile(planFile, 'utf8')) === 'gadget widget WIDGET\nsubwidget widgetish widget\nwidget final\n');
      const undone = (await revert(single.snapshotId)).structuredContent;
      check('single replace undo restores file', undone?.restored?.[0]?.abs === planFile);
      check('single replace undo restores exact content', (await readFile(planFile, 'utf8')) === planOriginal);
      check('snapshot cannot be reverted twice', (await revert(single.snapshotId)).isError === true);
    }

    // Per-file replace (all occurrences in one file) + undo
    {
      const fileSearch = (await search({ projectId: 'aaaa', query: 'widget', wholeWord: true })).structuredContent;
      const fileReplace = (await replace({
        scope: 'project',
        projectId: 'aaaa',
        query: 'widget',
        wholeWord: true,
        replaceWith: 'gadget',
        mode: 'file',
        abs: planFile,
        searchId: fileSearch.searchId,
      })).structuredContent;
      check('file replace replaces every whole-word hit',
        fileReplace?.filesCount === 1 && fileReplace?.hitsCount === 5,
        JSON.stringify(fileReplace));
      check('file replace leaves subwords untouched',
        (await readFile(planFile, 'utf8')) === 'gadget gadget gadget\nsubwidget widgetish gadget\ngadget final\n');
      check('file replace undo restores content',
        (await revert(fileReplace.snapshotId)).structuredContent?.restored?.length === 1
        && (await readFile(planFile, 'utf8')) === planOriginal);
    }

    // Dry run, all-project replace, BOM/CRLF preservation, undo
    {
      const allSearch = (await search({ scope: 'all', query: 'widget', wholeWord: true })).structuredContent;
      const dry = (await replace({
        scope: 'all',
        query: 'widget',
        wholeWord: true,
        replaceWith: 'GADGET',
        mode: 'all',
        searchId: allSearch.searchId,
        dryRun: true,
      })).structuredContent;
      check('replace dryRun counts files and hits',
        dry?.dryRun === true && dry?.filesCount === 4 && dry?.hitsCount === 10 && dry?.skipped?.length === 0,
        JSON.stringify({ files: dry?.filesCount, hits: dry?.hitsCount, skipped: dry?.skipped }));
      check('replace dryRun returns expectedVersions', Object.keys(dry?.expectedVersions ?? {}).length === 4);
      check('replace dryRun does not write', (await readFile(planFile, 'utf8')) === planOriginal);
      const applied = (await replace({
        scope: 'all',
        query: 'widget',
        wholeWord: true,
        replaceWith: 'GADGET',
        mode: 'all',
        searchId: allSearch.searchId,
        expectedVersions: dry.expectedVersions,
        dryRun: false,
      })).structuredContent;
      check('all replace updates all matching files',
        applied?.filesCount === 4 && applied?.hitsCount === 10 && applied?.changedFiles?.length === 4,
        JSON.stringify({ files: applied?.filesCount, hits: applied?.hitsCount }));
      check('all replace writes project A content',
        (await readFile(planFile, 'utf8')) === 'GADGET GADGET GADGET\nsubwidget widgetish GADGET\nGADGET final\n'
        && (await readFile(deepFile, 'utf8')) === 'GADGET nested\n');
      check('all replace writes project B content',
        (await readFile(betaReplaceFile, 'utf8')) === '# Beta GADGET\nGADGET in beta\n');
      const crlfAfter = await readFile(crlfFile);
      const crlfExpected = Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from('GADGET one\r\nGADGET two\r\n', 'utf8'),
      ]);
      check('replace preserves UTF-8 BOM and CRLF', crlfAfter.equals(crlfExpected));
      const allUndo = (await revert(applied.snapshotId)).structuredContent;
      check('all replace undo restores all files', allUndo?.restored?.length === 4 && allUndo?.skipped?.length === 0);
      check('all replace undo restores BOM bytes', (await readFile(crlfFile)).equals(crlfOriginalBytes));
      check('all replace undo restores both projects',
        (await readFile(planFile, 'utf8')) === planOriginal
        && (await readFile(betaReplaceFile, 'utf8')) === betaReplaceOriginal);
    }

    // Glob + skipped paths
    {
      const scopedGlob = 'src/replace/plan.txt, docs/replace-beta.md';
      const globSearch = (await search({
        scope: 'all', query: 'widget', wholeWord: true, glob: scopedGlob,
      })).structuredContent;
      const globDry = (await replace({
        scope: 'all',
        query: 'widget',
        wholeWord: true,
        glob: scopedGlob,
        replaceWith: 'ITEM',
        mode: 'all',
        searchId: globSearch.searchId,
        skipPaths: [planFile],
        dryRun: true,
      })).structuredContent;
      check('replace skips listed paths and reports them',
        globDry?.filesCount === 1 && globDry?.hitsCount === 2
        && globDry?.skipped?.some((s) => s.abs === planFile && s.reason === 'skipped'),
        JSON.stringify({ files: globDry?.filesCount, hits: globDry?.hitsCount, skipped: globDry?.skipped }));
      const globApplied = (await replace({
        scope: 'all',
        query: 'widget',
        wholeWord: true,
        glob: scopedGlob,
        replaceWith: 'ITEM',
        mode: 'all',
        searchId: globSearch.searchId,
        dryRun: false,
      })).structuredContent;
      check('glob replace only touches included files',
        globApplied?.filesCount === 2 && globApplied?.hitsCount === 7
        && (await readFile(deepFile, 'utf8')) === deepOriginal
        && (await readFile(planFile, 'utf8')) === 'ITEM ITEM ITEM\nsubwidget widgetish ITEM\nITEM final\n'
        && (await readFile(betaReplaceFile, 'utf8')) === '# Beta ITEM\nITEM in beta\n');
      check('glob replace undo restores files',
        (await revert(globApplied.snapshotId)).structuredContent?.restored?.length === 2
        && (await readFile(planFile, 'utf8')) === planOriginal
        && (await readFile(betaReplaceFile, 'utf8')) === betaReplaceOriginal);
    }

    // Regex capture group replacement
    {
      const regexQuery = '(wid)(get) (one|two)';
      const regexSearch = (await search({
        projectId: 'aaaa', query: regexQuery, regex: true, glob: 'src/replace/crlf.txt',
      })).structuredContent;
      const regexApplied = (await replace({
        scope: 'project',
        projectId: 'aaaa',
        query: regexQuery,
        regex: true,
        glob: 'src/replace/crlf.txt',
        replaceWith: '$3:$1$2',
        mode: 'all',
        searchId: regexSearch.searchId,
      })).structuredContent;
      check('regex replace expands capture groups',
        regexApplied?.filesCount === 1 && regexApplied?.hitsCount === 2
        && (await readFile(crlfFile)).equals(Buffer.concat([
          Buffer.from([0xef, 0xbb, 0xbf]),
          Buffer.from('one:widget\r\ntwo:widget\r\n', 'utf8'),
        ])),
        JSON.stringify({ files: regexApplied?.filesCount, hits: regexApplied?.hitsCount }));
      check('regex replace undo restores file',
        (await revert(regexApplied.snapshotId)).structuredContent?.restored?.length === 1
        && (await readFile(crlfFile)).equals(crlfOriginalBytes));
    }

    // External modification detection and reporting
    {
      await writeFile(mutableFile, mutableOriginal, 'utf8');
      const markerSearch = (await search({
        projectId: 'aaaa', query: 'marker', glob: 'src/replace/mutable.txt',
      })).structuredContent;
      check('marker fixture searchable', markerSearch?.total === 1 && markerSearch.results[0].project === 'alpha');
      await writeFile(mutableFile, 'marker changed externally\n', 'utf8');
      const dryModified = (await replace({
        scope: 'project',
        projectId: 'aaaa',
        query: 'marker',
        glob: 'src/replace/mutable.txt',
        replaceWith: 'MARKER',
        mode: 'all',
        searchId: markerSearch.searchId,
        dryRun: true,
      })).structuredContent;
      check('dryRun reports externally modified file as skipped',
        dryModified?.filesCount === 0 && dryModified?.hitsCount === 0
        && dryModified?.skipped?.some((s) => s.abs === mutableFile && s.reason === 'modified'),
        JSON.stringify(dryModified?.skipped));
      const freshSearch = (await search({
        projectId: 'aaaa', query: 'marker', glob: 'src/replace/mutable.txt',
      })).structuredContent;
      await writeFile(mutableFile, 'marker changed twice\n', 'utf8');
      const realModified = (await replace({
        scope: 'project',
        projectId: 'aaaa',
        query: 'marker',
        glob: 'src/replace/mutable.txt',
        replaceWith: 'MARKER',
        mode: 'all',
        searchId: freshSearch.searchId,
        dryRun: false,
      })).structuredContent;
      check('replace skips externally modified file instead of overwriting',
        realModified?.filesCount === 0 && realModified?.snapshotId === null
        && realModified?.skipped?.some((s) => s.abs === mutableFile && s.reason === 'modified')
        && (await readFile(mutableFile, 'utf8')) === 'marker changed twice\n',
        JSON.stringify(realModified?.skipped));
      const mismatch = (await replace({
        scope: 'project',
        projectId: 'aaaa',
        query: 'marker',
        glob: 'src/replace/mutable.txt',
        replaceWith: 'MARKER',
        mode: 'all',
        expectedVersions: { [mutableFile]: '0'.repeat(64) },
        dryRun: false,
      })).structuredContent;
      check('replace rejects stale expectedVersion',
        mismatch?.filesCount === 0
        && mismatch?.skipped?.some((s) => s.abs === mutableFile && s.reason === 'modified')
        && (await readFile(mutableFile, 'utf8')) === 'marker changed twice\n');
      await writeFile(mutableFile, mutableOriginal, 'utf8');
    }

    // Undo skips files edited after replace
    {
      const undoSearch = (await search({ projectId: 'aaaa', query: 'widget', wholeWord: true })).structuredContent;
      const applied = (await replace({
        scope: 'project',
        projectId: 'aaaa',
        query: 'widget',
        wholeWord: true,
        replaceWith: 'GADGET',
        mode: 'all',
        searchId: undoSearch.searchId,
      })).structuredContent;
      check('project replace modifies three files', applied?.filesCount === 3 && applied?.hitsCount === 8,
        JSON.stringify({ files: applied?.filesCount, hits: applied?.hitsCount }));
      await writeFile(planFile, 'external edit after replace\n', 'utf8');
      const partialUndo = (await revert(applied.snapshotId)).structuredContent;
      check('undo skips externally modified file and restores the rest',
        partialUndo?.restored?.length === 2
        && partialUndo?.skipped?.some((s) => s.abs === planFile && s.reason === 'modified')
        && (await readFile(planFile, 'utf8')) === 'external edit after replace\n'
        && (await readFile(deepFile, 'utf8')) === deepOriginal
        && (await readFile(crlfFile)).equals(crlfOriginalBytes),
        JSON.stringify({ restored: partialUndo?.restored?.length, skipped: partialUndo?.skipped }));
      await writeFile(planFile, planOriginal, 'utf8');
    }

    // Replace sandbox and validation
    {
      const outsideReplace = path.join(fakeHome, 'outside-replace.txt');
      await writeFile(outsideReplace, 'widget outside\n', 'utf8');
      check('replace blocks paths outside projects',
        (await replace({ mode: 'file', abs: outsideReplace, query: 'widget', replaceWith: 'x' })).isError === true);
      check('replace rejects unknown project',
        (await replace({ scope: 'project', projectId: 'zzzz', query: 'widget', replaceWith: 'x' })).isError === true);
      const badReplaceRegex = await replace({
        scope: 'project', projectId: 'aaaa', query: '[bad', regex: true, replaceWith: 'x',
      });
      check('replace rejects invalid regex',
        badReplaceRegex.isError === true && (badReplaceRegex.content?.[0]?.text ?? '').includes('正则表达式无效'));
      const binaryReplace = (await replace({
        mode: 'file', abs: path.join(projectA, 'binary.bin'), query: 'widget', replaceWith: 'x',
      })).structuredContent;
      check('replace skips binary files',
        binaryReplace?.filesCount === 0 && binaryReplace?.skipped?.some((s) => s.reason === 'invalid'));
      check('revert rejects unknown snapshot', (await revert('missing-snapshot')).isError === true);
    }
  }

  console.log('\nLSP outline, navigation and diagnostics');
  {
    const lspSample = path.join(projectA, 'src', 'lsp-sample.ts');
    const otherTs = path.join(projectA, 'src', 'other.ts');
    const demoPy = path.join(projectA, 'src', 'demo.py');
    const guideMd = path.join(projectA, 'src', 'lsp-guide.md');

    const statusAll = (await client.callTool({ name: 'lsp_status', arguments: {} })).structuredContent;
    check('lsp_status detects typescript server from env',
      statusAll?.languages?.typescript?.available === true && statusAll.languages.typescript.source === 'env',
      JSON.stringify(statusAll?.languages?.typescript));
    check('lsp_status reports install hints',
      String(statusAll?.languages?.typescript?.installHint || '').includes('typescript-language-server')
      && String(statusAll?.languages?.python?.installHint || '').includes('pyright'));
    check('lsp_status marks installable languages',
      ['typescript', 'python', 'vue', 'go', 'rust'].every((key) => statusAll?.languages?.[key]?.installable === true));
    const tsStatus = (await client.callTool({ name: 'lsp_status', arguments: { abs: lspSample } })).structuredContent;
    check('lsp_status identifies typescript file',
      tsStatus?.file?.supportedLsp === true && tsStatus.file.key === 'typescript' && tsStatus.file.languageId === 'typescript');
    const pyStatus = (await client.callTool({ name: 'lsp_status', arguments: { abs: demoPy } })).structuredContent;
    check('lsp_status identifies python file', pyStatus?.file?.key === 'python');

    const sampleText = 'export function sampleFn() {\n  return 1;\n}\nexport class SampleClass {}\n';
    const outline = (await client.callTool({
      name: 'lsp_document_symbols',
      arguments: { abs: lspSample, text: sampleText },
    })).structuredContent;
    check('lsp_document_symbols uses LSP when available',
      outline?.lsp === true && outline?.source === 'lsp'
      && outline.symbols.map((s) => s.name).join(',') === 'sampleFn,SampleClass',
      JSON.stringify(outline));
    check('outline result carries language and install metadata',
      outline?.language === 'typescript'
      && outline?.languageLabel === 'TypeScript / JavaScript'
      && outline?.installable === true,
      JSON.stringify({ language: outline?.language, label: outline?.languageLabel, installable: outline?.installable }));

    const mdOutline = (await client.callTool({
      name: 'lsp_document_symbols',
      arguments: { abs: guideMd, text: '# Sample Heading\n\n## Details\n' },
    })).structuredContent;
    check('lsp_document_symbols falls back to built-in outline',
      mdOutline?.lsp === false && mdOutline?.source === 'fallback'
      && mdOutline?.installable === false
      && mdOutline.symbols.some((s) => s.name === 'Sample Heading' && s.kind === 'heading'),
      JSON.stringify(mdOutline));

    const pyOutline = (await client.callTool({
      name: 'lsp_document_symbols',
      arguments: { abs: demoPy, text: 'class Demo:\n    def run(self):\n        return 1\n' },
    })).structuredContent;
    check('missing language server degrades to fallback outline with install hint',
      pyOutline?.lsp === false && pyOutline?.source === 'fallback'
      && String(pyOutline?.installHint || '').includes('pyright')
      && pyOutline?.language === 'python'
      && pyOutline?.languageLabel === 'Python'
      && pyOutline?.installable === true
      && pyOutline.symbols.some((s) => s.name === 'Demo' && s.children.some((c) => c.name === 'run')),
      JSON.stringify(pyOutline));

    const dirtyText = 'export function sampleFn() {\n  // DIRTY_MARKER\n  return 1;\n}\n';
    const syncOpen = (await client.callTool({
      name: 'lsp_sync',
      arguments: { abs: lspSample, action: 'open', text: dirtyText },
    })).structuredContent;
    check('lsp_sync open reaches language server', syncOpen?.lsp === true, JSON.stringify(syncOpen));

    const hoverDirty = (await client.callTool({
      name: 'lsp_hover',
      arguments: { abs: lspSample, line: 2, column: 3 },
    })).structuredContent;
    check('lsp_hover reflects unsaved editor buffer',
      hoverDirty?.lsp === true && hoverDirty?.hover?.text === `len=${dirtyText.length} dirty=yes`,
      JSON.stringify(hoverDirty));

    const changedText = 'export function sampleFn() {\n  return 1;\n}\n';
    const syncChange = (await client.callTool({
      name: 'lsp_sync',
      arguments: { abs: lspSample, action: 'change', text: changedText },
    })).structuredContent;
    check('lsp_sync change reaches language server', syncChange?.lsp === true);
    const hoverClean = (await client.callTool({
      name: 'lsp_hover',
      arguments: { abs: lspSample, line: 1, column: 3, text: changedText },
    })).structuredContent;
    check('lsp_hover updates after buffer change',
      hoverClean?.lsp === true && hoverClean?.hover?.text === `len=${changedText.length} dirty=no`,
      JSON.stringify(hoverClean));

    const definition = (await client.callTool({
      name: 'lsp_definition',
      arguments: { abs: lspSample, line: 1, column: 3, text: changedText },
    })).structuredContent;
    check('lsp_definition returns cross-file location',
      definition?.lsp === true && definition.locations?.length === 1
      && definition.locations[0].abs === otherTs
      && definition.locations[0].line === 1
      && String(definition.locations[0].text || '').includes('targetSymbol'),
      JSON.stringify(definition));

    const references = (await client.callTool({
      name: 'lsp_references',
      arguments: { abs: lspSample, line: 1, column: 3, text: changedText },
    })).structuredContent;
    check('lsp_references returns locations across files',
      references?.lsp === true && references.references?.length === 2
      && references.references.some((loc) => loc.abs === otherTs),
      JSON.stringify(references));

    const mdHover = (await client.callTool({
      name: 'lsp_hover',
      arguments: { abs: guideMd, line: 1, column: 1 },
    })).structuredContent;
    check('lsp_hover reports unavailable for non-LSP language',
      mdHover?.lsp === false && mdHover?.hover === null);

    const errorText = 'export function sampleFn() {\n  ERR_TOKEN\n  return 1;\n}\n';
    await client.callTool({ name: 'lsp_sync', arguments: { abs: lspSample, action: 'change', text: errorText } });
    const diag = (await client.callTool({
      name: 'lsp_diagnostics',
      arguments: { abs: lspSample, text: errorText, waitMs: 1200 },
    })).structuredContent;
    check('lsp_diagnostics returns error from server',
      diag?.lsp === true && diag.diagnostics?.length >= 1
      && diag.diagnostics[0].severity === 'error'
      && String(diag.diagnostics[0].message).includes('mock error token')
      && diag.diagnostics[0].line === 2,
      JSON.stringify(diag));
    const allDiag = (await client.callTool({ name: 'lsp_diagnostics', arguments: { all: true } })).structuredContent;
    check('lsp_diagnostics all aggregates published diagnostics',
      allDiag?.diagnostics?.some((d) => d.abs === lspSample && d.severity === 'error'),
      JSON.stringify(allDiag));

    const cleanText = 'export function sampleFn() {\n  return 1;\n}\n';
    await client.callTool({ name: 'lsp_sync', arguments: { abs: lspSample, action: 'change', text: cleanText } });
    const diagClean = (await client.callTool({
      name: 'lsp_diagnostics',
      arguments: { abs: lspSample, text: cleanText, waitMs: 1200 },
    })).structuredContent;
    check('lsp_diagnostics clears after fix',
      diagClean?.lsp === true && diagClean.diagnostics?.length === 0,
      JSON.stringify(diagClean));

    const saveRes = (await client.callTool({
      name: 'lsp_sync',
      arguments: { abs: lspSample, action: 'save', text: cleanText },
    })).structuredContent;
    check('lsp_sync save accepted', saveRes?.lsp === true);
    const closeRes = (await client.callTool({
      name: 'lsp_sync',
      arguments: { abs: lspSample, action: 'close' },
    })).structuredContent;
    check('lsp_sync close accepted', closeRes?.lsp === true);

    const outsideLsp = path.join(fakeHome, 'outside-lsp.ts');
    await writeFile(outsideLsp, 'export const x = 1;\n', 'utf8');
    check('lsp_status blocks paths outside projects',
      (await client.callTool({ name: 'lsp_status', arguments: { abs: outsideLsp } })).isError === true);
    check('lsp_sync blocks paths outside projects',
      (await client.callTool({ name: 'lsp_sync', arguments: { abs: outsideLsp, action: 'open', text: 'x' } })).isError === true);
    check('lsp_hover blocks paths outside projects',
      (await client.callTool({ name: 'lsp_hover', arguments: { abs: outsideLsp, line: 1, column: 1 } })).isError === true);
    check('lsp_install_server rejects unsupported files',
      (await client.callTool({ name: 'lsp_install_server', arguments: { abs: guideMd } })).isError === true);
    check('lsp_install_server rejects a mismatched language',
      (await client.callTool({ name: 'lsp_install_server', arguments: { abs: lspSample, language: 'rust' } })).isError === true);
    check('lsp_install_server reports an already available server',
      (await client.callTool({ name: 'lsp_install_server', arguments: { abs: lspSample, language: 'typescript' } })).structuredContent?.alreadyInstalled === true);
    check('lsp_install_server blocks paths outside projects',
      (await client.callTool({ name: 'lsp_install_server', arguments: { abs: outsideLsp, language: 'typescript' } })).isError === true);

    // Alias imports (`@/xxx`) must resolve via built-in rules without editing project configs.
    {
      const aliasRoot = path.join(fakeHome, 'alias-proj');
      await mkdir(path.join(aliasRoot, 'src', 'utils'), { recursive: true });
      await mkdir(path.join(aliasRoot, 'src', 'components'), { recursive: true });
      await writeFile(path.join(aliasRoot, 'vue.config.js'), [
        "const path = require('path');",
        "function resolve(dir) { return path.join(__dirname, dir); }",
        "module.exports = { configureWebpack: { resolve: { alias: { '@': resolve('src') } } } };",
      ].join('\n'), 'utf8');
      const reqFile = path.join(aliasRoot, 'src', 'utils', 'request.js');
      await writeFile(reqFile, '// request module\nexport function request() { return 1; }\n', 'utf8');
      const compFile = path.join(aliasRoot, 'src', 'components', 'DemoComp.vue');
      await writeFile(compFile, '<template><div/></template>\n<script>\nexport default {}\n</script>\n', 'utf8');
      // Add alias-proj to a registered project's folders so lspContextFor accepts it
      await writeProject('cccc', 'alias', [aliasRoot]);

      const importer = path.join(aliasRoot, 'src', 'main.js');
      const code = "import request from '@/utils/request'\nimport DemoComp from '@/components/DemoComp.vue'\n";
      await writeFile(importer, code, 'utf8');

      // 1. Ctrl+Click on '@/utils/request' string
      const colPath = code.indexOf('@/utils/request') + 4;
      const defPath = (await client.callTool({
        name: 'lsp_definition',
        arguments: { abs: importer, line: 1, column: colPath, text: code },
      })).structuredContent;
      check('lsp_definition resolves @/ alias to target file without LSP config',
        defPath?.locations?.[0]?.abs === reqFile,
        JSON.stringify(defPath));

      // 2. Click on imported default symbol `request` on usage line
      const usageLine = code + '\nrequest();\n';
      const defSym = (await client.callTool({
        name: 'lsp_definition',
        arguments: { abs: importer, line: 4, column: 2, text: usageLine },
      })).structuredContent;
      check('lsp_definition resolves imported binding symbol usage via alias',
        defSym?.locations?.[0]?.abs === reqFile,
        JSON.stringify(defSym));

      // 3. Vue component alias jump
      const colVue = code.indexOf('@/components/DemoComp.vue') + 5;
      const defVue = (await client.callTool({
        name: 'lsp_definition',
        arguments: { abs: importer, line: 2, column: colVue, text: code },
      })).structuredContent;
      check('lsp_definition resolves @/ path to .vue component',
        defVue?.locations?.[0]?.abs === compFile,
        JSON.stringify(defVue));
    }
  }

  console.log('\nRead / save via absolute path');
  const readResult = (await client.callTool({ name: 'read_file', arguments: { abs: readmePath } })).structuredContent;
  check('reads content', readResult.content === '# Project A\n');
  check('version hash 64 chars', /^[0-9a-f]{64}$/.test(readResult.version));
  check('abs in result', readResult.abs === readmePath);

  const vueRead = (await client.callTool({ name: 'read_file', arguments: { abs: vuePath } })).structuredContent;
  const jsRead = (await client.callTool({ name: 'read_file', arguments: { abs: jsPath } })).structuredContent;
  check('reads vue file', vueRead.content.includes('<template>'));
  check('reads js file', jsRead.content.includes('export default'));

  const bigRead = (await client.callTool({ name: 'read_file', arguments: { abs: bigPath } })).structuredContent;
  check('reads a file above 1 MB', bigRead.content.length === 3_000_000);
  const hugeRead = await client.callTool({ name: 'read_file', arguments: { abs: hugePath } });
  check('refuses a file above 8 MB', hugeRead.isError === true);

  console.log('\nEncoding and odd files');
  const emptyRead = (await client.callTool({ name: 'read_file', arguments: { abs: path.join(projectA, 'empty.txt') } })).structuredContent;
  check('reads an empty file', emptyRead.content === '');
  check('empty file reports zero bytes', emptyRead.bytes === 0, String(emptyRead.bytes));

  const licenseRead = (await client.callTool({ name: 'read_file', arguments: { abs: path.join(projectA, 'LICENSE') } })).structuredContent;
  check('reads a file without an extension', licenseRead.content === 'MIT\n');
  const datRead = (await client.callTool({ name: 'read_file', arguments: { abs: path.join(projectA, 'notes.dat') } })).structuredContent;
  check('reads an unknown extension as text', datRead.content === 'plain text\n');

  const bomRead = (await client.callTool({ name: 'read_file', arguments: { abs: path.join(projectA, 'bom.txt') } })).structuredContent;
  check('decodes UTF-8 with a BOM cleanly', bomRead.content === 'hi\n', JSON.stringify(bomRead.content));

  const latin1Read = await client.callTool({ name: 'read_file', arguments: { abs: path.join(projectA, 'latin1.txt') } });
  check('refuses invalid UTF-8 instead of mojibake', latin1Read.isError === true && (latin1Read.content?.[0]?.text ?? '').includes('UTF-8'), latin1Read.content?.[0]?.text);
  const nulRead = await client.callTool({ name: 'read_file', arguments: { abs: path.join(projectA, 'null-bytes.bin') } });
  check('refuses NUL bytes even with a .txt name', nulRead.isError === true && (nulRead.content?.[0]?.text ?? '').includes('二进制'), nulRead.content?.[0]?.text);


  console.log('\nEnvironment files and binary previews');
  {
    const dir = path.join(projectA, 'preview-fixtures');
    await mkdir(dir, { recursive: true });
    const call = (name, args) => client.callTool({ name, arguments: args });
    const names = ['.env', '.env.development', '.env.production', '.env.local', '.env.development.local', '.env.example'];
    for (const name of names) await writeFile(path.join(dir, name), 'VITE_SAMPLE=demo\n中文=正常\n', 'utf8');
    const binary = Buffer.alloc(4100);
    for (let i = 0; i < binary.length; i++) binary[i] = i % 256;
    await writeFile(path.join(dir, 'sample.bin'), binary);
    await writeFile(path.join(dir, 'extensionless-binary'), Buffer.from([0, 255, 1]));
    await writeFile(path.join(dir, 'custom.astro'), '<h1>hello</h1>\n');
    await writeFile(path.join(dir, 'empty.dat'), '');
    const { truncate } = await import('node:fs/promises');
    await writeFile(path.join(dir, 'large.bin'), '');
    await truncate(path.join(dir, 'large.bin'), 8_000_001);
    try {
      const listing = (await call('list_dir', { abs: dir })).structuredContent;
      const entries = new Map((listing?.items ?? []).map(i => [path.basename(i.abs), i]));
      for (const name of names) {
        const abs = path.join(dir, name);
        const entry = entries.get(name);
        const doc = (await call('read_file', { abs, preview: true })).structuredContent;
        check('environment file opens: ' + name,
          entry?.readable === true && entry.kind === 'text' && doc?.content === 'VITE_SAMPLE=demo\n中文=正常\n');
      }
      const envAbs = path.join(dir, '.env.development');
      const envDoc = (await call('read_file', { abs: envAbs, preview: true })).structuredContent;
      const saved = await call('save_file', { abs: envAbs, content: 'VITE_SAMPLE=changed\n', expectedVersion: envDoc.version });
      check('environment file can still be saved', !saved.isError && await readFile(envAbs, 'utf8') === 'VITE_SAMPLE=changed\n');

      const binAbs = path.join(dir, 'sample.bin');
      const pages = [];
      for (const binaryOffset of [0, 2048, 4096]) {
        pages.push((await call('read_file', { abs: binAbs, preview: true, ...(binaryOffset ? { binaryOffset } : {}) })).structuredContent);
      }
      check('binary preview returns paged raw bytes',
        pages.every(p => p?.kind === 'binary' && p.bytes === binary.length && p.version === '')
        && Buffer.concat(pages.map(p => Buffer.from(p.base64, 'base64'))).equals(binary));
      check('binary file remains unchanged', (await readFile(binAbs)).equals(binary));
      check('default read_file still refuses binary', (await call('read_file', { abs: binAbs })).isError === true);
      for (const abs of [path.join(dir, 'extensionless-binary'), path.join(projectA, 'latin1.txt')]) {
        check('non-UTF-8 file opens as binary preview: ' + path.basename(abs),
          (await call('read_file', { abs, preview: true })).structuredContent?.kind === 'binary');
      }
      const custom = (await call('read_file', { abs: path.join(dir, 'custom.astro'), preview: true })).structuredContent;
      check('unknown extension UTF-8 opens as text', entries.get('custom.astro')?.readable === true && custom?.content === '<h1>hello</h1>\n' && !custom.kind);
      const empty = (await call('read_file', { abs: path.join(dir, 'empty.dat'), preview: true })).structuredContent;
      check('empty unknown file opens as text', empty?.content === '' && !empty.kind);
      check('oversized binary remains blocked', entries.get('large.bin')?.readable === false
        && (await call('read_file', { abs: path.join(dir, 'large.bin'), preview: true })).isError === true);
      for (const args of [{ abs: '/etc/passwd', preview: true }, { abs: '/etc/passwd', preview: true, binaryOffset: 0 }]) {
        check('binary preview enforces project sandbox', (await call('read_file', args)).isError === true);
      }
      check('invalid binary offset is rejected',
        (await call('read_file', { abs: binAbs, preview: true, binaryOffset: 99999 })).isError === true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }


  console.log('\nGit gutter baseline');
  {
    const dir = path.join(projectA, 'gutter-repo');
    await mkdir(dir, { recursive: true });
    const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'pipe' }).toString();
    const call = (name, args) => client.callTool({ name, arguments: args });
    try {
      git('init', '-q');
      git('config', 'user.email', 't@t');
      git('config', 'user.name', 't');
      await writeFile(path.join(dir, 'a.txt'), 'one\ntwo\n', 'utf8');
      git('add', 'a.txt');
      git('commit', '-qm', 'init');
      await writeFile(path.join(dir, 'a.txt'), 'one\nTWO\n', 'utf8');
      git('add', 'a.txt');
      await writeFile(path.join(dir, 'a.txt'), 'one\nTWO\nthree\n', 'utf8');
      const base = (await call('git_gutter_baseline', { abs: path.join(dir, 'a.txt') })).structuredContent;
      check('gutter baseline returns index and HEAD content',
        base?.enabled === true && base.index === 'one\nTWO\n' && base.head === 'one\ntwo\n', JSON.stringify(base));
      await writeFile(path.join(dir, 'new.txt'), 'n\n', 'utf8');
      const untracked = (await call('git_gutter_baseline', { abs: path.join(dir, 'new.txt') })).structuredContent;
      check('untracked file has no gutter baseline', untracked?.enabled === false && untracked.reason === 'untracked', JSON.stringify(untracked));
      await writeFile(path.join(dir, '.gitignore'), 'ign.txt\n', 'utf8');
      await writeFile(path.join(dir, 'ign.txt'), 'i\n', 'utf8');
      const ign = (await call('git_gutter_baseline', { abs: path.join(dir, 'ign.txt') })).structuredContent;
      check('ignored file has no gutter baseline', ign?.enabled === false && ign.reason === 'ignored', JSON.stringify(ign));
      await writeFile(path.join(dir, 'bin.dat'), Buffer.from([0, 1, 2, 3]));
      git('add', 'bin.dat');
      const bin = (await call('git_gutter_baseline', { abs: path.join(dir, 'bin.dat') })).structuredContent;
      check('binary file has no gutter baseline', bin?.enabled === false && bin.reason === 'binary', JSON.stringify(bin));
      const outside = await call('git_gutter_baseline', { abs: '/etc/passwd' });
      check('gutter baseline enforces project sandbox', outside.isError === true);
      const nogitDir = await mkdtemp(path.join(os.tmpdir(), 'elf-nogit-'));
      await writeFile(path.join(nogitDir, 'plain.txt'), 'p\n', 'utf8');
      // Ask the helper directly: the tool only accepts paths inside registered projects.
      const { gitGutterBaseline } = await import('../src/git.mjs');
      const nogit = await gitGutterBaseline(path.join(nogitDir, 'plain.txt'), [nogitDir]);
      check('file outside a git repo reports no baseline', nogit?.enabled === false && nogit.reason === 'no-repo', JSON.stringify(nogit));
      await rm(nogitDir, { recursive: true, force: true });
    } catch (error) {
      check('git gutter baseline fixture', false, String(error?.message || error));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  console.log('\nImage preview');
  const imageRead = (await client.callTool({ name: 'read_image', arguments: { abs: pngPath } })).structuredContent;
  check('read_image returns png mime', imageRead.mime === 'image/png', imageRead.mime);
  check('read_image reports byte size', imageRead.bytes === 6, String(imageRead.bytes));
  check('read_image base64 round-trips', Buffer.from(imageRead.base64, 'base64').equals(await readFile(pngPath)));

  const svgRead = (await client.callTool({ name: 'read_image', arguments: { abs: svgAssetPath } })).structuredContent;
  check('read_image serves svg for README assets', svgRead.mime === 'image/svg+xml', svgRead.mime);

  const textAsImage = await client.callTool({ name: 'read_image', arguments: { abs: readmePath } });
  check('read_image refuses non-images', textAsImage.isError === true);

  const hugeImage = await client.callTool({ name: 'read_image', arguments: { abs: path.join(projectA, 'huge.png') } });
  check('read_image refuses oversized images', hugeImage.isError === true);

  const imageAsText = await client.callTool({ name: 'read_file', arguments: { abs: pngPath } });
  check('read_file still refuses images', imageAsText.isError === true);

  console.log('\nRemote images');
  for (const [label, url] of [
    ['non-http url', 'file:///etc/passwd'],
    ['loopback ip', 'http://127.0.0.1:1/logo.png'],
    ['localhost', 'http://localhost/logo.png'],
    ['private ip', 'http://192.168.1.10/logo.png'],
    ['malformed url', 'not a url'],
  ]) {
    const result = await client.callTool({ name: 'read_remote_image', arguments: { url } });
    check(`read_remote_image rejects ${label}`, result.isError === true);
  }

  const saveResult = (await client.callTool({ name: 'save_file', arguments: {
    abs: readmePath,
    content: '# Updated\n',
    expectedVersion: readResult.version,
  } })).structuredContent;
  check('saves new content', (await readFile(readmePath, 'utf8')) === '# Updated\n');
  check('fresh version after save', saveResult.version !== readResult.version);

  let conflictError = false;
  const conflictResult = await client.callTool({ name: 'save_file', arguments: {
    abs: readmePath, content: 'stale\n', expectedVersion: readResult.version,
  } });
  check('stale write rejected', conflictResult.isError === true);
  check('stale write did not modify file', (await readFile(readmePath, 'utf8')) === '# Updated\n');

  console.log('\nCreate');
  const newPath = path.join(projectA, 'notes', 'todo.md');
  const createResult = (await client.callTool({ name: 'create_file', arguments: { abs: newPath, content: '- item\n' } })).structuredContent;
  check('creates nested file', createResult.abs === newPath, createResult.abs);
  check('writes initial content', (await readFile(newPath, 'utf8')) === '- item\n');

  let dupError = false;
  const dupResult = await client.callTool({ name: 'create_file', arguments: { abs: newPath } });
  check('refuses to overwrite', dupResult.isError === true);

  console.log('\nTree mutations');
  const newDir = path.join(projectA, 'notes', 'nested');
  const mkdirResult = await client.callTool({ name: 'create_dir', arguments: { abs: newDir } });
  check('creates directory', mkdirResult.isError !== true);
  const renamed = path.join(projectA, 'notes', 'renamed.md');
  const renameResult = await client.callTool({ name: 'rename_path', arguments: { abs: newPath, nextAbs: renamed } });
  check('renames file', renameResult.isError !== true && (await readFile(renamed, 'utf8')) === '- item\n');
  const moved = path.join(newDir, 'renamed.md');
  const moveResult = await client.callTool({ name: 'move_path', arguments: { abs: renamed, targetDir: newDir } });
  check('moves file', moveResult.isError !== true && (await readFile(moved, 'utf8')) === '- item\n');
  const deleteResult = await client.callTool({ name: 'delete_path', arguments: { abs: newDir } });
  check('deletes directory recursively', deleteResult.isError !== true);
  let deletedExists = true;
  try { await stat(newDir); } catch { deletedExists = false; }
  check('deleted directory is gone', !deletedExists);
  console.log('\nSandbox');
  const outside = path.join(fakeHome, 'outside.txt');
  await writeFile(outside, 'nope\n', 'utf8');
  const outsideMutation = await client.callTool({ name: 'delete_path', arguments: { abs: outside } });
  check('delete outside projects rejected', outsideMutation.isError === true);

  const outsideRead = await client.callTool({ name: 'read_file', arguments: { abs: outside } });
  check('blocks file outside any project', outsideRead.isError === true, outsideRead.content?.[0]?.text);

  const outsideImage = path.join(fakeHome, 'outside.png');
  await writeFile(outsideImage, Buffer.from([1, 2, 3]));
  const outsideImageRead = await client.callTool({ name: 'read_image', arguments: { abs: outsideImage } });
  check('read_image blocks files outside any project', outsideImageRead.isError === true);

  for (const bad of ['../escape.txt', 'relative.txt', 'C:/Windows/win.ini']) {
    const badResult = await client.callTool({ name: 'read_file', arguments: { abs: bad } });
    check(`blocks ${bad}`, badResult.isError === true);
  }

  // Saving outside any project root is also blocked.
  const outsideSave = await client.callTool({ name: 'save_file', arguments: {
    abs: outside, content: 'x\n', expectedVersion: 'a'.repeat(64),
  } });
  check('save outside projects rejected', outsideSave.isError === true);

  console.log('\nGit (project A)');
  const alphaGitFolder = all.groups.find((g) => g.name === 'alpha')?.folders?.[0];
  if (alphaGitFolder?.git?.repoRoot && gitAvailable) {
    check('load_all includes git on alpha', alphaGitFolder.git.branch.length > 0);
    await writeFile(readmePath, '# Dirty\n', 'utf8');
    const st = (await client.callTool({ name: 'git_status', arguments: { repoRoot: alphaGitFolder.git.repoRoot } })).structuredContent;
    check('git_status dirty after edit', (st.changes?.length ?? 0) >= 1);
    await client.callTool({ name: 'git_stage', arguments: { repoRoot: alphaGitFolder.git.repoRoot, paths: [readmePath] } });
    const st2 = (await client.callTool({ name: 'git_status', arguments: { repoRoot: alphaGitFolder.git.repoRoot } })).structuredContent;
    check('git_stage marks staged', st2.changes?.some((c) => c.abs === readmePath && c.index !== ' '));
    await client.callTool({ name: 'git_commit', arguments: { repoRoot: alphaGitFolder.git.repoRoot, message: 'test commit' } });
    const st3 = (await client.callTool({ name: 'git_status', arguments: { repoRoot: alphaGitFolder.git.repoRoot } })).structuredContent;
    check('git commit removes committed file from changes', !st3.changes?.some((c) => c.abs === readmePath));
    const log = (await client.callTool({ name: 'git_log', arguments: { repoRoot: alphaGitFolder.git.repoRoot, limit: 5 } })).structuredContent;
    check('git_log returns commits', (log.commits?.length ?? 0) >= 2);

    // Remote sync, ahead/behind, fetch and pull feedback end-to-end with a local bare remote.
    const remoteBare = path.join(fakeHome, 'remote-origin.git');
    const peerClone = path.join(fakeHome, 'peer-clone');
    gitExec(fakeHome, ['init', '--bare', remoteBare]);
    const localBranch = (await client.callTool({ name: 'git_status', arguments: { repoRoot: alphaGitFolder.git.repoRoot } })).structuredContent.branch;
    gitExec(projectA, ['remote', 'add', 'origin', remoteBare]);
    gitExec(projectA, ['push', '-u', 'origin', localBranch]);

    const synced = (await client.callTool({ name: 'git_status', arguments: { repoRoot: alphaGitFolder.git.repoRoot } })).structuredContent;
    check('git_status reports upstream and zero behind when synced',
      synced.upstream === `origin/${localBranch}` && synced.hasRemote === true && synced.behind === 0 && synced.ahead === 0,
      JSON.stringify({ upstream: synced.upstream, ahead: synced.ahead, behind: synced.behind }));

    const cleanPull = (await client.callTool({ name: 'git_pull', arguments: { repoRoot: alphaGitFolder.git.repoRoot } })).structuredContent;
    check('git_pull when already up-to-date reports upToDate=true and summary',
      cleanPull.upToDate === true && cleanPull.pulled === false && /已是最新/.test(cleanPull.summary || ''),
      JSON.stringify(cleanPull));

    // Peer pushes two commits to origin so the local repo falls behind.
    gitExec(fakeHome, ['clone', remoteBare, peerClone]);
    gitExec(peerClone, ['config', 'user.email', 'peer@test.local']);
    gitExec(peerClone, ['config', 'user.name', 'Peer']);
    await writeFile(path.join(peerClone, 'remote-1.txt'), 'from remote 1\n', 'utf8');
    gitExec(peerClone, ['add', 'remote-1.txt']);
    gitExec(peerClone, ['commit', '-m', 'remote commit 1']);
    await writeFile(path.join(peerClone, 'remote-2.txt'), 'from remote 2\n', 'utf8');
    gitExec(peerClone, ['add', 'remote-2.txt']);
    gitExec(peerClone, ['commit', '-m', 'remote commit 2']);
    gitExec(peerClone, ['push']);

    // Before fetch, local refs still show 0 behind (no automatic pull).
    const preFetch = (await client.callTool({ name: 'git_remote_status', arguments: { repoRoot: alphaGitFolder.git.repoRoot } })).structuredContent;
    check('git_remote_status does not network fetch on its own', preFetch.behind === 0);

    const fetched = (await client.callTool({ name: 'git_fetch', arguments: { repoRoot: alphaGitFolder.git.repoRoot } })).structuredContent;
    check('git_fetch detects 2 behind commits and previews subjects',
      fetched.behind === 2 && Array.isArray(fetched.behindCommits) && fetched.behindCommits.length === 2,
      JSON.stringify({ behind: fetched.behind, commits: fetched.behindCommits }));

    const remoteLog = (await client.callTool({ name: 'git_log', arguments: { repoRoot: alphaGitFolder.git.repoRoot, scope: 'remote', limit: 10 } })).structuredContent;
    check('git_log scope=remote lists remote commits flagged inLocal=false',
      remoteLog.commits?.length >= 2 && remoteLog.commits[0].inLocal === false && remoteLog.commits[0].refs.some((r) => r.includes('origin/')),
      JSON.stringify(remoteLog.commits?.[0]));

    const localLog = (await client.callTool({ name: 'git_log', arguments: { repoRoot: alphaGitFolder.git.repoRoot, scope: 'local', limit: 10 } })).structuredContent;
    check('git_log scope=local excludes remote-only commits',
      localLog.commits?.every((c) => c.inLocal !== false && !c.refs.some((r) => r.startsWith('origin/'))) && !localLog.commits.some((c) => c.subject === 'remote commit 2'),
      JSON.stringify(localLog.commits?.map((c) => c.subject)));

    const allLog = (await client.callTool({ name: 'git_log', arguments: { repoRoot: alphaGitFolder.git.repoRoot, scope: 'all', limit: 10 } })).structuredContent;
    check('git_log scope=all includes remote-only commits',
      allLog.commits.some((c) => c.subject === 'remote commit 2' && c.inLocal === false));

    // Pulling merges the 2 commits and reports detailed counts.
    const pulled = (await client.callTool({ name: 'git_pull', arguments: { repoRoot: alphaGitFolder.git.repoRoot } })).structuredContent;
    check('git_pull pulls 2 commits, reports summary and resets behind to 0',
      pulled.pulled === true && pulled.changedCommits === 2 && pulled.behind === 0 && pulled.summary.includes('2 个新提交'),
      JSON.stringify(pulled));
    check('git_pull brought remote files into worktree',
      (await readFile(path.join(projectA, 'remote-2.txt'), 'utf8')).replace(/\r\n/g, '\n') === 'from remote 2\n');

    // Local commit puts local ahead by 1 and push syncs it.
    gitExec(projectA, ['commit', '--allow-empty', '-m', 'local ahead commit']);
    const aheadSnap = (await client.callTool({ name: 'git_status', arguments: { repoRoot: alphaGitFolder.git.repoRoot } })).structuredContent;
    check('local commit shows ahead=1', aheadSnap.ahead === 1 && aheadSnap.behind === 0);
    const pushed = (await client.callTool({ name: 'git_push', arguments: { repoRoot: alphaGitFolder.git.repoRoot } })).structuredContent;
    check('git_push resets ahead to 0 and returns summary',
      pushed.ahead === 0 && /推送成功/.test(pushed.summary || ''),
      JSON.stringify(pushed));
    const diff = (await client.callTool({ name: 'git_diff', arguments: {
      repoRoot: alphaGitFolder.git.repoRoot,
      abs: readmePath,
      mode: 'worktree',
    } })).structuredContent;
    check('git_diff worktree sides', typeof diff.original === 'string' && typeof diff.modified === 'string');

    await writeFile(readmePath, '# All Diff Dirty\n', 'utf8');
    const diffAllResult = await client.callTool({ name: 'git_diff_all', arguments: {
      repoRoot: alphaGitFolder.git.repoRoot, mode: 'worktree',
    } });
    const diffAll = diffAllResult.structuredContent;
    check('git_diff_all returns files array', Array.isArray(diffAll?.files) && diffAll.files.length > 0);
    const allFile = diffAll?.files?.find((f) => f.abs === readmePath);
    check('git_diff_all uses numstat counts', typeof allFile?.added === 'number' && typeof allFile?.removed === 'number');
    check('git_diff_all numstat values correct', allFile?.added === 1 && allFile?.removed === 1, `got +${allFile?.added} -${allFile?.removed}`);
    check('git_diff_all has total counts', typeof diffAll?.added === 'number' && typeof diffAll?.removed === 'number');
    check('git_diff_all returns unified patch', typeof diffAll?.patch === 'string' && diffAll.patch.includes('@@') && diffAll.patch.includes('diff --git'));
    const dirtyDiff = (await client.callTool({ name: 'git_diff', arguments: {
      repoRoot: alphaGitFolder.git.repoRoot,
      abs: readmePath,
      mode: 'worktree',
    } })).structuredContent;
    check('git_diff file has patch', typeof dirtyDiff?.patch === 'string' && dirtyDiff.patch.includes('@@'));

    // 撤销工作区改动：文件路径作为 abs 传入，服务端需识别其所在仓库。
    await writeFile(readmePath, '# Revert Me\n', 'utf8');
    const revertResult = await client.callTool({ name: 'git_revert', arguments: { abs: readmePath } });
    check('git_revert restores worktree file', revertResult.isError !== true, revertResult.content?.[0]?.text || '');
    const reverted = await readFile(readmePath, 'utf8');
    check('git_revert content restored', reverted.trim() === '# Dirty', JSON.stringify(reverted));

    // 批量丢弃：已跟踪文件恢复为 HEAD，未跟踪文件被删除。
    await writeFile(readmePath, '# Revert Batch\n', 'utf8');
    const untrackedPath = path.join(alphaGitFolder.git.repoRoot, 'scratch-note.txt');
    await writeFile(untrackedPath, 'temp\n', 'utf8');
    const batchResult = await client.callTool({ name: 'git_revert', arguments: {
      repoRoot: alphaGitFolder.git.repoRoot,
      paths: [readmePath, untrackedPath],
    } });
    check('git_revert batch accepted', batchResult.isError !== true, batchResult.content?.[0]?.text || '');
    const batchReverted = await readFile(readmePath, 'utf8');
    check('git_revert batch restores tracked file', batchReverted.trim() === '# Dirty', JSON.stringify(batchReverted));
    const untrackedStillThere = await stat(untrackedPath).then(() => true).catch(() => false);
    check('git_revert batch deletes untracked file', untrackedStillThere === false);
    check('git_revert batch reports counts', batchResult.structuredContent?.restored === 1
      && batchResult.structuredContent?.deleted === 1,
    JSON.stringify({ restored: batchResult.structuredContent?.restored, deleted: batchResult.structuredContent?.deleted }));

    const branches = (await client.callTool({ name: 'git_branches', arguments: { repoRoot: alphaGitFolder.git.repoRoot } })).structuredContent;
    check('git_branches lists current', Boolean(branches.current));
  } else {
    check('load_all git fixture (skipped)', true);
    check('git_status fixture (skipped)', true);
    check('git_stage fixture (skipped)', true);
    check('git commit fixture (skipped)', true);
  }

  console.log('\nTerminal');
  const created = (await client.callTool({
    name: 'terminal_create',
    arguments: { cwd: projectA, displayName: 'alpha-root', cols: 80, rows: 24 },
  })).structuredContent;
  check('terminal_create returns session id', Boolean(created?.session?.id));
  const id = created.session.id;
  await new Promise((r) => setTimeout(r, 600));
  const read1 = (await client.callTool({ name: 'terminal_read', arguments: { id, since: 0 } })).structuredContent;
  check('terminal_read returns chunks', Array.isArray(read1.chunks));
  await client.callTool({ name: 'terminal_close', arguments: { id } });
  const list = (await client.callTool({ name: 'terminal_list', arguments: {} })).structuredContent;
  check('terminal_close removes session', !list.sessions.some((s) => s.id === id));

  console.log('\nSettings persistence');
  const emptySettings = (await client.callTool({ name: 'settings_load', arguments: {} })).structuredContent;
  check('settings_load starts empty', emptySettings.settings === null);

  const payload = {
    version: 1,
    updatedAt: 1234,
    uiFont: 'segoe-ui',
    uiFontSize: 15,
    theme: 'dark',
    terminal: { theme: 'light', fontMode: 'custom', fontFace: 'consolas', fontSize: 14 },
  };
  const savedResult = (await client.callTool({ name: 'settings_save', arguments: { settings: payload } })).structuredContent;
  check('settings_save reports path', Boolean(savedResult?.ok && savedResult.path), JSON.stringify(savedResult));

  const onDisk = JSON.parse(await readFile(path.join(dataDir, 'settings.json'), 'utf8'));
  check('settings file matches payload', onDisk.uiFont === 'segoe-ui' && onDisk.terminal?.theme === 'light');

  const reloaded = (await client.callTool({ name: 'settings_load', arguments: {} })).structuredContent;
  check('settings roundtrip', reloaded.settings?.uiFontSize === 15 && reloaded.settings?.updatedAt === 1234);

  const diag = (await client.callTool({ name: 'client_diag', arguments: { payload: { kind: 'test', rect: [1, 2, 3, 4] } } })).structuredContent;
  check('client_diag writes log', diag?.ok === true && Boolean(diag.path));
  const diagLines = (await readFile(path.join(dataDir, 'diag.jsonl'), 'utf8')).trim().split('\n');
  check('client_diag line is json', JSON.parse(diagLines.at(-1)).kind === 'test');

  console.log('\nLanguage server discovery without built-ins');
  {
    const fakeBin = path.join(dataDir, 'fake-bin');
    await mkdir(fakeBin, { recursive: true });
    // A fake gopls on PATH must not be discovered: plugin no longer sniffs PATH.
    await writeFile(
      path.join(fakeBin, process.platform === 'win32' ? 'gopls.cmd' : 'gopls'),
      'echo fake\n',
      'utf8',
    );
    // Project-local servers are still discovered directly from the project's
    // node_modules (and take priority over plugin-installed servers).
    await mkdir(path.join(projectA, 'node_modules', 'typescript-language-server', 'lib'), { recursive: true });
    await writeFile(
      path.join(projectA, 'node_modules', 'typescript-language-server', 'lib', 'cli.mjs'),
      '// project-local ts language server\n',
      'utf8',
    );
    await mkdir(path.join(projectA, 'node_modules', 'typescript', 'lib'), { recursive: true });
    await writeFile(
      path.join(projectA, 'node_modules', 'typescript', 'lib', 'tsserver.js'),
      '// project-local tsserver\n',
      'utf8',
    );
    await mkdir(path.join(projectA, 'node_modules', 'pyright'), { recursive: true });
    await writeFile(
      path.join(projectA, 'node_modules', 'pyright', 'langserver.index.js'),
      '// project-local pyright\n',
      'utf8',
    );
    const realEnv = {
      ...process.env,
      USERPROFILE: fakeHome,
      HOME: fakeHome,
      SIDEBENCH_DATA_DIR: dataDir,
      PATH: fakeBin,
      Path: fakeBin,
    };
    delete realEnv.SIDEBENCH_LSP_TYPESCRIPT;
    delete realEnv.SIDEBENCH_LSP_PYTHON;

    const realClient = new Client({ name: 'test-real-lsp', version: '1.0.0' }, { capabilities: {} });
    const realTransport = new StdioClientTransport({
      command: process.execPath,
      args: [serverPath],
      cwd: pluginRoot,
      env: realEnv,
    });
    try {
      await realClient.connect(realTransport);
      const projectStatus = (await realClient.callTool({ name: 'lsp_status', arguments: {} })).structuredContent;
      check('project TypeScript server detected without PATH',
        projectStatus?.languages?.typescript?.available === true
        && projectStatus?.languages?.typescript?.source === 'project'
        && projectStatus?.tsserverDetected === true
        && projectStatus?.tsserver?.source === 'project',
        JSON.stringify(projectStatus?.languages?.typescript));
      check('project Python server detected without PATH',
        projectStatus?.languages?.python?.available === true
        && projectStatus?.languages?.python?.source === 'project',
        JSON.stringify(projectStatus?.languages?.python));
      check('PATH binaries are ignored',
        projectStatus?.languages?.go?.available === false,
        JSON.stringify(projectStatus?.languages?.go));
    } finally {
      await realClient.close();
    }
  }

  console.log('\nOne-click language server install');
  {
    const fakePluginRoot = path.join(dataDir, 'fake-plugin');
    const fakePluginRootMissing = path.join(dataDir, 'fake-plugin-missing');
    const fakeNpmCli = path.join(dataDir, 'fake-npm-cli.mjs');
    await writeFile(fakeNpmCli, [
      "import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';",
      "import path from 'node:path';",
      "const args = process.argv.slice(2);",
      "if (process.env.FAKE_NPM_FAIL === '1') { process.stderr.write('fake npm failure\\n'); process.exit(1); }",
      "if (args.includes('--no-save') || !args.includes('--save')) { process.stderr.write('missing persistent save flag\\n'); process.exit(2); }",
      "const pkgFile = path.join(process.cwd(), 'package.json');",
      "if (!existsSync(pkgFile)) { process.stderr.write('cwd has no package.json: ' + process.cwd() + '\\n'); process.exit(3); }",
      "const pkg = JSON.parse(readFileSync(pkgFile, 'utf8'));",
      "pkg.dependencies = pkg.dependencies || {};",
      "for (const a of args) { const at = a.lastIndexOf('@'); if (at > 0) pkg.dependencies[a.slice(0, at)] = a.slice(at + 1); }",
      "writeFileSync(pkgFile, JSON.stringify(pkg, null, 2));",
      "if (args.includes('@vue/language-server@2.2.12')) {",
      "  const target = path.join(process.cwd(), 'node_modules', '@vue', 'language-server', 'bin', 'vue-language-server.js');",
      "  mkdirSync(path.dirname(target), { recursive: true });",
      "  writeFileSync(target, '// fake vue server\\n');",
      "}",
      "if (args.includes('typescript@5.9.3') && !args.includes('typescript-language-server@5.3.0')) {",
      "  const tsserver = path.join(process.cwd(), 'node_modules', 'typescript', 'lib', 'tsserver.js');",
      "  mkdirSync(path.dirname(tsserver), { recursive: true });",
      "  writeFileSync(tsserver, '// fake tsserver');",
      "}",
      "if (args.includes('typescript-language-server@5.3.0') && args.includes('typescript@5.9.3')) {",
      "  const cli = path.join(process.cwd(), 'node_modules', 'typescript-language-server', 'lib', 'cli.mjs');",
      "  const tsserver = path.join(process.cwd(), 'node_modules', 'typescript', 'lib', 'tsserver.js');",
      "  mkdirSync(path.dirname(cli), { recursive: true });",
      "  writeFileSync(cli, '// fake ts server');",
      "  mkdirSync(path.dirname(tsserver), { recursive: true });",
      "  writeFileSync(tsserver, '// fake tsserver');",
      "}",
      "if (args.includes('pyright@1.1.414')) {",
      "  const target = path.join(process.cwd(), 'node_modules', 'pyright', 'langserver.index.js');",
      "  mkdirSync(path.dirname(target), { recursive: true });",
      "  writeFileSync(target, '// fake pyright');",
      "}",
      "process.exit(0);",
    ].join('\n'), 'utf8');
    const fakeGo = path.join(dataDir, 'fake-go.mjs');
    await writeFile(fakeGo, [
      "import { mkdirSync, writeFileSync } from 'node:fs';",
      "import path from 'node:path';",
      "const args = process.argv.slice(2);",
      "const gobin = path.join(process.cwd(), 'fake-go-bin');",
      "if (args[0] === 'env' && args[1] === 'GOBIN') { process.stdout.write(gobin); process.exit(0); }",
      "if (args[0] === 'env' && args[1] === 'GOPATH') { process.stdout.write(path.join(process.cwd(), 'fake-gopath')); process.exit(0); }",
      "if (args[0] === 'install') {",
      "  mkdirSync(gobin, { recursive: true });",
      "  writeFileSync(path.join(gobin, process.platform === 'win32' ? 'gopls.exe' : 'gopls'), 'fake gopls\\n');",
      "  process.exit(0);",
      "}",
      "process.exit(1);",
    ].join('\n'), 'utf8');
    const fakeRustup = path.join(dataDir, 'fake-rustup.mjs');
    await writeFile(fakeRustup, [
      "import { mkdirSync, writeFileSync } from 'node:fs';",
      "import path from 'node:path';",
      "const args = process.argv.slice(2);",
      "if (args[0] === 'component' && args[1] === 'add' && args[2] === 'rust-analyzer') process.exit(0);",
      "if (args[0] === 'which' && args[1] === 'rust-analyzer') {",
      "  const bin = path.join(process.cwd(), 'fake-rust-bin', process.platform === 'win32' ? 'rust-analyzer.exe' : 'rust-analyzer');",
      "  mkdirSync(path.dirname(bin), { recursive: true });",
      "  writeFileSync(bin, 'fake rust-analyzer\\n');",
      "  process.stdout.write(bin + '\\n');",
      "  process.exit(0);",
      "}",
      "process.exit(1);",
    ].join('\n'), 'utf8');

    check('installable languages include optional servers',
      ['typescript', 'python', 'vue', 'go', 'rust'].every((key) => isInstallableLanguage(key))
      && isInstallableLanguage('markdown') === false);
    check('defaultLspHome honors SIDEBENCH_LSP_HOME override',
      defaultLspHome({ SIDEBENCH_LSP_HOME: fakePluginRoot }) === path.resolve(fakePluginRoot));

    const tsInstall = await installLanguageServer({
      language: 'typescript',
      lspHome: fakePluginRoot,
      npmCli: fakeNpmCli,
    });
    const tsLspDir = path.join(fakePluginRoot, 'typescript');
    const pyLspDir = path.join(fakePluginRoot, 'python');
    const vueLspDir = path.join(fakePluginRoot, 'vue');
    check('typescript one-click install writes server into persistent per-language dir',
      tsInstall.ok === true
      && (await stat(path.join(tsLspDir, 'node_modules', 'typescript-language-server', 'lib', 'cli.mjs'))).isFile()
      && (await stat(path.join(tsLspDir, 'node_modules', 'typescript', 'lib', 'tsserver.js'))).isFile(),
      JSON.stringify(tsInstall));

    const pyInstall = await installLanguageServer({
      language: 'python',
      lspHome: fakePluginRoot,
      npmCli: fakeNpmCli,
    });
    check('python one-click install writes server into persistent per-language dir',
      pyInstall.ok === true
      && (await stat(path.join(pyLspDir, 'node_modules', 'pyright', 'langserver.index.js'))).isFile(),
      JSON.stringify(pyInstall));

    const vueInstall = await installLanguageServer({
      language: 'vue',
      lspHome: fakePluginRoot,
      npmCli: fakeNpmCli,
    });
    const vueTarget = path.join(vueLspDir, 'node_modules', '@vue', 'language-server', 'bin', 'vue-language-server.js');
    check('vue one-click install writes language server into persistent per-language dir',
      vueInstall.ok === true && (await stat(vueTarget)).isFile(),
      JSON.stringify(vueInstall));

    check('installing other languages does not prune TypeScript server',
      (await stat(path.join(tsLspDir, 'node_modules', 'typescript-language-server', 'lib', 'cli.mjs'))).isFile()
      && (await stat(path.join(pyLspDir, 'node_modules', 'pyright', 'langserver.index.js'))).isFile()
      && (await stat(vueTarget)).isFile());
    const tsPkgSaved = JSON.parse(await readFile(path.join(tsLspDir, 'package.json'), 'utf8'));
    const pyPkgSaved = JSON.parse(await readFile(path.join(pyLspDir, 'package.json'), 'utf8'));
    check('each language package.json records its own dependencies',
      Boolean(tsPkgSaved.dependencies?.['typescript-language-server'])
      && Boolean(pyPkgSaved.dependencies?.pyright)
      && !pyPkgSaved.dependencies?.['typescript-language-server']);

    const lspHomeClient = new Client({ name: 'test-lsp-home', version: '1.0.0' }, { capabilities: {} });
    const cleanHome = path.join(dataDir, 'clean-lsp-home');
    await mkdir(cleanHome, { recursive: true });
    const lspHomeEnv = { ...process.env, USERPROFILE: cleanHome, HOME: cleanHome, SIDEBENCH_DATA_DIR: dataDir, SIDEBENCH_LSP_HOME: fakePluginRoot };
    delete lspHomeEnv.SIDEBENCH_LSP_TYPESCRIPT;
    delete lspHomeEnv.SIDEBENCH_LSP_PYTHON;
    delete lspHomeEnv.SIDEBENCH_LSP_VUE;
    const lspHomeTransport = new StdioClientTransport({
      command: process.execPath,
      args: [serverPath],
      cwd: pluginRoot,
      env: lspHomeEnv,
    });
    try {
      await lspHomeClient.connect(lspHomeTransport);
      const st = (await lspHomeClient.callTool({ name: 'lsp_status', arguments: {} })).structuredContent;
      check('resolver finds all installed servers from persistent SIDEBENCH_LSP_HOME',
        st?.languages?.typescript?.available === true
        && st?.languages?.python?.available === true
        && st?.languages?.vue?.available === true
        && st?.languages?.typescript?.source === 'installed'
        && st?.languages?.python?.source === 'installed'
        && st?.languages?.vue?.source === 'installed',
        JSON.stringify(st?.languages));
    } finally {
      await lspHomeClient.close();
    }

    const vueFail = await installLanguageServer({
      language: 'vue',
      lspHome: fakePluginRoot,
      npmCli: fakeNpmCli,
      env: { FAKE_NPM_FAIL: '1' },
    });
    check('one-click install surfaces command failure',
      vueFail.ok === false && String(vueFail.message || '').includes('fake npm failure'),
      JSON.stringify(vueFail));

    const goInstall = await installLanguageServer({
      language: 'go',
      lspHome: fakePluginRoot,
      goBin: fakeGo,
    });
    const goExe = process.platform === 'win32' ? 'gopls.exe' : 'gopls';
    check('go one-click install copies gopls into plugin bin',
      goInstall.ok === true && (await stat(path.join(fakePluginRoot, 'bin', goExe))).isFile(),
      JSON.stringify(goInstall));

    const rustInstall = await installLanguageServer({
      language: 'rust',
      lspHome: fakePluginRoot,
      rustupBin: fakeRustup,
    });
    const rustExe = process.platform === 'win32' ? 'rust-analyzer.exe' : 'rust-analyzer';
    check('rust one-click install copies rust-analyzer into plugin bin',
      rustInstall.ok === true && (await stat(path.join(fakePluginRoot, 'bin', rustExe))).isFile(),
      JSON.stringify(rustInstall));

    const missingGo = await installLanguageServer({
      language: 'go',
      lspHome: fakePluginRootMissing,
      goBin: path.join(dataDir, 'missing-go-tool'),
    });
    check('missing toolchain reports a friendly install error',
      missingGo.ok === false && String(missingGo.message || '').includes('Go 工具链'),
      JSON.stringify(missingGo));
  }


  console.log('\nProject selection (disabledProjectIds)');
  {
    const settingsPath = path.join(dataDir, 'settings.json');
    const readSettingsFile = async () => {
      try {
        return JSON.parse(await readFile(settingsPath, 'utf8'));
      } catch {
        return null;
      }
    };
    const saveSettingsRaw = async (settings) => (await client.callTool({ name: 'settings_save', arguments: { settings } })).structuredContent;
    const loadAllNow = async () => (await client.callTool({ name: 'load_all', arguments: {} })).structuredContent;
    const indexFolders = async () => {
      const out = [];
      let cursor;
      do {
        const page = (await client.callTool({ name: 'index_files', arguments: cursor ? { cursor } : {} })).structuredContent;
        out.push(...(page.folders ?? []).map((f) => f.folder));
        cursor = page.next;
      } while (cursor);
      return out;
    };
    const terminalFolderPaths = async () => ((await client.callTool({ name: 'terminal_folders', arguments: {} })).structuredContent?.folders ?? [])
      .map((f) => f.folder ?? f.path ?? f.abs);
    const betaGuide = path.join(projectB, 'docs', 'guide.md');
    const registryBefore = await readFile(path.join(registry, 'bbbb.json'), 'utf8');
    const baseSettings = (await readSettingsFile()) ?? { version: 1 };

    // Default: nothing disabled, every discovered project is enabled.
    const initial = await loadAllNow();
    check('project selection defaults to all projects enabled',
      Array.isArray(initial.allProjects) && initial.allProjects.length === initial.groups.length && initial.allProjects.some((p) => p.id === 'aaaa') && initial.allProjects.some((p) => p.id === 'bbbb')
        && initial.allProjects.every((p) => p.enabled === true),
      JSON.stringify(initial.allProjects));
    check('allProjects entries carry id, name and folders',
      initial.allProjects?.every((p) => typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.folders)));

    // Disable beta. projectA is shared with alpha, so it must stay reachable.
    await saveSettingsRaw({ ...baseSettings, disabledProjectIds: ['bbbb', 'bbbb', '  ', 42] });
    const storedDisabled = (await readSettingsFile())?.disabledProjectIds;
    check('settings_save stores deduplicated string ids only',
      JSON.stringify(storedDisabled) === JSON.stringify(['bbbb']), JSON.stringify(storedDisabled));
    const afterDisable = await loadAllNow();
    check('disabling beta removes it from load_all groups',
      !afterDisable.groups.some((g) => g.id === 'bbbb') && afterDisable.groups.some((g) => g.id === 'aaaa'),
      JSON.stringify(afterDisable.groups.map((g) => g.id)));
    check('load_all still lists beta in allProjects as disabled',
      afterDisable.allProjects?.length === initial.allProjects.length
        && afterDisable.allProjects.find((p) => p.id === 'bbbb')?.enabled === false
        && afterDisable.allProjects.find((p) => p.id === 'aaaa')?.enabled === true,
      JSON.stringify(afterDisable.allProjects));
    const idxDisabled = await indexFolders();
    check('index_files skips a folder only used by the disabled project', !idxDisabled.includes(projectB), JSON.stringify(idxDisabled));
    check('index_files keeps the shared folder of the enabled project', idxDisabled.includes(projectA));
    const termDisabled = await terminalFolderPaths();
    check('terminal_folders skips the disabled project folder', !termDisabled.includes(projectB), JSON.stringify(termDisabled));
    const betaSearch = await client.callTool({ name: 'search_code', arguments: { projectId: 'bbbb', query: 'widget' } });
    const betaSearchAll = (await client.callTool({ name: 'search_code', arguments: { scope: 'all', query: 'Beta Widget' } })).structuredContent;
    check('search_code finds nothing in the disabled project',
      (betaSearchAll?.results ?? []).every((h) => h.abs !== betaGuide),
      JSON.stringify(betaSearchAll?.results?.map((h) => h.abs)));
    const betaRead = await client.callTool({ name: 'read_file', arguments: { abs: betaGuide } });
    check('read_file blocks files only inside the disabled project', betaRead.isError === true);
    void betaSearch;

    // Saving appearance settings without the field keeps the selection.
    await saveSettingsRaw({ ...baseSettings, uiFont: 'consolas' });
    const keptDisabled = (await readSettingsFile());
    check('settings_save without disabledProjectIds preserves the stored selection',
      JSON.stringify(keptDisabled?.disabledProjectIds) === JSON.stringify(['bbbb']) && keptDisabled?.uiFont === 'consolas',
      JSON.stringify(keptDisabled));
    check('selection still applied after an appearance-only save', !(await loadAllNow()).groups.some((g) => g.id === 'bbbb'));

    // Re-enable beta.
    await saveSettingsRaw({ ...keptDisabled, disabledProjectIds: [] });
    const afterEnable = await loadAllNow();
    check('re-enabling restores the project in load_all',
      afterEnable.groups.length === initial.groups.length && afterEnable.groups.some((g) => g.id === 'bbbb'));
    check('re-enabling restores index_files and terminal_folders',
      (await indexFolders()).includes(projectB) && (await terminalFolderPaths()).includes(projectB));
    const betaReadBack = await client.callTool({ name: 'read_file', arguments: { abs: betaGuide } });
    check('read_file works again after re-enabling', betaReadBack.isError !== true);

    // Disable every project: nothing loads, but allProjects still lists them.
    await saveSettingsRaw({ ...keptDisabled, disabledProjectIds: ['aaaa', 'bbbb'] });
    const noneEnabled = await loadAllNow();
    check('disabling all projects yields no groups but keeps allProjects',
      !noneEnabled.groups.some((g) => g.id === 'aaaa' || g.id === 'bbbb') && noneEnabled.allProjects?.length === initial.allProjects.length
        && noneEnabled.allProjects.filter((p) => p.id === 'aaaa' || p.id === 'bbbb').every((p) => p.enabled === false),
      JSON.stringify(noneEnabled));
    await saveSettingsRaw({ ...keptDisabled, disabledProjectIds: [] });
    check('selecting all again restores both projects', (await loadAllNow()).groups.length === initial.groups.length);

    check('Antigravity project files are never modified',
      (await readFile(path.join(registry, 'bbbb.json'), 'utf8')) === registryBefore);

    // LSP cleanup: a language server for a disabled project is shut down,
    // while a server whose root is still covered by an enabled project stays.
    const betaTs = path.join(projectB, 'beta-lsp.ts');
    await writeFile(betaTs, 'export const betaValue = 1;\n', 'utf8');
    const lspSessions = async () => (await client.callTool({ name: 'lsp_status', arguments: {} })).structuredContent?.sessions ?? [];
    const openLsp = async (abs) => (await client.callTool({ name: 'lsp_sync', arguments: { abs, action: 'open' } })).structuredContent;
    await openLsp(betaTs);
    await openLsp(path.join(projectA, 'src', 'lsp-sample.ts'));
    const before = await lspSessions();
    const hasRoot = (list, root) => list.some((x) => path.resolve(x.root) === path.resolve(root));
    check('language servers started for beta and alpha roots',
      hasRoot(before, projectB) && hasRoot(before, projectA), JSON.stringify(before));

    // Disable alpha only: projectA is still registered by beta, so its server stays.
    await saveSettingsRaw({ ...keptDisabled, disabledProjectIds: ['aaaa'] });
    const sharedKept = await lspSessions();
    check('server for a folder shared with an enabled project stays alive', hasRoot(sharedKept, projectA), JSON.stringify(sharedKept));

    await saveSettingsRaw({ ...keptDisabled, disabledProjectIds: ['bbbb'] });
    const afterBetaOff = await lspSessions();
    check('disabling beta shuts down its language server', !hasRoot(afterBetaOff, projectB), JSON.stringify(afterBetaOff));
    check('language server of the still enabled shared folder keeps running', hasRoot(afterBetaOff, projectA), JSON.stringify(afterBetaOff));

    await saveSettingsRaw({ ...keptDisabled, disabledProjectIds: ['aaaa', 'bbbb'] });
    const afterAllOff = await lspSessions();
    check('disabling every project shuts down remaining language servers', afterAllOff.length === 0, JSON.stringify(afterAllOff));

    await saveSettingsRaw({ ...keptDisabled, disabledProjectIds: Array.isArray(baseSettings.disabledProjectIds) ? baseSettings.disabledProjectIds : [] });
  }

} finally {
  await client.close();
  await rm(fakeHome, { recursive: true, force: true });
  await rm(dataDir, { recursive: true, force: true });
}

console.log('');
if (failures === 0) {
  console.log('All checks passed.');
} else {
  console.log(`${failures} check(s) failed.`);
  process.exitCode = 1;
}
