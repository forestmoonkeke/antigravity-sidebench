/**
 * Built-in import & alias resolver — zero project configuration required.
 *
 * Automatically reads whatever already exists in the workspace:
 *  - tsconfig.json / jsconfig.json (JSONC comments, trailing commas, double-encoded
 *    string JSON and `extends` inheritance) → compilerOptions.baseUrl + paths
 *  - vite.config.* / vue.config.* / webpack.config.* → resolve.alias entries
 *    (object form or `{ find, replacement }` array form)
 *  - Conventional fallbacks when no explicit alias matched:
 *    `@/*` → `src/*` (or project root `*`), `~` / `~/*` → project root / `src/*`
 *
 * Nothing is ever written into the user's project.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const CONFIG_CACHE = new Map();
const CACHE_TTL_MS = 15_000;

function isFile(p) {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

function isDir(p) {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function normalizeKey(p) {
  return String(p || '').replace(/\\/g, '/').toLowerCase();
}

/** Strip // and /* comments and trailing commas outside string literals (JSONC). */
function stripJsonc(text) {
  let out = '';
  let inStr = false;
  let quote = '';
  let inLine = false;
  let inBlock = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inLine) {
      if (ch === '\n') { inLine = false; out += ch; }
      continue;
    }
    if (inBlock) {
      if (ch === '*' && next === '/') { inBlock = false; i += 1; }
      continue;
    }
    if (inStr) {
      out += ch;
      if (ch === '\\') { out += next || ''; i += 1; continue; }
      if (ch === quote) { inStr = false; quote = ''; }
      continue;
    }
    if (ch === '"' || ch === "'") {
      inStr = true;
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') { inLine = true; i += 1; continue; }
    if (ch === '/' && next === '*') { inBlock = true; i += 1; continue; }
    out += ch;
  }
  // Remove trailing commas before } or ]
  return out.replace(/,\s*([}\]])/g, '$1');
}

function parseJsonLike(text) {
  let value = null;
  try {
    value = JSON.parse(stripJsonc(String(text || '').replace(/^\uFEFF/, '')));
  } catch {
    return null;
  }
  // Tolerate double-encoded JSON ("\"{\\n ... }\"")
  for (let i = 0; i < 3 && typeof value === 'string'; i += 1) {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

/** Extract balanced block starting at the first `{` after `marker` (regex). */
function extractBracedBlock(source, startIndex) {
  const openIdx = source.indexOf('{', startIndex);
  if (openIdx === -1) return '';
  let depth = 0;
  let inStr = false;
  let quote = '';
  for (let i = openIdx; i < source.length; i += 1) {
    const ch = source[i];
    if (inStr) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === quote) { inStr = false; quote = ''; }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = true; quote = ch; continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(openIdx + 1, i);
    }
  }
  return '';
}

/** Convert JS path expression like path.resolve(__dirname, './src') to absolute path. */
function evalJsPathExpr(expr, configDir) {
  const clean = String(expr || '').trim().replace(/,$/, '');
  if (!clean) return '';

  // Collect quoted string segments inside __dirname-relative helpers or direct strings
  const quoted = [];
  const re = /(['"])(.*?)\1/g;
  let m;
  while ((m = re.exec(clean))) quoted.push(m[2]);

  // Direct relative string like './src' or 'src'
  if (/^(['"])[^'"]+\1$/.test(clean) && quoted.length === 1) {
    return path.resolve(configDir, quoted[0]);
  }
  if (clean.includes('__dirname') || clean.includes('import.meta')) {
    const base = path.resolve(configDir, '__dirname_placeholder');
    // Join __dirname with relative pieces; ignore non-relative strings like '~' if they are aliases keys (keys aren't here)
    const relParts = quoted.filter((s) => s !== '__dirname' && !/^[@~][^/]*$/.test(s));
    if (!relParts.length) return configDir;
    return path.resolve(base, ...relParts);
  }
  // resolve('src') / path.join('src') without __dirname (e.g. helper `resolve(dir) { return path.join(__dirname, dir) }`)
  if (/^(?:path\.)?(?:resolve|join)\s*\(/.test(clean) && quoted.length) {
    return path.resolve(configDir, ...quoted);
  }
  return '';
}

/** Extract alias rules from vite.config / vue.config / webpack.config text. */
function extractAliasesFromJsConfig(source, configDir) {
  const aliases = [];
  if (!source) return aliases;
  // Remove line comments so commented-out aliases do not pollute results
  const clean = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/\r?\n/)
    .map((line) => {
      const idx = line.indexOf('//');
      if (idx !== -1 && !/https?:\/\//.test(line.slice(Math.max(0, idx - 5), idx + 2))) {
        return line.slice(0, idx);
      }
      return line;
    })
    .join('\n');

  let searchFrom = 0;
  while (true) {
    const aliasIdx = clean.indexOf('alias', searchFrom);
    if (aliasIdx === -1) break;
    searchFrom = aliasIdx + 5;
    // Ensure `alias` is a property key (not inside a word like aliasHelper)
    const before = aliasIdx > 0 ? clean[aliasIdx - 1] : ' ';
    if (/[A-Za-z0-9_$]/.test(before)) continue;

    const brace = clean.indexOf('{', aliasIdx);
    const bracket = clean.indexOf('[', aliasIdx);
    if (brace === -1 && bracket === -1) continue;
    const useArray = bracket !== -1 && (brace === -1 || bracket < brace);
    if (useArray) {
      // Array form: [{ find: '@', replacement: ... }]
      const arrStart = clean.indexOf('[', aliasIdx);
      let depth = 0;
      let arrEnd = arrStart;
      for (let i = arrStart; i < clean.length; i += 1) {
        if (clean[i] === '[') depth += 1;
        else if (clean[i] === ']') { depth -= 1; if (!depth) { arrEnd = i; break; } }
      }
      const arrBody = clean.slice(arrStart + 1, arrEnd);
      const itemRe = /\{[\s\S]*?\}/g;
      let im;
      while ((im = itemRe.exec(arrBody))) {
        const item = im[0];
        const findMatch = /find\s*:\s*(['"])(.*?)\1/.exec(item) || /find\s*:\s*\/([^/]+)\//.exec(item);
        const repMatch = /replacement\s*:\s*([^,}\n]+(?:\([^)]*\)[^,}\n]*)?)/.exec(item);
        if (findMatch && repMatch) {
          const key = findMatch[2] ?? findMatch[1];
          const target = evalJsPathExpr(repMatch[1], configDir);
          if (key && target) aliases.push({ prefix: String(key).replace(/\\/g, '/'), target });
        }
      }
      searchFrom = arrEnd + 1;
    } else {
      const body = extractBracedBlock(clean, aliasIdx);
      if (!body) continue;
      searchFrom = clean.indexOf('}', aliasIdx) + 1;
      // Entries: '@': resolve('src') OR '@': '/abs/src'
      const entryRe = /(?:['"]([^'"]+)['"]|([A-Za-z_$][\w$-]*))\s*:\s*([^,\n]+(?:\([^)]*\)[^,\n]*)?)/g;
      let em;
      while ((em = entryRe.exec(body))) {
        const key = em[1] || em[2] || '';
        const target = evalJsPathExpr(em[3], configDir);
        if (key && target) aliases.push({ prefix: key.replace(/\\/g, '/'), target });
      }
    }
  }
  return aliases;
}

function findUpwards(startDir, names, stopDir = '') {
  const found = [];
  const stopKey = stopDir ? normalizeKey(stopDir) : '';
  let dir = startDir;
  while (dir) {
    for (const name of names) {
      const full = path.join(dir, name);
      if (isFile(full)) found.push({ dir, file: full, name });
    }
    const key = normalizeKey(dir);
    if (stopKey && key === stopKey) break;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return found;
}

function readTsConfigChain(filePath, seen = new Set()) {
  const key = normalizeKey(filePath);
  if (seen.has(key)) return { baseUrl: '', paths: {}, configDir: path.dirname(filePath) };
  seen.add(key);
  let obj;
  try {
    obj = parseJsonLike(readFileSync(filePath, 'utf8'));
  } catch {
    return { baseUrl: '', paths: {}, configDir: path.dirname(filePath) };
  }
  if (!obj) return { baseUrl: '', paths: {}, configDir: path.dirname(filePath) };

  const dir = path.dirname(filePath);
  let inherited = { baseUrl: '', paths: {}, configDir: dir };
  if (typeof obj.extends === 'string' && obj.extends.startsWith('.')) {
    const extBase = path.resolve(dir, obj.extends);
    const extFile = isFile(extBase) ? extBase : (isFile(`${extBase}.json`) ? `${extBase}.json` : '');
    if (extFile) inherited = readTsConfigChain(extFile, seen);
  }

  const co = obj.compilerOptions && typeof obj.compilerOptions === 'object' ? obj.compilerOptions : {};
  let baseUrl = inherited.baseUrl;
  if (typeof co.baseUrl === 'string') {
    baseUrl = path.resolve(dir, co.baseUrl);
  } else if (!baseUrl) {
    baseUrl = dir;
  }
  const rawPaths = (co.paths && typeof co.paths === 'object') ? co.paths : {};
  const paths = { ...inherited.paths };
  const pathsBase = path.resolve(dir, typeof co.baseUrl === 'string' ? co.baseUrl : '.');
  for (const [k, vals] of Object.entries(rawPaths)) {
    if (!Array.isArray(vals)) continue;
    paths[k] = vals.filter((v) => typeof v === 'string').map((v) => {
      const clean = v.replace(/\*$/, '').replace(/\/+$/, '') || '.';
      return path.resolve(pathsBase, clean);
    });
  }
  return { baseUrl, paths, configDir: dir };
}

/** Collect candidate alias rules for a source file given workspace roots. */
export function collectAliasRules(fromAbs, workspaceRoots = []) {
  const dir = path.dirname(fromAbs);
  let root = '';
  for (const r of workspaceRoots || []) {
    const rk = normalizeKey(r);
    const fk = normalizeKey(dir);
    if (fk === rk || fk.startsWith(`${rk}/`)) {
      if (!root || r.length > root.length) root = r;
    }
  }
  const cacheKey = `${normalizeKey(dir)}|${normalizeKey(root)}`;
  const cached = CONFIG_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.rules;

  const rules = [];

  // 1. tsconfig.json / jsconfig.json (closest to root, inner overrides outer)
  const tsConfigs = findUpwards(dir, ['tsconfig.json', 'jsconfig.json'], root).reverse();
  for (const cfg of tsConfigs) {
    const info = readTsConfigChain(cfg.file);
    for (const [pattern, targets] of Object.entries(info.paths)) {
      const star = pattern.indexOf('*');
      const prefix = star === -1 ? pattern : pattern.slice(0, star);
      const suffix = star === -1 ? '' : pattern.slice(star + 1);
      for (const t of targets) {
        rules.push({
          kind: star === -1 ? 'exact' : 'prefix',
          prefix: star === -1 ? pattern : prefix,
          suffix,
          target: t,
          priority: 10,
        });
      }
      if (star === -1) {
        for (const t of targets) {
          rules.push({ kind: 'exact', prefix: pattern, suffix: '', target: t, priority: 10 });
        }
      }
    }
  }

  // 2. vite / vue / webpack config aliases (closest first)
  const jsConfigs = findUpwards(
    dir,
    ['vite.config.ts', 'vite.config.js', 'vite.config.mjs', 'vite.config.cjs', 'vue.config.js', 'vue.config.mjs', 'webpack.config.js'],
    root,
  );
  for (const cfg of jsConfigs) {
    try {
      const text = readFileSync(cfg.file, 'utf8');
      for (const a of extractAliasesFromJsConfig(text, cfg.dir)) {
        rules.push({ kind: 'prefix', prefix: a.prefix, suffix: '', target: a.target, priority: 20 });
      }
    } catch {
      /* ignore unreadable config */
    }
  }

  // 3. Conventional defaults along ancestor dirs containing `src/`:
  //    `@/` → `src/`, `@/` → `<dir>/` (uni-app style), `~` → `<dir>` or `<dir>/src`
  //    Lowest priority so explicit config rules always win.
  let cur = dir;
  while (cur) {
    if (isDir(path.join(cur, 'src'))) {
      rules.push({ kind: 'prefix', prefix: '@/', suffix: '', target: path.join(cur, 'src'), priority: 100, fallback: true });
      rules.push({ kind: 'prefix', prefix: '@/', suffix: '', target: cur, priority: 110, fallback: true });
      rules.push({ kind: 'prefix', prefix: '~/', suffix: '', target: path.join(cur, 'src'), priority: 110, fallback: true });
      rules.push({ kind: 'prefix', prefix: '~/', suffix: '', target: cur, priority: 110, fallback: true });
      if (root && normalizeKey(cur) === normalizeKey(root)) break;
    } else if (cur && root && normalizeKey(cur) === normalizeKey(root)) {
      break;
    }
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  // Project root fallback even if `src` only exists inside a sub-package
  if (root && isDir(path.join(root, 'src'))) {
    rules.push({ kind: 'prefix', prefix: '@/', suffix: '', target: path.join(root, 'src'), priority: 120, fallback: true });
    rules.push({ kind: 'prefix', prefix: '@/', suffix: '', target: root, priority: 125, fallback: true });
    rules.push({ kind: 'prefix', prefix: '~', suffix: '', target: root, priority: 125, fallback: true });
  }

  rules.sort((a, b) => a.priority - b.priority);
  CONFIG_CACHE.set(cacheKey, { at: Date.now(), rules });
  return rules;
}

/** Resolve a directory or file base path to an actual source file on disk. */
export function resolveCandidateFile(base, spec = '') {
  const extensions = [
    '', '.ts', '.tsx', '.mts', '.cts', '.d.ts',
    '.js', '.jsx', '.mjs', '.cjs', '.vue', '.json', '.py', '.pyi',
  ];
  for (const ext of extensions) {
    const candidate = `${base}${ext}`;
    if (isFile(candidate)) return candidate;
  }
  // ESM imports often write `./foo.js` when the source is `./foo.ts`
  if (/\.(?:js|jsx|mjs|cjs)$/i.test(base)) {
    const stem = base.replace(/\.(?:js|jsx|mjs|cjs)$/i, '');
    for (const ext of ['.ts', '.tsx', '.d.ts', '.mts', '.cts']) {
      if (isFile(stem + ext)) return stem + ext;
    }
  }
  // Directory: package.json main/module/types or index.*
  if (isDir(base)) {
    const pkgJson = path.join(base, 'package.json');
    if (isFile(pkgJson)) {
      try {
        const pkg = JSON.parse(stripJsonc(readFileSync(pkgJson, 'utf8')));
        for (const field of [pkg.types, pkg.typings, pkg.module, pkg.main]) {
          if (typeof field !== 'string' || !field) continue;
          const hit = resolveCandidateFile(path.join(base, field));
          if (hit) return hit;
        }
      } catch { /* ignore */ }
    }
    for (const name of [
      'index.ts', 'index.tsx', 'index.d.ts',
      'index.js', 'index.jsx', 'index.mjs', 'index.cjs',
      'index.vue', 'index.py',
    ]) {
      const candidate = path.join(base, name);
      if (isFile(candidate)) return candidate;
    }
  }
  return '';
}

/** Resolve specifier from `fromAbs` using built-in alias rules. */
export function resolveImportPath(fromAbs, specifier, workspaceRoots = []) {
  const spec = String(specifier || '').trim();
  if (!spec || /^https?:\/\//i.test(spec) || /^data:/i.test(spec)) return '';

  if (spec.startsWith('.')) {
    const base = path.resolve(path.dirname(fromAbs), spec);
    return resolveCandidateFile(base, spec);
  }
  if (path.isAbsolute(spec) && isFile(spec)) return spec;

  const rules = collectAliasRules(fromAbs, workspaceRoots);
  for (const rule of rules) {
    let rest = '';
    if (rule.kind === 'exact') {
      if (spec !== rule.prefix) continue;
      rest = '';
    } else {
      if (!spec.startsWith(rule.prefix)) continue;
      rest = spec.slice(rule.prefix.length);
      if (rule.suffix) {
        if (!rest.endsWith(rule.suffix)) continue;
        rest = rest.slice(0, rest.length - rule.suffix.length);
      }
    }
    rest = rest.replace(/^\/+/, '');
    const base = rest ? path.join(rule.target, ...rest.split('/')) : rule.target;
    const hit = resolveCandidateFile(base, spec);
    if (hit) return hit;
  }
  return '';
}

/** Find exported symbol line inside a target module for `import { foo }` or `import Foo`. */
export function findExportedSymbolLine(absFile, symbolName) {
  if (!symbolName) return { line: 1, column: 1 };
  const nameEsc = symbolName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    new RegExp(`^\\s*(?:export\\s+)?(?:default\\s+)?(?:async\\s+)?function\\s+${nameEsc}\\b`),
    new RegExp(`^\\s*(?:export\\s+)?(?:default\\s+)?class\\s+${nameEsc}\\b`),
    new RegExp(`^\\s*(?:export\\s+)?(?:const|let|var)\\s+${nameEsc}\\b`),
    new RegExp(`^\\s*export\\s+(?:default\\s+)?(?:const\\s+|function\\s+|class\\s+)?${nameEsc}\\b`),
    new RegExp(`^\\s*(?:export\\s+)?(?:interface|type|enum)\\s+${nameEsc}\\b`),
    new RegExp(`^\\s*(?:def|class)\\s+${nameEsc}\\b`),
  ];
  try {
    const lines = readFileSync(absFile, 'utf8').split(/\r?\n/);
    for (const re of patterns) {
      for (let i = 0; i < lines.length; i += 1) {
        const m = re.exec(lines[i]);
        if (m) return { line: i + 1, column: lines[i].indexOf(symbolName) + 1 || 1 };
      }
    }
    const symbolEsc = symbolName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const extraPatterns = [
      new RegExp(`^\\s*def\\s+${symbolEsc}\\b`),
    ];
    for (const re of extraPatterns) {
      for (let i = 0; i < lines.length; i += 1) {
        const m = re.exec(lines[i]);
        if (m) return { line: i + 1, column: lines[i].indexOf(symbolName, m.index) + 1 || 1 };
      }
    }
    // For Vue SFC default import with no specific symbol, jump to `<script>` block
  } catch {
    /* ignore */
  }
  return { line: 1, column: 1 };
}

/** Extract import specifier and symbol name near the cursor line/col. */
export function extractImportAtCursor(text, line, column) {
  const lines = String(text || '').split(/\r?\n/);
  const idx = Math.max(0, Math.min(lines.length - 1, (Number(line) || 1) - 1));
  const lineText = lines[idx] || '';
  const col = Math.max(1, Number(column) || 1);

  // 1. Direct string literal under cursor (import '...', from '...', import('...'), require('...'))
  const strRe = /(['"])([^'"\n]+)\1/g;
  let m;
  while ((m = strRe.exec(lineText))) {
    const startCol = m.index + 1;
    const endCol = m.index + m[0].length;
    if (col >= startCol && col <= endCol) {
      return { specifier: m[2], symbol: '' };
    }
  }

  // 2. Cursor on an identifier inside an import statement (default or named)
  const importLineRe = /\bimport\s+([\s\S]+?)\s+from\s+(['"])([^'"\n]+)\2/;
  const dm = importLineRe.exec(lineText);
  if (dm) {
    const clause = dm[1];
    const namedMatch = /\{([^}]+)\}/.exec(clause);
    if (namedMatch && lineText.includes('{')) {
      const braceCol = lineText.indexOf('{') + 2;
      const inner = namedMatch[1];
      if (col >= braceCol && col <= braceCol + inner.length) {
        const symRe = /([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?/g;
        let sm;
        while ((sm = symRe.exec(inner))) {
          if (sm[1] === 'as') continue;
          const symStart = braceCol + sm.index;
          const symEnd = symStart + sm[0].length;
          if (col >= symStart && col <= symEnd) {
            return { specifier: dm[3], symbol: sm[2] || sm[1] };
          }
        }
      }
    } else {
      // Default import identifier (or namespace `* as ns`)
      const clauseCol = lineText.indexOf(clause) + 1;
      if (col >= clauseCol && col <= clauseCol + clause.length) {
        const clean = clause.replace(/^\*\s*as\s+/, '').trim();
        return { specifier: dm[3], symbol: /^[A-Za-z_$]/.test(clean) ? clean : '' };
      }
    }
  }

  // 2b. Identifier usage anywhere in the file that matches an imported binding
  //     (covers `foo()` in JS or `<MyComp />` in Vue templates)
  const wordRe = /[A-Za-z_$][\w$]*/g;
  let wm;
  while ((wm = wordRe.exec(lineText))) {
    if (col >= wm.index + 1 && col <= wm.index + wm[0].length + 1) {
      const word = wm[0];
      if (['import', 'from', 'const', 'let', 'var', 'function', 'return', 'export'].includes(word)) break;
      const fullText = String(text || '');
      // `import Name ... from '...'`
      const defRe = new RegExp(`\\bimport\\s+${word}\\b[\\s\\S]{0,120}?\\bfrom\\s+(['"])([^'"\\n]+)\\1`);
      const dMatch = defRe.exec(fullText);
      if (dMatch) return { specifier: dMatch[2], symbol: '' };
      // `import { foo } from '...'` or `import { foo as bar } from '...'`
      const namedBlockRe = /\bimport\s*(?:type\s+)?\{([\s\S]*?)\}\s*from\s*(['"])([^'"\n]+)\2/g;
      let nb;
      while ((nb = namedBlockRe.exec(fullText))) {
        const names = nb[1].split(',').map((s) => s.trim()).filter(Boolean);
        for (const entry of names) {
          const parts = entry.split(/\s+as\s+/).map((s) => s.trim());
          const orig = parts[0] || '';
          const local = parts[1] || parts[0] || '';
          if (local === word && orig) {
            // Check if cursor is inside the `import { ... }` braces: use original export name
            const openBrace = fullText.lastIndexOf('{', nb.index + nb[1].length + 7);
            void openBrace;
            return { specifier: nb[3], symbol: orig, localSymbol: local };
          }
        }
      }
      break;
    }
  }

  // 3. Multi-line import: cursor on a line without from, look nearby (up to 12 lines above)
  for (let i = idx; i >= Math.max(0, idx - 12); i -= 1) {
    const row = lines[i] || '';
    if (/^\s*(?:import|const\b.*\brequire\s*\()/.test(row) || /\bimport\s*\(/.test(row) || /\bfrom\s+['"]/.test(row)) {
      const full = lines.slice(i, Math.min(lines.length, i + 20)).join('\n');
      const fm = /\bfrom\s+(['"])([^'"\n]+)\1/.exec(full) || /\b(?:import|require)\s*\(\s*(['"])([^'"\n]+)\1/.exec(full);
      if (fm) {
        return { specifier: fm[2] || fm[3], symbol: '' };
      }
      break;
    }
    if (row.includes(';') && i !== idx) break;
  }

  // 4. Bare module specifier string on the line (Ctrl+Click anywhere on `import ... from '@/x'`)
  const fromAny = /\bfrom\s+(['"])([^'"\n]+)\1/.exec(lineText)
    || /\b(?:import|require)\s*\(\s*(['"])([^'"\n]+)\1/.exec(lineText);
  if (fromAny) return { specifier: fromAny[2] || fromAny[3], symbol: '' };

  return null;
}
