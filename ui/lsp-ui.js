/**
 * Code outline, LSP navigation / hover and Problems controller.
 *
 * The panel is sandboxed and cannot spawn language servers itself, so every
 * outline, navigation, hover and diagnostics query goes through app-only MCP
 * tools (`lsp_*`) handled by the local server. The controller also keeps the
 * dirty editor buffer in sync with the language server and renders the
 * collapsible outline / problems drawer inside the editor.
 */
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js';
import { iconEl } from './icons.js';

const SYNC_DELAY_MS = 320;
const OUTLINE_DELAY_MS = 520;
const DIAGNOSTICS_DELAY_MS = 650;
const DIAGNOSTICS_WAIT_MS = 1200;
const MARKER_OWNER = 'sidebench-lsp';

const BUILTIN_SYMBOL_LANGS = new Set([
  'javascript',
  'typescript',
  'css',
  'scss',
  'less',
  'json',
]);

const MONACO_SYMBOL_KIND = {
  file: monaco.languages.SymbolKind.File,
  module: monaco.languages.SymbolKind.Module,
  namespace: monaco.languages.SymbolKind.Namespace,
  package: monaco.languages.SymbolKind.Package,
  class: monaco.languages.SymbolKind.Class,
  method: monaco.languages.SymbolKind.Method,
  property: monaco.languages.SymbolKind.Property,
  field: monaco.languages.SymbolKind.Field,
  constructor: monaco.languages.SymbolKind.Constructor,
  enum: monaco.languages.SymbolKind.Enum,
  interface: monaco.languages.SymbolKind.Interface,
  function: monaco.languages.SymbolKind.Function,
  variable: monaco.languages.SymbolKind.Variable,
  constant: monaco.languages.SymbolKind.Constant,
  string: monaco.languages.SymbolKind.String,
  number: monaco.languages.SymbolKind.Number,
  boolean: monaco.languages.SymbolKind.Boolean,
  array: monaco.languages.SymbolKind.Array,
  object: monaco.languages.SymbolKind.Object,
  key: monaco.languages.SymbolKind.Key,
  null: monaco.languages.SymbolKind.Null,
  enumMember: monaco.languages.SymbolKind.EnumMember,
  struct: monaco.languages.SymbolKind.Struct,
  event: monaco.languages.SymbolKind.Event,
  operator: monaco.languages.SymbolKind.Operator,
  typeParameter: monaco.languages.SymbolKind.TypeParameter,
};

const KIND_LABEL = {
  file: 'file',
  module: 'mod',
  namespace: 'ns',
  package: 'pkg',
  class: 'class',
  method: 'method',
  property: 'prop',
  field: 'field',
  constructor: 'ctor',
  enum: 'enum',
  interface: 'iface',
  function: 'fn',
  variable: 'var',
  constant: 'const',
  enumMember: 'enum',
  struct: 'struct',
  event: 'event',
  operator: 'op',
  typeParameter: 'type',
  type: 'type',
  impl: 'impl',
  heading: 'H',
  selector: 'css',
  key: 'key',
  section: 'tag',
  symbol: 'sym',
};

const SEVERITY_META = {
  error: { rank: 0, icon: 'circle-x', label: '错误', cls: 'err' },
  warning: { rank: 1, icon: 'triangle-alert', label: '警告', cls: 'warn' },
  info: { rank: 2, icon: 'circle-alert', label: '信息', cls: 'info' },
  hint: { rank: 3, icon: 'circle-alert', label: '提示', cls: 'hint' },
};

function pathKey(abs) {
  return String(abs || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

function baseName(abs) {
  const norm = String(abs || '').replace(/\\/g, '/').replace(/\/+$/, '');
  const cut = norm.lastIndexOf('/');
  return cut >= 0 ? norm.slice(cut + 1) : norm;
}

function dirName(abs) {
  const norm = String(abs || '').replace(/\\/g, '/').replace(/\/+$/, '');
  const cut = norm.lastIndexOf('/');
  return cut >= 0 ? norm.slice(0, cut) : '';
}

function isVueFile(abs) {
  return /\.vue$/i.test(String(abs || ''));
}

function markerSeverityToName(severity) {
  if (severity === monaco.MarkerSeverity.Error) return 'error';
  if (severity === monaco.MarkerSeverity.Warning) return 'warning';
  if (severity === monaco.MarkerSeverity.Info) return 'info';
  return 'hint';
}

function toMarkerSeverity(name) {
  if (name === 'error') return monaco.MarkerSeverity.Error;
  if (name === 'warning') return monaco.MarkerSeverity.Warning;
  if (name === 'info') return monaco.MarkerSeverity.Info;
  return monaco.MarkerSeverity.Hint;
}

function clampRange(item) {
  const line = Math.max(1, Number(item.line) || 1);
  const column = Math.max(1, Number(item.column) || 1);
  let endLine = Math.max(line, Number(item.endLine) || line);
  let endColumn = Math.max(1, Number(item.endColumn) || column);
  if (endLine === line && endColumn <= column) endColumn = column + 1;
  if (endLine > line && endColumn < 1) endColumn = 1;
  return { line, column, endLine, endColumn };
}

function toMonacoDocumentSymbol(sym) {
  const start = clampRange({
    line: sym.line,
    column: sym.column,
    endLine: sym.endLine,
    endColumn: sym.endColumn,
  });
  const select = clampRange({
    line: sym.selectionLine || start.line,
    column: sym.selectionColumn || start.column,
    endLine: sym.selectionLine || start.line,
    endColumn: (sym.selectionColumn || start.column) + 1,
  });
  const range = new monaco.Range(start.line, start.column, start.endLine, start.endColumn);
  const selectLine = Math.min(Math.max(select.line, start.line), start.endLine);
  const selectColumn = Math.max(1, select.column);
  const selectionRange = new monaco.Range(
    selectLine,
    selectColumn,
    selectLine,
    selectColumn + 1,
  );
  const out = {
    name: String(sym.name || ''),
    detail: String(sym.detail || ''),
    kind: MONACO_SYMBOL_KIND[sym.kind] ?? monaco.languages.SymbolKind.Variable,
    range,
    selectionRange,
    tags: [],
    children: [],
  };
  if (Array.isArray(sym.children) && sym.children.length) {
    out.children = sym.children.map(toMonacoDocumentSymbol);
  }
  return out;
}

function formatLocationLabel(loc) {
  const line = Math.max(1, Number(loc.line) || 1);
  const column = Math.max(1, Number(loc.column) || 1);
  return `${baseName(loc.abs)}:${line}:${column}`;
}

/**
 * @param {{
 *   callTool: (name: string, args?: object) => Promise<any>,
 *   onOpenLocation: (loc: { abs: string, line: number, column: number, length?: number }) => Promise<void> | void,
 *   onToast?: (message: string) => void,
 *   getEditor: () => import('monaco-editor').editor.IStandaloneCodeEditor | null,
 *   els: Record<string, HTMLElement | null>,
 * }} options
 */
export function createLspController({ callTool, onOpenLocation, onToast, getEditor, els }) {
  const el = els;

  let activeAbs = '';
  let activeKey = '';
  let drawerOpen = false;
  let activeTab = 'outline';

  /** @type {Set<string>} */
  let collapsedKeys = new Set();

  const outlineState = {
    abs: '',
    absKey: '',
    symbols: [],
    language: '',
    languageLabel: '',
    installable: false,
    lsp: false,
    source: 'fallback',
    server: '',
    installHint: '',
    missing: false,
    error: '',
    loading: false,
    stale: true,
  };

  /** @type {Map<string, { abs: string, items: any[], language: string, languageLabel: string, installable: boolean, lsp: boolean, server: string, installHint: string, error: string, loading: boolean, at: number }>} */
  const diagnosticsByFile = new Map();

  /** @type {Map<string, { busy: boolean, error: string }>} */
  const installStates = new Map();

  const hoverCache = new Map();
  let inflightDefinition = null;
  let openedDefinition = { key: '', at: 0 };
  let syncTimer = 0;
  let outlineTimer = 0;
  let diagnosticsTimer = 0;
  let outlineSeq = 0;
  let diagnosticsSeq = 0;

  let pickerItems = [];
  let pickerActive = 0;

  let attachedEditor = null;
  let providersRegistered = false;
  let markerSuppressed = false;

  function editor() {
    return getEditor?.() || null;
  }

  function model() {
    return editor()?.getModel() || null;
  }

  function currentText() {
    const ed = editor();
    return ed ? ed.getValue() : '';
  }

  function clearTimers() {
    if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = 0;
    }
    if (outlineTimer) {
      clearTimeout(outlineTimer);
      outlineTimer = 0;
    }
    if (diagnosticsTimer) {
      clearTimeout(diagnosticsTimer);
      diagnosticsTimer = 0;
    }
  }

  async function syncToServer(abs, action, text) {
    if (!abs) return null;
    const payload = { abs, action };
    if (action !== 'close' && typeof text === 'string') payload.text = text;
    try {
      return await callTool('lsp_sync', payload);
    } catch {
      return null;
    }
  }

  function syncOutlineFromResult(abs, result) {
    outlineState.abs = abs;
    outlineState.absKey = pathKey(abs);
    outlineState.symbols = Array.isArray(result?.symbols) ? result.symbols : [];
    outlineState.language = result?.language || '';
    outlineState.languageLabel = result?.languageLabel || '';
    outlineState.installable = Boolean(result?.installable);
    outlineState.lsp = Boolean(result?.lsp);
    outlineState.source = result?.source || 'fallback';
    outlineState.server = result?.server || '';
    outlineState.installHint = result?.installHint || '';
    outlineState.missing = Boolean(result?.missing);
    outlineState.error = result?.error || '';
    outlineState.loading = false;
    outlineState.stale = false;
    if (outlineState.lsp && outlineState.language) installStates.delete(outlineState.language);
    collapsedKeys = new Set();
  }

  function emptyOutline(abs = '') {
    outlineState.abs = abs;
    outlineState.absKey = abs ? pathKey(abs) : '';
    outlineState.symbols = [];
    outlineState.language = '';
    outlineState.languageLabel = '';
    outlineState.installable = false;
    outlineState.lsp = false;
    outlineState.source = 'fallback';
    outlineState.server = '';
    outlineState.installHint = '';
    outlineState.missing = false;
    outlineState.error = '';
    outlineState.loading = false;
    outlineState.stale = true;
    collapsedKeys = new Set();
  }

  function applyModelMarkers(abs, items, sourceLabel) {
    if (!activeAbs || pathKey(abs) !== activeKey) return;
    const m = model();
    if (!m) return;
    const markers = (items || []).map((item) => {
      const range = clampRange(item);
      const code = item.code;
      return {
        startLineNumber: range.line,
        startColumn: range.column,
        endLineNumber: range.endLine,
        endColumn: range.endColumn,
        message: String(item.message || ''),
        severity: toMarkerSeverity(item.severity),
        source: String(item.source || sourceLabel || 'LSP'),
        ...(code != null && String(code) ? { code: String(code) } : {}),
      };
    });
    markerSuppressed = true;
    try {
      monaco.editor.setModelMarkers(m, MARKER_OWNER, markers);
    } finally {
      markerSuppressed = false;
    }
  }

  function applyCachedMarkersForActive() {
    const m = model();
    if (!m) return;
    const entry = diagnosticsByFile.get(activeKey);
    if (entry && Array.isArray(entry.items) && entry.items.length) {
      applyModelMarkers(activeAbs, entry.items, entry.server || 'LSP');
    } else {
      markerSuppressed = true;
      try {
        monaco.editor.setModelMarkers(m, MARKER_OWNER, []);
      } finally {
        markerSuppressed = false;
      }
    }
    updateSummary();
  }

  function buildProblemGroups() {
    /** @type {Map<string, { abs: string, items: any[] }>} */
    const map = new Map();
    const m = model();
    if (m && activeAbs) {
      const markers = monaco.editor.getModelMarkers({ resource: m.uri });
      const items = markers.map((mk) => ({
        abs: activeAbs,
        line: mk.startLineNumber,
        column: mk.startColumn,
        endLine: mk.endLineNumber,
        endColumn: mk.endColumn,
        severity: markerSeverityToName(mk.severity),
        message: String(mk.message || ''),
        source: String(mk.source || ''),
        code: mk.code?.value ?? mk.code ?? '',
      }));
      if (items.length) map.set(activeKey, { abs: activeAbs, items });
    }
    for (const [key, entry] of diagnosticsByFile) {
      if (key === activeKey || !entry?.items?.length) continue;
      map.set(key, {
        abs: entry.abs,
        items: entry.items.map((item) => ({ ...item, abs: item.abs || entry.abs })),
      });
    }
    const groups = [...map.values()].map((group) => ({
      abs: group.abs,
      items: group.items.slice().sort((a, b) => {
        const ra = (SEVERITY_META[a.severity] || SEVERITY_META.hint).rank;
        const rb = (SEVERITY_META[b.severity] || SEVERITY_META.hint).rank;
        if (ra !== rb) return ra - rb;
        return (Number(a.line) || 0) - (Number(b.line) || 0)
          || (Number(a.column) || 0) - (Number(b.column) || 0);
      }),
    }));
    groups.sort((a, b) => {
      const ak = pathKey(a.abs);
      const bk = pathKey(b.abs);
      if (ak === activeKey) return -1;
      if (bk === activeKey) return 1;
      return String(a.abs).localeCompare(String(b.abs));
    });
    return groups;
  }

  function countModelMarkers() {
    const m = model();
    if (!m) return { errors: 0, warnings: 0, total: 0, markers: [] };
    const markers = monaco.editor.getModelMarkers({ resource: m.uri });
    let errors = 0;
    let warnings = 0;
    for (const mk of markers) {
      if (mk.severity === monaco.MarkerSeverity.Error) errors += 1;
      else if (mk.severity === monaco.MarkerSeverity.Warning) warnings += 1;
    }
    return { errors, warnings, total: markers.length, markers };
  }

  function updateSummary() {
    const hasText = Boolean(activeAbs);
    if (el.summaryBtn) el.summaryBtn.classList.toggle('hidden', !hasText);
    if (!hasText) return;
    const { errors, warnings } = countModelMarkers();
    if (el.errorCount) {
      el.errorCount.textContent = String(errors);
      el.errorCount.classList.toggle('has-issues', errors > 0);
    }
    if (el.warningCount) {
      el.warningCount.textContent = String(warnings);
      el.warningCount.classList.toggle('has-issues', warnings > 0);
    }
    if (el.summaryBtn) {
      el.summaryBtn.title = `问题：${errors} 个错误，${warnings} 个警告${drawerOpen && activeTab === 'problems' ? '（点击收起）' : '（点击展开）'}`;
      el.summaryBtn.setAttribute('aria-pressed', String(drawerOpen && activeTab === 'problems'));
    }
    const groups = buildProblemGroups();
    const total = groups.reduce((sum, g) => sum + g.items.length, 0);
    if (el.problemsBadge) {
      el.problemsBadge.textContent = total ? String(total) : '';
      el.problemsBadge.classList.toggle('hidden', total === 0);
    }
  }

  function syncTabButtons() {
    if (!el.tabOutline || !el.tabProblems) return;
    const outlineActive = activeTab === 'outline';
    el.tabOutline.classList.toggle('active', outlineActive);
    el.tabProblems.classList.toggle('active', !outlineActive);
    el.tabOutline.setAttribute('aria-selected', String(outlineActive));
    el.tabProblems.setAttribute('aria-selected', String(!outlineActive));
    if (el.outlineBtn) {
      el.outlineBtn.setAttribute('aria-pressed', String(drawerOpen && activeTab === 'outline'));
      el.outlineBtn.title = `代码大纲（Ctrl+Shift+O）${drawerOpen && activeTab === 'outline' ? ' · 点击收起' : ''}`;
    }
  }

  function updateChrome() {
    const hasText = Boolean(activeAbs);
    el.outlineBtn?.classList.toggle('hidden', !hasText);
    el.summaryBtn?.classList.toggle('hidden', !hasText);
    if (!hasText) {
      closeDrawer();
      return;
    }
    syncTabButtons();
    updateSummary();
  }

  function symbolNodeKey(sym, path) {
    return `${path}:${sym.kind || ''}:${sym.name || ''}:${sym.selectionLine || sym.line || 0}:${sym.selectionColumn || sym.column || 0}`;
  }

  function appendOutlineRows(fragment, symbols, depth, prefix) {
    for (const sym of symbols) {
      const key = symbolNodeKey(sym, prefix);
      const hasChildren = Array.isArray(sym.children) && sym.children.length > 0;
      const collapsed = hasChildren && collapsedKeys.has(key);
      const line = Math.max(1, Number(sym.selectionLine || sym.line) || 1);
      const column = Math.max(1, Number(sym.selectionColumn || sym.column) || 1);

      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'lsp-outline-row';
      row.dataset.kind = String(sym.kind || 'symbol');
      row.style.setProperty('--lsp-depth', String(Math.min(depth, 8)));
      row.title = `${sym.name || ''}${sym.detail ? ` ${sym.detail}` : ''} · 第 ${line} 行`;

      const twisty = document.createElement('span');
      twisty.className = `lsp-outline-twisty${hasChildren ? '' : ' empty'}`;
      if (hasChildren) {
        const iconNode = iconEl(collapsed ? 'chevron-right' : 'chevron-down');
        if (iconNode) twisty.append(iconNode);
        twisty.addEventListener('click', (event) => {
          event.stopPropagation();
          if (collapsedKeys.has(key)) collapsedKeys.delete(key);
          else collapsedKeys.add(key);
          renderOutlineBody();
        });
      }

      const kind = document.createElement('span');
      kind.className = 'lsp-symbol-kind';
      kind.textContent = KIND_LABEL[sym.kind] || sym.kind || 'sym';

      const name = document.createElement('span');
      name.className = 'lsp-symbol-name';
      name.textContent = String(sym.name || '(anonymous)');

      row.append(twisty, kind, name);
      if (sym.detail) {
        const detail = document.createElement('span');
        detail.className = 'lsp-symbol-detail';
        detail.textContent = String(sym.detail);
        row.append(detail);
      }
      const lineEl = document.createElement('span');
      lineEl.className = 'lsp-symbol-line';
      lineEl.textContent = String(line);
      row.append(lineEl);

      row.addEventListener('click', () => {
        const targetAbs = outlineState.abs || activeAbs;
        if (!targetAbs) return;
        void onOpenLocation({ abs: targetAbs, line, column });
      });

      fragment.append(row);
      if (hasChildren && !collapsed) {
        appendOutlineRows(fragment, sym.children, depth + 1, key);
      }
    }
  }

  function renderOutlineBody() {
    if (!el.body) return;
    el.body.replaceChildren();
    if (outlineState.loading && outlineState.absKey === activeKey) {
      const note = document.createElement('div');
      note.className = 'lsp-empty';
      note.textContent = '正在加载大纲…';
      el.body.append(note);
      return;
    }
    if (outlineState.absKey !== activeKey) {
      const note = document.createElement('div');
      note.className = 'lsp-empty';
      note.textContent = '正在加载大纲…';
      el.body.append(note);
      return;
    }
    if (!outlineState.symbols.length) {
      const note = document.createElement('div');
      note.className = 'lsp-empty';
      note.textContent = '当前文件没有可识别的符号';
      el.body.append(note);
      return;
    }
    const fragment = document.createDocumentFragment();
    appendOutlineRows(fragment, outlineState.symbols, 0, `${outlineState.absKey}:root`);
    el.body.append(fragment);
  }

  function renderProblemsBody(groups) {
    if (!el.body) return;
    el.body.replaceChildren();
    const entry = diagnosticsByFile.get(activeKey);
    if (!groups.length && entry?.loading) {
      const note = document.createElement('div');
      note.className = 'lsp-empty';
      note.textContent = '正在读取诊断…';
      el.body.append(note);
      return;
    }
    if (!groups.length) {
      const note = document.createElement('div');
      note.className = 'lsp-empty';
      note.textContent = '暂无问题';
      el.body.append(note);
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const group of groups) {
      const groupEl = document.createElement('div');
      groupEl.className = 'lsp-problem-group';

      const head = document.createElement('div');
      head.className = 'lsp-problem-group-head';
      head.title = group.abs;
      const fileLabel = document.createElement('span');
      fileLabel.className = 'lsp-problem-file';
      fileLabel.textContent = baseName(group.abs);
      const dirLabel = document.createElement('span');
      dirLabel.className = 'lsp-problem-dir';
      dirLabel.textContent = dirName(group.abs);
      const countLabel = document.createElement('span');
      countLabel.className = 'lsp-problem-count';
      countLabel.textContent = String(group.items.length);
      head.append(fileLabel, dirLabel, countLabel);
      groupEl.append(head);

      for (const item of group.items) {
        const meta = SEVERITY_META[item.severity] || SEVERITY_META.hint;
        const row = document.createElement('button');
        row.type = 'button';
        row.className = `lsp-problem-row severity-${meta.cls}`;
        const line = Math.max(1, Number(item.line) || 1);
        const column = Math.max(1, Number(item.column) || 1);
        row.title = `${item.message || ''}${item.source ? `\n来源：${item.source}` : ''}`;

        const glyph = document.createElement('span');
        glyph.className = 'lsp-problem-glyph';
        const iconNode = iconEl(meta.icon);
        if (iconNode) glyph.append(iconNode);

        const content = document.createElement('span');
        content.className = 'lsp-problem-content';
        const msg = document.createElement('span');
        msg.className = 'lsp-problem-msg';
        msg.textContent = String(item.message || '未知问题');
        const sub = document.createElement('span');
        sub.className = 'lsp-problem-meta';
        const lineLabel = document.createElement('span');
        lineLabel.className = 'lsp-problem-line';
        lineLabel.textContent = `${line}:${column}`;
        sub.append(lineLabel);
        if (item.source) {
          const src = document.createElement('span');
          src.className = 'lsp-problem-source';
          src.textContent = String(item.source);
          sub.append(src);
        }
        content.append(msg, sub);
        row.append(glyph, content);

        row.addEventListener('click', () => {
          void onOpenLocation({ abs: group.abs || activeAbs, line, column });
        });
        groupEl.append(row);
      }
      fragment.append(groupEl);
    }
    el.body.append(fragment);
  }

  async function startInstall(language) {
    if (!language || !activeAbs) return;
    if (installStates.get(language)?.busy) return;
    const abs = activeAbs;
    installStates.set(language, { busy: true, error: '' });
    renderDrawerStatus();
    try {
      const result = await callTool('lsp_install_server', { abs, language });
      if (!result?.ok) throw new Error(result?.message || '安装失败');
      installStates.delete(language);
      onToast?.(result.message || '语言服务器安装完成');
      if (pathKey(abs) !== activeKey) return;
      if (!drawerOpen) return;
      if (activeTab === 'outline') {
        requestOutline();
        requestDiagnostics({ waitMs: DIAGNOSTICS_WAIT_MS });
      } else {
        outlineState.stale = true;
        requestDiagnostics({ waitMs: DIAGNOSTICS_WAIT_MS });
      }
    } catch (error) {
      installStates.set(language, { busy: false, error: error?.message || '安装失败' });
      if (pathKey(abs) === activeKey) renderDrawerStatus();
    }
  }

  function renderDrawerStatus() {
    if (!el.status) return;
    const parts = [];
    let offline = false;
    let installLanguage = '';
    let installLabel = '';
    let installHint = '';
    let installable = false;
    let isMissing = true;
    if (activeTab === 'outline') {
      if (outlineState.loading && outlineState.absKey === activeKey) {
        parts.push('正在加载大纲…');
      } else if (outlineState.absKey === activeKey) {
        if (outlineState.lsp) parts.push(`LSP · ${outlineState.server || '语言服务器'}`);
        else if (outlineState.source === 'fallback') parts.push('单文件解析');
        if (outlineState.error) parts.push(outlineState.error);
        if (!outlineState.lsp) {
          offline = true;
          installLanguage = outlineState.language || '';
          installLabel = outlineState.languageLabel || '';
          installHint = outlineState.installHint || '';
          installable = Boolean(outlineState.installable && installLanguage);
          isMissing = outlineState.missing !== false;
          if (isMissing) {
            if (installable) {
              parts.push(installLabel ? `未检测到 ${installLabel} 语言服务器` : '未检测到语言服务器');
            } else if (installHint) {
              parts.push(`未检测到语言服务器，安装方式：${installHint}`);
            }
          } else if (!outlineState.error) {
            parts.push(`${installLabel || '语言服务器'} 连接异常，可尝试重新安装`);
          }
        }
      } else {
        parts.push('正在加载大纲…');
      }
    } else {
      const entry = diagnosticsByFile.get(activeKey);
      if (entry?.loading) parts.push('正在读取诊断…');
      if (entry?.lsp) parts.push(`LSP · ${entry.server || '语言服务器'}`);
      if (entry?.error) parts.push(entry.error);
      if (entry && entry.lsp === false) {
        offline = true;
        installLanguage = entry.language || '';
        installLabel = entry.languageLabel || '';
        installHint = entry.installHint || '';
        installable = Boolean(entry.installable && installLanguage);
        isMissing = entry.missing !== false;
        if (isMissing) {
          if (installable) {
            parts.push(installLabel ? `未检测到 ${installLabel} 语言服务器` : '未检测到语言服务器');
          } else if (installHint) {
            parts.push(`未检测到语言服务器，安装方式：${installHint}`);
          }
        } else if (!entry.error) {
          parts.push(`${installLabel || '语言服务器'} 连接异常，可尝试重新安装`);
        }
      }
    }
    const installState = installLanguage ? installStates.get(installLanguage) : null;
    const hasButton = Boolean(installable);
    const text = parts.filter(Boolean).join('\n');
    el.status.replaceChildren();
    if (text) {
      const textEl = document.createElement('div');
      textEl.className = 'lsp-status-text';
      textEl.textContent = text;
      el.status.append(textEl);
    }
    if (hasButton) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lsp-install-btn';
      btn.disabled = Boolean(installState?.busy);
      const iconNode = iconEl('download');
      if (iconNode) btn.append(iconNode);
      const labelEl = document.createElement('span');
      labelEl.textContent = installState?.busy ? '正在安装…' : (isMissing ? '一键安装' : '重新安装');
      btn.append(labelEl);
      const targetName = installLabel || installLanguage;
      btn.title = installHint || `安装 ${targetName} 语言服务器`;
      btn.setAttribute('aria-label', installState?.busy
        ? `正在安装 ${targetName} 语言服务器`
        : `一键安装 ${targetName} 语言服务器`);
      btn.addEventListener('click', () => {
        void startInstall(installLanguage);
      });
      el.status.append(btn);
    }
    if (installState?.error) {
      const errorEl = document.createElement('div');
      errorEl.className = 'lsp-install-error';
      errorEl.textContent = installState.error;
      el.status.append(errorEl);
    }
    el.status.classList.toggle('hidden', !text && !hasButton && !installState?.error);
    el.status.classList.toggle('lsp-status-offline', offline);
  }

  function renderDrawer() {
    if (!el.drawer) return;
    if (!drawerOpen || !activeAbs) {
      el.drawer.classList.add('hidden');
      return;
    }
    el.drawer.classList.remove('hidden');
    syncTabButtons();
    renderDrawerStatus();
    const groups = buildProblemGroups();
    if (el.problemsBadge) {
      const total = groups.reduce((sum, g) => sum + g.items.length, 0);
      el.problemsBadge.textContent = total ? String(total) : '';
      el.problemsBadge.classList.toggle('hidden', total === 0);
    }
    if (activeTab === 'outline') renderOutlineBody();
    else renderProblemsBody(groups);
  }

  function requestOutline() {
    if (!activeAbs) return;
    const abs = activeAbs;
    const key = activeKey;
    const seq = ++outlineSeq;
    outlineState.abs = abs;
    outlineState.absKey = key;
    outlineState.loading = true;
    outlineState.error = '';
    outlineState.stale = false;
    renderDrawer();
    (async () => {
      try {
        const result = await callTool('lsp_document_symbols', {
          abs,
          text: currentText(),
        });
        if (seq !== outlineSeq || key !== activeKey) return;
        syncOutlineFromResult(abs, result);
      } catch (error) {
        if (seq !== outlineSeq || key !== activeKey) return;
        outlineState.abs = abs;
        outlineState.absKey = key;
        outlineState.symbols = [];
        outlineState.language = '';
        outlineState.languageLabel = '';
        outlineState.installable = false;
        outlineState.lsp = false;
        outlineState.source = 'fallback';
        outlineState.server = '';
        outlineState.installHint = '';
        outlineState.missing = false;
        outlineState.error = error?.message || '加载大纲失败';
        outlineState.loading = false;
        outlineState.stale = false;
      }
      if (drawerOpen && activeTab === 'outline') renderDrawer();
    })();
  }

  function scheduleOutlineRefresh() {
    if (!activeAbs) return;
    if (outlineTimer) clearTimeout(outlineTimer);
    outlineTimer = setTimeout(() => {
      outlineTimer = 0;
      if (!activeAbs) return;
      if (drawerOpen && activeTab === 'outline') requestOutline();
      else outlineState.stale = true;
    }, OUTLINE_DELAY_MS);
  }

  function requestDiagnostics({ waitMs = 0 } = {}) {
    if (!activeAbs) return;
    const abs = activeAbs;
    const key = activeKey;
    const seq = ++diagnosticsSeq;
    const prev = diagnosticsByFile.get(key);
    diagnosticsByFile.set(key, {
      abs,
      items: prev?.items || [],
      language: prev?.language || '',
      languageLabel: prev?.languageLabel || '',
      installable: Boolean(prev?.installable),
      lsp: prev?.lsp ?? false,
      server: prev?.server || '',
      installHint: prev?.installHint || '',
      missing: Boolean(prev?.missing),
      error: '',
      loading: true,
      at: prev?.at || 0,
    });
    if (drawerOpen && activeTab === 'problems') renderDrawer();
    (async () => {
      try {
        const result = await callTool('lsp_diagnostics', {
          abs,
          text: currentText(),
          waitMs,
        });
        if (seq !== diagnosticsSeq || key !== activeKey) return;
        const items = Array.isArray(result?.diagnostics) ? result.diagnostics : [];
        const language = result?.language || '';
        const lspState = Boolean(result?.lsp);
        diagnosticsByFile.set(key, {
          abs,
          items,
          language,
          languageLabel: result?.languageLabel || '',
          installable: Boolean(result?.installable),
          lsp: lspState,
          server: result?.server || '',
          installHint: result?.installHint || '',
          missing: Boolean(result?.missing),
          error: result?.error || '',
          loading: false,
          at: Date.now(),
        });
        if (lspState && language) installStates.delete(language);
        applyModelMarkers(abs, items, result?.server || 'LSP');
      } catch (error) {
        if (seq !== diagnosticsSeq || key !== activeKey) return;
        diagnosticsByFile.set(key, {
          abs,
          items: [],
          language: '',
          languageLabel: '',
          installable: false,
          lsp: false,
          server: '',
          installHint: '',
          missing: false,
          error: error?.message || '读取诊断失败',
          loading: false,
          at: Date.now(),
        });
        applyModelMarkers(abs, [], 'LSP');
      }
      updateSummary();
      if (drawerOpen && activeTab === 'problems') renderDrawer();
    })();
  }

  function scheduleDiagnosticsRefresh() {
    if (!activeAbs) return;
    if (diagnosticsTimer) clearTimeout(diagnosticsTimer);
    diagnosticsTimer = setTimeout(() => {
      diagnosticsTimer = 0;
      if (!activeAbs) return;
      requestDiagnostics({ waitMs: DIAGNOSTICS_WAIT_MS });
    }, DIAGNOSTICS_DELAY_MS);
  }

  function scheduleChange() {
    if (!activeAbs) return;
    const abs = activeAbs;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncTimer = 0;
      if (!activeAbs) return;
      void syncToServer(abs, 'change', currentText());
    }, SYNC_DELAY_MS);
    scheduleOutlineRefresh();
    scheduleDiagnosticsRefresh();
  }

  function openDrawer(tab = activeTab) {
    if (!activeAbs) return;
    const nextTab = tab === 'problems' ? 'problems' : 'outline';
    const wasOpen = drawerOpen;
    const wasTab = activeTab;
    drawerOpen = true;
    activeTab = nextTab;
    el.drawer?.classList.remove('hidden');
    syncTabButtons();
    renderDrawer();
    if (activeTab === 'outline') {
      const needsRefresh = !wasOpen || wasTab !== 'outline'
        || outlineState.absKey !== activeKey || outlineState.stale;
      if (needsRefresh) requestOutline();
      else renderDrawer();
    } else if (activeTab === 'problems') {
      requestDiagnostics({ waitMs: DIAGNOSTICS_WAIT_MS });
    }
    requestAnimationFrame(() => editor()?.layout?.());
  }

  function closeDrawer() {
    if (!el.drawer) return;
    const wasOpen = drawerOpen;
    drawerOpen = false;
    el.drawer.classList.add('hidden');
    syncTabButtons();
    updateSummary();
    if (wasOpen) requestAnimationFrame(() => editor()?.layout?.());
  }

  function toggleOutlineDrawer() {
    if (!activeAbs) return;
    if (drawerOpen && activeTab === 'outline') closeDrawer();
    else openDrawer('outline');
  }

  function toggleProblemsDrawer() {
    if (!activeAbs) return;
    if (drawerOpen && activeTab === 'problems') closeDrawer();
    else openDrawer('problems');
  }

  function onDocumentLoaded(abs, text) {
    clearTimers();
    const nextKey = abs ? pathKey(abs) : '';
    const changed = nextKey !== activeKey;
    activeAbs = abs || '';
    activeKey = nextKey;
    if (changed) {
      hoverCache.clear();
      outlineSeq += 1;
      diagnosticsSeq += 1;
      emptyOutline(activeAbs);
      const m = model();
      if (m) {
        markerSuppressed = true;
        try {
          monaco.editor.setModelMarkers(m, MARKER_OWNER, []);
        } finally {
          markerSuppressed = false;
        }
      }
    }
    if (!activeAbs) {
      closeDrawer();
      updateChrome();
      return;
    }
    updateChrome();
    void syncToServer(activeAbs, 'open', typeof text === 'string' ? text : currentText());
    applyCachedMarkersForActive();
    if (drawerOpen && activeTab === 'outline') requestOutline();
    requestDiagnostics({ waitMs: DIAGNOSTICS_WAIT_MS });
  }

  function onSaved(abs, text) {
    if (!abs) return;
    if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = 0;
    }
    const content = typeof text === 'string' ? text : currentText();
    void syncToServer(abs, 'save', content);
    if (pathKey(abs) === activeKey) {
      if (drawerOpen && activeTab === 'outline') requestOutline();
      else outlineState.stale = true;
      requestDiagnostics({ waitMs: DIAGNOSTICS_WAIT_MS });
    }
  }

  function onClosed(abs) {
    if (!abs) return;
    const key = pathKey(abs);
    diagnosticsByFile.delete(key);
    void syncToServer(abs, 'close');
    if (key === activeKey) {
      clearTimers();
      activeAbs = '';
      activeKey = '';
      hoverCache.clear();
      outlineSeq += 1;
      diagnosticsSeq += 1;
      emptyOutline('');
      const m = model();
      if (m) {
        markerSuppressed = true;
        try {
          monaco.editor.setModelMarkers(m, MARKER_OWNER, []);
        } finally {
          markerSuppressed = false;
        }
      }
      closeDrawer();
      updateChrome();
      return;
    }
    if (drawerOpen && activeTab === 'problems') renderDrawer();
    updateSummary();
  }

  function clearActive() {
    if (!activeAbs) {
      closeDrawer();
      updateChrome();
      return;
    }
    // Clear the active view without telling the server to close open tabs:
    // the caller is showing an image or an empty state, not closing tabs.
    clearTimers();
    activeAbs = '';
    activeKey = '';
    hoverCache.clear();
    outlineSeq += 1;
    diagnosticsSeq += 1;
    emptyOutline('');
    const m = model();
    if (m) {
      markerSuppressed = true;
      try {
        monaco.editor.setModelMarkers(m, MARKER_OWNER, []);
      } finally {
        markerSuppressed = false;
      }
    }
    closeDrawer();
    updateChrome();
  }

  function refreshActive() {
    if (!activeAbs) return;
    if (activeTab === 'outline') requestOutline();
    else requestDiagnostics({ waitMs: DIAGNOSTICS_WAIT_MS });
  }

  /* ------------------------------------------------------------- picker */

  function renderPicker() {
    if (!el.pickerList) return;
    el.pickerList.replaceChildren();
    if (!pickerItems.length) {
      const empty = document.createElement('div');
      empty.className = 'quick-open-empty';
      empty.textContent = '没有可跳转的结果';
      el.pickerList.append(empty);
      return;
    }
    pickerItems.forEach((loc, index) => {
      const row = document.createElement('div');
      row.className = `quick-open-row lsp-picker-row${index === pickerActive ? ' active' : ''}`;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(index === pickerActive));
      row.dataset.index = String(index);

      const glyph = document.createElement('span');
      glyph.className = 'quick-open-kind';
      const locateIcon = iconEl('locate-fixed');
      if (locateIcon) glyph.append(locateIcon);

      const head = document.createElement('span');
      head.className = 'lsp-picker-head-row';
      const name = document.createElement('span');
      name.className = 'quick-open-name lsp-picker-name';
      name.textContent = baseName(loc.abs);
      const fold = document.createElement('span');
      fold.className = 'quick-open-fold';
      fold.textContent = dirName(loc.abs);
      fold.title = loc.abs;
      const pos = document.createElement('span');
      pos.className = 'quick-open-code-ln';
      pos.textContent = `第 ${Math.max(1, Number(loc.line) || 1)} 行，第 ${Math.max(1, Number(loc.column) || 1)} 列`;
      head.append(name, fold, pos);

      const body = document.createElement('span');
      body.className = 'lsp-picker-snippet';
      body.textContent = String(loc.text || '').trim() || '（无预览内容）';

      row.append(glyph, head, body);
      row.addEventListener('mouseenter', () => {
        pickerActive = index;
        syncPickerActive();
      });
      row.addEventListener('click', () => acceptPicker(index));
      el.pickerList.append(row);
    });
    syncPickerActive();
  }

  function syncPickerActive() {
    if (!el.pickerList) return;
    const rows = el.pickerList.querySelectorAll('.lsp-picker-row');
    rows.forEach((row) => {
      const active = Number(row.dataset.index) === pickerActive;
      row.classList.toggle('active', active);
      row.setAttribute('aria-selected', String(active));
      if (active) row.scrollIntoView({ block: 'nearest' });
    });
  }

  function openPicker({ title, items, hint }) {
    if (!el.picker) return;
    pickerItems = Array.isArray(items) ? items : [];
    pickerActive = 0;
    if (el.pickerTitle) el.pickerTitle.textContent = title || '选择位置';
    if (el.pickerHint) el.pickerHint.textContent = hint || '↑↓ 选择 · Enter 跳转 · Esc 关闭';
    el.picker.classList.remove('hidden');
    renderPicker();
    el.picker.focus();
  }

  function closePicker(returnFocus = true) {
    if (!el.picker || el.picker.classList.contains('hidden')) return;
    el.picker.classList.add('hidden');
    pickerItems = [];
    if (returnFocus) editor()?.focus();
  }

  function acceptPicker(index) {
    const loc = pickerItems[index];
    closePicker(false);
    if (loc) void onOpenLocation(loc);
  }

  function movePicker(delta) {
    if (!pickerItems.length) return;
    const next = (pickerActive + delta + pickerItems.length) % pickerItems.length;
    pickerActive = next;
    syncPickerActive();
  }

  /* ----------------------------------------------------- LSP actions & providers */

  function fallbackMonacoAction(actionId) {
    const ed = editor();
    if (!ed) return;
    try {
      if (ed.getAction?.(actionId)) ed.trigger('sidebench', actionId, {});
    } catch {
      /* action may not exist in this monaco build */
    }
  }

  function queryDefinition(abs, line, column, text) {
    const key = `${pathKey(abs)}|${line}|${column}`;
    const now = Date.now();
    if (inflightDefinition && inflightDefinition.key === key && now - inflightDefinition.at < 500) {
      return inflightDefinition.promise;
    }
    const promise = callTool('lsp_definition', { abs, line, column, text });
    inflightDefinition = { key, at: now, promise };
    return promise;
  }

  function claimDefinitionOpen(abs, line, column) {
    const key = `${pathKey(abs)}|${line}|${column}`;
    const now = Date.now();
    if (openedDefinition.key === key && now - openedDefinition.at < 800) return false;
    openedDefinition = { key, at: now };
    return true;
  }

  async function openDefinitionLocations(abs, line, column, locations) {
    if (!claimDefinitionOpen(abs, line, column)) return;
    if (locations.length === 1) {
      await onOpenLocation(locations[0]);
      return;
    }
    openPicker({
      title: `转到定义（${locations.length}）`,
      items: locations,
      hint: '↑↓ 选择 · Enter 跳转定义 · Esc 关闭',
    });
  }

  async function triggerDefinition(lineArg, columnArg) {
    const ed = editor();
    if (!ed || !activeAbs) return;
    const pos = lineArg && columnArg
      ? { lineNumber: lineArg, column: columnArg }
      : ed.getPosition();
    if (!pos) return;
    const abs = activeAbs;
    const line = pos.lineNumber;
    const column = pos.column;
    try {
      const result = await queryDefinition(abs, line, column, currentText());
      if (pathKey(abs) !== activeKey) return;
      if (!result?.lsp) {
        if (result?.installHint) onToast?.(`未检测到语言服务器：${result.installHint}`);
        fallbackMonacoAction('editor.action.revealDefinition');
        return;
      }
      const locations = Array.isArray(result.locations) ? result.locations : [];
      if (!locations.length) {
        onToast?.('未找到定义');
        return;
      }
      await openDefinitionLocations(abs, line, column, locations);
    } catch (error) {
      onToast?.(error?.message || '转到定义失败');
    }
  }

  async function triggerReferences(lineArg, columnArg) {
    const ed = editor();
    if (!ed || !activeAbs) return;
    const pos = lineArg && columnArg
      ? { lineNumber: lineArg, column: columnArg }
      : ed.getPosition();
    if (!pos) return;
    const abs = activeAbs;
    const line = pos.lineNumber;
    const column = pos.column;
    try {
      const result = await callTool('lsp_references', {
        abs,
        line,
        column,
        text: currentText(),
      });
      if (pathKey(abs) !== activeKey) return;
      if (!result?.lsp) {
        if (result?.installHint) onToast?.(`未检测到语言服务器：${result.installHint}`);
        fallbackMonacoAction('editor.action.goToReferences');
        return;
      }
      const references = Array.isArray(result.references) ? result.references : [];
      if (!references.length) {
        onToast?.('未找到引用');
        return;
      }
      const sorted = references.slice().sort((a, b) => {
        const ak = pathKey(a.abs);
        const bk = pathKey(b.abs);
        if (ak === bk) return (a.line - b.line) || (a.column - b.column);
        if (ak === activeKey) return -1;
        if (bk === activeKey) return 1;
        return String(a.abs).localeCompare(String(b.abs));
      });
      openPicker({
        title: `查找引用（${sorted.length}）`,
        items: sorted,
        hint: '↑↓ 选择 · Enter 跳转引用 · Esc 关闭',
      });
    } catch (error) {
      onToast?.(error?.message || '查找引用失败');
    }
  }

  function triggerQuickOutline() {
    const ed = editor();
    if (!ed || !activeAbs) return;
    const action = ed.getAction?.('editor.action.quickOutline');
    if (action) {
      ed.trigger('sidebench', 'editor.action.quickOutline', {});
      return;
    }
    // Fallback when the Monaco quick input contribution is unavailable.
    if (outlineState.absKey === activeKey && outlineState.symbols.length) {
      const flat = [];
      const walk = (list) => {
        for (const sym of list) {
          flat.push({
            abs: activeAbs,
            line: sym.selectionLine || sym.line,
            column: sym.selectionColumn || sym.column || 1,
            text: `${sym.kind || 'symbol'} ${sym.name || ''}${sym.detail ? ` ${sym.detail}` : ''}`,
          });
          if (Array.isArray(sym.children)) walk(sym.children);
        }
      };
      walk(outlineState.symbols);
      if (flat.length) {
        openPicker({ title: '转到符号', items: flat, hint: '↑↓ 选择 · Enter 跳转符号 · Esc 关闭' });
        return;
      }
    }
    openDrawer('outline');
  }

  function registerProviders() {
    if (providersRegistered) return;
    providersRegistered = true;

    monaco.languages.registerDocumentSymbolProvider('*', {
      async provideDocumentSymbols(docModel, token) {
        if (!activeAbs || docModel !== model()) return [];
        const lang = docModel.getLanguageId();
        // Built-in workers already provide outlines for JS/TS/CSS/JSON/HTML.
        // Keep those, and use the server LSP/fallback parser for other languages
        // (including Vue, which is highlighted as HTML in this panel).
        if (BUILTIN_SYMBOL_LANGS.has(lang)) return [];
        if (lang === 'html' && !isVueFile(activeAbs)) return [];
        try {
          const result = await callTool('lsp_document_symbols', {
            abs: activeAbs,
            text: docModel.getValue(),
          });
          if (token?.isCancellationRequested) return [];
          if (!Array.isArray(result?.symbols)) return [];
          return result.symbols.map(toMonacoDocumentSymbol);
        } catch {
          return [];
        }
      },
    });

    monaco.languages.registerDefinitionProvider('*', {
      async provideDefinition(docModel, position, token) {
        if (!activeAbs || docModel !== model()) return null;
        const abs = activeAbs;
        const line = position.lineNumber;
        const column = position.column;
        try {
          const result = await queryDefinition(abs, line, column, docModel.getValue());
          if (token?.isCancellationRequested) return null;
          if (!result?.lsp) return null;
          const locations = Array.isArray(result.locations) ? result.locations : [];
          if (!locations.length) return null;
          // Monaco also calls this provider while Ctrl is held without a
          // click (to preview links), so it must stay side-effect free. Only
          // report a single same-file result for the native preview; real
          // cross-file / multi-result navigation happens on Ctrl+Click below.
          if (locations.length === 1 && pathKey(locations[0].abs) === activeKey) {
            const range = clampRange(locations[0]);
            return {
              uri: docModel.uri,
              range: new monaco.Range(range.line, range.column, range.endLine, range.endColumn),
            };
          }
          return null;
        } catch {
          return null;
        }
      },
    });

    monaco.languages.registerHoverProvider('*', {
      async provideHover(docModel, position, token) {
        if (!activeAbs || docModel !== model()) return null;
        const text = docModel.getValue();
        const cacheKey = `${activeKey}|${docModel.getVersionId()}|${position.lineNumber}:${position.column}`;
        if (hoverCache.has(cacheKey)) return hoverCache.get(cacheKey);
        try {
          const result = await callTool('lsp_hover', {
            abs: activeAbs,
            line: position.lineNumber,
            column: position.column,
            text,
          });
          if (token?.isCancellationRequested) return null;
          if (!result?.lsp || !result?.hover?.text) return null;
          const out = { contents: [{ value: String(result.hover.text) }] };
          if (result.hover.line && result.hover.column) {
            const range = clampRange({
              line: result.hover.line,
              column: result.hover.column,
              endLine: result.hover.endLine || result.hover.line,
              endColumn: result.hover.endColumn || result.hover.column + 1,
            });
            out.range = new monaco.Range(range.line, range.column, range.endLine, range.endColumn);
          }
          hoverCache.set(cacheKey, out);
          if (hoverCache.size > 120) hoverCache.clear();
          return out;
        } catch {
          return null;
        }
      },
    });
  }

  function bindDefinitionClick(ed) {
    let pending = null;
    const isMac = typeof navigator !== 'undefined'
      && /Mac|iPhone|iPad|iPod/i.test(`${navigator.platform || ''} ${navigator.userAgent || ''}`);
    const hasTriggerModifier = (event) => Boolean(isMac ? event?.metaKey : event?.ctrlKey);
    const isContentText = (event) => {
      const contentText = monaco.editor.MouseTargetType?.CONTENT_TEXT;
      if (contentText === undefined) return true;
      return event?.target?.type === contentText;
    };
    ed.onMouseDown((event) => {
      const pos = event?.target?.position;
      if (pos && hasTriggerModifier(event.event) && event.event.leftButton && isContentText(event)) {
        pending = { line: pos.lineNumber, column: pos.column };
      } else {
        pending = null;
      }
    });
    ed.onMouseDrag(() => {
      pending = null;
    });
    ed.onMouseUp((event) => {
      const start = pending;
      pending = null;
      if (!start) return;
      const pos = event?.target?.position;
      const left = Boolean(event?.event?.leftButton);
      if (!pos || !hasTriggerModifier(event.event) || !left || !isContentText(event)) return;
      if (pos.lineNumber !== start.line) return;
      void triggerDefinition(start.line, start.column);
    });
  }

  function attachEditor(ed) {
    if (!ed || ed === attachedEditor) return;
    attachedEditor = ed;
    registerProviders();
    bindDefinitionClick(ed);

    try {
      ed.addAction({
        id: 'sidebench.lsp.gotoDefinition',
        label: '转到定义 (F12)',
        contextMenuGroupId: 'navigation',
        contextMenuOrder: 1.2,
        run: () => {
          void triggerDefinition();
        },
      });
      ed.addAction({
        id: 'sidebench.lsp.findReferences',
        label: '查找引用 (Shift+F12)',
        contextMenuGroupId: 'navigation',
        contextMenuOrder: 1.3,
        run: () => {
          void triggerReferences();
        },
      });
      ed.addAction({
        id: 'sidebench.lsp.quickOutline',
        label: '转到符号… (Ctrl+Shift+O)',
        contextMenuGroupId: 'navigation',
        contextMenuOrder: 1.4,
        run: () => {
          triggerQuickOutline();
        },
      });
    } catch {
      /* context menu actions are best-effort */
    }

    ed.addCommand(monaco.KeyCode.F12, () => {
      void triggerDefinition();
    });
    ed.addCommand(monaco.KeyMod.Shift | monaco.KeyCode.F12, () => {
      void triggerReferences();
    });
    ed.addCommand(
      monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyO,
      () => {
        triggerQuickOutline();
      },
    );
  }

  /* ------------------------------------------------------------- DOM events */

  el.outlineBtn?.addEventListener('click', () => toggleOutlineDrawer());
  el.summaryBtn?.addEventListener('click', () => toggleProblemsDrawer());
  el.closeBtn?.addEventListener('click', () => {
    closeDrawer();
    editor()?.focus();
  });
  el.refreshBtn?.addEventListener('click', () => refreshActive());
  el.tabOutline?.addEventListener('click', () => openDrawer('outline'));
  el.tabProblems?.addEventListener('click', () => openDrawer('problems'));

  el.drawer?.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeDrawer();
      editor()?.focus();
    }
  });

  el.picker?.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      movePicker(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      movePicker(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      acceptPicker(pickerActive);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closePicker();
    }
  });
  el.picker?.addEventListener('mousedown', (event) => {
    if (event.target === el.picker) closePicker();
  });
  el.pickerClose?.addEventListener('click', () => closePicker());

  monaco.editor.onDidChangeMarkers((uris) => {
    if (markerSuppressed) return;
    const m = model();
    if (!m) return;
    const uri = m.uri.toString();
    if (Array.isArray(uris) && uris.length && !uris.some((item) => item.toString() === uri)) return;
    updateSummary();
    if (drawerOpen && activeTab === 'problems') renderDrawer();
  });

  updateChrome();

  return {
    attachEditor,
    onDocumentLoaded,
    onSaved,
    onClosed,
    clearActive,
    scheduleChange,
    openDrawer,
    closeDrawer,
    refreshActive,
    triggerDefinition,
    triggerReferences,
    triggerQuickOutline,
  };
}
