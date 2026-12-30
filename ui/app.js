import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
  applyHostFonts,
} from '@modelcontextprotocol/ext-apps';
import './monaco-environment.js';
import { createCodeEditor, preloadEditorFont, refreshMonacoAppearance, setDiagReporter, monaco } from './monaco-setup.js';
import { createGitGutter } from './git-gutter.js';
import { createLspController } from './lsp-ui.js';
import { renderFileDiff2Html, renderFileDiffBody } from './diff2html-view.js';
import { hydrateIcons, icon, iconEl } from './icons.js';
import { bounceCubeLoader, loadingInline } from './loader.js';
import { dirIconEl, fileIconEl, setIconContrast, setIconSet } from './file-icons.js';
import { renderMarkdown, isMarkdownLink, resolveRelative } from './markdown-view.js';
import { createTerminalManager } from './terminal-ui.js';
import {
  applyStoredSidebarWidths,
  initSidebarResize,
} from './sidebar-resize.js';
import {
  applyAppearance,
  bindSettingsStorage,
  getSettings,
  getDisabledProjectIds,
  hydrateSettings,
  initSettingsPanel,
  persistSettings,
  setDisabledProjectIds,
  noteHostTheme,
  openSettings,
} from './settings.js';

/* ------------------------------------------------------------------ helpers */

const $ = (id) => document.getElementById(id);

const STORAGE_PROJECT = 'sidebench:project-id';
const STORAGE_SIDEBAR = 'sidebench:sidebar-collapsed';
const STORAGE_FILE_TABS = 'sidebench:file-tabs:v1';

const el = {
  bootScreen: $('bootScreen'),
  app: $('app'),
  modeEditor: $('modeEditor'),
  modeTerminal: $('modeTerminal'),
  editorTopbar: $('editorTopbar'),
  editorShell: $('editorShell'),
  terminalShell: $('terminalShell'),
  sidebar: $('sidebar'),
  collapseSidebar: $('collapseSidebar'),
  expandSidebar: $('expandSidebar'),
  projectSelectWrap: $('projectSelectWrap'),
  projectSelectBtn: $('projectSelectBtn'),
  projectSelectLabel: $('projectSelectLabel'),
  projectSelectCount: $('projectSelectCount'),
  projectSelectList: $('projectSelectList'),
  historyRepoSelectWrap: $('historyRepoSelectWrap'),
  historyRepoSelectBtn: $('historyRepoSelectBtn'),
  historyRepoSelectLabel: $('historyRepoSelectLabel'),
  historyRepoSelectList: $('historyRepoSelectList'),
  head: $('head'),
  settingsBtn: $('settingsBtn'),
  refresh: $('refresh'),
  save: $('save'),
  newFile: $('newFile'),
  newFileBar: $('newFileBar'),
  newFileIcon: $('newFileIcon'),
  newFileTarget: $('newFileTarget'),
  newFilePath: $('newFilePath'),
  newFileCreate: $('newFileCreate'),
  newFileCancel: $('newFileCancel'),
  tree: $('tree'),
  treeMenu: $('treeMenu'),
  terminalList: $('terminalList'),
  sideTitle: $('sideTitle'),
  dot: $('dot'),
  fileState: $('fileState'),
  empty: $('empty'),
  code: $('code'),
  editorMount: $('editorMount'),
  tabEditor: $('tabEditor'),
  tabDiff: $('tabDiff'),
  tabHistory: $('tabHistory'),
  paneEditor: $('paneEditor'),
  historySyncLabel: $('historySyncLabel'),
  historyFetchBtn: $('historyFetchBtn'),
  historyRemoteBanner: $('historyRemoteBanner'),
  navBackBtn: $('navBackBtn'),
  navForwardBtn: $('navForwardBtn'),
  navHistoryTools: $('navHistoryTools'),
  fileTabsBar: $('fileTabsBar'),
  viewToggle: $('viewToggle'),
  viewSourceBtn: $('viewSourceBtn'),
  viewPreviewBtn: $('viewPreviewBtn'),
  preview: $('preview'),
  previewImage: $('previewImage'),
  previewImageEl: $('previewImageEl'),
  previewMarkdown: $('previewMarkdown'),
  previewBinary: $('previewBinary'),
  previewNotice: $('previewNotice'),
  previewNoticeText: $('previewNoticeText'),
  lspSummaryBtn: $('lspSummaryBtn'),
  lspErrorCount: $('lspErrorCount'),
  lspWarningCount: $('lspWarningCount'),
  lspOutlineBtn: $('lspOutlineBtn'),
  lspDrawer: $('lspDrawer'),
  lspTabOutline: $('lspTabOutline'),
  lspTabProblems: $('lspTabProblems'),
  lspProblemsBadge: $('lspProblemsBadge'),
  lspDrawerRefresh: $('lspDrawerRefresh'),
  lspDrawerClose: $('lspDrawerClose'),
  lspDrawerStatus: $('lspDrawerStatus'),
  lspDrawerBody: $('lspDrawerBody'),
  lspPicker: $('lspPicker'),
  lspPickerTitle: $('lspPickerTitle'),
  lspPickerList: $('lspPickerList'),
  lspPickerHint: $('lspPickerHint'),
  lspPickerClose: $('lspPickerClose'),
  paneDiff: $('paneDiff'),
  paneHistory: $('paneHistory'),
  terminalSubTabs: $('terminalSubTabs'),
  terminalStage: $('terminalStage'),
  terminalNewBtn: $('terminalNewBtn'),
  terminalNewBtnSide: $('terminalNewBtnSide'),
  diffFileName: $('diffFileName'),
  diffFilePath: $('diffFilePath'),
  diffModeBadge: $('diffModeBadge'),
  diffStats: $('diffStats'),
  diffViewInline: $('diffViewInline'),
  diffViewSplit: $('diffViewSplit'),
  diffAllFiles: $('diffAllFiles'),
  diffAllEmpty: $('diffAllEmpty'),
  diffClose: $('diffClose'),
  historyList: $('historyList'),
  historyRepos: $('historyRepos'),
  historyMeta: $('historyMeta'),
  historyFiles: $('historyFiles'),
  historyPatch: $('historyPatch'),
  status: $('status'),
  foot: $('foot'),
  loadingOverlay: $('loadingOverlay'),
  loadingLabel: $('loadingLabel'),
  toast: $('toast'),
  quickOpen: $('quickOpen'),
  quickOpenHead: $('quickOpenHead'),
  quickOpenInput: $('quickOpenInput'),
  quickOpenTabs: $('quickOpenTabs'),
  quickOpenScope: $('quickOpenScope'),
  quickOpenOptions: $('quickOpenOptions'),
  quickOpenCase: $('quickOpenCase'),
  quickOpenWord: $('quickOpenWord'),
  quickOpenRegex: $('quickOpenRegex'),
  quickOpenGlob: $('quickOpenGlob'),
  quickOpenReplaceRow: $('quickOpenReplaceRow'),
  quickOpenReplaceInput: $('quickOpenReplaceInput'),
  quickOpenReplaceAll: $('quickOpenReplaceAll'),
  quickOpenReplaceStatus: $('quickOpenReplaceStatus'),
  quickOpenReplaceMsg: $('quickOpenReplaceMsg'),
  quickOpenUndoReplace: $('quickOpenUndoReplace'),
  quickOpenHint: $('quickOpenHint'),
  quickOpenList: $('quickOpenList'),
  quickOpenCount: $('quickOpenCount'),
  overlay: $('overlay'),
  overlayTitle: $('overlayTitle'),
  overlayMsg: $('overlayMsg'),
  overlayOk: $('overlayOk'),
  overlayCancel: $('overlayCancel'),
  choiceOverlay: $('choiceOverlay'),
  choiceTitle: $('choiceTitle'),
  choiceMsg: $('choiceMsg'),
  choiceActions: $('choiceActions'),
  toastText: $('toastText'),
  toastAction: $('toastAction'),
};

const app = new App({ name: 'antigravity-sidebench', version: '0.1.3' }, {});

/* ---------------------------------------------------------------- app state */

const state = {
  /** Array of { id, name, folders: [{ folder, items: [{abs, type, size}], git?, truncated? }] } */
  groups: [],
  selectedProjectId: '',
  expanded: new Set(),
  /** 已读取的目录：key → { items, truncated }（展开时才请求，见 ensureDirLoaded） */
  dirCache: new Map(),
  /** 正在请求子项的目录 key */
  dirLoading: new Set(),
  /** pathKey(abs) → { lineNumber, column, scrollTop, scrollLeft } 各文件最后浏览位置 */
  editorViewStates: new Map(),
  openAbs: '',
  version: '',
  dirty: false,
  saving: false,
  conflicted: false,
  toastTimer: null,
  loadingDoc: false,
  discardResolver: null,
  /** repoRoot (lower) → Set of abs paths selected for stage+commit */
  scmPick: new Map(),
  /** repoRoot (lower) → commit message draft */
  scmMessage: new Map(),
  /** repoRoot (lower) → SCM panel expanded */
  scmExpanded: new Set(),
  sidebarCollapsed: false,
  /** pending git revert abs */
  revertTarget: '',
  /** pending batch revert: { repoRoot, paths } */
  revertBatch: null,
  /** editor | diff | history */
  viewMode: 'editor',
  /** text | image —— 图片走预览通道，不进编辑器 */
  docKind: 'text',
  /** source | preview —— Markdown / SVG 的当前查看方式 */
  fileView: 'source',
  /** pathKey(abs) → data URL，图片预览与 README 相对图片共用 */
  imageCache: new Map(),
  imageMeta: null,
  imageBytes: 0,
  imageError: '',
  /** 递增令牌：内容变化后丢弃过期的 Markdown 渲染 */
  mdRenderToken: 0,
  mdTimer: null,
  /** editor | terminal — 最顶栏工作区 */
  surfaceMode: 'editor',
  diffContext: null,
  historyRepo: '',
  historyRepos: [],
  historyCommits: [],
  historyScope: 'all',
  historySync: null,
  historyFetchSeq: 0,
  /** repoKey → { text, kind, at } 最近一次拉取/获取/推送的结果，保留在面板里 */
  scmLastResult: new Map(),
  scmPullBusy: new Set(),
  scmFetchBusy: new Set(),
  gitAutoFetchTimer: null,
  /** 编辑器前进/后退导航栈 */
  navHistory: [],
  navIndex: -1,
  navSuppress: false,
  navTrackingDepth: 0,
  selectedCommit: '',
  checkoutPending: null,
  /** Last diff payload for re-layout / option toggles */
  lastDiffPayload: null,
  diffSideBySide: false,
  diffAllContext: null,
  diffAllExpanded: new Set(),
  /** Ctrl+P 快速打开：已构建的文件索引与当前结果 */
  quickOpenAll: [],
  quickOpenResults: [],
  quickOpenActive: 0,
  quickOpenBusy: false,
  /** 快速打开索引是否已就绪（刷新后重新建立） */
  quickOpenReady: false,
  /** Ctrl+P 索引按文件夹保留的文件清单：dirKey(folder) → { folder, files } */
  indexByFolder: new Map(),
  /** 双击 Shift：是否为「文件 + 代码」搜索模式 */
  searchEverywhere: false,
  /** all | files | code */
  searchTab: 'all',
  /** project | all —— 双击 Shift 的搜索项目范围 */
  searchScope: 'project',
  /** 匹配选项（区分大小写关闭时走智能大小写） */
  searchCaseSensitive: false,
  searchWholeWord: false,
  searchRegex: false,
  searchGlob: '',
  /** 替换输入与最近一次替换快照 */
  replaceWith: '',
  lastReplace: null,
  replaceBusy: false,
  /** 代码搜索结果与分页状态 */
  codeHits: [],
  codeNext: null,
  codeDone: true,
  codeBusy: false,
  codeLimited: false,
  codeTotal: 0,
  codeQuery: '',
  codeError: '',
  codeSearchId: '',
  codeSeq: 0,
  codeTimer: null,
  /** projectId → { tabs: TabRecord[], activeAbs } */
  tabSessions: new Map(),
  /** 所有发现的 Antigravity 项目（含已停用），来自 load_all 的 allProjects。 */
  allProjects: [],
  projectSelectionBusy: false,
  tabPersistTimer: null,
  treeDragAbs: '',
  treeMenuAbs: '',
  treeInputResolver: null,
  treeSelectedAbs: '',
  treeSelectedType: '',
  treeInlineCreate: null,
};

let codeEditor = null;
/** @type {ReturnType<typeof createGitGutter> | null} */
let gitGutter = null;
let lspController = null;
/** 与服务端 MAX_TEXT_BYTES 对齐：超过此大小只能看名字，不能在编辑器里打开。 */
const MAX_OPEN_MB = 8;
/** 图片预览上限（与服务端 MAX_IMAGE_BYTES 对齐）。 */
const MAX_IMAGE_MB = 10;
/** 图片类扩展名：这些文件只能预览，不能在编辑器里编辑。 */
const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'avif']);
/** Markdown 类扩展名：支持「源码 / 预览」切换。 */
const MARKDOWN_EXT = new Set(['md', 'mdx', 'markdown']);
/** 超过此大小的文件打开后会提示可能变慢。 */
const LARGE_FILE_MB = 2;
/** @type {ReturnType<typeof createTerminalManager> | null} */
let termManager = null;

function editorValue() {
  return codeEditor?.getValue() ?? '';
}

function setEditorValue(text, options) {
  codeEditor?.setValue(text, options);
}

function extOfPath(abs) {
  const match = String(abs || '').match(/\.([^.\\/]+)$/);
  return match ? match[1].toLowerCase() : '';
}

function isImagePath(abs) {
  return IMAGE_EXT.has(extOfPath(abs));
}

function isMarkdownPath(abs) {
  return MARKDOWN_EXT.has(extOfPath(abs));
}

function isSvgPath(abs) {
  return extOfPath(abs) === 'svg';
}

/** 支持「源码 / 预览」切换的文件（Markdown 与 SVG）。 */
function canPreviewInPlace(abs) {
  if (state.docKind === 'binary' && abs === state.openAbs) return false;
  return Boolean(abs) && (isMarkdownPath(abs) || isSvgPath(abs));
}

/** README 与 SVG 默认先看渲染结果，其余 Markdown 从源码开始。 */
function defaultsToPreview(abs) {
  const name = basename(abs).toLowerCase();
  return isSvgPath(abs) || (isMarkdownPath(abs) && name.startsWith('readme'));
}

/* ------------------------------------------------------------------ helpers */

function pathSepFor(abs) {
  return abs.includes('\\') ? '\\' : '/';
}

/** Windows-friendly path compare for expand state */
function normalizeAbs(abs) {
  return abs.replace(/\//g, '\\').replace(/\\+$/, '');
}

/** 跨平台比较键：统一正斜杠、去掉末尾分隔符并转小写 */
function pathKey(abs) {
  return abs.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

function pathEquals(a, b) {
  return pathKey(a) === pathKey(b);
}

/** 目录缓存的键 */
function dirKey(abs) {
  return pathKey(abs);
}

function isExpandedPath(abs) {
  const key = pathKey(abs);
  for (const entry of state.expanded) {
    if (pathKey(entry) === key) return true;
  }
  return false;
}

function rememberExpanded(abs) {
  state.expanded.add(abs.replace(/[\\/]+$/, ''));
}

function findRootFolderFor(abs) {
  const target = pathKey(abs);
  for (const group of state.groups) {
    for (const { folder } of group.folders) {
      const rootKey = pathKey(folder);
      if (target === rootKey || target.startsWith(`${rootKey}/`)) return folder;
    }
  }
  return '';
}

/** 找到包含某个路径的所有文件夹条目（同一文件夹可能被多个项目引用）。 */
function findFolderEntries(abs) {
  const out = [];
  const target = pathKey(abs);
  for (const group of state.groups ?? []) {
    for (const entry of group.folders ?? []) {
      const rootKey = pathKey(entry.folder);
      if (target !== rootKey && !target.startsWith(`${rootKey}/`)) continue;
      out.push({ group, entry, root: entry.folder.replace(/[\\/]+$/, '') });
    }
  }
  return out;
}

function findFolderEntry(abs) {
  const entries = findFolderEntries(abs);
  return entries.reduce((best, item) => (!best || item.root.length > best.root.length ? item : best), null);
}

async function expandPathTo(abs) {
  const root = findRootFolderFor(abs);
  if (!root) return;
  const rootPath = root.replace(/[\\/]+$/, '');
  const sep = pathSepFor(rootPath);
  rememberExpanded(rootPath);
  const absClean = abs.replace(/[\\/]+$/, '');
  const rel = absClean.length > rootPath.length ? absClean.slice(rootPath.length) : '';
  const parts = rel.split(/[\\/]/).filter(Boolean);
  const chain = [rootPath];
  let current = rootPath;
  for (let i = 0; i < parts.length - 1; i++) {
    current = `${current}${sep}${parts[i]}`;
    rememberExpanded(current);
    chain.push(current);
  }
  // 子目录按需读取，逐层补齐后路径才会在树里可见。
  for (const dir of chain) await ensureDirLoaded(dir);
}

function parentOf(abs) {
  const sep = pathSepFor(abs);
  const index = abs.lastIndexOf(sep);
  return index > 0 ? abs.slice(0, index) : '';
}

function basename(abs) {
  const sep = pathSepFor(abs);
  return abs.replace(/[\\/]+$/, '').split(sep).pop() || abs;
}

function isChildOf(child, parent) {
  return child !== parent && (child.startsWith(parent + '\\') || child.startsWith(parent + '/'));
}

function setStatus(text) {
  if (el.status) {
    el.status.textContent = text;
    el.status.title = text;
  }
}

function showLoading(text = '加载中…') {
  if (el.loadingLabel) el.loadingLabel.textContent = text;
  el.loadingOverlay?.classList.remove('hidden');
  el.loadingOverlay?.setAttribute('aria-busy', 'true');
}

function hideLoading() {
  el.loadingOverlay?.classList.add('hidden');
  el.loadingOverlay?.setAttribute('aria-busy', 'false');
}

function startAction(text) {
  setStatus(text);
  showLoading(text);
}

function finishAction() {
  hideLoading();
}

/** Compact relative time for commit rows ("3 天前"). Falls back to the raw value. */
function formatWhen(value) {
  if (!value) return '';
  const t = Date.parse(value);
  if (!Number.isFinite(t)) return String(value);
  const diff = Date.now() - t;
  const min = Math.round(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} 天前`;
  const d = new Date(t);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function setFileState(text, kind = '') {
  el.fileState.textContent = text;
  el.fileState.title = text;
  el.dot.className = 'dot' + (kind ? ' ' + kind : '');
}

function openDialog({ title, message, okLabel, cancelLabel = '取消' }) {
  el.overlayTitle.textContent = title;
  el.overlayMsg.textContent = message;
  el.overlayOk.textContent = okLabel;
  el.overlayCancel.textContent = cancelLabel;
  el.overlay.classList.remove('hidden');
  el.overlayOk.focus();
}

/** 面板内多选确认框；返回所选 action 的 value，取消或 Esc 返回 null。 */
function showChoiceDialog({ title, message, actions = [] }) {
  return new Promise((resolve) => {
    if (!el.choiceOverlay) {
      resolve(null);
      return;
    }
    el.choiceTitle.textContent = title || '请确认';
    el.choiceMsg.textContent = message || '';
    el.choiceActions.replaceChildren();
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      el.choiceOverlay.classList.add('hidden');
      document.removeEventListener('keydown', onKey, true);
      el.choiceOverlay.removeEventListener('mousedown', onBackdrop);
      resolve(value);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        finish(null);
      }
    };
    const onBackdrop = (event) => {
      if (event.target === el.choiceOverlay) finish(null);
    };
    actions.forEach((action) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = action.label;
      if (action.primary) btn.className = 'primary';
      btn.addEventListener('click', () => finish(action.value));
      el.choiceActions.append(btn);
    });
    const primary = el.choiceActions.querySelector('button.primary') || el.choiceActions.querySelector('button');
    document.addEventListener('keydown', onKey, true);
    el.choiceOverlay.addEventListener('mousedown', onBackdrop);
    el.choiceOverlay.classList.remove('hidden');
    requestAnimationFrame(() => primary?.focus());
  });
}

function setSidebarCollapsed(collapsed) {
  state.sidebarCollapsed = collapsed;
  el.app.classList.toggle('sidebar-collapsed', collapsed);
  el.expandSidebar.classList.toggle('hidden', !collapsed);
  try {
    localStorage.setItem(STORAGE_SIDEBAR, collapsed ? '1' : '0');
  } catch {
    /* iframe storage */
  }
  requestAnimationFrame(() => {
    codeEditor?.editor?.layout?.();
    termManager?.onWindowResize?.();
  });
}

function afterEditorSidebarLayout() {
  requestAnimationFrame(() => codeEditor?.editor?.layout?.());
}

function afterTerminalSidebarLayout() {
  requestAnimationFrame(() => termManager?.onWindowResize?.());
}

function updateNavButtons() {
  const backEnabled = state.navIndex > 0;
  const forwardEnabled = state.navIndex >= 0 && state.navIndex < state.navHistory.length - 1;
  if (el.navBackBtn) el.navBackBtn.disabled = !backEnabled;
  if (el.navForwardBtn) el.navForwardBtn.disabled = !forwardEnabled;
}

function captureLiveNavEntry() {
  if (!state.openAbs || state.docKind === 'image' || state.docKind === 'binary' || state.viewMode !== 'editor') return null;
  const vs = codeEditor?.saveViewState?.() || { lineNumber: 1, column: 1, scrollTop: 0, scrollLeft: 0 };
  return {
    abs: state.openAbs,
    line: vs.lineNumber || 1,
    column: vs.column || 1,
    scrollTop: vs.scrollTop || 0,
  };
}

function recordNavigationStart() {
  if (state.navSuppress || !state.openAbs) return;
  const cur = captureLiveNavEntry();
  if (!cur) return;
  // Update existing current slot with live cursor so Forward comes back to latest place in this file
  if (state.navIndex >= 0 && state.navIndex < state.navHistory.length) {
    state.navHistory[state.navIndex] = cur;
  } else {
    state.navHistory.push(cur);
  }
  // Truncate forward branch so new navigation creates a clean history branch
  state.navHistory = state.navHistory.slice(0, state.navIndex + 1);
  // Avoid pushing duplicate of immediately preceding slot if it's the same file & close line
  const prev = state.navHistory[state.navHistory.length - 1];
  if (prev && pathEquals(prev.abs, cur.abs) && Math.abs(prev.line - cur.line) <= 1) {
    state.navHistory[state.navHistory.length - 1] = cur;
    state.navIndex = state.navHistory.length - 1;
  } else {
    state.navHistory.push(cur);
    state.navIndex = state.navHistory.length - 1;
  }
  if (state.navHistory.length > 200) {
    state.navHistory.splice(0, state.navHistory.length - 200);
    state.navIndex = state.navHistory.length - 1;
  }
  updateNavButtons();
}

function recordNavigationArrival() {
  if (state.navSuppress || !state.openAbs || state.viewMode !== 'editor') {
    updateNavButtons();
    return;
  }
  const after = captureLiveNavEntry();
  if (!after) { updateNavButtons(); return; }
  const top = state.navHistory[state.navIndex];
  if (!top || !pathEquals(top.abs, after.abs) || Math.abs(top.line - after.line) > 1) {
    state.navHistory.push(after);
    state.navIndex = state.navHistory.length - 1;
    if (state.navHistory.length > 200) {
      state.navHistory.shift();
      state.navIndex -= 1;
    }
  } else {
    state.navHistory[state.navIndex] = after;
  }
  updateNavButtons();
}

async function trackNavJump(fn) {
  const outer = state.navTrackingDepth === 0;
  if (outer) recordNavigationStart();
  state.navTrackingDepth += 1;
  try {
    await fn();
  } finally {
    state.navTrackingDepth -= 1;
    if (outer) recordNavigationArrival();
  }
}

async function goNavHistory(delta) {
  const next = state.navIndex + delta;
  if (next < 0 || next >= state.navHistory.length) return;
  // Save live position of the slot we're leaving (e.g. user scrolled after arriving)
  const live = captureLiveNavEntry();
  if (live && state.navHistory[state.navIndex] && pathEquals(state.navHistory[state.navIndex].abs, live.abs)) {
    state.navHistory[state.navIndex] = live;
  }
  const target = state.navHistory[next];
  state.navIndex = next;
  updateNavButtons();
  state.navSuppress = true;
  try {
    if (!pathEquals(target.abs, state.openAbs)) {
      const owner = state.groups.find((g) => isAbsInProject(target.abs, g));
      if (owner && owner.id !== state.selectedProjectId) switchProjectContext(owner.id);
      // A tab cached in another project's session still opens cleanly in current context:
      await requestOpenFile(target.abs, { pinned: true });
    }
    switchViewMode('editor');
    switchSurfaceMode('editor');
    if (canPreviewInPlace(target.abs) && state.fileView !== 'source') {
      state.fileView = 'source';
      applyFileView();
    }
    if (codeEditor?.editor) {
      const ed = codeEditor.editor;
      ed.revealLineInCenter?.(target.line);
      editorRevealPositionOnly(target.line, target.column);
      if (target.scrollTop > 0) ed.setScrollTop(target.scrollTop);
      ed.focus();
    }
  } catch {
    /* ignore missing file during back/forward */
  } finally {
    state.navSuppress = false;
    updateNavButtons();
  }
}

function editorRevealPositionOnly(line, column) {
  const editor = codeEditor?.editor;
  if (!editor) return;
  const model = editor.getModel();
  if (!model) return;
  const ln = Math.min(Math.max(1, line || 1), model.getLineCount());
  const col = Math.min(Math.max(1, column || 1), model.getLineMaxColumn(ln));
  editor.setPosition({ lineNumber: ln, column: col });
}

function toast(message, options = {}) {
  const msg = String(message || '').trim();
  let { kind = '' } = options;
  if (!kind) {
    kind = /失败|错误|超时|无法|冲突|认证|未关联/.test(msg) ? 'error' : '';
  }
  const duration = options.duration
    ?? (options.actionLabel ? 8000 : kind === 'error' ? 9000 : 4200);
  el.toast.classList.remove('is-error', 'is-success');
  if (kind === 'error') el.toast.classList.add('is-error');
  else if (kind === 'success') el.toast.classList.add('is-success');
  if (el.toastText) el.toastText.textContent = msg;
  else el.toast.textContent = msg;
  if (el.toastAction) {
    const { actionLabel = '', onAction = null } = options;
    if (actionLabel) {
      el.toastAction.textContent = actionLabel;
      el.toastAction.classList.remove('hidden');
      el.toastAction.onclick = (event) => {
        event.stopPropagation();
        el.toast.classList.remove('show', 'has-action');
        clearTimeout(state.toastTimer);
        if (typeof onAction === 'function') onAction();
      };
      el.toast.classList.add('has-action');
    } else {
      el.toastAction.classList.add('hidden');
      el.toastAction.onclick = null;
      el.toast.classList.remove('has-action');
    }
  }
  el.toast.classList.add('show');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    el.toast.classList.remove('show', 'has-action');
  }, duration);
}

/**
 * Iframe 里原生 confirm 常不可用，用面板内对话框代替。
 * @returns {Promise<boolean>} true = 放弃未保存
 */
function confirmDiscardUnsaved(fileLabel) {
  return new Promise((resolve) => {
    if (state.discardResolver) {
      state.discardResolver(false);
    }
    state.discardResolver = resolve;
    openDialog({
      title: '放弃未保存的更改？',
      message: `「${fileLabel}」有未保存的更改，继续操作会丢失这些修改。`,
      okLabel: '放弃并继续',
    });
  });
}

function closeDiscardDialog(result) {
  el.overlay.classList.add('hidden');
  if (state.discardResolver) {
    const resolve = state.discardResolver;
    state.discardResolver = null;
    resolve(result);
  }
}

function repoKey(repoRoot) {
  return normalizeAbs(repoRoot).toLowerCase();
}

/* --------------------------------------------------------- tree mutations */

function closeTreeMenu() {
  if (!el.treeMenu) return;
  el.treeMenu.classList.add('hidden');
  el.treeMenu.replaceChildren();
  state.treeMenuAbs = '';
}

document.addEventListener('mousedown', (event) => {
  if (!el.treeMenu || el.treeMenu.classList.contains('hidden')) return;
  if (el.treeMenu.contains(event.target)) return;
  closeTreeMenu();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeTreeMenu();
});

function defaultCreateTarget() {
  const group = findGroupById(state.selectedProjectId);
  return group?.folders?.[0]?.folder || '';
}

function setTreeTarget(abs, type) {
  state.treeSelectedAbs = abs || '';
  state.treeSelectedType = type || '';
  for (const row of document.querySelectorAll('.tree-row.tree-target')) row.classList.remove('tree-target');
  if (abs) {
    const row = [...document.querySelectorAll('.tree-row')]
      .find((node) => pathEquals(node.dataset.abs || node.title || '', abs));
    row?.classList.add('tree-target');
  }
}

function currentTreeCreateParent() {
  const abs = state.treeSelectedAbs;
  if (abs) return state.treeSelectedType === 'file' ? parentOf(abs) : abs;
  if (state.openAbs) return parentOf(state.openAbs);
  return defaultCreateTarget();
}

function requireTreeCreateParent() {
  const parent = currentTreeCreateParent();
  if (!parent) {
    toast('请先选择文件或文件夹。');
    return '';
  }
  return parent;
}

function beginInlineCreate(kind, parent = currentTreeCreateParent()) {
  if (!parent) {
    toast('请先选择文件或文件夹。');
    return;
  }
  state.treeInlineCreate = { parent, kind };
  state.expanded.add(parent);
  renderTree();
  void ensureDirLoaded(parent).then(() => {
    renderTree();
    const input = el.tree.querySelector('.tree-inline-input');
    input?.focus();
    input?.select();
  });
}

function treeEntryCompare(a, b) {
  const ad = a.type === 'directory' ? 0 : 1;
  const bd = b.type === 'directory' ? 0 : 1;
  if (ad !== bd) return ad - bd;
  return String(a.name || '').localeCompare(String(b.name || ''), 'zh');
}

function placeInlineRow(parent, row, childRows, name, kind) {
  const virtual = { type: kind === 'dir' ? 'directory' : 'file', name };
  let before = null;
  for (const child of childRows) {
    if (treeEntryCompare(child.entry, virtual) > 0) { before = child.start; break; }
  }
  if (before) {
    if (row !== before) parent.insertBefore(row, before);
    return;
  }
  if (childRows.length) {
    const last = childRows[childRows.length - 1].end;
    const anchor = last && last !== row ? last.nextSibling : null;
    if (anchor) parent.insertBefore(row, anchor);
    else parent.append(row);
  } else {
    parent.append(row);
  }
}

function createInlineCreateRow(parentAbs, depth, parent, childRows) {
  const row = document.createElement('div');
  row.className = 'tree-row tree-inline-create';
  row.style.paddingLeft = `${4 + depth * 14}px`;
  const kindIcon = document.createElement('span');
  kindIcon.className = 'kind';
  kindIcon.append(iconEl(state.treeInlineCreate.kind === 'dir' ? 'folder' : 'file'));
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'tree-inline-input';
  input.value = state.treeInlineCreate.kind === 'dir' ? 'new-folder' : 'new-file.txt';
  input.setAttribute('aria-label', '名称');
  let submitting = false;
  const finish = () => {
    state.treeInlineCreate = null;
    renderTree();
  };
  const refocus = () => requestAnimationFrame(() => {
    if (document.contains(input) && !submitting && !input.disabled) {
      input.focus();
      const end = input.value.length;
      input.setSelectionRange(end, end);
    }
  });
  const submit = async () => {
    const name = input.value.trim();
    if (!name) { toast('请填写名称。'); return; }
    if (name === '.' || name === '..' || /[\\/]/.test(name)) {
      toast('名称不能包含路径分隔符。');
      return;
    }
    const kind = state.treeInlineCreate.kind;
    const target = `${parentAbs}${pathSepFor(parentAbs)}${name}`;
    submitting = true;
    input.disabled = true;
    try {
      if (kind === 'dir') {
        await callTool('create_dir', { abs: target });
        setTreeTarget(target, 'directory');
        state.expanded.add(target);
      } else {
        await callTool('create_file', { abs: target, content: '' });
        setTreeTarget(target, 'file');
      }
      invalidateDirCache(parentAbs);
      state.expanded.add(parentAbs);
      state.treeInlineCreate = null;
      await loadAll(true);
      await reloadExpandedDirs();
      renderTree();
      if (kind === 'file') await requestOpenFile(target, { pinned: true });
      toast(`已创建 ${name}`);
    } catch (error) {
      input.disabled = false;
      submitting = false;
      toast(error.message || '创建失败');
      refocus();
    }
  };
  input.addEventListener('input', () => {
    placeInlineRow(parent, row, childRows, input.value.trim(), state.treeInlineCreate.kind);
    refocus();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); void submit(); }
    if (e.key === 'Escape') { e.preventDefault(); finish(); }
  });
  row.append(kindIcon, input);
  placeInlineRow(parent, row, childRows, input.value, state.treeInlineCreate.kind);
  refocus();
  return row;
}
function treeTargetFromEvent(event) {
  const row = event.target instanceof Element ? event.target.closest('.tree-row') : null;
  if (!row) return { abs: defaultCreateTarget(), type: 'root' };
  const abs = row.dataset.abs || row.title || '';
  if (!abs) return { abs: defaultCreateTarget(), type: 'root' };
  const type = row.classList.contains('dir') ? (row.classList.contains('root') ? 'root' : 'directory') : 'file';
  return { abs, type };
}

function showRootTreeMenu(x, y) {
  const target = requireTreeCreateParent();
  if (!target) return;
  showTreeMenu(target, 'directory', x, y);
}

function showTreeMenu(abs, type, x, y) {
  if (!el.treeMenu) return;
  closeTreeMenu();
  state.treeMenuAbs = abs;
  const addItem = (label, iconName, danger, handler) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = danger ? 'danger' : '';
    btn.setAttribute('role', 'menuitem');
    btn.innerHTML = icon(iconName) + `<span>${label}</span>`;
    btn.addEventListener('click', () => {
      closeTreeMenu();
      void handler();
    });
    el.treeMenu.append(btn);
  };
  addItem('新建文件', 'file-plus', false, () => promptTreeInput('新建文件', '文件名', 'new-file.txt', (name) => void createTreeNode(abs, type, name, 'file')));
  addItem('新建文件夹', 'folder', false, () => promptTreeInput('新建文件夹', '文件夹名', 'new-folder', (name) => void createTreeNode(abs, type, name, 'dir')));
  if (type !== 'root') {
    addItem('重命名', 'pencil', false, () => promptTreeInput('重命名', '新名称', basename(abs), (name) => void renameTreeNode(abs, name)));
    addItem('复制路径', 'copy', false, () => copyText(abs));
    addItem('在资源管理器中显示', 'external-link', false, () => void revealTreeNode(abs));
    addItem('删除', 'trash', true, () => confirmTreeDelete(abs, type));
  }
  el.treeMenu.classList.remove('hidden');
  const rect = el.treeMenu.getBoundingClientRect();
  const width = rect.width || 200;
  const height = rect.height || 0;
  const left = Math.max(4, Math.min(x, window.innerWidth - width - 4));
  const top = Math.max(4, Math.min(y, window.innerHeight - height - 4));
  el.treeMenu.style.left = `${left}px`;
  el.treeMenu.style.top = `${top}px`;
  el.treeMenu.querySelector('button')?.focus();
}

function promptTreeInput(title, label, initial, onSubmit) {
  openDialog({ title, message: label, okLabel: '确定' });
  const input = document.createElement('input');
  input.type = 'text';
  input.value = initial;
  input.setAttribute('aria-label', label);
  input.style.width = '100%';
  input.style.marginTop = '8px';
  el.overlayMsg.append(input);
  const finish = (ok) => {
    el.overlayOk.removeEventListener('click', onOk);
    el.overlayCancel.removeEventListener('click', onCancel);
    input.removeEventListener('keydown', onKey);
    el.overlay.classList.add('hidden');
    if (ok) onSubmit(input.value.trim());
  };
  const onOk = () => finish(true);
  const onCancel = () => finish(false);
  const onKey = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  };
  el.overlayOk.addEventListener('click', onOk);
  el.overlayCancel.addEventListener('click', onCancel);
  input.addEventListener('keydown', onKey);
  requestAnimationFrame(() => { input.focus(); input.select(); });
}

async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      toast('路径已复制');
      return;
    }
  } catch {
    /* iframe 里剪贴板 API 常被拒绝，继续走 execCommand 降级。 */
  }
  try {
    const input = document.createElement('textarea');
    input.value = text;
    input.setAttribute('readonly', '');
    input.style.position = 'fixed';
    input.style.top = '-1000px';
    input.style.opacity = '0';
    document.body.append(input);
    input.select();
    input.setSelectionRange(0, input.value.length);
    const ok = document.execCommand('copy');
    input.remove();
    if (ok) {
      toast('路径已复制');
      return;
    }
  } catch {
    /* ignore */
  }
  toast('复制失败，请手动复制：' + text);
}

function parentForCreate(abs, type) {
  return type === 'directory' || type === 'root' ? abs : parentOf(abs);
}

async function createTreeNode(abs, type, name, kind) {
  if (!name || name === '.' || name === '..' || /[\\/]/.test(name)) {
    toast('名称不能包含路径分隔符。');
    return;
  }
  const parent = parentForCreate(abs, type);
  const sep = pathSepFor(parent);
  const next = `${parent}${sep}${name}`;
  try {
    if (kind === 'file') await callTool('create_file', { abs: next, content: '' });
    else await callTool('create_dir', { abs: next });
    invalidateDirCache(parent);
    state.expanded.add(parent);
    await loadAll(true);
    await reloadExpandedDirs();
    toast(`已创建 ${name}`);
  } catch (error) {
    toast(error.message || '创建失败');
  }
}

async function renameTreeNode(abs, name) {
  if (!name || name === '.' || name === '..' || /[\\/]/.test(name)) {
    toast('名称不能包含路径分隔符。');
    return;
  }
  try {
    const result = await callTool('rename_path', { abs, nextAbs: `${parentOf(abs)}${pathSepFor(abs)}${name}` });
    await updateTabsAfterPathMove(abs, result.abs);
    invalidateDirCache(parentOf(abs));
    if (isExpandedPath(abs)) {
      state.expanded.delete(abs);
      state.expanded.add(result.abs);
    }
    await loadAll(true);
    await reloadExpandedDirs();
    toast(`已重命名为 ${name}`);
  } catch (error) {
    toast(error.message || '重命名失败');
  }
}

function confirmTreeDelete(abs, type) {
  openDialog({
    title: type === 'directory' ? '删除文件夹？' : '删除文件？',
    message: `「${basename(abs)}」将被删除${type === 'directory' ? '，其中的所有内容也会一起删除' : ''}。此操作无法撤销。`,
    okLabel: '删除',
  });
  const onOk = async () => {
    el.overlayOk.removeEventListener('click', onOk);
    await callTool('delete_path', { abs });
    el.overlay.classList.add('hidden');
    await removeTabsUnder(abs);
    invalidateDirCache(parentOf(abs));
    await loadAll(true);
    await reloadExpandedDirs();
    toast('已删除');
  };
  el.overlayOk.addEventListener('click', onOk);
}

async function revealTreeNode(abs) {
  try {
    await callTool('reveal_path', { abs });
    toast('已在文件管理器中显示');
  } catch (error) {
    toast(error.message || '无法在文件管理器中显示');
  }
}

async function moveTreeEntry(from, targetDir) {
  if (targetDir === from || targetDir.startsWith(from + '\\') || targetDir.startsWith(from + '/')) {
    toast('目标位置不能位于源目录内部。');
    return;
  }
  try {
    const result = await callTool('move_path', { abs: from, targetDir });
    if (!result.moved) return;
    await updateTabsAfterPathMove(from, result.abs);
    invalidateDirCache(parentOf(from));
    invalidateDirCache(targetDir);
    state.expanded.add(targetDir);
    await loadAll(true);
    await reloadExpandedDirs();
    toast(`已移动到 ${basename(targetDir)}`);
  } catch (error) {
    toast(error.message || '移动失败');
  }
}

function invalidateDirCache(abs) {
  const key = pathKey(abs);
  for (const k of [...state.dirCache.keys()]) {
    if (k === key || k.startsWith(`${key}/`)) state.dirCache.delete(k);
  }
}

async function updateTabsAfterPathMove(from, to) {
  const openBefore = state.openAbs;
  let openMovedTo = '';
  for (const sess of state.tabSessions.values()) {
    for (const tab of sess.tabs) {
      if (tab.abs === from || tab.abs.startsWith(from + '\\') || tab.abs.startsWith(from + '/')) {
        tab.abs = to + tab.abs.slice(from.length);
        tab.cache = null;
      }
    }
    if (sess.activeAbs === from || sess.activeAbs.startsWith(from + '\\') || sess.activeAbs.startsWith(from + '/')) {
      sess.activeAbs = to + sess.activeAbs.slice(from.length);
    }
  }
  if (state.openAbs && (state.openAbs === from || state.openAbs.startsWith(from + '\\') || state.openAbs.startsWith(from + '/'))) {
    state.openAbs = to + state.openAbs.slice(from.length);
    openMovedTo = state.openAbs;
    state.dirty = false;
    if (state.docKind === 'binary' && state.binaryData) {
      state.binaryData = { ...state.binaryData, abs: state.openAbs };
      renderBinaryPreview();
    }
  }
  if (openBefore && openMovedTo) {
    if (state.docKind === 'binary') {
      lspController?.onClosed(openBefore);
      lspController?.clearActive();
    } else {
      lspController?.onClosed(openBefore);
      lspController?.onDocumentLoaded(openMovedTo, editorValue());
    }
  }
  renderFileTabs();
  schedulePersistTabSessions();
}

async function removeTabsUnder(abs) {
  const removed = new Set();
  for (const sess of state.tabSessions.values()) {
    for (const tab of sess.tabs) {
      if (tab.abs === abs || tab.abs.startsWith(abs + '\\') || tab.abs.startsWith(abs + '/')) {
        removed.add(tab.abs);
      }
    }
    sess.tabs = sess.tabs.filter((t) => !(t.abs === abs || t.abs.startsWith(abs + '\\') || t.abs.startsWith(abs + '/')));
    if (!sess.tabs.some((t) => pathEquals(t.abs, sess.activeAbs))) sess.activeAbs = sess.tabs[0]?.abs || '';
  }
  for (const closedAbs of removed) lspController?.onClosed(closedAbs);
  if (state.openAbs && (state.openAbs === abs || state.openAbs.startsWith(abs + '\\') || state.openAbs.startsWith(abs + '/'))) {
    closeEditorPane();
  }
  renderFileTabs();
  schedulePersistTabSessions();
}

function gitBadgeForAbs(git, abs) {
  if (!git?.changes?.length) return '';
  const key = normalizeAbs(abs).toLowerCase();
  const hit = git.changes.find((c) => normalizeAbs(c.abs).toLowerCase() === key);
  if (!hit) return '';
  if (hit.index === '?' && hit.worktree === '?') return '未跟踪';
  if (hit.index !== ' ' && hit.index !== '?') return '已暂存';
  if (hit.worktree === 'M') return '已修改';
  if (hit.worktree === 'D') return '已删除';
  return '改动';
}

function badgeClass(label) {
  if (label === '已暂存') return 'badge ok';
  if (label === '未跟踪') return 'badge accent';
  if (label === '已删除') return 'badge err';
  return 'badge warn';
}

function scmPickSet(repoRoot) {
  const k = repoKey(repoRoot);
  if (!state.scmPick.has(k)) state.scmPick.set(k, new Set());
  return state.scmPick.get(k);
}

function patchGitInGroups(repoRoot, snap) {
  const key = repoKey(repoRoot);
  for (const group of state.groups) {
    for (const folderEntry of group.folders) {
      if (folderEntry.git && repoKey(folderEntry.git.repoRoot) === key) {
        const prev = folderEntry.git;
        folderEntry.git = {
          repoRoot: snap.repoRoot || repoRoot,
          branch: snap.branch ?? prev.branch,
          changes: snap.changes ?? prev.changes ?? [],
          dirtyCount: snap.dirtyCount ?? (snap.changes?.length ?? prev.dirtyCount ?? 0),
          upstream: snap.upstream ?? prev.upstream ?? '',
          remote: snap.remote ?? prev.remote ?? '',
          hasRemote: snap.hasRemote ?? prev.hasRemote ?? false,
          ahead: snap.ahead ?? prev.ahead ?? 0,
          behind: snap.behind ?? prev.behind ?? 0,
          behindCommits: snap.behindCommits ?? prev.behindCommits ?? [],
        };
      }
    }
  }
}

async function refreshGitRepo(repoRoot) {
  const data = await callTool('git_status', { repoRoot });
  patchGitInGroups(repoRoot, data);
  renderTree();
  // 仓库改动数变了，同步下拉里的红色数字。
  renderProjectOptions();
  syncProjectSelectLabel();
  // 暂存 / 取消暂存 / 提交会改变行内改动标记的基准。
  void gitGutter?.refresh();
}

async function refreshGitForOpenFile() {
  if (!state.openAbs) return;
  const group = findGroupById(state.selectedProjectId);
  if (!group) return;
  for (const { git } of group.folders) {
    if (!git) continue;
    const root = normalizeAbs(git.repoRoot).toLowerCase();
    const abs = normalizeAbs(state.openAbs).toLowerCase();
    if (abs === root || abs.startsWith(`${root}\\`) || abs.startsWith(`${root}/`)) {
      try {
        await refreshGitRepo(git.repoRoot);
      } catch {
        /* ignore */
      }
      return;
    }
  }
}

function formatSize(bytes) {
  if (typeof bytes !== 'number') return '';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function stagedChanges(changes) {
  return (changes ?? []).filter((c) => c.index !== ' ' && c.index !== '?');
}

function unstagedChanges(changes) {
  return (changes ?? []).filter((c) => {
    if (c.index === '?' && c.worktree === '?') return true;
    return c.worktree !== ' ' && c.worktree !== '?';
  });
}

/** The diff view is rendered by diff2html; these options re-render from the cached payload. */
function applyDiffDisplayOptions() {
  syncDiffViewButtons();
  if (state.viewMode !== 'diff' || !el.diffAllFiles) return;
  if (state.diffAllContext) {
    renderAllDiffFiles(state.diffAllContext);
  } else if (state.lastDiffPayload && state.diffContext) {
    const { repoRoot, abs } = state.diffContext;
    renderFileDiff2Html(el.diffAllFiles, {
      patch: state.lastDiffPayload.patch || '',
      rel: relPathInRepo(repoRoot, abs),
      abs,
      added: state.lastDiffPayload.added,
      removed: state.lastDiffPayload.removed,
      skipped: state.lastDiffPayload.skipped,
    }, diffRenderOptions());
  }
}

function diffRenderOptions() {
  return { sideBySide: state.diffSideBySide };
}

function syncDiffViewButtons() {
  el.diffViewInline?.classList.toggle('active', !state.diffSideBySide);
  el.diffViewSplit?.classList.toggle('active', state.diffSideBySide);
}

function clearDiffAll() {
  if (el.diffAllFiles) el.diffAllFiles.replaceChildren();
}

function renderDiffStats(stats) {
  if (!el.diffStats) return;
  const ctx = state.diffAllContext;
  if (ctx) {
    const added = Number.isFinite(ctx.added) ? ctx.added : 0;
    const removed = Number.isFinite(ctx.removed) ? ctx.removed : 0;
    const count = ctx.files?.length ?? 0;
    el.diffStats.className = 'diff-stats';
    el.diffStats.innerHTML = `<span class="total">${count} 个文件</span> <span class="add">+${added}</span> <span class="del">−${removed}</span>`;
    return;
  }
  const { added = 0, removed = 0 } = stats || {};
  if (!added && !removed) {
    el.diffStats.className = 'diff-stats mute';
    el.diffStats.textContent = originalModifiedEqual() ? '内容一致' : '无改动';
    return;
  }
  el.diffStats.className = 'diff-stats';
  el.diffStats.innerHTML = `<span class="add">+${added}</span> <span class="del">−${removed}</span>`;
}

function originalModifiedEqual() {
  const p = state.lastDiffPayload;
  if (!p) return false;
  return (p.original ?? '') === (p.modified ?? '');
}

function diffModeLabel(mode) {
  if (mode === 'staged') return '暂存区';
  if (mode === 'commit') return '提交';
  return '工作区';
}

function relPathInRepo(repoRoot, abs) {
  const root = normalizeAbs(repoRoot);
  const target = normalizeAbs(abs);
  if (target.toLowerCase() === root.toLowerCase()) return basename(abs);
  const sep = pathSepFor(root);
  const prefix = `${root}${sep}`;
  if (target.startsWith(prefix)) return target.slice(prefix.length);
  return basename(abs);
}

function updateDiffChrome(data, abs, mode) {
  if (el.diffFileName) el.diffFileName.textContent = basename(abs);
  if (el.diffFilePath) {
    const rel = state.diffContext?.repoRoot
      ? relPathInRepo(state.diffContext.repoRoot, abs)
      : abs;
    el.diffFilePath.textContent = rel;
    el.diffFilePath.title = abs;
  }
  if (el.diffModeBadge) {
    el.diffModeBadge.textContent = diffModeLabel(mode);
    el.diffModeBadge.classList.remove('hidden');
  }
  renderDiffStats({
    added: Number.isFinite(data.added) ? data.added : 0,
    removed: Number.isFinite(data.removed) ? data.removed : 0,
  });
}

function updatePaneTabs() {
  const hasDiff = Boolean(state.openAbs);
  el.tabEditor.classList.toggle('active', state.viewMode === 'editor');
  el.tabDiff.classList.toggle('active', state.viewMode === 'diff');
  el.tabHistory.classList.toggle('active', state.viewMode === 'history');
  el.tabEditor.setAttribute('aria-selected', state.viewMode === 'editor' ? 'true' : 'false');
  el.tabDiff.setAttribute('aria-selected', state.viewMode === 'diff' ? 'true' : 'false');
  el.tabHistory.setAttribute('aria-selected', state.viewMode === 'history' ? 'true' : 'false');
  el.tabDiff.disabled = !hasDiff && state.viewMode !== 'diff';
  el.paneEditor.classList.toggle('hidden', state.viewMode !== 'editor');
  el.paneDiff.classList.toggle('hidden', state.viewMode !== 'diff');
  el.paneHistory.classList.toggle('hidden', state.viewMode !== 'history');
  if (state.viewMode === 'history') renderHistorySyncChrome();
  el.lspOutlineBtn?.closest('.pane-lsp-tools')?.classList.toggle('hidden', state.viewMode !== 'editor');
  updateViewToggle();
}

function updateSurfaceChrome() {
  const isTerminal = state.surfaceMode === 'terminal';
  el.modeEditor?.classList.toggle('active', !isTerminal);
  el.modeTerminal?.classList.toggle('active', isTerminal);
  el.modeEditor?.setAttribute('aria-selected', isTerminal ? 'false' : 'true');
  el.modeTerminal?.setAttribute('aria-selected', isTerminal ? 'true' : 'false');
  el.editorShell?.classList.toggle('hidden', isTerminal);
  el.terminalShell?.classList.toggle('hidden', !isTerminal);
  el.save?.classList.toggle('hidden', isTerminal);
  el.newFile?.classList.toggle('hidden', isTerminal);
  el.refresh?.classList.toggle('hidden', isTerminal);
  el.historyRepoSelectWrap?.classList.toggle('hidden', isTerminal || state.viewMode !== 'history');
  el.editorTopbar?.classList.toggle('hidden', isTerminal);
  el.projectSelectWrap?.classList.toggle('hidden', isTerminal);
  el.app?.classList.toggle('terminal-mode', isTerminal);
  if (isTerminal) {
    el.newFileBar?.classList.add('hidden');
    void termManager?.onShow();
    setStatus('PowerShell 终端');
  } else {
    termManager?.onHide();
  }
}

function switchSurfaceMode(mode) {
  if (state.surfaceMode === mode) return;
  state.surfaceMode = mode;
  updateSurfaceChrome();
  if (mode === 'editor' && state.viewMode === 'history') {
    updateHistoryRepoSelectVisibility();
  }
}

function getDefaultTerminalCwd() {
  const group = findGroupById(state.selectedProjectId);
  if (!group?.folders?.length) return '';
  const folder = group.folders[0].folder;
  return folder || '';
}

function switchViewMode(mode) {
  state.viewMode = mode;
  if (mode !== 'history') {
    el.historyRepos?.classList.add('hidden');
    setHistoryRepoSelectOpen(false);
    if (state.surfaceMode !== 'terminal') {
      el.historyRepoSelectWrap?.classList.add('hidden');
    }
  } else {
    updateHistoryRepoSelectVisibility();
  }
  updatePaneTabs();
}

function diffTabAvailable() {
  if (!state.openAbs) return false;
  return Boolean(findRepoRootForAbs(state.openAbs));
}

function findRepoRootForAbs(abs) {
  const group = findGroupById(state.selectedProjectId);
  if (!group) return '';
  const target = normalizeAbs(abs).toLowerCase();
  for (const { git } of group.folders) {
    if (!git?.repoRoot) continue;
    const root = normalizeAbs(git.repoRoot).toLowerCase();
    if (target === root || target.startsWith(`${root}\\`) || target.startsWith(`${root}/`)) {
      return git.repoRoot;
    }
  }
  return '';
}

async function openAllGitDiff({ repoRoot, mode = 'worktree' }) {
  if (!repoRoot) return;
  clearDiffAll();
  state.diffAllContext = null;
  state.diffContext = null;
  state.lastDiffPayload = null;
  startAction('正在加载全部文件对比…');
  try {
    const data = await callTool('git_diff_all', { repoRoot, mode });
    state.diffAllContext = { ...data, repoRoot, mode };
    state.diffAllExpanded = new Set();
    if (el.diffAllFiles) el.diffAllFiles.classList.add('hidden');
    if (el.diffAllEmpty) el.diffAllEmpty.classList.add('hidden');
    switchViewMode('diff');
    if (el.diffAllFiles) el.diffAllFiles.classList.remove('hidden');
    renderAllDiffFiles(data);
    el.diffFileName.textContent = '全部改动';
    el.diffFilePath.textContent = data.branch || '';
    el.diffFilePath.title = repoRoot;
    el.diffModeBadge.textContent = mode === 'staged' ? '暂存区' : '工作区';
    el.diffModeBadge.classList.remove('hidden');
    renderDiffStats({ added: 0, removed: 0 });
    setFileState(`全部改动 · ${data.files?.length ?? 0} 个文件`);
    setStatus(`${data.branch || 'HEAD'} · ${data.files?.length ?? 0} 个改动文件`);
  } catch (error) {
    toast(error.message || '无法加载全部对比');
  } finally {
    finishAction();
  }
}

function diffFileKey(file) {
  return (file.abs || file.rel || '').toLowerCase();
}

/** 对比页里代替 diff 内容的说明（图片等无法逐行对比的文件）。 */
function diffImageNotice() {
  const box = document.createElement('div');
  box.className = 'hint';
  box.style.padding = '16px 12px';
  box.textContent = '图片文件不支持文本对比，可在文件视图中直接预览。';
  return box;
}

function renderAllDiffFiles(data) {
  if (!el.diffAllFiles) return;
  el.diffAllFiles.classList.remove('diff-single-view');
  const files = data.files ?? [];
  if (el.diffAllEmpty) el.diffAllEmpty.classList.toggle('hidden', files.length > 0);
  if (!files.length) {
    el.diffAllFiles.replaceChildren();
    state.diffAllExpanded.clear();
    return;
  }
  if (!state.diffAllExpanded.size) {
    state.diffAllExpanded.add(diffFileKey(files[0]));
  }
  const accordion = document.createElement('div');
  accordion.className = 'diff-accordion';
  for (const file of files) {
    const key = diffFileKey(file);
    const item = document.createElement('div');
    item.className = 'diff-acc-item' + (state.diffAllExpanded.has(key) ? ' expanded' : '');
    const head = document.createElement('button');
    head.type = 'button';
    head.className = 'diff-acc-head';
    const chev = document.createElement('span');
    chev.className = 'diff-acc-chevron ic-slot';
    chev.dataset.icon = 'chevron-right';
    const name = document.createElement('span');
    name.className = 'diff-acc-name';
    name.textContent = file.rel || basename(file.abs || '');
    name.title = file.abs || '';
    const stats = document.createElement('span');
    stats.className = 'diff-acc-stats';
    stats.innerHTML = '<span class="add">+' + (file.added ?? 0) + '</span> <span class="del">−' + (file.removed ?? 0) + '</span>';
    head.append(chev, name, stats);
    const body = document.createElement('div');
    body.className = 'diff-acc-body';
    const renderBody = () => {
      if (body.dataset.rendered) return;
      renderFileDiffBody(body, file, diffRenderOptions());
      body.dataset.rendered = '1';
    };
    head.addEventListener('click', () => {
      const nowExpanded = item.classList.toggle('expanded');
      if (nowExpanded) {
        state.diffAllExpanded.add(key);
        renderBody();
      } else {
        state.diffAllExpanded.delete(key);
      }
    });
    if (state.diffAllExpanded.has(key)) renderBody();
    item.append(head, body);
    accordion.append(item);
  }
  el.diffAllFiles.replaceChildren(accordion);
  hydrateIcons(accordion);
}

async function openGitDiff({ repoRoot, abs, mode = 'worktree', commit }) {
  if (!repoRoot || !abs) return;
  if (isImagePath(abs)) {
    clearDiffAll();
    state.diffAllContext = null;
    state.diffContext = { repoRoot, abs, mode, commit: commit ?? '' };
    state.lastDiffPayload = null;
    switchViewMode('diff');
    if (el.diffAllEmpty) el.diffAllEmpty.classList.add('hidden');
    if (el.diffAllFiles) {
      el.diffAllFiles.classList.remove('hidden');
      el.diffAllFiles.classList.remove('diff-single-view');
      el.diffAllFiles.replaceChildren(diffImageNotice());
    }
    updateDiffChrome({ added: 0, removed: 0 }, abs, mode);
    setFileState(`对比 · ${basename(abs)}`);
    setStatus('图片文件不支持文本对比');
    return;
  }
  clearDiffAll();
  state.diffAllContext = null;
  if (el.diffAllFiles) el.diffAllFiles.classList.add('hidden');
  if (el.diffAllEmpty) el.diffAllEmpty.classList.add('hidden');
  startAction('正在加载对比…');
  try {
    const payload = { repoRoot, abs, mode };
    if (mode === 'commit' && commit) payload.commit = commit;
    const data = await callTool('git_diff', payload);
    state.diffContext = { repoRoot, abs, mode, commit: commit ?? '' };
    state.lastDiffPayload = data;
    switchViewMode('diff');
    // 单文件对比也用 diff2html 渲染 git 原生 patch。
    if (el.diffAllFiles) el.diffAllFiles.classList.remove('hidden');
    updateDiffChrome(data, abs, mode);
    renderFileDiff2Html(el.diffAllFiles, {
      patch: data.patch || '',
      rel: relPathInRepo(repoRoot, abs),
      abs,
      added: data.added,
      removed: data.removed,
      skipped: data.skipped,
    }, diffRenderOptions());
    setFileState(`对比 · ${basename(abs)}`);
    setStatus(`对比 ${relPathInRepo(repoRoot, abs)}`);
  } catch (error) {
    toast(error.message || '无法加载对比');
  } finally {
    finishAction();
  }
}

async function openHistoryForRepo(repoRoot, { fetchRemote = true } = {}) {
  if (!repoRoot) return;
  // 先切换视图并显示即时反馈，再异步加载（避免 MCP 冷启动时看似无响应）。
  state.historyRepo = repoRoot;
  switchViewMode('history');
  setFileState(`提交历史 · ${basename(repoRoot)}`);
  startAction('正在读取提交历史…');
  el.historyFiles.replaceChildren();
  el.historyPatch.textContent = '';
  el.historyList.replaceChildren();
  el.historyList.append(loadingInline('正在加载提交历史…', { className: 'loading-inline--stretch hint' }));
  try {
    const [status, data] = await Promise.all([
      callTool('git_remote_status', { repoRoot }).catch(() => null),
      callTool('git_log', { repoRoot, limit: 80, scope: state.historyScope }),
    ]);
    if (!pathEquals(state.historyRepo, repoRoot)) return;
    if (status) {
      state.historySync = status;
      patchGitInGroups(repoRoot, status);
    }
    state.historyCommits = data.commits ?? [];
    state.historyUpstream = data.upstream || status?.upstream || '';
    state.selectedCommit = '';
    renderHistoryRepos();
    renderHistoryList();
    renderHistorySyncChrome();
    setStatus(`${state.historyCommits.length} 条提交`);
    if (state.historyCommits.length) {
      await selectHistoryCommit(state.historyCommits[0].hash);
    } else {
      el.historyMeta.textContent = state.historyScope === 'remote'
        ? '远端跟踪分支暂无提交，或尚未获取远端记录'
        : '该仓库尚无提交记录';
      el.historyFiles.replaceChildren();
      el.historyPatch.textContent = '';
    }
  } catch (error) {
    toast(error.message || '读取历史失败', { kind: 'error' });
  } finally {
    finishAction();
  }
  if (fetchRemote) void fetchRemoteForRepo(repoRoot, { silent: true, reloadHistory: true });
}

function renderHistorySyncChrome() {
  if (!el.historySyncLabel) return;
  for (const btn of document.querySelectorAll('[data-history-scope]')) {
    const active = btn.dataset.historyScope === state.historyScope;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  const sync = state.historySync;
  const upstream = sync?.upstream || state.historyUpstream || '';
  if (!sync) {
    el.historySyncLabel.textContent = '正在检查远端状态…';
  } else if (upstream) {
    const parts = [upstream];
    if (sync.behind > 0) parts.push(`落后 ${sync.behind}`);
    if (sync.ahead > 0) parts.push(`领先 ${sync.ahead}`);
    if (!sync.behind && !sync.ahead) parts.push('已同步');
    el.historySyncLabel.textContent = parts.join(' · ');
  } else {
    el.historySyncLabel.textContent = sync.hasRemote ? '当前分支未关联远端分支' : '本地仓库（无远端）';
  }

  const banner = el.historyRemoteBanner;
  if (!banner) return;
  banner.replaceChildren();
  if (!sync || !(sync.behind > 0) || state.viewMode !== 'history') {
    banner.classList.add('hidden');
    return;
  }
  banner.classList.remove('hidden');
  const text = document.createElement('span');
  text.className = 'banner-text';
  const preview = sync.behindCommits?.[0]?.subject ? `（最新：${sync.behindCommits[0].subject}）` : '';
  text.textContent = `远端 ${upstream || '分支'} 有 ${sync.behind} 个新提交尚未拉取到本地${preview}`;
  banner.append(text);

  const pullBtn = document.createElement('button');
  pullBtn.type = 'button';
  pullBtn.className = 'primary';
  pullBtn.textContent = state.scmPullBusy.has(repoKey(state.historyRepo)) ? '拉取中…' : '拉取';
  pullBtn.disabled = state.scmPullBusy.has(repoKey(state.historyRepo));
  pullBtn.addEventListener('click', () => void runRepoPull(state.historyRepo, { fromHistory: true }));
  banner.append(pullBtn);
}

async function fetchRemoteForRepo(repoRoot, { silent = true, reloadHistory = false } = {}) {
  const key = repoKey(repoRoot);
  if (state.scmFetchBusy.has(key)) return null;
  state.scmFetchBusy.add(key);
  try {
    const data = await callTool('git_fetch', { repoRoot, timeoutMs: 30000 });
    patchGitInGroups(repoRoot, data);
    if (pathEquals(state.historyRepo, repoRoot)) {
      state.historySync = data;
      state.historyUpstream = data.upstream || state.historyUpstream || '';
    }
    const text = data.behind > 0
      ? `远端有 ${data.behind} 个新提交可拉取（${data.upstream}）`
      : `已是最新，与 ${data.upstream || '远端'} 同步`;
    // 只有手动刷新或发现远端新提交时才更新 SCM 提示，避免后台检查覆盖「拉取成功/失败」结果。
    if (!silent || data.behind > 0) {
      state.scmLastResult.set(key, { text, kind: data.behind > 0 ? 'info' : 'ok', at: Date.now() });
    }
    renderTree();
    renderHistorySyncChrome();
    if (reloadHistory && state.viewMode === 'history' && pathEquals(state.historyRepo, repoRoot)) {
      const log = await callTool('git_log', { repoRoot, limit: 80, scope: state.historyScope }).catch(() => null);
      if (log && pathEquals(state.historyRepo, repoRoot)) {
        const selected = state.selectedCommit;
        state.historyCommits = log.commits ?? [];
        if (!state.historyCommits.some((c) => c.hash === selected)) {
          state.selectedCommit = state.historyCommits[0]?.hash || '';
        }
        renderHistoryList();
        if (state.selectedCommit) await selectHistoryCommit(state.selectedCommit);
      }
    }
    if (!silent) {
      toast(text, { kind: data.behind > 0 ? 'success' : '' });
    }
    return data;
  } catch (error) {
    const msg = error.message || '检查远端失败';
    if (!silent) {
      state.scmLastResult.set(key, { text: `检查远端失败：${msg}`, kind: 'error', at: Date.now() });
      toast(msg, { kind: 'error' });
    }
    renderTree();
    return null;
  } finally {
    state.scmFetchBusy.delete(key);
    renderTree();
    renderHistorySyncChrome();
  }
}

async function runRepoPull(repoRoot, { fromHistory = false } = {}) {
  if (!repoRoot) return;
  const key = repoKey(repoRoot);
  if (state.scmPullBusy.has(key)) return;
  state.scmPullBusy.add(key);
  state.scmLastResult.set(key, { text: '正在拉取远端更新（git pull）…', kind: 'busy', at: Date.now() });
  renderTree();
  renderHistorySyncChrome();
  startAction('正在拉取远端更新…');
  try {
    const result = await callTool('git_pull', { repoRoot });
    patchGitInGroups(repoRoot, result);
    if (pathEquals(state.historyRepo, repoRoot)) state.historySync = { ...(state.historySync || {}), ...result };
    const summary = result.summary
      || (result.pulled ? `拉取成功：更新了 ${result.changedCommits} 个新提交` : '拉取完成：当前已是最新');
    state.scmLastResult.set(key, { text: summary, kind: 'ok', at: Date.now(), detail: result.output || '' });
    if (result.pulled) {
      // 仅对未修改的已打开标签失效缓存并重载当前文件
      for (const sess of state.tabSessions.values()) {
        for (const rec of sess.tabs) {
          const k = pathKey(rec.abs);
          const rk = pathKey(repoRoot);
          if ((k === rk || k.startsWith(`${rk}/`)) && !rec.cache?.dirty) rec.cache = null;
        }
      }
      if (state.openAbs) {
        const ok = pathKey(state.openAbs).startsWith(`${pathKey(repoRoot)}/`);
        if (ok && !state.dirty && state.docKind === 'binary') {
          try { await reloadBinaryPreview(); } catch { /* file deleted */ }
        } else if (ok && !state.dirty) {
          try {
            const doc = await callTool('read_file', { abs: state.openAbs });
            applyDocToEditor(state.openAbs, doc.content);
            state.version = doc.version;
            state.conflicted = false;
            el.save.disabled = true;
            setFileState(basename(doc.abs), 'saved');
          } catch { /* file deleted */ }
        }
      }
    }
    // 先关掉加载遮罩再弹提示，保证提示清晰可见
    finishAction();
    toast(summary, { kind: 'success', duration: result.pulled ? 6000 : 4500 });
    if (result.output && !result.upToDate) {
      setStatus(summary);
    }
    await loadAll(true);
    if (state.viewMode === 'history' && pathEquals(state.historyRepo, repoRoot)) {
      await openHistoryForRepo(repoRoot, { fetchRemote: false });
    } else {
      renderTree();
      renderHistorySyncChrome();
    }
  } catch (error) {
    finishAction();
    const msg = error.message || '拉取失败';
    state.scmLastResult.set(key, { text: `拉取失败：${msg}`, kind: 'error', at: Date.now() });
    renderTree();
    renderHistorySyncChrome();
    toast(`拉取失败：${msg}`, { kind: 'error', duration: 10000 });
  } finally {
    state.scmPullBusy.delete(key);
    finishAction();
    renderTree();
    renderHistorySyncChrome();
  }
}

function collectGitRepos() {
  const seen = new Map();
  for (const group of state.groups ?? []) {
    for (const entry of group.folders ?? []) {
      if (!entry.git?.repoRoot) continue;
      const key = repoKey(entry.git.repoRoot);
      if (!seen.has(key)) seen.set(key, entry.git);
    }
  }
  return [...seen.values()];
}

async function runBackgroundGitFetch({ force = false, notifyNew = false } = {}) {
  const repos = collectGitRepos().filter((g) => g.hasRemote !== false);
  if (!repos.length) return;
  for (const git of repos) {
    const key = repoKey(git.repoRoot);
    if (state.scmFetchBusy.has(key) || state.scmPullBusy.has(key)) continue;
    const prevBehind = git.behind || 0;
    const data = await fetchRemoteForRepo(git.repoRoot, { silent: true, reloadHistory: false }).catch(() => null);
    if (notifyNew && data?.behind > prevBehind && document.visibilityState !== 'hidden' && !(state.viewMode === 'history' && pathEquals(state.historyRepo, git.repoRoot))) {
      toast(`${basename(git.repoRoot)}（${git.branch}）远端有 ${data.behind} 个新提交，可点击拉取`, {
        duration: 6000,
      });
    }
  }
}

function startGitAutoFetch() {
  if (state.gitAutoFetchTimer) clearInterval(state.gitAutoFetchTimer);
  // 打开面板 8 秒后开始第一次远端检查，之后每 3 分钟检查一次；切回窗口时若超过 2 分钟未检查也补查。
  let lastRun = 0;
  const run = (notifyNew) => {
    if (document.visibilityState === 'hidden') return;
    if (Date.now() - lastRun < 60_000) return;
    lastRun = Date.now();
    void runBackgroundGitFetch({ notifyNew });
  };
  setTimeout(() => { lastRun = Date.now(); void runBackgroundGitFetch({ notifyNew: false }); }, 8000);
  state.gitAutoFetchTimer = setInterval(() => run(true), 3 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastRun > 2 * 60 * 1000) run(true);
  });
}

function setHistoryRepoSelectOpen(open) {
  if (!el.historyRepoSelectWrap) return;
  el.historyRepoSelectWrap.classList.toggle('open', open);
  el.historyRepoSelectBtn?.setAttribute('aria-expanded', String(open));
}

function syncHistoryRepoSelectLabel() {
  if (!el.historyRepoSelectLabel) return;
  const repos = state.historyRepos?.length ? state.historyRepos : collectHistoryRepos();
  const active = repos.find((r) => pathEquals(r.repoRoot, state.historyRepo));
  const label = active?.label || basename(state.historyRepo) || '仓库';
  el.historyRepoSelectLabel.textContent = label;
  el.historyRepoSelectLabel.title = state.historyRepo || label;
}

function renderHistoryRepoSelectOptions() {
  if (!el.historyRepoSelectList) return;
  const list = el.historyRepoSelectList;
  list.replaceChildren();
  const repos = state.historyRepos?.length ? state.historyRepos : collectHistoryRepos();
  for (const repo of repos) {
    const selected = pathEquals(repo.repoRoot, state.historyRepo);
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'custom-select-option';
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(selected));
    row.dataset.repoRoot = repo.repoRoot;
    row.title = repo.repoRoot;

    const name = document.createElement('span');
    name.className = 'custom-select-option-label';
    name.textContent = repo.label;

    row.append(name, iconEl('check', 'custom-select-check'));
    list.append(row);
  }
}

function updateHistoryRepoSelectVisibility() {
  if (!el.historyRepoSelectWrap) return;
  const repos = collectHistoryRepos();
  const show = state.viewMode === 'history' && repos.length > 0;
  el.historyRepoSelectWrap.classList.toggle('hidden', !show);
  if (el.historyRepoSelectBtn) el.historyRepoSelectBtn.disabled = repos.length <= 1;
  if (show) {
    syncHistoryRepoSelectLabel();
    renderHistoryRepoSelectOptions();
  } else {
    setHistoryRepoSelectOpen(false);
  }
}

function renderHistoryRepos() {
  const repos = collectHistoryRepos();
  state.historyRepos = repos;
  el.historyRepos?.classList.add('hidden');
  el.historyRepos?.replaceChildren();
  updateHistoryRepoSelectVisibility();
}

function collectHistoryRepos() {
  const group = findGroupById(state.selectedProjectId);
  const folders = group?.folders ?? [];
  const seen = new Map();
  const add = (folderEntry, index) => {
    const git = folderEntry?.git;
    if (!git?.repoRoot) return;
    const key = normalizeAbs(git.repoRoot).toLowerCase();
    if (seen.has(key)) return;
    const folderName = basename(folderEntry.folder || git.repoRoot) || `文件夹 ${index + 1}`;
    seen.set(key, {
      repoRoot: git.repoRoot,
      folder: folderEntry.folder || git.repoRoot,
      label: folderName,
    });
  };
  folders.forEach(add);
  if (!seen.size) {
    for (const g of state.groups ?? []) {
      (g.folders ?? []).forEach(add);
    }
  }
  if (state.historyRepo && !seen.has(normalizeAbs(state.historyRepo).toLowerCase())) {
    seen.set(normalizeAbs(state.historyRepo).toLowerCase(), {
      repoRoot: state.historyRepo,
      folder: state.historyRepo,
      label: basename(state.historyRepo) || '仓库',
    });
  }
  return [...seen.values()];
}

function preferredHistoryRepo() {
  const repos = collectHistoryRepos();
  if (!repos.length) return '';
  if (state.openAbs) {
    const hit = repos.find((r) => {
      const root = normalizeAbs(r.repoRoot).toLowerCase();
      const abs = normalizeAbs(state.openAbs).toLowerCase();
      return abs === root || abs.startsWith(`${root}\\`) || abs.startsWith(`${root}/`);
    });
    if (hit) return hit.repoRoot;
  }
  return repos[0].repoRoot;
}
function renderHistoryList() {
  el.historyList.replaceChildren();
  if (!state.historyCommits.length) {
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = state.historyScope === 'remote'
      ? '远端暂无记录，可点击右上角刷新检查远端更新'
      : '暂无提交';
    el.historyList.append(hint);
    el.historyMeta.textContent = '该仓库尚无提交记录';
    return;
  }
  for (const c of state.historyCommits) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `history-item${c.inLocal === false ? ' not-in-local' : ''}`;
    if (c.hash === state.selectedCommit) btn.classList.add('active');
    const subject = document.createElement('span');
    subject.className = 'subject';
    subject.textContent = c.subject || '(no message)';
    subject.title = c.subject || '';
    const meta = document.createElement('span');
    meta.className = 'meta';
    const hash = document.createElement('span');
    hash.className = 'hash';
    hash.textContent = (c.hash || '').slice(0, 7);
    const who = document.createElement('span');
    who.className = 'who';
    who.textContent = c.author || '';
    const when = document.createElement('span');
    when.textContent = formatWhen(c.date);
    when.title = c.date || '';
    meta.append(hash, who, when);
    btn.append(subject, meta);
    const refs = Array.isArray(c.refs) ? c.refs : [];
    if (state.historyScope !== 'local' || refs.length || c.inLocal === false) {
      const refsRow = document.createElement('div');
      refsRow.className = 'refs';
      for (const r of refs.slice(0, 4)) {
        const chip = document.createElement('span');
        const isRemoteRef = /^(origin|upstream)\//.test(r) || r.includes('/');
        chip.className = `history-ref-chip${isRemoteRef ? ' remote' : ''}`;
        chip.textContent = r;
        refsRow.append(chip);
      }
      if (c.inLocal === false) {
        const pending = document.createElement('span');
        pending.className = 'history-ref-chip pending';
        pending.textContent = '远端未拉取';
        refsRow.append(pending);
      }
      btn.append(refsRow);
    }
    btn.addEventListener('click', () => void selectHistoryCommit(c.hash));
    el.historyList.append(btn);
  }
}

async function selectHistoryCommit(hash) {
  if (!state.historyRepo || !hash) return;
  state.selectedCommit = hash;
  renderHistoryList();
  startAction('正在读取提交详情…');
  el.historyFiles.replaceChildren();
  el.historyPatch.textContent = '';
  el.historyFiles.append(loadingInline('正在加载提交详情…', { className: 'loading-inline--stretch hint' }));
  try {
    const info = await callTool('git_show', { repoRoot: state.historyRepo, commit: hash });
    const short = (info.hash || hash).slice(0, 7);
    el.historyMeta.innerHTML = `
      <strong>${escapeHtml(info.subject || '')}</strong>
      <span class="sub">
        <span class="hash">${escapeHtml(short)}</span>
        <span>${escapeHtml(info.author || '')}</span>
        <span title="${escapeHtml(info.date || '')}">${escapeHtml(formatWhen(info.date))}</span>
      </span>`;
    el.historyPatch.textContent = info.patch || '';
    renderHistoryFiles(info, hash);
    setStatus(`提交 ${short}`);
  } catch (error) {
    toast(error.message || '读取提交失败');
  } finally {
    renderHistoryRepos();
    finishAction();
  }
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderHistoryFiles(info, commit) {
  el.historyFiles.replaceChildren();
  const files = info.files ?? [];
  if (!files.length) {
    const empty = document.createElement('div');
    empty.className = 'hint';
    empty.style.padding = '4px 14px';
    empty.textContent = '无文件列表';
    el.historyFiles.append(empty);
    return;
  }
  for (const f of files) {
    const row = document.createElement('div');
    row.className = 'history-file';
    row.title = `查看该文件的改动：${f.path}`;
    const st = document.createElement('span');
    const letter = (f.status || '?').slice(0, 1);
    st.className = `status${letter === 'A' ? ' added' : letter === 'D' ? ' deleted' : ''}`;
    st.textContent = letter === 'A' ? '新增' : letter === 'D' ? '删除' : letter === 'M' ? '修改' : '改动';
    const name = document.createElement('span');
    name.className = 'path';
    name.textContent = f.path;
    row.append(st, name);
    row.addEventListener('click', () => {
      const abs = pathJoinRepo(state.historyRepo, f.path);
      void openGitDiff({ repoRoot: state.historyRepo, abs, mode: 'commit', commit });
    });
    el.historyFiles.append(row);
  }
}

function pathJoinRepo(repoRoot, rel) {
  const sep = pathSepFor(repoRoot);
  return normalizeAbs(`${repoRoot}${sep}${rel.replace(/\//g, sep)}`);
}

async function populateBranchMenu(list, repoRoot, currentBranch) {
  const loading = document.createElement('div');
  loading.className = 'select-option scm-branch-option loading-inline';
  loading.setAttribute('role', 'status');
  loading.append(bounceCubeLoader({ small: true }));
  const loadingText = document.createElement('span');
  loadingText.textContent = '加载中…';
  loading.append(loadingText);
  list.replaceChildren(loading);
  try {
    const data = await callTool('git_branches', { repoRoot });
    const current = data.current || currentBranch;
    const rows = [];
    for (const b of data.branches ?? []) {
      const row = document.createElement('div');
      row.className = 'select-option scm-branch-option';
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(b.name === current));
      row.dataset.branch = b.name;
      row.title = b.name;
      if (b.name === current) row.append(iconEl('check', 'ic-sm'));
      const name = document.createElement('span');
      name.className = 'opt-name';
      name.textContent = b.name;
      row.append(name);
      rows.push(row);
    }
    if (!rows.length) {
      const empty = document.createElement('div');
      empty.className = 'select-option scm-branch-option';
      empty.textContent = currentBranch;
      rows.push(empty);
    }
    list.replaceChildren(...rows);
  } catch {
    const row = document.createElement('div');
    row.className = 'select-option scm-branch-option';
    row.dataset.branch = currentBranch;
    row.textContent = currentBranch;
    list.replaceChildren(row);
  }
}

/** 分支下拉：不受 select 原生宽度限制，触发器按内容撑开，名字完整显示。 */
function buildBranchPicker(git) {
  const wrap = document.createElement('div');
  wrap.className = 'scm-branch-wrap';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'select-trigger scm-branch-trigger';
  btn.setAttribute('role', 'combobox');
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-label', '分支');
  btn.title = `当前分支：${git.branch || '未知'}（选择以切换）`;

  const label = document.createElement('span');
  label.className = 'select-label';
  label.textContent = git.branch || '未知分支';

  const chevron = document.createElement('span');
  chevron.className = 'select-chevron';
  chevron.append(iconEl('chevrons-up-down'));
  btn.append(label);
  if (git.ahead > 0 || git.behind > 0) {
    const badges = document.createElement('span');
    badges.className = 'branch-sync-badges';
    if (git.behind > 0) {
      const b = document.createElement('span');
      b.className = 'behind';
      b.textContent = `↓${git.behind}`;
      badges.append(b);
    }
    if (git.ahead > 0) {
      const a = document.createElement('span');
      a.className = 'ahead';
      a.textContent = `↑${git.ahead}`;
      badges.append(a);
    }
    badges.title = `相对 ${git.upstream || '远端'}：领先 ${git.ahead} 个提交，落后 ${git.behind} 个提交`;
    btn.append(badges);
  }
  btn.title = `当前分支：${git.branch || '未知'}（选择以切换）${git.upstream ? ` · 上游 ${git.upstream}` : ''}`;
  btn.append(chevron);

  const list = document.createElement('div');
  list.className = 'select-list scm-branch-list';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', '分支列表');

  const setOpen = (open) => {
    list.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
    if (!open) list.classList.remove('up');
  };

  btn.addEventListener('click', () => {
    const open = !list.classList.contains('open');
    if (!open) {
      setOpen(false);
      return;
    }
    void populateBranchMenu(list, git.repoRoot, git.branch);
    setOpen(true);
    // 面板底部空间不足时向上展开，避免被文件树滚动容器裁掉。
    const host = el.tree.getBoundingClientRect();
    const anchor = btn.getBoundingClientRect();
    const height = Math.min(list.scrollHeight, host.height);
    if (anchor.bottom + height + 6 > host.bottom - 8 && anchor.top - height - 6 > host.top + 8) {
      list.classList.add('up');
    }
  });

  list.addEventListener('click', (event) => {
    const row = event.target.closest('.scm-branch-option');
    const next = row?.dataset.branch;
    if (!next) return;
    setOpen(false);
    btn.focus();
    if (next !== git.branch) confirmCheckout(git.repoRoot, next, git.branch);
  });

  wrap.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !list.classList.contains('open')) return;
    event.stopPropagation();
    setOpen(false);
    btn.focus();
  });

  wrap.append(btn, list);
  return wrap;
}

function confirmCheckout(repoRoot, branch, current) {
  state.checkoutPending = { repoRoot, branch };
  state.revertTarget = '';
  state.revertBatch = null;
  openDialog({
    title: '切换分支',
    message: `将切换到「${branch}」。未提交的本地改动可能导致切换失败。`,
    okLabel: '切换分支',
  });
}

async function runCheckoutIfPending() {
  const pending = state.checkoutPending;
  state.checkoutPending = null;
  if (!pending) return;
  startAction('正在切换分支…');
  try {
    await callTool('git_checkout', { repoRoot: pending.repoRoot, branch: pending.branch });
    toast(`已切换到 ${pending.branch}`);
    await loadAll(true);
    await refreshGitRepo(pending.repoRoot);
    if (state.viewMode === 'history' && state.historyRepo === pending.repoRoot) {
      await openHistoryForRepo(pending.repoRoot);
    }
  } catch (error) {
    toast(error.message || '切换分支失败');
  } finally {
    finishAction();
  }
}

async function scmStagePaths(repoRoot, paths) {
  if (!paths.length) return;
  startAction('正在暂存…');
  try {
    await callTool('git_stage', { repoRoot, paths });
    toast(`已暂存 ${paths.length} 个文件`);
    await refreshGitRepo(repoRoot);
  } catch (error) {
    toast(error.message || '暂存失败');
  } finally {
    finishAction();
  }
}

async function scmUnstagePaths(repoRoot, paths) {
  if (!paths.length) return;
  startAction('正在取消暂存…');
  try {
    await callTool('git_unstage', { repoRoot, paths });
    toast(`已取消暂存 ${paths.length} 个文件`);
    await refreshGitRepo(repoRoot);
  } catch (error) {
    toast(error.message || '取消暂存失败');
  } finally {
    finishAction();
  }
}

function scmActionButton(iconName, title, onClick, extraClass = '') {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = extraClass;
  btn.innerHTML = icon(iconName, 'ic-sm');
  btn.title = title;
  btn.setAttribute('aria-label', title);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return btn;
}

/** Icon button with a visible text label (used for the SCM action grid). */
function scmLabeledButton(iconName, label, title, onClick, extraClass = '') {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = extraClass;
  btn.innerHTML = `${icon(iconName, 'ic-sm')}<span>${label}</span>`;
  btn.title = title;
  btn.addEventListener('click', onClick);
  return btn;
}

/** 统计某个文件在一侧的增删行数。 */
function scmCountsFor(ch, side) {
  const added = side === 'staged' ? ch.stagedAdded : ch.worktreeAdded;
  const removed = side === 'staged' ? ch.stagedRemoved : ch.worktreeRemoved;
  return {
    added: Number.isFinite(added) ? added : 0,
    removed: Number.isFinite(removed) ? removed : 0,
    known: Number.isFinite(added) && Number.isFinite(removed),
  };
}

/** +12 -3 形式的行数统计。 */
function scmStatEl(added, removed, titleText) {
  const stat = document.createElement('span');
  stat.className = 'scm-stat';
  if (added) {
    const plus = document.createElement('span');
    plus.className = 'add';
    plus.textContent = `+${added}`;
    stat.append(plus);
  }
  if (removed) {
    const minus = document.createElement('span');
    minus.className = 'del';
    minus.textContent = `-${removed}`;
    stat.append(minus);
  }
  stat.title = titleText;
  // 点在统计数字上不应该顺带切换勾选。
  stat.addEventListener('click', (e) => e.preventDefault());
  return stat;
}

function appendScmChangeRow(wrap, git, ch, side = 'unstaged') {
  const isStaged = ch.index !== ' ' && ch.index !== '?';
  const isUntracked = ch.index === '?' && ch.worktree === '?';
  const row = document.createElement('div');
  row.className = 'scm-change';
  const lab = document.createElement('label');
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.title = '勾选后可直接暂存或提交';
  cb.dataset.abs = ch.abs;
  const pick = scmPickSet(git.repoRoot);
  cb.checked = pick.has(ch.abs);
  cb.addEventListener('change', () => {
    if (cb.checked) pick.add(ch.abs);
    else pick.delete(ch.abs);
    const section = row.closest('.scm-section');
    if (section) syncScmSectionChecks(section);
  });
  const badge = document.createElement('span');
  const b = gitBadgeForAbs(git, ch.abs) || '改动';
  badge.className = badgeClass(b);
  badge.textContent = b;
  const pathSpan = document.createElement('span');
  pathSpan.className = 'path';
  pathSpan.textContent = basename(ch.abs);
  pathSpan.title = ch.abs;
  pathSpan.addEventListener('click', (e) => {
    e.preventDefault();
    if (ch.kind !== 'deleted' && ch.worktree !== 'D') void requestOpenFile(ch.abs, { pinned: true });
  });
  lab.append(cb, badge, pathSpan);

  const counts = scmCountsFor(ch, side);
  if (counts.known && (counts.added || counts.removed)) {
    lab.append(scmStatEl(counts.added, counts.removed, `新增 ${counts.added} 行，删除 ${counts.removed} 行`));
  }

  const actions = document.createElement('span');
  actions.className = 'scm-row-actions';
  if (isStaged) {
    actions.append(scmActionButton('minus', '取消暂存', () => void scmUnstagePaths(git.repoRoot, [ch.abs])));
    actions.append(scmActionButton('git-compare-arrows', '暂存区对比', () => void openGitDiff({
      repoRoot: git.repoRoot, abs: ch.abs, mode: 'staged',
    })));
  } else {
    actions.append(scmActionButton('plus', '暂存', () => void scmStagePaths(git.repoRoot, [ch.abs])));
    if (ch.worktree !== 'D' && ch.kind !== 'deleted') {
      actions.append(scmActionButton('git-compare-arrows', '工作区对比', () => void openGitDiff({
        repoRoot: git.repoRoot, abs: ch.abs, mode: 'worktree',
      })));
    }
  }
  if (!isUntracked) {
    actions.append(scmActionButton('undo-2', '丢弃改动', () => confirmGitRevert(ch.abs), 'danger'));
  }
  row.append(lab, actions);
  wrap.append(row);
}

function markDirty() {
  if (!state.openAbs) return;
  if (state.loadingDoc) return;
  if (state.docKind === 'image' || state.docKind === 'binary') return;
  if (!state.dirty) {
    state.dirty = true;
    el.save.disabled = false;
    if (state.conflicted || state.diskMissing) updateExternalChangeBar();
    setFileState(`${basename(state.openAbs)} · 未保存`, 'dirty');
    setStatus('有未保存的更改 · Ctrl+S 保存');
    pinActiveTabIfNeeded();
    renderFileTabs();
  }
  scheduleMarkdownPreview();
  lspController?.scheduleChange();
}

/* ------------------------------------------------------------------ MCP */

async function callTool(name, args = {}) {
  const result = await app.callServerTool({ name, arguments: args });
  if (result?.isError) {
    const msg = (result.content || []).map((c) => c.text || '').filter(Boolean).join('\n');
    const error = new Error(msg || '工具调用失败');
    error.result = result;
    throw error;
  }
  const sc = result?.structuredContent;
  if (sc && typeof sc === 'object' && (
    'content' in sc || 'groups' in sc || 'abs' in sc || 'commits' in sc
    || 'original' in sc || 'repoRoot' in sc || 'patch' in sc
    || 'sessions' in sc || 'chunks' in sc || 'session' in sc || 'face' in sc || 'folders' in sc
  )) {
    return sc;
  }
  if (name === 'read_file') {
    throw new Error('服务端未返回文件内容（可能被宿主截断，请缩小文件或重试）');
  }
  return sc ?? {};
}

function findGroupById(id) {
  return state.groups.find((g) => g.id === id);
}

function isAbsInProject(abs, group) {
  if (!group) return false;
  const target = pathKey(abs);
  for (const { folder } of group.folders) {
    const rootKey = pathKey(folder);
    if (target === rootKey || target.startsWith(`${rootKey}/`)) return true;
  }
  return false;
}

function isAbsInSelectedProject(abs) {
  const g = findGroupById(state.selectedProjectId);
  return isAbsInProject(abs, g);
}

/**
 * Pick default project: host workspace overlap, then localStorage, then first.
 */
function pickDefaultProjectId(groups) {
  if (!groups.length) return '';
  const host = app.getHostContext?.() || {};
  const hints = [];
  for (const key of [
    host.workspacePath,
    host.workspaceFolder,
    host.cwd,
    host.rootPath,
    typeof host.workspace === 'string' ? host.workspace : host.workspace?.path,
  ]) {
    if (typeof key === 'string' && key.trim()) hints.push(normalizeAbs(key));
  }
  for (const h of hints) {
    const hit = groups.find((g) => g.folders.some((f) => {
      const folder = normalizeAbs(f.folder);
      return h === folder || h.startsWith(`${folder}${pathSepFor(f.folder)}`);
    }));
    if (hit) return hit.id;
  }
  try {
    const saved = localStorage.getItem(STORAGE_PROJECT);
    if (saved && groups.some((g) => g.id === saved)) return saved;
  } catch {
    /* iframe storage */
  }
  return groups[0].id;
}

/** 某项目（含其所有文件夹）的待提交改动数：同一仓库只计一次，避免共用文件夹重复累加。 */
function projectDirtyCount(group) {
  if (!group?.folders?.length) return 0;
  const seen = new Set();
  let total = 0;
  for (const { git } of group.folders) {
    if (!git?.repoRoot) continue;
    const key = repoKey(git.repoRoot);
    if (seen.has(key)) continue;
    seen.add(key);
    total += git.dirtyCount ?? git.changes?.length ?? 0;
  }
  return total;
}

/** 只写红色数字；0 个改动时不显示。 */
function setCountText(node, count) {
  const n = Number.isFinite(count) ? count : 0;
  node.textContent = n > 0 ? String(n) : '';
  node.classList.toggle('hidden', n <= 0);
  node.title = n > 0 ? `${n} 个改动` : '';
}

function syncProjectSelectLabel() {
  const active = findGroupById(state.selectedProjectId);
  el.projectSelectLabel.textContent = active ? active.name : '无项目';
  setCountText(el.projectSelectCount, active ? projectDirtyCount(active) : 0);
}

function renderProjectOptions() {
  const list = el.projectSelectList;
  const wasOpen = el.projectSelectWrap.classList.contains('open');
  list.replaceChildren();
  if (!state.groups.length) {
    const empty = document.createElement('div');
    empty.className = 'custom-select-option is-empty';
    empty.setAttribute('role', 'option');
    empty.textContent = hasDisabledProjectsOnly() ? '未选择项目' : '无项目';
    list.append(empty);
  }
  for (const g of state.groups) {
    const count = projectDirtyCount(g);
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'custom-select-option';
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(g.id === state.selectedProjectId));
    row.dataset.projectId = g.id;

    const name = document.createElement('span');
    name.className = 'custom-select-option-label';
    name.textContent = g.name;

    const num = document.createElement('span');
    num.className = 'badge err';
    setCountText(num, count);

    row.append(name, num, iconEl('check', 'custom-select-check'));
    list.append(row);
  }
  appendProjectManageEntry(list);
  if (wasOpen) el.projectSelectWrap.classList.add('open');
}

/** Antigravity 里有项目，但都被用户取消勾选了。 */
function hasDisabledProjectsOnly() {
  return !state.groups.length && state.allProjects.length > 0;
}

function appendProjectManageEntry(list) {
  const divider = document.createElement('div');
  divider.className = 'project-manage-divider';
  divider.setAttribute('role', 'separator');
  const manage = document.createElement('button');
  manage.type = 'button';
  manage.className = 'custom-select-option project-manage-option';
  manage.dataset.projectManage = '1';
  manage.append(iconEl('settings', 'ic-sm'));
  const label = document.createElement('span');
  label.className = 'custom-select-option-label';
  label.textContent = '管理项目…';
  manage.append(label);
  list.append(divider, manage);
}

function openProjectSelectionSettings() {
  setProjectSelectOpen(false);
  openSettings({ tab: 'projects' });
  renderProjectSelectionCard();
  requestAnimationFrame(() => {
    const card = document.getElementById('settingsCardProjectsSection');
    if (!card) return;
    card.scrollIntoView({ block: 'start' });
    card.classList.remove('is-target');
    void card.offsetWidth;
    card.classList.add('is-target');
  });
}

function setProjectSelectOpen(open) {
  el.projectSelectWrap.classList.toggle('open', open);
  el.projectSelectBtn.setAttribute('aria-expanded', String(open));
}

function populateProjectSelect() {
  const btn = el.projectSelectBtn;
  if (!state.groups.length) {
    state.selectedProjectId = '';
    el.projectSelectLabel.textContent = hasDisabledProjectsOnly() ? '未选择项目' : '无项目';
    setCountText(el.projectSelectCount, 0);
    setProjectSelectOpen(false);
    // 项目都被取消勾选时，下拉框仍可打开，从底部「管理项目…」重新勾选。
    btn.disabled = !hasDisabledProjectsOnly();
    renderProjectOptions();
    return;
  }
  btn.disabled = false;
  const prev = state.selectedProjectId;
  const next = prev && state.groups.some((g) => g.id === prev)
    ? prev
    : pickDefaultProjectId(state.groups);
  state.selectedProjectId = next;
  renderProjectOptions();
  syncProjectSelectLabel();
}

function closeEditorPane() {
  const closingAbs = state.openAbs;
  if (closingAbs) lspController?.onClosed(closingAbs);
  state.openAbs = '';
  gitGutter?.clearAll();
  state.version = '';
  state.dirty = false;
  state.conflicted = false;
  state.diskMissing = false;
  updateExternalChangeBar();
  state.saving = false;
  state.docKind = 'text';
  state.fileView = 'source';
  state.imageMeta = null;
  state.imageBytes = 0;
  state.imageError = '';
  state.mdRenderToken += 1;
  if (state.mdTimer) {
    clearTimeout(state.mdTimer);
    state.mdTimer = null;
  }
  el.save.disabled = true;
  setEditorValue('', { silent: true });
  el.code.classList.add('hidden');
  el.preview.classList.add('hidden');
  el.previewMarkdown.replaceChildren();
  clearBinaryPreview();
  el.previewImageEl.removeAttribute('src');
  el.empty.classList.remove('hidden');
  setFileState('未选择文件');
  updateViewToggle();
  if (state.viewMode !== 'history') {
    switchViewMode('editor');
  }
  const sess = getCurrentProjectSession();
  if (sess) {
    sess.activeAbs = '';
    schedulePersistTabSessions();
  }
  renderFileTabs();
}

/* ----------------------------------------------------------- file tabs */

/**
 * @typedef {{ abs: string, pinned: boolean, cache?: TabEditorCache | null }} TabRecord
 * @typedef {{ version: string, dirty: boolean, conflicted: boolean, docKind: 'text'|'image', fileView: string, text: string, imageBytes: number, imageError: string }} TabEditorCache
 */

function getCurrentProjectSession() {
  const id = state.selectedProjectId;
  if (!id) return null;
  if (!state.tabSessions.has(id)) {
    state.tabSessions.set(id, { tabs: [], activeAbs: '' });
  }
  return state.tabSessions.get(id);
}

function loadTabSessionsFromStorage() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_FILE_TABS) || '');
    if (!raw?.byProject || typeof raw.byProject !== 'object') return;
    for (const [pid, sess] of Object.entries(raw.byProject)) {
      if (!sess || !Array.isArray(sess.tabs)) continue;
      const tabs = sess.tabs
        .filter((t) => t?.abs)
        .map((t) => ({
          abs: t.abs,
          pinned: t.pinned !== false,
          cache: null,
        }));
      state.tabSessions.set(pid, {
        tabs,
        activeAbs: typeof sess.activeAbs === 'string' ? sess.activeAbs : '',
      });
    }
  } catch {
    /* ignore corrupt storage */
  }
}

function schedulePersistTabSessions() {
  if (state.tabPersistTimer) clearTimeout(state.tabPersistTimer);
  state.tabPersistTimer = setTimeout(() => {
    state.tabPersistTimer = null;
    persistTabSessionsNow();
  }, 200);
}

function persistTabSessionsNow() {
  const byProject = {};
  for (const [pid, sess] of state.tabSessions) {
    byProject[pid] = {
      tabs: sess.tabs.map(({ abs, pinned }) => ({ abs, pinned })),
      activeAbs: sess.activeAbs || '',
    };
  }
  try {
    localStorage.setItem(STORAGE_FILE_TABS, JSON.stringify({ v: 1, byProject }));
  } catch {
    /* iframe storage */
  }
}

function findTabRecord(abs) {
  const sess = getCurrentProjectSession();
  if (!sess) return null;
  return sess.tabs.find((t) => pathEquals(t.abs, abs)) || null;
}

function tabShowsDirty(rec) {
  if (!rec) return false;
  if (state.openAbs && pathEquals(rec.abs, state.openAbs)) return state.dirty;
  return Boolean(rec.cache?.dirty);
}

function flushEditorToTabRecord() {
  if (!state.openAbs) return;
  saveEditorViewStateFor(state.openAbs);
  const rec = findTabRecord(state.openAbs);
  if (!rec) return;
  rec.cache = {
    version: state.version,
    dirty: state.dirty,
    conflicted: state.conflicted,
    docKind: state.docKind,
    fileView: state.fileView,
    text: state.docKind === 'text' ? editorValue() : '',
    imageBytes: state.imageBytes,
    imageError: state.imageError,
    ...(state.docKind === 'binary' ? { binaryData: state.binaryData } : {}),
  };
  if (state.docKind !== 'text' && state.diskStamp) state.tabStamps?.set(pathKey(state.openAbs), state.diskStamp);
}

function pinFileTab(abs) {
  const sess = getCurrentProjectSession();
  if (!sess) return false;
  const rec = sess.tabs.find((t) => pathEquals(t.abs, abs));
  if (!rec || rec.pinned) return false;
  rec.pinned = true;
  renderFileTabs();
  schedulePersistTabSessions();
  return true;
}

function pinActiveTabIfNeeded() {
  if (!state.openAbs) return;
  pinFileTab(state.openAbs);
}

function renderFileTabs() {
  if (!el.fileTabsBar) return;
  const sess = getCurrentProjectSession();
  const tabs = sess?.tabs ?? [];
  el.fileTabsBar.classList.toggle('hidden', !tabs.length);
  el.fileTabsBar.replaceChildren();
  if (!tabs.length) return;

  for (const rec of tabs) {
    const active = state.openAbs && pathEquals(rec.abs, state.openAbs);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `file-tab${active ? ' active' : ''}${rec.pinned ? '' : ' preview'}`;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(active));
    btn.title = rec.pinned ? rec.abs : `${rec.abs}\n双击固定标签`;
    btn.dataset.abs = rec.abs;

    const kind = document.createElement('span');
    kind.className = 'file-tab-kind';
    kind.append(fileIconEl(basename(rec.abs)));

    const name = document.createElement('span');
    name.className = 'file-tab-name';
    name.textContent = basename(rec.abs);

    const dot = document.createElement('span');
    dot.className = `file-tab-dot${tabShowsDirty(rec) ? '' : ' hidden'}`;
    dot.setAttribute('aria-hidden', 'true');

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'file-tab-close';
    close.title = '关闭';
    close.setAttribute('aria-label', `关闭 ${basename(rec.abs)}`);
    close.append(iconEl('x', 'ic-sm'));
    close.addEventListener('click', (event) => {
      event.stopPropagation();
      void closeFileTab(rec.abs);
    });

    btn.append(kind, name, dot, close);
    btn.addEventListener('click', () => {
      if (active) return;
      void activateFileTab(rec.abs);
    });
    btn.addEventListener('dblclick', (event) => {
      event.preventDefault();
      event.stopPropagation();
      pinFileTab(rec.abs);
    });
    btn.addEventListener('auxclick', (event) => {
      if (event.button === 1) {
        event.preventDefault();
        void closeFileTab(rec.abs);
      }
    });
    el.fileTabsBar.append(btn);
  }
}

async function ensureCanLeaveActiveFile() {
  if (!state.openAbs || !state.dirty) return true;
  const ok = await confirmDiscardUnsaved(basename(state.openAbs));
  if (!ok) {
    toast('请先保存（Ctrl+S）或确认放弃未保存内容后再切换文件。');
    return false;
  }
  state.dirty = false;
  el.save.disabled = true;
  return true;
}

async function restoreEditorFromCache(abs, cache) {
  saveEditorViewStateFor(state.openAbs);
  state.openAbs = abs;
  state.version = cache.version || '';
  state.dirty = cache.dirty;
  state.conflicted = cache.conflicted;
  state.diskStamp = state.tabStamps?.get(pathKey(abs)) || '';
  state.diskMissing = Boolean(state.tabMissing?.has(pathKey(abs)));
  state.docKind = cache.docKind || 'text';
  state.fileView = cache.fileView || 'source';
  state.imageBytes = cache.imageBytes || 0;
  state.imageError = cache.imageError || '';
  state.saving = false;
  state.imageMeta = null;
  state.mdRenderToken += 1;
  switchViewMode('editor');
  el.empty.classList.add('hidden');
  if (state.docKind === 'binary' && cache.binaryData) {
    showBinaryPreview({ ...cache.binaryData, abs });
    renderTree();
    return;
  }
  if (state.docKind === 'image') {
    setEditorValue('', { silent: true });
    el.save.disabled = true;
    applyFileView();
    refreshFileStateLabel();
    renderTree();
    return;
  }
  applyDocToEditor(abs, cache.text ?? '');
  applyFileView();
  el.save.disabled = !state.dirty;
  refreshFileStateLabel();
  setStatus(abs);
  renderTree();
  restoreEditorViewStateFor(abs);
  if (state.fileView === 'source') codeEditor.focus();
}

async function activateFileTab(abs, { skipDiscard = false } = {}) {
  if (state.openAbs && pathEquals(abs, state.openAbs)) return true;
  if (!skipDiscard) {
    const ok = await ensureCanLeaveActiveFile();
    if (!ok) return false;
  }
  flushEditorToTabRecord();
  const sess = getCurrentProjectSession();
  if (!sess) return false;
  const rec = sess.tabs.find((t) => pathEquals(t.abs, abs));
  if (!rec) return false;
  sess.activeAbs = abs;
  if (rec.cache) {
    await restoreEditorFromCache(abs, rec.cache);
  } else {
    await loadFileIntoEditor(abs);
  }
  renderFileTabs();
  schedulePersistTabSessions();
  updateExternalChangeBar();
  void gitGutter?.refresh();
  void pollFileSystem();
  return true;
}

async function closeFileTab(abs) {
  const sess = getCurrentProjectSession();
  if (!sess) return;
  const idx = sess.tabs.findIndex((t) => pathEquals(t.abs, abs));
  if (idx < 0) return;

  if (state.openAbs && pathEquals(abs, state.openAbs) && state.dirty) {
    const ok = await confirmDiscardUnsaved(basename(abs));
    if (!ok) return;
    state.dirty = false;
    el.save.disabled = true;
  }

  const wasActive = state.openAbs && pathEquals(abs, state.openAbs);
  lspController?.onClosed(abs);
  sess.tabs.splice(idx, 1);
  if (wasActive) {
    const next = sess.tabs[idx] || sess.tabs[idx - 1];
    if (next) {
      await activateFileTab(next.abs, { skipDiscard: true });
    } else {
      sess.activeAbs = '';
      closeEditorPane();
    }
  } else {
    renderFileTabs();
  }
  schedulePersistTabSessions();
}

async function requestOpenFile(abs, { pinned = true } = {}) {
  if (!abs) return;
  if (!state.navSuppress && state.navTrackingDepth === 0 && (!state.openAbs || !pathEquals(abs, state.openAbs))) {
    await trackNavJump(async () => {
      await openFileTabImpl(abs, pinned);
    });
    return;
  }
  await openFileTabImpl(abs, pinned);
}

async function openFileTabImpl(abs, pinned) {
  if (!abs) return;
  const sess = getCurrentProjectSession();
  if (!sess) return;

  const existing = sess.tabs.find((t) => pathEquals(t.abs, abs));
  if (existing) {
    if (pinned) existing.pinned = true;
    if (state.openAbs && pathEquals(abs, state.openAbs)) {
      renderFileTabs();
      schedulePersistTabSessions();
      return;
    }
    await activateFileTab(abs);
    return;
  }

  if (pinned) {
    if (!(await ensureCanLeaveActiveFile())) return;
    flushEditorToTabRecord();
    sess.tabs.push({ abs, pinned: true, cache: null });
    sess.activeAbs = abs;
    await loadFileIntoEditor(abs);
  } else {
    if (!(await ensureCanLeaveActiveFile())) return;
    flushEditorToTabRecord();
    sess.tabs = sess.tabs.filter((t) => t.pinned);
    sess.tabs.push({ abs, pinned: false, cache: null });
    sess.activeAbs = abs;
    await loadFileIntoEditor(abs);
  }
  renderFileTabs();
  schedulePersistTabSessions();
}

async function restoreProjectTabsIfAny() {
  const sess = getCurrentProjectSession();
  if (!sess?.tabs.length) {
    renderFileTabs();
    return;
  }
  renderFileTabs();
  let active = sess.activeAbs;
  if (!active || !sess.tabs.some((t) => pathEquals(t.abs, active))) {
    active = sess.tabs[sess.tabs.length - 1].abs;
  }
  try {
    await activateFileTab(active, { skipDiscard: true });
  } catch {
    sess.tabs = sess.tabs.filter((t) => !pathEquals(t.abs, active));
    sess.activeAbs = '';
    closeEditorPane();
    renderFileTabs();
    schedulePersistTabSessions();
  }
}

function renderTree() {
  el.tree.replaceChildren();

  if (!state.groups.length) {
    if (hasDisabledProjectsOnly()) {
      const box = document.createElement('div');
      box.className = 'tree-empty-state';
      const hint = document.createElement('div');
      hint.className = 'hint';
      hint.textContent = '当前未启用任何项目。请在设置中勾选需要显示的项目。';
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'tree-empty-action';
      action.textContent = '选择显示的项目…';
      action.addEventListener('click', () => openProjectSelectionSettings());
      box.append(hint, action);
      el.tree.append(box);
      return;
    }
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = '没有找到 Antigravity 项目。请先在 Antigravity 中创建项目。';
    el.tree.append(hint);
    return;
  }

  const group = findGroupById(state.selectedProjectId);
  if (!group) {
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = '请从上方下拉框选择一个项目。';
    el.tree.append(hint);
    return;
  }

  group.folders.forEach(({ folder, git, truncated }, index) => {
    // Each registered folder gets its own block so shared folders stay distinguishable.
    const block = document.createElement('div');
    block.className = 'folder-block';
    const isExpanded = isExpandedPath(folder);
    const rootRow = makeRow({
      abs: folder,
      type: 'directory',
      label: basename(folder),
      depth: 0,
      isExpanded,
      isRoot: true,
      gitBadge: git?.dirtyCount ? String(git.dirtyCount) : '',
      onClick: () => toggleFolder(folder),
    });
    const rootActions = document.createElement('div');
    rootActions.className = 'tree-root-actions';
    const newFileBtn = document.createElement('button');
    newFileBtn.type = 'button';
    newFileBtn.title = '在此文件夹新建文件';
    newFileBtn.setAttribute('aria-label', '在此文件夹新建文件：' + basename(folder));
    newFileBtn.innerHTML = icon('file-plus', 'ic-sm');
    newFileBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      setTreeTarget(folder, 'root');
      beginInlineCreate('file', folder);
    });
    const newFolderBtn = document.createElement('button');
    newFolderBtn.type = 'button';
    newFolderBtn.title = '在此文件夹新建文件夹';
    newFolderBtn.setAttribute('aria-label', '在此文件夹新建文件夹：' + basename(folder));
    newFolderBtn.innerHTML = icon('folder', 'ic-sm');
    newFolderBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      setTreeTarget(folder, 'root');
      beginInlineCreate('dir', folder);
    });
    rootActions.append(newFileBtn, newFolderBtn);
    rootRow.append(rootActions);
    block.append(rootRow);

    if (isExpanded) {
      if (git?.repoRoot) block.append(buildScmPanel(git));
      renderChildren(folder, 1, git, block);
      if (truncated) appendHintRow(block, 1, '目录内容过多，未完整显示。');
    }
    el.tree.append(block);
  });
  const pad = document.createElement('div');
  pad.className = 'tree-empty-space';
  pad.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    showRootTreeMenu(e.clientX, e.clientY);
  });
  el.tree.append(pad);
  el.tree.addEventListener('contextmenu', (e) => {
    if (e.target.closest('.tree-row') || e.target.closest('.tree-empty-space')) return;
    e.preventDefault();
    showRootTreeMenu(e.clientX, e.clientY);
  });
}

/** 逐层渲染：子项始终紧跟在父文件夹下面，而不是追加到树尾。 */
function renderChildren(dirAbs, depth, git, parent) {
  const key = dirKey(dirAbs);
  if (state.dirLoading.has(key)) {
    appendHintRow(parent, depth, '加载中…');
    if (state.treeInlineCreate && pathEquals(state.treeInlineCreate.parent, dirAbs)) {
      createInlineCreateRow(dirAbs, depth, parent, []);
    }
    return;
  }
  const entry = state.dirCache.get(key);
  if (!entry) {
    if (state.treeInlineCreate && pathEquals(state.treeInlineCreate.parent, dirAbs)) {
      createInlineCreateRow(dirAbs, depth, parent, []);
    }
    return;
  }

  const childRows = [];
  for (const item of entry.items) {
    const isExpanded = item.type === 'directory' ? isExpandedPath(item.abs) : false;
    const badge = item.type === 'file' && git ? gitBadgeForAbs(git, item.abs) : '';
    const row = makeRow({
      abs: item.abs,
      type: item.type,
      label: basename(item.abs),
      depth,
      isExpanded,
      gitBadge: badge,
      onClick: item.type === 'directory'
        ? () => toggleFolder(item.abs)
        : item.readable === false
          ? () => toast(item.kind === 'image'
            ? `图片超过 ${MAX_IMAGE_MB} MB，暂不支持预览。`
            : `该文件是二进制或超过 ${MAX_OPEN_MB} MB，无法在编辑器中打开。`)
          : () => void requestOpenFile(item.abs, { pinned: false }),
      onOpenFilePinned: item.type === 'file' && item.readable !== false
        ? () => void requestOpenFile(item.abs, { pinned: true })
        : null,
    });
    parent.append(row);
    const rowStart = row;
    let rowEnd = row;
    if (item.type === 'file' && item.readable === false) {
      row.classList.add('unreadable');
      row.title = item.kind === 'image'
        ? `${item.abs}\n图片超过 ${MAX_IMAGE_MB} MB，暂不支持预览`
        : `${item.abs}\n二进制或超过 ${MAX_OPEN_MB} MB，无法在编辑器中打开`;
    }
    if (item.type === 'directory' && isExpanded) {
      renderChildren(item.abs, depth + 1, git, parent);
      rowEnd = parent.lastElementChild || row;
    }
    childRows.push({ entry: { type: item.type, name: basename(item.abs) }, start: rowStart, end: rowEnd });
  }

  if (!entry.items.length) appendHintRow(parent, depth, '空文件夹');
  if (state.treeInlineCreate && pathEquals(state.treeInlineCreate.parent, dirAbs)) {
    createInlineCreateRow(dirAbs, depth, parent, childRows);
  }
}

/** 文件树里的缩进提示行（加载中 / 内容过多）。 */
function appendHintRow(parent, depth, text) {
  const hint = document.createElement('div');
  hint.className = 'hint tree-hint';
  hint.style.paddingLeft = `${4 + depth * 14}px`;
  hint.textContent = text;
  parent.append(hint);
}

function makeRow({ abs, type, label, depth, isExpanded, onClick, onOpenFilePinned = null, gitBadge = '', isRoot = false }) {
  const row = document.createElement('div');
  row.className = `tree-row ${type === 'directory' ? 'dir' : 'file'}${isRoot ? ' root' : ''}`;
  row.setAttribute('role', 'treeitem');
  row.tabIndex = 0;
  row.style.paddingLeft = `${4 + depth * 14}px`;
  row.title = abs;
  row.dataset.abs = abs;
  if (state.treeSelectedAbs && pathEquals(state.treeSelectedAbs, abs)) row.classList.add('tree-target');

  if (type === 'directory') {
    const twist = document.createElement('span');
    twist.className = 'twist';
    twist.append(iconEl('chevron-right'));
    row.append(twist);
    row.setAttribute('aria-expanded', String(isExpanded));
  } else {
    // Keep file names aligned with directory names one level up.
    const spacer = document.createElement('span');
    spacer.className = 'twist';
    row.append(spacer);
  }

  const kind = document.createElement('span');
  kind.className = 'kind';
  kind.append(
    type === 'directory'
      ? dirIconEl(label, isExpanded, isRoot)
      : fileIconEl(label),
  );

  const name = document.createElement('span');
  name.className = 'name';
  name.textContent = label;

  row.append(kind, name);

  if (gitBadge) {
    const badge = document.createElement('span');
    badge.className = isRoot ? 'badge warn' : badgeClass(gitBadge);
    badge.textContent = gitBadge;
    badge.title = isRoot
      ? `${gitBadge} 个改动`
      : gitBadge;
    row.append(badge);
  }

  if (type === 'file' && pathEquals(abs, state.openAbs)) {
    row.setAttribute('aria-selected', 'true');
  }

  row.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const t = type === 'directory' ? (isRoot ? 'root' : 'directory') : 'file';
    setTreeTarget(abs, t);
    showTreeMenu(abs, t, e.clientX, e.clientY);
  });
  row.draggable = true;
  row.addEventListener('dragstart', (e) => {
    state.treeDragAbs = abs;
    row.classList.add('dragging');
    try { e.dataTransfer?.setData('text/plain', abs); } catch { /* ignore */ }
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.dropEffect = 'move';
    }
  });
  row.addEventListener('dragend', () => {
    state.treeDragAbs = '';
    row.classList.remove('dragging');
    for (const node of document.querySelectorAll('.tree-row.drag-over')) node.classList.remove('drag-over');
  });
  if (type === 'directory' || type === 'root') {
    row.addEventListener('dragover', (e) => {
      if (!state.treeDragAbs || state.treeDragAbs === abs) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      row.classList.add('drag-over');
    });
    row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
    row.addEventListener('drop', (e) => {
      e.preventDefault();
      row.classList.remove('drag-over');
      const from = state.treeDragAbs;
      state.treeDragAbs = '';
      if (!from || from === abs) return;
      void moveTreeEntry(from, abs);
    });
  }
  row.addEventListener('click', (e) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const t = type === 'directory' ? (isRoot ? 'root' : 'directory') : 'file';
    setTreeTarget(abs, t);
    if (onOpenFilePinned) {
      if (row._fileOpenTimer) clearTimeout(row._fileOpenTimer);
      row._fileOpenTimer = setTimeout(() => {
        row._fileOpenTimer = null;
        onClick();
      }, 280);
      return;
    }
    onClick();
  });
  if (onOpenFilePinned) {
    row.addEventListener('dblclick', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      if (row._fileOpenTimer) {
        clearTimeout(row._fileOpenTimer);
        row._fileOpenTimer = null;
      }
      onOpenFilePinned();
    });
  }
  row.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick();
    }
  });

  return row;
}

/** 同步分区表头的全选框：全选 / 半选 / 未选。 */
function syncScmSectionChecks(section) {
  const boxes = [...section.querySelectorAll('.scm-change input[type="checkbox"]')];
  const head = section.querySelector('.scm-checkall');
  if (!head || !boxes.length) return;
  const picked = boxes.filter((box) => box.checked).length;
  head.checked = picked === boxes.length;
  head.indeterminate = picked > 0 && picked < boxes.length;
}

/** 一段改动列表（已暂存 / 未暂存），表头带全选框。 */
function appendScmSection(body, git, label, changes, { canDiscard = false, side = 'unstaged' } = {}) {
  const section = document.createElement('div');
  section.className = 'scm-section';

  const title = document.createElement('div');
  title.className = 'scm-section-title';
  const all = document.createElement('input');
  all.type = 'checkbox';
  all.className = 'scm-checkall';
  all.title = `全选${label}的文件`;
  all.setAttribute('aria-label', `全选${label}的文件`);
  const text = document.createElement('span');
  text.className = 'scm-section-label';
  text.textContent = `${label} ${changes.length}`;
  title.append(all, text);

  // 分区合计（包含未跟踪文件）。
  const total = changes.reduce((acc, ch) => {
    const counts = scmCountsFor(ch, side);
    if (counts.known) {
      acc.added += counts.added;
      acc.removed += counts.removed;
    }
    return acc;
  }, { added: 0, removed: 0 });
  if (total.added || total.removed) {
    const stat = scmStatEl(total.added, total.removed,
      `合计：新增 ${total.added} 行，删除 ${total.removed} 行`);
    stat.classList.add('scm-stat-total');
    title.append(stat);
  }

  if (canDiscard) {
    const discard = document.createElement('button');
    discard.type = 'button';
    discard.className = 'scm-section-action';
    discard.title = '丢弃勾选的改动（未跟踪文件会被删除）';
    discard.innerHTML = `${icon('undo-2', 'ic-sm')}<span>丢弃所选</span>`;
    discard.addEventListener('click', () => {
      const picked = [...section.querySelectorAll('.scm-change input[type="checkbox"]')]
        .filter((box) => box.checked)
        .map((box) => box.dataset.abs)
        .filter(Boolean);
      confirmDiscardSelected(git.repoRoot, picked);
    });
    title.append(discard);
  }

  section.append(title);

  for (const ch of changes) appendScmChangeRow(section, git, ch, side);

  all.addEventListener('change', () => {
    const pick = scmPickSet(git.repoRoot);
    for (const box of section.querySelectorAll('.scm-change input[type="checkbox"]')) {
      box.checked = all.checked;
      const abs = box.dataset.abs;
      if (!abs) continue;
      if (all.checked) pick.add(abs);
      else pick.delete(abs);
    }
    syncScmSectionChecks(section);
  });

  // 上一次留下的勾选可能只覆盖部分文件，首次渲染就对齐全选框状态。
  syncScmSectionChecks(section);
  body.append(section);
  return section;
}

function buildScmPanel(git) {
  const key = repoKey(git.repoRoot);
  const expanded = state.scmExpanded.has(key);
  const wrap = document.createElement('div');
  wrap.className = `scm-block${expanded ? ' expanded' : ''}`;

  const head = document.createElement('div');
  head.className = 'scm-head';
  const titleBtn = document.createElement('button');
  titleBtn.type = 'button';
  titleBtn.className = 'scm-toggle';
  titleBtn.setAttribute('aria-expanded', String(expanded));
  titleBtn.title = expanded ? '收起源代码管理' : '展开源代码管理';
  titleBtn.innerHTML = `${icon('chevron-right', 'ic-sm')}<span class="label">源代码管理</span>`;
  const dirty = git.dirtyCount ?? git.changes?.length ?? 0;
  if (dirty) {
    const count = document.createElement('span');
    count.className = 'badge warn';
    count.textContent = String(dirty);
    count.title = `${dirty} 个改动`;
    titleBtn.append(count);
  }
  titleBtn.addEventListener('click', () => {
    if (state.scmExpanded.has(key)) state.scmExpanded.delete(key);
    else state.scmExpanded.add(key);
    renderTree();
  });
  const branchWrap = buildBranchPicker(git);
  head.append(titleBtn, branchWrap);
  wrap.append(head);

  const body = document.createElement('div');
  body.className = 'scm-body';
  wrap.append(body);

  if (expanded) {
    const msg = document.createElement('input');
    msg.className = 'scm-msg';
    msg.type = 'text';
    msg.placeholder = '提交说明';
    msg.setAttribute('aria-label', '提交说明');
    msg.value = state.scmMessage.get(key) ?? '';
    msg.addEventListener('input', () => state.scmMessage.set(key, msg.value));

    const actions = document.createElement('div');
    actions.className = 'scm-actions';
    actions.append(
      scmLabeledButton('plus', '暂存所选', '暂存勾选的文件', () => void scmStageSelected(git.repoRoot)),
      scmLabeledButton('git-commit-horizontal', '提交', '提交已暂存的更改（勾选的文件会先暂存）', () => void scmCommit(git.repoRoot), 'primary'),
      scmLabeledButton('download', git.behind > 0 ? `拉取 (${git.behind})` : '拉取', git.upstream ? `从 ${git.upstream} 拉取更新` : '从远端拉取', () => void scmPull(git.repoRoot), git.behind > 0 ? 'primary' : ''),
      scmLabeledButton('upload', '推送', '推送到远端', () => void scmPush(git.repoRoot)),
      scmLabeledButton('history', '历史', '查看提交历史', () => void openHistoryForRepo(git.repoRoot)),
      scmLabeledButton('git-compare-arrows', '全部对比', '查看仓库所有未提交改动', () => void openAllGitDiff({ repoRoot: git.repoRoot, mode: 'worktree' })),
    );
    body.append(msg, actions);

    const syncBar = buildScmSyncBar(git);
    if (syncBar) body.append(syncBar);

    const lastResult = state.scmLastResult.get(key);
    if (lastResult?.text) {
      const note = document.createElement('div');
      note.className = `scm-result-note${lastResult.kind === 'error' ? ' err' : lastResult.kind === 'ok' ? ' ok' : ''}`;
      note.textContent = lastResult.text;
      note.title = lastResult.detail ? `${lastResult.text}\n${lastResult.detail}` : lastResult.text;
      body.append(note);
    }

    const changes = git.changes ?? [];
    if (!changes.length) {
      const empty = document.createElement('div');
      empty.className = 'hint';
      empty.style.padding = '8px 2px 2px';
      empty.textContent = '工作区干净，没有未提交的改动';
      body.append(empty);
    } else {
      const staged = stagedChanges(changes);
      const unstaged = unstagedChanges(changes);
      if (staged.length) appendScmSection(body, git, '已暂存', staged, { side: 'staged' });
      if (unstaged.length) appendScmSection(body, git, '未暂存', unstaged, { canDiscard: true, side: 'unstaged' });
    }
  }

  return wrap;
}

async function scmStageSelected(repoRoot) {
  const paths = [...scmPickSet(repoRoot)];
  if (!paths.length) {
    toast('请先勾选要暂存的文件。');
    return;
  }
  startAction('正在暂存…');
  try {
    await callTool('git_stage', { repoRoot, paths });
    toast(`已暂存 ${paths.length} 个文件`);
    await refreshGitRepo(repoRoot);
  } catch (error) {
    toast(error.message || '暂存失败');
  } finally {
    finishAction();
  }
}

async function scmCommit(repoRoot) {
  const key = repoKey(repoRoot);
  const message = (state.scmMessage.get(key) ?? '').trim();
  if (!message) {
    toast('请填写提交说明。');
    return;
  }
  const paths = [...scmPickSet(repoRoot)];
  startAction('正在提交…');
  try {
    if (paths.length) await callTool('git_stage', { repoRoot, paths });
    await callTool('git_commit', { repoRoot, message });
    state.scmMessage.set(key, '');
    scmPickSet(repoRoot).clear();
    toast('提交完成');
    await loadAll(true);
    await refreshGitRepo(repoRoot);
  } catch (error) {
    toast(error.message || '提交失败');
  } finally {
    finishAction();
  }
}

function buildScmSyncBar(git) {
  if (!git.upstream && !git.hasRemote) return null;
  const key = repoKey(git.repoRoot);
  const bar = document.createElement('div');
  bar.className = `scm-sync-bar${git.behind > 0 ? ' has-behind' : ''}`;

  const text = document.createElement('div');
  text.className = 'scm-sync-text';
  if (!git.upstream) {
    text.textContent = `远端 ${git.remote || ''} · 当前分支未关联上游`;
  } else if (git.behind > 0) {
    text.textContent = `远端有 ${git.behind} 个新提交可拉取`;
    const sub = document.createElement('span');
    sub.className = 'scm-sync-sub';
    const latest = git.behindCommits?.[0]?.subject;
    sub.textContent = latest ? `${git.upstream} · ${latest}` : git.upstream;
    sub.title = git.behindCommits?.map((c) => `${c.hash.slice(0, 7)} ${c.subject}`).join('\n') || git.upstream;
    text.append(sub);
  } else {
    text.textContent = git.ahead > 0
      ? `已与远端同步，本地领先 ${git.ahead} 个提交（可推送）`
      : `已与 ${git.upstream} 同步`;
  }
  bar.append(text);
  return bar;
}

async function scmPull(repoRoot) {
  return runRepoPull(repoRoot);
}

async function scmPush(repoRoot) {
  const key = repoKey(repoRoot);
  startAction('正在推送到远端…');
  state.scmLastResult.set(key, { text: '正在推送到远端（git push）…', kind: 'busy', at: Date.now() });
  renderTree();
  try {
    await callTool('git_push', { repoRoot });
    await loadAll(true);
    await refreshGitRepo(repoRoot);
    const g = findGitEntryByRepo(repoRoot);
    const msg = g?.ahead > 0 ? `推送完成，仍有 ${g.ahead} 个本地提交未同步` : '推送成功，本地与远端已同步';
    state.scmLastResult.set(key, { text: msg, kind: 'ok', at: Date.now() });
    finishAction();
    toast(msg, { kind: 'success' });
  } catch (error) {
    const msg = error.message || '推送失败';
    state.scmLastResult.set(key, { text: `推送失败：${msg}`, kind: 'error', at: Date.now() });
    finishAction();
    toast(`推送失败：${msg}`, { kind: 'error', duration: 10000 });
  } finally {
    finishAction();
    renderTree();
  }
}

function findGitEntryByRepo(repoRoot) {
  const target = repoKey(repoRoot);
  for (const group of state.groups ?? []) {
    for (const entry of group.folders ?? []) {
      if (entry.git?.repoRoot && repoKey(entry.git.repoRoot) === target) return entry.git;
    }
  }
  return null;
}

function confirmGitRevert(abs) {
  state.revertTarget = abs;
  state.revertBatch = null;
  openDialog({
    title: '丢弃改动？',
    message: `「${basename(abs)}」将恢复为最近一次提交的内容，此操作无法撤销。`,
    okLabel: '丢弃改动',
  });
}

/** 批量丢弃：只处理当前分区里勾选的文件。 */
function confirmDiscardSelected(repoRoot, paths) {
  if (!paths.length) {
    toast('请先勾选要丢弃的文件。');
    return;
  }
  state.revertBatch = { repoRoot, paths };
  state.revertTarget = '';
  openDialog({
    title: '丢弃所选改动？',
    message: `将丢弃 ${paths.length} 个文件的改动：已跟踪文件恢复为最近一次提交的内容，`
      + '未跟踪文件会被删除。此操作无法撤销。',
    okLabel: '丢弃改动',
  });
}

/** 丢弃后如果正打开着这些文件，刷新或关闭编辑器。 */
async function reloadAfterRevert(paths) {
  const sess = getCurrentProjectSession();
  for (const p of paths) {
    const rec = sess?.tabs.find((t) => pathEquals(t.abs, p));
    if (rec) rec.cache = null;
  }
  if (!state.openAbs || !paths.some((p) => pathEquals(p, state.openAbs))) return;
  try {
    if (state.docKind === 'binary') {
      await reloadBinaryPreview();
      return;
    }
    const doc = await callTool('read_file', { abs: state.openAbs });
    applyDocToEditor(state.openAbs, doc.content);
    state.version = doc.version;
    state.dirty = false;
    renderFileTabs();
  } catch {
    void closeFileTab(state.openAbs);
  }
}

async function runGitRevertIfPending() {
  const batch = state.revertBatch;
  const abs = state.revertTarget;
  state.revertBatch = null;
  state.revertTarget = '';

  if (batch) {
    startAction('正在丢弃改动…');
    try {
      const result = await callTool('git_revert', { repoRoot: batch.repoRoot, paths: batch.paths });
      const pick = scmPickSet(batch.repoRoot);
      for (const p of batch.paths) pick.delete(p);
      await reloadAfterRevert(batch.paths);
      const parts = [`已丢弃 ${result.restored ?? 0} 个文件的改动`];
      if (result.deleted) parts.push(`删除 ${result.deleted} 个未跟踪文件`);
      if (result.failed?.length) parts.push(`${result.failed.length} 个文件未能丢弃`);
      toast(parts.join('，'));
      await loadAll(true);
      await refreshGitRepo(batch.repoRoot);
    } catch (error) {
      toast(error.message || '丢弃失败');
    } finally {
      finishAction();
    }
    return;
  }

  if (!abs) return;
  try {
    await callTool('git_revert', { abs });
    toast(`已撤销：${basename(abs)}`);
    await reloadAfterRevert([abs]);
    await loadAll(true);
  } catch (error) {
    toast(error.message || '撤销失败');
  }
}

function toggleFolder(abs) {
  if (isExpandedPath(abs)) {
    const key = pathKey(abs);
    for (const entry of [...state.expanded]) {
      const ek = pathKey(entry);
      if (ek === key || ek.startsWith(`${key}/`)) state.expanded.delete(entry);
    }
    renderTree();
    return;
  }
  rememberExpanded(abs);
  renderTree();
  void ensureDirLoaded(abs);
}

/** 展开目录时才向服务端要子项；已经读过的目录直接用缓存。 */
async function ensureDirLoaded(abs) {
  const key = dirKey(abs);
  if (state.dirCache.has(key) || state.dirLoading.has(key)) return;
  const targets = findFolderEntries(abs);
  if (!targets.length) return;

  state.dirLoading.add(key);
  renderTree();
  setStatus('正在读取目录…');
  try {
    const data = await callTool('list_dir', { abs });
    const items = Array.isArray(data.items) ? data.items : [];
    state.dirCache.set(key, { items, truncated: Boolean(data.truncated) });
    if (data.truncated) {
      for (const found of targets) found.entry.truncated = true;
    }
  } catch (error) {
    toast(error.message || '读取目录失败');
  } finally {
    state.dirLoading.delete(key);
    renderTree();
    renderStatus();
  }
}

/** 刷新后重新读取之前展开过的目录，保证展开状态不变。 */
async function reloadExpandedDirs() {
  const dirs = [...state.expanded].filter((abs) => {
    const found = findFolderEntry(abs);
    return found && dirKey(found.root) !== dirKey(abs);
  });
  for (const abs of dirs) await ensureDirLoaded(abs);
}


/* --------------------------------------------------------- project selection */

/* ------------------------------------------------- language server settings */

let languageServerBound = false;
let languageServerBusy = false;
let languageServers = [];
const languageServerInstalling = new Set();
const languageServerErrors = new Map();

function languageServerStateText(item) {
  if (languageServerInstalling.has(item.key)) return '正在安装…';
  if (!item.installed) return item.installable ? '未安装' : '未安装（不支持一键安装）';
  if (!item.enabled) return '已安装 · 已关闭';
  if (item.running > 0) return '已安装 · 已开启 · 运行中（' + item.running + '）';
  return '已安装 · 已开启 · 未运行';
}

function renderLanguageServerCard() {
  const host = document.getElementById('languageServerItems');
  if (!host) return;
  bindLanguageServerCard();
  const summary = document.getElementById('languageServerSummary');
  if (summary) {
    const installed = languageServers.filter((item) => item.installed).length;
    const off = languageServers.filter((item) => item.installed && !item.enabled).length;
    summary.textContent = languageServers.length ? '已安装 ' + installed + ' / ' + languageServers.length + (off ? ' · 已关闭 ' + off : '') : '';
  }
  host.replaceChildren();
  if (!languageServers.length) {
    const empty = document.createElement('p');
    empty.className = 'language-server-empty';
    empty.textContent = '正在读取语言服务器状态…';
    host.append(empty);
    return;
  }
  for (const item of languageServers) {
    const installing = languageServerInstalling.has(item.key);
    const label = item.label || item.key;
    const row = document.createElement('div');
    row.className = 'language-server-item' + (item.installed && !item.enabled ? ' is-off' : '');
    row.dataset.language = item.key;

    const iconWrap = document.createElement('span');
    iconWrap.className = 'language-server-icon';
    iconWrap.append(iconEl('code'));

    const text = document.createElement('span');
    text.className = 'language-server-text';
    const name = document.createElement('span');
    name.className = 'language-server-name';
    name.textContent = label;
    const stateEl = document.createElement('span');
    const error = languageServerErrors.get(item.key);
    stateEl.className = 'language-server-state' + (error ? ' is-error' : '');
    stateEl.textContent = error || languageServerStateText(item);
    text.append(name, stateEl);

    const actions = document.createElement('span');
    actions.className = 'language-server-actions';
    if (!item.installed && item.installable) {
      const install = document.createElement('button');
      install.type = 'button';
      install.className = 'project-select-action is-primary language-server-install';
      install.dataset.language = item.key;
      install.disabled = installing || languageServerBusy;
      install.textContent = installing ? '正在安装…' : '安装';
      install.title = item.installHint || ('安装 ' + label + ' 语言服务器');
      actions.append(install);
    }
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'switch language-server-toggle';
    toggle.dataset.language = item.key;
    const on = Boolean(item.installed && item.enabled);
    toggle.setAttribute('aria-pressed', on ? 'true' : 'false');
    toggle.disabled = !item.installed || installing || languageServerBusy;
    toggle.title = !item.installed ? '安装后可以关闭或开启' : (item.enabled ? '关闭' : '开启');
    toggle.setAttribute('aria-label', label + ' 语言服务器：' + toggle.title);
    actions.append(toggle);

    row.append(iconWrap, text, actions);
    host.append(row);
  }
}

async function refreshLanguageServers() {
  try {
    const result = await callTool('lsp_servers_list', {});
    if (Array.isArray(result?.servers)) languageServers = result.servers;
  } catch (error) {
    const host = document.getElementById('languageServerItems');
    if (host && !languageServers.length) {
      host.replaceChildren();
      const empty = document.createElement('p');
      empty.className = 'language-server-empty';
      empty.textContent = error?.message || '读取语言服务器状态失败';
      host.append(empty);
      return;
    }
  }
  renderLanguageServerCard();
}

async function installLanguageServerFromSettings(language) {
  if (languageServerInstalling.has(language)) return;
  languageServerInstalling.add(language);
  languageServerErrors.delete(language);
  renderLanguageServerCard();
  try {
    const result = await callTool('lsp_server_install', { language });
    if (!result?.ok) throw new Error(result?.message || '安装失败');
    if (Array.isArray(result.servers)) languageServers = result.servers;
    toast(result.message || '语言服务器安装完成');
  } catch (error) {
    languageServerErrors.set(language, error?.message || '安装失败');
  } finally {
    languageServerInstalling.delete(language);
    await refreshLanguageServers();
  }
}

async function setLanguageServerEnabled(language, enabled) {
  if (languageServerBusy) return;
  languageServerBusy = true;
  languageServerErrors.delete(language);
  renderLanguageServerCard();
  try {
    const result = await callTool('lsp_server_set_enabled', { language, enabled });
    if (Array.isArray(result?.servers)) languageServers = result.servers;
    const label = languageServers.find((item) => item.key === language)?.label || language;
    toast(enabled ? '已开启 ' + label + ' 语言服务器' : '已关闭 ' + label + ' 语言服务器');
  } catch (error) {
    languageServerErrors.set(language, error?.message || '保存失败');
  } finally {
    languageServerBusy = false;
    await refreshLanguageServers();
  }
}

function bindLanguageServerCard() {
  if (languageServerBound) return;
  const host = document.getElementById('languageServerItems');
  if (!host) return;
  languageServerBound = true;
  host.addEventListener('click', (event) => {
    const install = event.target.closest('.language-server-install');
    if (install) {
      void installLanguageServerFromSettings(install.dataset.language);
      return;
    }
    const toggle = event.target.closest('.language-server-toggle');
    if (!toggle || toggle.disabled) return;
    const language = toggle.dataset.language;
    const item = languageServers.find((entry) => entry.key === language);
    if (!item || !item.installed) return;
    void setLanguageServerEnabled(language, !item.enabled);
  });
  const nav = document.querySelector('.settings-nav');
  nav?.addEventListener('click', (event) => {
    if (event.target.closest('[data-settings-tab="languageServers"]')) void refreshLanguageServers();
  });
  nav?.addEventListener('keyup', (event) => {
    if (document.getElementById('settingsPaneLanguageServers') && !document.getElementById('settingsPaneLanguageServers').hidden) void refreshLanguageServers();
  });
  for (const btn of document.querySelectorAll('[data-settings-open]')) {
    btn.addEventListener('click', () => { void refreshLanguageServers(); });
  }
}

let projectSelectionBound = false;

function projectSelectionList() {
  if (state.allProjects.length) return state.allProjects;
  return state.groups.map((g) => ({ id: g.id, name: g.name, folders: g.folders.map((f) => f.folder), enabled: true }));
}

function renderProjectSelectionCard() {
  const host = document.getElementById('projectSelectItems');
  if (!host) return;
  bindProjectSelectionCard();
  const projects = projectSelectionList();
  const enabledCount = projects.filter((p) => p.enabled !== false).length;
  const summary = document.getElementById('projectSelectSummary');
  if (summary) summary.textContent = `已选 ${enabledCount} / ${projects.length} 个项目`;
  const allBtn = document.getElementById('projectSelectAllBtn');
  const noneBtn = document.getElementById('projectSelectNoneBtn');
  if (allBtn) allBtn.disabled = !projects.length || enabledCount === projects.length || state.projectSelectionBusy;
  if (noneBtn) noneBtn.disabled = !projects.length || enabledCount === 0 || state.projectSelectionBusy;

  host.replaceChildren();
  if (!projects.length) {
    const empty = document.createElement('p');
    empty.className = 'project-select-empty';
    empty.textContent = '没有找到 Antigravity 项目。请先在 Antigravity 中创建项目。';
    host.append(empty);
    return;
  }
  for (const project of projects) {
    const on = project.enabled !== false;
    const row = document.createElement('label');
    row.className = `project-select-item${on ? ' is-on' : ''}${state.projectSelectionBusy ? ' is-busy' : ''}`;
    row.dataset.projectId = project.id;

    const check = document.createElement('input');
    check.type = 'checkbox';
    check.className = 'project-select-check';
    check.checked = on;
    check.disabled = state.projectSelectionBusy;
    check.dataset.projectId = project.id;

    const iconWrap = document.createElement('span');
    iconWrap.className = 'project-select-icon';
    iconWrap.append(iconEl('folder'));

    const text = document.createElement('span');
    text.className = 'project-select-text';
    const name = document.createElement('span');
    name.className = 'project-select-name';
    name.textContent = project.name || project.id;
    const folders = Array.isArray(project.folders) ? project.folders.map((f) => (typeof f === 'string' ? f : f?.folder)).filter(Boolean) : [];
    const pathEl = document.createElement('span');
    pathEl.className = 'project-select-path';
    const inner = document.createElement('span');
    inner.textContent = folders.join('  ·  ');
    pathEl.append(inner);
    row.title = [project.name || project.id, ...folders].join('\n');
    text.append(name, pathEl);

    const stateEl = document.createElement('span');
    stateEl.className = 'project-select-state';
    stateEl.textContent = on ? '' : '已停用';

    row.append(check, iconWrap, text, stateEl);
    host.append(row);
  }
}

function bindProjectSelectionCard() {
  if (projectSelectionBound) return;
  const host = document.getElementById('projectSelectItems');
  if (!host) return;
  projectSelectionBound = true;
  host.addEventListener('change', (event) => {
    const input = event.target.closest('input.project-select-check');
    if (!input?.dataset.projectId) return;
    const id = input.dataset.projectId;
    const enabled = new Set(projectSelectionList().filter((p) => p.enabled !== false).map((p) => String(p.id)));
    if (input.checked) enabled.add(String(id));
    else enabled.delete(String(id));
    void applyProjectSelection(enabled);
  });
  document.getElementById('projectSelectAllBtn')?.addEventListener('click', () => {
    void applyProjectSelection(new Set(projectSelectionList().map((p) => String(p.id))));
  });
  document.getElementById('projectSelectNoneBtn')?.addEventListener('click', () => {
    void applyProjectSelection(new Set());
  });
}

/** 某个项目会话里是否有未保存的修改（含当前编辑器）。 */
function projectSessionHasDirtyTabs(projectId) {
  const sess = state.tabSessions.get(projectId);
  if (!sess) return false;
  if (projectId === state.selectedProjectId && state.openAbs && state.dirty) return true;
  return sess.tabs.some((t) => t.cache?.dirty);
}

/**
 * 保存新的项目选择并立即刷新。enabledIds 是希望启用的项目 ID 集合。
 * 停用的项目若有未保存修改，先询问；取消则保持原选择，不丢内容。
 */
async function applyProjectSelection(enabledIds) {
  if (state.projectSelectionBusy) {
    renderProjectSelectionCard();
    return;
  }
  const projects = projectSelectionList();
  const known = new Set(projects.map((p) => String(p.id)));
  const previousDisabled = getDisabledProjectIds();
  // 已不存在的项目 ID 继续保留，项目以后回来时仍按之前的选择处理。
  const nextDisabled = [
    ...previousDisabled.filter((id) => !known.has(String(id))),
    ...projects.map((p) => String(p.id)).filter((id) => !enabledIds.has(id)),
  ];
  const prevKey = [...previousDisabled].map(String).sort().join('\u0000');
  const nextKey = [...new Set(nextDisabled)].sort().join('\u0000');
  if (prevKey === nextKey) {
    renderProjectSelectionCard();
    return;
  }

  const newlyDisabled = projects
    .filter((p) => p.enabled !== false && !enabledIds.has(String(p.id)))
    .map((p) => String(p.id));
  flushEditorToTabRecord();
  const dirtyDisabled = newlyDisabled.filter((id) => projectSessionHasDirtyTabs(id));
  if (dirtyDisabled.length) {
    const labels = dirtyDisabled
      .map((id) => projects.find((p) => String(p.id) === id)?.name || id)
      .join('、');
    const ok = await confirmDiscardUnsaved(`项目 ${labels}`);
    if (!ok) {
      renderProjectSelectionCard();
      return;
    }
  }

  state.projectSelectionBusy = true;
  renderProjectSelectionCard();
  const previousSelected = state.selectedProjectId;
  try {
    const saved = setDisabledProjectIds(nextDisabled);
    const persisted = await persistSettings(saved);
    if (!persisted) toast('项目选择已生效，但未能保存到磁盘');
    await loadAll(true);

    const selectedStillEnabled = previousSelected && state.groups.some((g) => g.id === previousSelected);
    if (previousSelected && !selectedStillEnabled) {
      // 当前项目被停用：丢掉它未保存的缓存（用户已确认），切到剩余的第一个项目。
      if (dirtyDisabled.includes(previousSelected)) {
        const sess = state.tabSessions.get(previousSelected);
        if (sess) for (const t of sess.tabs) if (t.cache) t.cache.dirty = false;
      }
      state.dirty = false;
      el.save.disabled = true;
      closeEditorPane();
      resetCodeSearch();
      if (state.groups.length) {
        state.selectedProjectId = '';
        const nextId = pickDefaultProjectId(state.groups);
        state.selectedProjectId = nextId;
        try {
          localStorage.setItem(STORAGE_PROJECT, nextId);
        } catch {
          /* iframe storage */
        }
        populateProjectSelect();
        renderTree();
        await restoreProjectTabsIfAny();
      } else {
        renderFileTabs();
      }
      renderStatus();
    } else if (!previousSelected && state.groups.length) {
      await restoreProjectTabsIfAny();
    } else if (!state.groups.length) {
      closeEditorPane();
      renderFileTabs();
    }
    // 其他被停用项目的标签保留在各自会话里，重新勾选后原样恢复。
    schedulePersistTabSessions();
  } catch (error) {
    toast(error?.message || '保存项目选择失败');
  } finally {
    state.projectSelectionBusy = false;
    renderProjectSelectionCard();
    populateProjectSelect();
    renderTree();
  }
}

/* ------------------------------------------------------------------ loading */

async function loadAll(quiet = false) {
  if (!quiet) setStatus('正在读取项目…');
  try {
    const data = await callTool('load_all');
    state.groups = data.groups ?? [];
    state.allProjects = Array.isArray(data.allProjects)
      ? data.allProjects
      : state.groups.map((g) => ({ id: g.id, name: g.name, folders: g.folders.map((f) => f.folder), enabled: true }));
    renderProjectSelectionCard();
    // 目录缓存随刷新重置；根目录直接用 load_all 的结果。
    state.dirCache = new Map();
    state.dirLoading = new Set();
    state.quickOpenAll = [];
    state.quickOpenReady = false;
    state.indexByFolder = new Map();
    resetCodeSearch();
    state.imageCache.clear();
    for (const g of state.groups) {
      for (const f of g.folders) {
        state.dirCache.set(dirKey(f.folder), {
          items: Array.isArray(f.items) ? f.items : [],
          truncated: Boolean(f.truncated),
        });
        if (f.git?.dirtyCount > 0 && f.git.repoRoot) {
          state.scmExpanded.add(repoKey(f.git.repoRoot));
        }
      }
    }
    populateProjectSelect();
    renderTree();
    renderStatus();
    // 刷新后把之前展开过的目录重新读回来，折叠状态不变。
    if (state.expanded.size) await reloadExpandedDirs();
  } catch (error) {
    setStatus('读取项目失败');
    if (!quiet) toast(error.message || '读取项目失败');
  }
}

function renderStatus() {
  const active = findGroupById(state.selectedProjectId);
  if (!active) {
    setStatus(`${state.groups.length} 个项目`);
    return;
  }
  setStatus(`${active.name} · ${active.folders.length} 个文件夹 · 共 ${state.groups.length} 个项目`);
}

/* ------------------------------------------------------------------ editor */

function saveEditorViewStateFor(abs) {
  if (!abs || !codeEditor) return;
  const vs = codeEditor.saveViewState?.();
  if (vs) state.editorViewStates.set(pathKey(abs), vs);
}

function restoreEditorViewStateFor(abs) {
  if (!abs || !codeEditor || !pathEquals(state.openAbs, abs)) return;
  const vs = state.editorViewStates.get(pathKey(abs));
  codeEditor.restoreViewState?.(vs || null);
}

function applyDocToEditor(abs, content) {
  state.loadingDoc = true;
  try {
    setEditorValue(content ?? '', { silent: true });
    try {
      codeEditor.setLanguageForPath(abs);
    } catch {
      /* plain text fallback */
    }
  } finally {
    state.loadingDoc = false;
  }
  lspController?.onDocumentLoaded(abs, content ?? '');
}

/* ------------------------------------------------------ preview (image/md) */

function imageDataUrl(asset) {
  return `data:${asset.mime};base64,${asset.base64}`;
}

/** 读取图片并缓存 data URL；图片预览与 README 相对图片共用同一份缓存。 */
async function loadImageAsset(abs) {
  const key = pathKey(abs);
  const cached = state.imageCache.get(key);
  if (cached) return cached;
  const asset = await callTool('read_image', { abs });
  if (!asset?.base64 || !asset?.mime) throw new Error('图片内容为空');
  const dataUrl = imageDataUrl(asset);
  state.imageCache.set(key, dataUrl);
  return dataUrl;
}

/** 外部图片由本地 MCP 服务代取：面板本身没有网络权限。 */
async function loadRemoteImage(url) {
  const key = `remote:${url}`;
  const cached = state.imageCache.get(key);
  if (cached) return cached;
  const asset = await callTool('read_remote_image', { url });
  if (!asset?.base64 || !asset?.mime) throw new Error('图片内容为空');
  const dataUrl = imageDataUrl(asset);
  state.imageCache.set(key, dataUrl);
  return dataUrl;
}

/** 相对链接与相对图片的解析基准：项目文件夹根，找不到时退回文件所在目录。 */
function rootFolderFor(abs) {
  return findRootFolderFor(abs) || parentOf(abs);
}

function svgDataUrl(source) {
  const bytes = new TextEncoder().encode(String(source ?? ''));
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}

function hidePreviewLayers() {
  el.previewBinary.classList.add('hidden');
  el.previewImage.classList.add('hidden');
  el.previewMarkdown.classList.add('hidden');
  el.previewNotice.classList.add('hidden');
}

function showPreviewNotice(text) {
  hidePreviewLayers();
  el.previewImageEl.removeAttribute('src');
  el.previewNoticeText.textContent = text;
  el.previewNotice.classList.remove('hidden');
  el.preview.classList.remove('hidden');
}

function showImagePreview(dataUrl) {
  hidePreviewLayers();
  el.previewImageEl.alt = state.openAbs ? basename(state.openAbs) : '';
  el.previewImageEl.src = dataUrl;
  el.previewImage.classList.remove('hidden');
  el.preview.classList.remove('hidden');
}

function renderMarkdownPreview() {
  const abs = state.openAbs;
  if (!isMarkdownPath(abs)) return;
  const token = ++state.mdRenderToken;
  const root = renderMarkdown(editorValue(), {
    baseDir: parentOf(abs),
    rootDir: rootFolderFor(abs),
    resolveImage: async (target) => ({ dataUrl: await loadImageAsset(target) }),
    resolveRemote: async (url) => ({ dataUrl: await loadRemoteImage(url) }),
    onLink: (href) => {
      void handlePreviewLink(href);
    },
  });
  if (token !== state.mdRenderToken) return;
  el.previewMarkdown.replaceChildren(root);
}

function showPreviewView() {
  const abs = state.openAbs;
  if (!abs) return;
  if (state.docKind === 'binary') {
    renderBinaryPreview();
    return;
  }
  if (state.docKind === 'image') {
    if (state.imageError) {
      showPreviewNotice(state.imageError);
      return;
    }
    const cached = state.imageCache.get(pathKey(abs));
    if (cached) {
      showImagePreview(cached);
      return;
    }
    showPreviewNotice('图片正在加载…');
    loadImageAsset(abs)
      .then((dataUrl) => {
        if (pathEquals(state.openAbs, abs) && state.docKind === 'image') showImagePreview(dataUrl);
      })
      .catch((error) => {
        if (!pathEquals(state.openAbs, abs) || state.docKind !== 'image') return;
        state.imageError = error?.message || '图片无法显示';
        showPreviewNotice(state.imageError);
      });
    return;
  }
  if (isSvgPath(abs)) {
    showImagePreview(svgDataUrl(editorValue()));
    return;
  }
  if (isMarkdownPath(abs)) {
    hidePreviewLayers();
    el.previewMarkdown.classList.remove('hidden');
    el.preview.classList.remove('hidden');
    renderMarkdownPreview();
  }
}

function applyFileView() {
  const abs = state.openAbs;
  if (!abs) {
    updateViewToggle();
    return;
  }
  el.empty.classList.add('hidden');
  const wantPreview = state.docKind === 'image' || state.docKind === 'binary'
    || (canPreviewInPlace(abs) && state.fileView === 'preview');
  if (state.docKind !== 'binary') el.previewBinary.classList.add('hidden');
  el.code.classList.toggle('hidden', wantPreview);
  el.preview.classList.toggle('hidden', !wantPreview);
  updateViewToggle();
  if (wantPreview) {
    showPreviewView();
    return;
  }
  el.previewImageEl.removeAttribute('src');
  state.mdRenderToken += 1;
}

function updateViewToggle() {
  if (!el.viewToggle) return;
  const available = canPreviewInPlace(state.openAbs);
  el.viewToggle.classList.toggle('hidden', !available);
  if (!available) return;
  const preview = state.fileView === 'preview';
  el.viewSourceBtn.classList.toggle('active', !preview);
  el.viewPreviewBtn.classList.toggle('active', preview);
  el.viewSourceBtn.setAttribute('aria-pressed', String(!preview));
  el.viewPreviewBtn.setAttribute('aria-pressed', String(preview));
}

function refreshFileStateLabel() {
  const abs = state.openAbs;
  if (!abs || state.docKind === 'image') return;
  if (state.docKind === 'binary') {
    setFileState(basename(abs) + ' · 只读 · 十六进制', 'saved');
    return;
  }
  const flags = [];
  if (state.dirty) flags.push('未保存');
  else if (state.fileView === 'preview') flags.push('预览');
  const label = flags.length ? `${basename(abs)} · ${flags.join(' · ')}` : basename(abs);
  setFileState(label, state.dirty ? 'dirty' : 'saved');
}

function setFileView(mode) {
  const abs = state.openAbs;
  if (!canPreviewInPlace(abs) || mode === state.fileView) return;
  state.fileView = mode;
  applyFileView();
  refreshFileStateLabel();
  if (mode === 'source') codeEditor?.focus();
}

function scheduleMarkdownPreview() {
  if (state.fileView !== 'preview' || !isMarkdownPath(state.openAbs)) return;
  if (state.mdTimer) clearTimeout(state.mdTimer);
  state.mdTimer = setTimeout(() => {
    state.mdTimer = null;
    if (state.fileView === 'preview' && isMarkdownPath(state.openAbs)) renderMarkdownPreview();
  }, 250);
}

function noteImageDimensions() {
  if (state.docKind !== 'image' || !state.openAbs) return;
  const width = el.previewImageEl.naturalWidth;
  const height = el.previewImageEl.naturalHeight;
  if (!width || !height) return;
  state.imageMeta = { width, height };
  const size = state.imageBytes ? ` · ${formatSize(state.imageBytes)}` : '';
  setFileState(`${basename(state.openAbs)} · 只读 · ${width}×${height}${size}`, 'saved');
  setStatus(`${state.openAbs} · 只读 · ${width}×${height}${size}`);
}

async function handlePreviewLink(href) {
  const target = String(href || '').trim();
  if (!target) return;
  if (/^(?:https?:)?\/\//i.test(target)) {
    try {
      await app.openLink({ url: target });
    } catch {
      /* 宿主拒绝打开外链时保持预览不动 */
    }
    return;
  }
  if (target.startsWith('#')) return;
  if (!isMarkdownLink(target)) return;
  const abs = resolveRelative(parentOf(state.openAbs), rootFolderFor(state.openAbs), target);
  if (!abs || pathEquals(abs, state.openAbs)) return;
  await requestOpenFile(abs, { pinned: true });
}

async function loadImageIntoEditor(abs) {
  try {
    const asset = await callTool('read_image', { abs });
    if (!asset?.base64 || !asset?.mime) throw new Error('未收到图片内容');
    const dataUrl = imageDataUrl(asset);
    state.imageCache.set(pathKey(asset.abs), dataUrl);
    if (!isActiveAbs(asset.abs)) state.diskStamp = '';
    state.diskMissing = false;
    state.openAbs = asset.abs;
    state.docKind = 'image';
    state.fileView = 'preview';
    state.version = '';
    state.dirty = false;
    state.conflicted = false;
    state.saving = false;
    state.imageMeta = null;
    state.imageBytes = asset.bytes ?? 0;
    state.imageError = '';
    state.mdRenderToken += 1;
    setEditorValue('', { silent: true });
    lspController?.clearActive();
    el.save.disabled = true;
    el.previewImage.classList.remove('actual');
    switchViewMode('editor');
    applyFileView();
    // 尺寸在图片解码完成后补上，先给出文件大小。
    el.empty.classList.add('hidden');
    setFileState(`${basename(asset.abs)} · 只读`, 'saved');
    setStatus(`${asset.abs} · 只读 · ${formatSize(state.imageBytes)}`);
    renderTree();
  } catch (error) {
    // 仍然把这个文件标为已打开，并在预览区说明原因，便于对照文件树。
    state.openAbs = abs;
    state.docKind = 'image';
    state.fileView = 'preview';
    state.version = '';
    state.dirty = false;
    state.conflicted = false;
    state.imageMeta = null;
    state.imageBytes = 0;
    state.imageError = error?.message || '图片无法显示';
    state.mdRenderToken += 1;
    setEditorValue('', { silent: true });
    lspController?.clearActive();
    el.save.disabled = true;
    switchViewMode('editor');
    applyFileView();
    setFileState(`${basename(abs)} · 无法预览`, 'error');
    setStatus(state.imageError);
    renderTree();
  }
  renderFileTabs();
}

function clearBinaryPreview() {
  state.binaryData = null;
  el.previewBinary.classList.add('hidden');
  el.previewBinary.replaceChildren();
}

function showBinaryPreview(doc) {
  if (!isActiveAbs(doc.abs)) state.diskStamp = '';
  state.diskMissing = false;
  state.openAbs = doc.abs;
  state.docKind = 'binary';
  state.fileView = 'preview';
  state.version = '';
  state.dirty = false;
  state.conflicted = false;
  state.saving = false;
  state.imageMeta = null;
  state.imageBytes = 0;
  state.imageError = '';
  state.mdRenderToken += 1;
  state.binaryData = { ...doc };
  setEditorValue('', { silent: true });
  lspController?.clearActive();
  el.save.disabled = true;
  switchViewMode('editor');
  el.empty.classList.add('hidden');
  applyFileView();
  setFileState(basename(doc.abs) + ' · 只读 · 十六进制', 'saved');
  setStatus(doc.abs + ' · 只读 · ' + formatSize(doc.bytes));
}

function renderBinaryPreview() {
  const doc = state.binaryData;
  if (!doc) return;
  hidePreviewLayers();
  el.previewImageEl.removeAttribute('src');
  const raw = atob(doc.base64 || '');
  const count = raw.length;
  const bar = document.createElement('div');
  bar.className = 'preview-binary-bar';

  const summary = document.createElement('span');
  summary.textContent = count
    ? '非 UTF-8 文本或二进制文件 · 只读 · 字节 ' + doc.offset + '–' + (doc.offset + count - 1) + ' / ' + doc.bytes
    : '空文件 · 只读';
  const prev = document.createElement('button');
  const next = document.createElement('button');
  prev.type = next.type = 'button';
  prev.textContent = '上一页';
  next.textContent = '下一页';
  const pageSize = 2048;
  prev.disabled = doc.offset <= 0;
  next.disabled = doc.offset + count >= doc.bytes;

  async function go(offset) {
    if (prev.dataset.loading === '1') return;
    prev.dataset.loading = '1';
    prev.disabled = next.disabled = true;
    try {
      const page = await callTool('read_file', { abs: doc.abs, preview: true, binaryOffset: offset });
      if (state.docKind !== 'binary' || state.binaryData !== doc) return;
      if (page.kind !== 'binary') throw new Error('未收到二进制内容');
      state.binaryData = { ...page };
      flushEditorToTabRecord();
      renderBinaryPreview();
    } catch (error) {
      if (state.docKind === 'binary' && state.binaryData === doc) {
        delete prev.dataset.loading;
        prev.disabled = doc.offset <= 0;
        next.disabled = doc.offset + count >= doc.bytes;
        toast(error.message || '无法读取文件');
      }
    }
  }
  prev.addEventListener('click', () => void go(Math.max(0, doc.offset - pageSize)));
  next.addEventListener('click', () => void go(doc.offset + count));
  bar.append(summary);
  if (doc.bytes > pageSize || doc.offset > 0) bar.append(prev, next);

  const lines = [];
  for (let i = 0; i < count; i += 16) {
    const hex = [];
    let chars = '';
    for (let j = i; j < Math.min(i + 16, count); j += 1) {
      const b = raw.charCodeAt(j);
      hex.push(b.toString(16).padStart(2, '0'));
      chars += b >= 32 && b <= 126 ? String.fromCharCode(b) : '.';
    }
    const left = hex.slice(0, 8).join(' ').padEnd(23, ' ');
    const right = hex.slice(8).join(' ').padEnd(23, ' ');
    lines.push((doc.offset + i).toString(16).padStart(8, '0') + '  ' + left + '  ' + right + '  |' + chars + '|');
  }
  const data = document.createElement('pre');
  data.className = 'preview-binary-data';
  data.textContent = lines.join('\n');
  el.previewBinary.replaceChildren(bar, data);
  el.previewBinary.classList.remove('hidden');
  el.preview.classList.remove('hidden');
}

async function reloadBinaryPreview() {
  const abs = state.openAbs;
  const current = state.binaryData;
  const doc = await callTool('read_file', { abs, preview: true });
  if (state.docKind !== 'binary' || state.openAbs !== abs || state.binaryData !== current) return true;
  if (doc.kind === 'binary') {
    showBinaryPreview(doc);
    flushEditorToTabRecord();
    renderFileTabs();
  } else {
    await loadFileIntoEditor(abs);
  }
  return true;
}

/** 将文件内容载入当前编辑器（标签切换与 requestOpenFile 调用；不负责标签栏逻辑）。 */
async function loadFileIntoEditor(abs) {
  saveEditorViewStateFor(state.openAbs);
  if (isImagePath(abs)) {
    setStatus('正在打开图片…');
    try {
      await expandPathTo(abs);
    } catch {
      /* 展开失败不影响直接预览 */
    }
    await loadImageIntoEditor(abs);
    await stampActiveDisk();
    gitGutter?.clearAll();
    return;
  }

  setStatus('正在打开文件…');
  try {
    await expandPathTo(abs);
    const doc = await callTool('read_file', { abs, preview: true });
    if (typeof doc.content !== 'string') {
      throw new Error('未收到文件内容');
    }
    if (doc.kind === 'binary') {
      showBinaryPreview(doc);
      renderTree();
      renderFileTabs();
      await stampActiveDisk();
      gitGutter?.clearAll();
      return;
    }
    state.binaryData = null;
    state.openAbs = doc.abs;
    state.docKind = 'text';
    state.version = doc.version;
    state.diskStamp = doc.version;
    state.dirty = false;
    state.conflicted = false;
    state.diskMissing = false;
    updateExternalChangeBar();
    state.imageMeta = null;
    state.imageBytes = 0;
    state.imageError = '';
    state.fileView = defaultsToPreview(doc.abs) ? 'preview' : 'source';
    state.mdRenderToken += 1;
    applyDocToEditor(doc.abs, doc.content);
    if (doc.bytes > LARGE_FILE_MB * 1_000_000) {
      toast(`文件较大（${formatSize(doc.bytes)}），编辑器可能会变慢。`);
    }
    el.empty.classList.add('hidden');
    switchViewMode('editor');
    applyFileView();
    el.save.disabled = true;
    refreshFileStateLabel();
    setStatus(`${doc.abs} · ${formatSize(doc.bytes)} · UTF-8`);
    renderTree();
    renderFileTabs();
    restoreEditorViewStateFor(doc.abs);
    if (state.fileView === 'source') codeEditor.focus();
    void gitGutter?.refresh();
  } catch (error) {
    setStatus('打开文件失败');
    toast(error.message || '无法打开此文件');
    throw error;
  }
}

/* ------------------------------------------------------- quick open (Ctrl+P) */

const QUICK_OPEN_LIMIT = 60;
/** 代码搜索的输入停顿；两次 Shift 的间隔上限。 */
const CODE_SEARCH_DELAY_MS = 250;
const DOUBLE_SHIFT_MS = 400;

/** 文件夹 → 所属项目（与文件树的归类规则一致，共享文件夹取第一个项目）。 */
function quickOpenOwner(folder) {
  const key = dirKey(folder);
  for (const group of state.groups ?? []) {
    for (const folderEntry of group.folders ?? []) {
      if (dirKey(folderEntry.folder) === key) {
        return {
          root: normalizeAbs(folderEntry.folder),
          projectId: group.id,
          project: group.name,
          multiRoot: (group.folders ?? []).length > 1,
        };
      }
    }
  }
  return null;
}

/** 相对根文件夹的子目录（带结尾斜杠）；根文件夹下的文件返回空串。 */
function folderLabel(rel) {
  const path = String(rel).replace(/\\/g, '/');
  const cut = path.lastIndexOf('/');
  return cut > 0 ? `${path.slice(0, cut)}/` : '';
}

/** 结果行里的文件夹标签；项目有多个根文件夹时带上根名，例如 backend/src/api/。 */
function displayFolder(rel, root, multiRoot) {
  const sub = folderLabel(rel);
  if (!multiRoot || !root) return sub;
  return `${basename(root)}/${sub}`;
}

/** 把一条索引记录展开后追加到快速打开列表（跨项目、跨页去重）。 */
function appendQuickOpenEntry(file, owner, seen) {
  const abs = normalizeAbs(file.abs);
  const key = abs.toLowerCase();
  if (seen.has(key)) return;
  seen.add(key);
  const rel = abs.length > owner.root.length + 1 ? abs.slice(owner.root.length + 1) : basename(abs);
  const relPath = rel.replace(/\\/g, '/');
  state.quickOpenAll.push({
    abs: file.abs,
    kind: file.kind || '',
    label: basename(abs),
    rel: relPath,
    dir: displayFolder(relPath, owner.root, owner.multiRoot),
    projectId: owner.projectId,
    project: owner.project,
  });
}

/** 第一次按 Ctrl+P 时才让服务端遍历目录；索引较大，逐页取回并累加（刷新后缓存作废）。 */
async function buildQuickOpenIndex() {
  if (state.quickOpenBusy) return;
  state.quickOpenBusy = true;
  state.quickOpenReady = false;
  state.quickOpenAll = [];
  state.indexByFolder = new Map();
  renderQuickOpen();
  const seen = new Set();
  const owners = new Map();
  let lastRender = Date.now();
  try {
    let cursor = null;
    let pages = 0;
    do {
      const data = await callTool('index_files', cursor ? { cursor } : {});
      for (const entry of data.folders ?? []) {
        const key = dirKey(entry.folder);
        // 同一文件夹可能被拆到多页，按文件夹合并成一份完整清单。
        const bucket = state.indexByFolder.get(key) ?? { folder: entry.folder, files: [] };
        bucket.files.push(...(entry.files ?? []));
        state.indexByFolder.set(key, bucket);
        let owner = owners.get(key);
        if (owner === undefined) {
          owner = quickOpenOwner(entry.folder);
          owners.set(key, owner);
        }
        if (!owner) continue;
        for (const file of entry.files ?? []) appendQuickOpenEntry(file, owner, seen);
      }
      // 大索引有上百页；筛选要对全量列表打分，渲染节流到 250ms。
      if (Date.now() - lastRender > 250) {
        lastRender = Date.now();
        if (!el.quickOpen.classList.contains('hidden')) renderQuickOpen();
      }
      cursor = data.next || null;
      pages += 1;
      if (pages > 2_000) throw new Error('文件索引过大，已停止建立');
    } while (cursor);
    state.quickOpenReady = true;
  } catch (error) {
    state.quickOpenAll = [];
    state.indexByFolder = new Map();
    toast(error.message || '无法建立文件索引');
  } finally {
    state.quickOpenBusy = false;
    if (!el.quickOpen.classList.contains('hidden')) renderQuickOpen();
  }
}

/** 子序列模糊匹配（类似 VS Code 的打分）；不匹配返回 null。 */
function fuzzyMatch(text, query) {
  const target = text.toLowerCase();
  const needle = query.toLowerCase();
  if (!needle) return { score: 0, hits: [] };
  const hits = [];
  let score = 0;
  let cursor = 0;
  let prev = -2;
  for (const ch of needle) {
    const found = target.indexOf(ch, cursor);
    if (found === -1) return null;
    if (found === prev + 1) score += 6;
    else score += 1;
    if (found === 0) score += 9;
    else if (/[\\/._\-\s]/.test(target[found - 1])) score += 5;
    score -= Math.min(found - cursor, 5) * 0.5;
    hits.push(found);
    prev = found;
    cursor = found + 1;
  }
  return { score: score - text.length * 0.01, hits };
}

function appendMatchHighlight(target, text, hits) {
  if (!hits.length) {
    target.textContent = text;
    return;
  }
  const marked = new Set(hits);
  let run = '';
  let runMarked = false;
  const flush = () => {
    if (!run) return;
    if (runMarked) {
      const mark = document.createElement('span');
      mark.className = 'qo-hit';
      mark.textContent = run;
      target.append(mark);
    } else {
      target.append(run);
    }
    run = '';
  };
  [...text].forEach((ch, index) => {
    const isMarked = marked.has(index);
    if (isMarked !== runMarked) {
      flush();
      runMarked = isMarked;
    }
    run += ch;
  });
  flush();
}

/** 过滤文件条目（Ctrl+P 与双击 Shift 的文件标签共用）；空查询按路径列前 N 个。 */
function filterFileEntries(entries, query, limit = QUICK_OPEN_LIMIT) {
  const q = query.trim();
  if (!q) {
    return entries
      .slice()
      .sort((a, b) => a.rel.localeCompare(b.rel))
      .slice(0, limit)
      .map((entry) => ({ entry, score: 0, nameHit: null, pathHit: null, dirHit: null }));
  }
  const scored = [];
  for (const entry of entries) {
    const nameHit = fuzzyMatch(entry.label, q);
    const pathHit = nameHit ? null : fuzzyMatch(entry.rel, q);
    if (!nameHit && !pathHit) continue;
    const score = (nameHit ? nameHit.score + 100 : 0) + (pathHit ? pathHit.score : 0);
    // 路径命中时把落在文件夹部分的下标留下，结果行里的文件夹药丸才会跟着高亮。
    const dirHit = pathHit && entry.dir
      ? { hits: pathHit.hits.filter((index) => index < entry.dir.length) }
      : null;
    scored.push({ entry, score, nameHit, pathHit, dirHit });
  }
  scored.sort((a, b) => b.score - a.score
    || a.entry.rel.length - b.entry.rel.length
    || a.entry.rel.localeCompare(b.entry.rel));
  return scored.slice(0, limit);
}

/** 当前选中项目的全部可编辑文件，按项目内相对路径排列（共享文件夹只算一份）。 */
function currentProjectFiles() {
  const group = findGroupById(state.selectedProjectId);
  if (!group) return [];
  const seen = new Set();
  const out = [];
  const multiRoot = (group.folders ?? []).length > 1;
  for (const { folder } of group.folders ?? []) {
    const bucket = state.indexByFolder.get(dirKey(folder));
    if (!bucket) continue;
    const root = normalizeAbs(folder);
    for (const file of bucket.files ?? []) {
      const abs = normalizeAbs(file.abs);
      const key = abs.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const rel = abs.length > root.length + 1 ? abs.slice(root.length + 1) : basename(abs);
      const relPath = rel.replace(/\\/g, '/');
      out.push({
        abs: file.abs,
        kind: file.kind || '',
        label: basename(abs),
        rel: relPath,
        dir: displayFolder(relPath, root, multiRoot),
        projectId: group.id,
        project: group.name,
      });
    }
  }
  out.sort((a, b) => a.rel.localeCompare(b.rel));
  return out;
}

/** 命中文件在当前项目内的所在文件夹；多根项目带根名，嵌套时取最长的匹配根。 */
function currentProjectFolder(abs) {
  const group = findGroupById(state.selectedProjectId);
  const target = normalizeAbs(abs);
  const multiRoot = (group?.folders ?? []).length > 1;
  let root = '';
  for (const { folder } of group?.folders ?? []) {
    const candidate = normalizeAbs(folder);
    if (target !== candidate && !target.startsWith(`${candidate}\\`)) continue;
    if (candidate.length > root.length) root = candidate;
  }
  if (!root) return '';
  return displayFolder(target.slice(root.length + 1), root, multiRoot);
}

/** 代码搜索状态复位；递增令牌让进行中的请求结果作废。 */
function resetCodeSearch() {
  if (state.codeTimer) {
    clearTimeout(state.codeTimer);
    state.codeTimer = null;
  }
  state.codeSeq += 1;
  state.codeHits = [];
  state.codeNext = null;
  state.codeDone = true;
  state.codeBusy = false;
  state.codeLimited = false;
  state.codeTotal = 0;
  state.codeQuery = '';
  state.codeError = '';
  state.codeSearchId = '';
}

/** 输入停顿后再搜；切到「文件」标签时不搜代码。 */
function scheduleCodeSearch(immediate = false) {
  if (state.codeTimer) {
    clearTimeout(state.codeTimer);
    state.codeTimer = null;
  }
  if (!state.searchEverywhere || !el.quickOpenInput) return;
  if (state.searchTab === 'files') return;
  const query = el.quickOpenInput.value.trim();
  if (query === state.codeQuery && (state.codeBusy || state.codeDone)) return;
  if (immediate) {
    void runCodeSearch();
    return;
  }
  state.codeTimer = setTimeout(() => {
    state.codeTimer = null;
    void runCodeSearch();
  }, CODE_SEARCH_DELAY_MS);
}

/** 一次搜索最多自动翻几页；避开每页都很小、命中又很靠后的项目。 */
const CODE_AUTO_PAGES = 5;

/** 组装搜索 / 替换工具入参（不含游标与 searchId）。 */
function buildSearchParams(query) {
  const params = {
    scope: state.searchScope,
    query,
    wholeWord: state.searchWholeWord,
    regex: state.searchRegex,
  };
  if (state.searchScope !== 'all') params.projectId = state.selectedProjectId;
  if (state.searchCaseSensitive) params.caseSensitive = true;
  const glob = state.searchGlob.trim();
  if (glob) params.glob = glob;
  return params;
}

/** 取一页代码命中；请求已被新输入作废时返回 null。 */
async function fetchCodePage(cursor, seq) {
  const params = buildSearchParams(state.codeQuery);
  if (cursor) params.cursor = cursor;
  if (state.codeSearchId) params.searchId = state.codeSearchId;
  const data = await callTool('search_code', params);
  if (seq !== state.codeSeq) return null;
  if (data.searchId) state.codeSearchId = data.searchId;
  const hits = Array.isArray(data.results) ? data.results : [];
  state.codeHits = state.codeHits.concat(hits);
  state.codeNext = data.next ?? null;
  state.codeDone = Boolean(data.done);
  state.codeLimited = Boolean(data.limited);
  state.codeTotal = Number(data.total) || state.codeHits.length;
  return hits.length;
}

async function runCodeSearch() {
  if (!state.searchEverywhere || !el.quickOpenInput) return;
  const query = el.quickOpenInput.value.trim();
  resetCodeSearch();
  state.codeQuery = query;
  if (query.length < 2) {
    state.codeDone = true;
    renderQuickOpen();
    return;
  }
  const seq = state.codeSeq;
  state.codeBusy = true;
  state.codeDone = false;
  renderQuickOpen();
  try {
    let added = await fetchCodePage(null, seq);
    if (added === null) return;
    // 一页没有命中就继续翻：命中可能排在很远的位置，不必让用户自己点。
    for (let pages = 1; !added && state.codeNext && pages < CODE_AUTO_PAGES; pages += 1) {
      added = await fetchCodePage(state.codeNext, seq);
      if (added === null) return;
    }
  } catch (error) {
    if (seq !== state.codeSeq) return;
    state.codeError = error?.message || '搜索代码失败';
    state.codeHits = [];
    state.codeNext = null;
    state.codeDone = true;
  } finally {
    if (seq === state.codeSeq) {
      state.codeBusy = false;
      renderQuickOpen();
    }
  }
}

async function loadMoreCodeHits() {
  if (!state.searchEverywhere || !state.codeNext || state.codeBusy || !state.codeQuery) return;
  const seq = state.codeSeq;
  state.codeBusy = true;
  renderQuickOpen();
  try {
    for (let pages = 1; state.codeNext && pages <= CODE_AUTO_PAGES; pages += 1) {
      const added = await fetchCodePage(state.codeNext, seq);
      if (added === null) return;
      // 整页没有命中时接着翻下一页，直到看到结果或翻完预算。
      if (added) break;
    }
  } catch (error) {
    if (seq !== state.codeSeq) return;
    state.codeError = error?.message || '搜索代码失败';
    state.codeNext = null;
  } finally {
    if (seq === state.codeSeq) {
      state.codeBusy = false;
      renderQuickOpen();
    }
  }
}

function appendRangeHighlight(target, text, start, length) {
  const value = String(text ?? '');
  const from = Math.max(0, Math.min(Number(start) || 0, value.length));
  const to = Math.max(from, Math.min(from + (Number(length) || 0), value.length));
  target.append(value.slice(0, from));
  if (to > from) {
    const mark = document.createElement('span');
    mark.className = 'qo-hit';
    mark.textContent = value.slice(from, to);
    target.append(mark);
  }
  target.append(value.slice(to));
}

function setQuickOpenActive(index) {
  const count = state.quickOpenResults.length;
  if (!count) return;
  state.quickOpenActive = Math.max(0, Math.min(index, count - 1));
  const rows = el.quickOpenList.querySelectorAll('.quick-open-row');
  rows.forEach((row, i) => {
    const active = i === state.quickOpenActive;
    row.classList.toggle('active', active);
    row.setAttribute('aria-selected', String(active));
    if (active) row.scrollIntoView({ block: 'nearest' });
  });
}

function codeFileSources() {
  if (!state.searchEverywhere) return state.quickOpenAll;
  return state.searchScope === 'all' ? state.quickOpenAll : currentProjectFiles();
}

/** 命中文件所在文件夹（优先用服务端返回的相对路径与所属项目）。 */
function hitDirectory(hit) {
  if (hit && hit.rel !== undefined && hit.root) {
    const group = findGroupById(hit.projectId);
    const multiRoot = (group?.folders ?? []).length > 1;
    return displayFolder(String(hit.rel).replace(/\\/g, '/'), hit.root, multiRoot);
  }
  return currentProjectFolder(hit?.abs || '');
}

function hitProjectName(hit) {
  if (hit?.project) return hit.project;
  if (hit?.projectId) return findGroupById(hit.projectId)?.name || '';
  return '';
}

function computeSearchRows(query) {
  if (!state.searchEverywhere) {
    return filterFileEntries(state.quickOpenAll, query, QUICK_OPEN_LIMIT)
      .map((row) => ({ type: 'file', ...row }));
  }
  const rows = [];
  if (state.searchTab !== 'code') {
    const limit = state.searchTab === 'all' ? 30 : QUICK_OPEN_LIMIT;
    rows.push(...filterFileEntries(codeFileSources(), query, limit)
      .map((row) => ({ type: 'file', ...row })));
  }
  if (state.searchTab !== 'files') {
    rows.push(...state.codeHits.map((hit) => ({ type: 'code', hit })));
  }
  return rows;
}

/** 空结果区的文案；busy 为真时前面带 loading 动画。 */
function searchEmptyMessage() {
  if (!state.searchEverywhere) {
    if (state.quickOpenBusy) return { text: '正在建立文件索引', busy: true };
    return { text: state.quickOpenAll.length ? '没有匹配的文件' : '没有可打开的文件', busy: false };
  }
  const allScope = state.searchScope === 'all';
  if (state.searchTab === 'files') {
    if (state.quickOpenBusy) return { text: '正在建立文件索引', busy: true };
    return {
      text: codeFileSources().length
        ? '没有匹配的文件'
        : (allScope ? '没有可搜索的文件' : '当前项目没有可搜索的文件'),
      busy: false,
    };
  }
  if (state.searchTab === 'code') {
    const query = el.quickOpenInput.value.trim();
    if (!query) return { text: '输入关键词搜索代码', busy: false };
    if (query.length < 2) return { text: '输入至少 2 个字符搜索代码', busy: false };
    if (state.codeBusy || state.codeTimer) return { text: '正在搜索代码', busy: true };
    if (state.codeError) return { text: state.codeError, busy: false };
    return { text: '没有匹配的代码', busy: false };
  }
  if (state.codeBusy || state.codeTimer) return { text: '正在搜索', busy: true };
  if (state.codeError) return { text: state.codeError, busy: false };
  if (!el.quickOpenInput.value.trim()) {
    return state.quickOpenBusy
      ? { text: '正在建立文件索引', busy: true }
      : { text: allScope ? '输入关键词搜索所有项目的文件和代码' : '输入关键词搜索文件和代码', busy: false };
  }
  return { text: '没有匹配的结果', busy: false };
}

function updateSearchCount(results) {
  if (!el.quickOpenCount) return;
  if (!state.searchEverywhere) {
    el.quickOpenCount.textContent = results.length
      ? `${results.length} / ${state.quickOpenAll.length}`
      : '';
    return;
  }
  if (state.searchTab === 'code') {
    const total = state.codeLimited ? `${state.codeTotal}+` : String(state.codeTotal);
    el.quickOpenCount.textContent = state.codeHits.length ? `${total} 处匹配` : '';
    return;
  }
  el.quickOpenCount.textContent = results.length ? `${results.length} 条结果` : '';
}

function bindSearchRow(node, index) {
  node.addEventListener('mousemove', () => {
    if (state.quickOpenActive !== index) setQuickOpenActive(index);
  });
  node.addEventListener('mousedown', (event) => {
    event.preventDefault();
    void acceptQuickOpen(index);
  });
}

function appendFileRow(row, index) {
  const { entry, nameHit, dirHit } = row;
  const node = document.createElement('div');
  node.className = `quick-open-row${index === state.quickOpenActive ? ' active' : ''}`;
  node.setAttribute('role', 'option');
  node.setAttribute('aria-selected', String(index === state.quickOpenActive));
  node.title = entry.abs;

  const kind = document.createElement('span');
  kind.className = 'quick-open-kind';
  kind.append(fileIconEl(entry.label));

  const name = document.createElement('span');
  name.className = 'quick-open-name';
  appendMatchHighlight(name, entry.label, nameHit?.hits ?? []);

  node.append(kind, name);
  if (entry.dir) {
    const fold = document.createElement('span');
    fold.className = 'quick-open-fold';
    appendMatchHighlight(fold, entry.dir, dirHit?.hits ?? []);
    node.append(fold);
  }
  if (!state.searchEverywhere || state.searchScope === 'all') {
    const project = document.createElement('span');
    project.className = 'quick-open-project';
    project.textContent = entry.project;
    node.append(project);
  }
  bindSearchRow(node, index);
  el.quickOpenList.append(node);
}

function appendCodeFileHeader(hit, count) {
  const name = basename(hit.abs);
  const head = document.createElement('div');
  head.className = 'quick-open-file-head';
  head.title = hit.abs;

  const kind = document.createElement('span');
  kind.className = 'quick-open-kind';
  kind.append(fileIconEl(name));

  const fileName = document.createElement('span');
  fileName.className = 'quick-open-name';
  fileName.textContent = name;

  head.append(kind, fileName);
  const dir = hitDirectory(hit);
  if (dir) {
    const fold = document.createElement('span');
    fold.className = 'quick-open-fold';
    fold.textContent = dir;
    head.append(fold);
  }
  if (state.searchScope === 'all') {
    const proj = document.createElement('span');
    proj.className = 'quick-open-project';
    proj.textContent = hitProjectName(hit);
    head.append(proj);
  }
  const spacer = document.createElement('span');
  spacer.className = 'quick-open-head-spacer';
  head.append(spacer);

  const countEl = document.createElement('span');
  countEl.className = 'quick-open-file-count';
  countEl.textContent = `${count} 处`;
  head.append(countEl);

  const replaceBtn = document.createElement('button');
  replaceBtn.type = 'button';
  replaceBtn.className = 'quick-open-file-replace';
  replaceBtn.textContent = '替换此文件';
  replaceBtn.title = '用替换内容替换此文件中的全部匹配';
  replaceBtn.disabled = state.replaceBusy;
  replaceBtn.addEventListener('mousedown', (event) => event.preventDefault());
  replaceBtn.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    void replaceFileHits(hit);
  });
  head.append(replaceBtn);
  el.quickOpenList.append(head);
}

function appendCodeRow(hit, index) {
  const name = basename(hit.abs);
  const node = document.createElement('div');
  node.className = `quick-open-row quick-open-code-row${index === state.quickOpenActive ? ' active' : ''}`;
  node.setAttribute('role', 'option');
  node.setAttribute('aria-selected', String(index === state.quickOpenActive));
  node.title = `${hit.abs}:${hit.line}:${hit.column}`;

  const head = document.createElement('div');
  head.className = 'quick-open-code-head';

  const kind = document.createElement('span');
  kind.className = 'quick-open-kind';
  kind.append(fileIconEl(name));

  const fileName = document.createElement('span');
  fileName.className = 'quick-open-name';
  fileName.textContent = name;

  const line = document.createElement('span');
  line.className = 'quick-open-code-ln';
  line.textContent = `:${hit.line}`;

  head.append(kind, fileName);
  const dir = hitDirectory(hit);
  if (dir) {
    const fold = document.createElement('span');
    fold.className = 'quick-open-fold';
    fold.textContent = dir;
    head.append(fold);
  }
  const replaceBtn = document.createElement('button');
  replaceBtn.type = 'button';
  replaceBtn.className = 'quick-open-hit-replace';
  replaceBtn.textContent = '替换';
  replaceBtn.title = '用替换内容替换这一处匹配';
  replaceBtn.disabled = state.replaceBusy;
  replaceBtn.addEventListener('mousedown', (event) => event.preventDefault());
  replaceBtn.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    void replaceSingleHit(hit);
  });
  head.append(line, replaceBtn);

  const code = document.createElement('div');
  code.className = 'quick-open-code-line';
  appendRangeHighlight(code, hit.text, hit.start, hit.length);

  node.append(head, code);
  bindSearchRow(node, index);
  el.quickOpenList.append(node);
}

function renderQuickOpen() {
  if (!el.quickOpen || el.quickOpen.classList.contains('hidden')) return;
  const results = computeSearchRows(el.quickOpenInput.value);
  state.quickOpenResults = results;
  state.quickOpenActive = Math.min(state.quickOpenActive, Math.max(results.length - 1, 0));
  el.quickOpenList.replaceChildren();

  if (!results.length) {
    const empty = document.createElement('div');
    empty.className = 'quick-open-empty';
    const { text, busy } = searchEmptyMessage();
    if (busy) {
      empty.setAttribute('role', 'status');
      empty.append(bounceCubeLoader({ small: true }));
    }
    empty.append(text);
    el.quickOpenList.append(empty);
  } else {
    const fileHitCounts = new Map();
    if (state.searchEverywhere && state.searchTab !== 'files') {
      for (const hit of state.codeHits) {
        const key = pathKey(hit.abs || '');
        fileHitCounts.set(key, (fileHitCounts.get(key) || 0) + 1);
      }
    }
    let lastCodeFileKey = '';
    results.forEach((row, index) => {
      if (row.type === 'code') {
        const key = pathKey(row.hit.abs || '');
        if (key !== lastCodeFileKey) {
          appendCodeFileHeader(row.hit, fileHitCounts.get(key) || 1);
          lastCodeFileKey = key;
        }
        appendCodeRow(row.hit, index);
      } else {
        lastCodeFileKey = '';
        appendFileRow(row, index);
      }
    });
  }

  if (state.searchEverywhere && state.searchTab !== 'files' && state.codeNext) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'quick-open-more';
    if (state.codeBusy) {
      more.append(bounceCubeLoader({ small: true }), '正在加载');
    } else {
      more.textContent = '加载更多结果';
    }
    more.disabled = state.codeBusy;
    more.addEventListener('mousedown', (event) => {
      event.preventDefault();
      void loadMoreCodeHits();
    });
    el.quickOpenList.append(more);
  } else if (state.searchEverywhere && state.searchTab !== 'files' && state.codeLimited) {
    const note = document.createElement('div');
    note.className = 'quick-open-note';
    note.textContent = '结果过多，请细化关键词。';
    el.quickOpenList.append(note);
  }

  updateSearchCount(results);
}

function moveQuickOpen(delta) {
  setQuickOpenActive(state.quickOpenActive + delta);
}

/* --------------------------------------------------- search replace / undo */

const SKIP_REASON_TEXT = {
  modified: '已被外部修改',
  skipped: '未保存已跳过',
  missing: '已不存在',
  'not-found': '匹配位置已变化',
  'too-large': '超过大小上限',
  invalid: '不是有效 UTF-8 文本',
  'write-failed': '写入失败',
};

function skippedSummary(skipped) {
  const list = Array.isArray(skipped) ? skipped : [];
  if (!list.length) return '';
  const names = list
    .slice(0, 2)
    .map((item) => `${basename(item.abs)}（${SKIP_REASON_TEXT[item.reason] || '已跳过'}）`)
    .join('、');
  const more = list.length > 2 ? ` 等 ${list.length} 个文件` : '';
  return `跳过 ${names}${more}`;
}

function renderReplaceStatus() {
  if (!el.quickOpenReplaceStatus) return;
  const last = state.lastReplace;
  if (!state.searchEverywhere || !last) {
    el.quickOpenReplaceStatus.classList.add('hidden');
    return;
  }
  el.quickOpenReplaceStatus.classList.remove('hidden');
  const skippedCount = Array.isArray(last.skipped) ? last.skipped.length : 0;
  const skippedText = skippedCount ? `，跳过 ${skippedCount} 个文件` : '';
  if (el.quickOpenReplaceMsg) {
    el.quickOpenReplaceMsg.textContent = `上次替换：${last.filesCount} 个文件 ${last.hitsCount} 处${skippedText}`;
  }
  if (el.quickOpenUndoReplace) {
    el.quickOpenUndoReplace.disabled = state.replaceBusy || !last.snapshotId;
  }
}

function setReplaceBusy(busy) {
  state.replaceBusy = busy;
  if (el.quickOpenReplaceAll) {
    el.quickOpenReplaceAll.disabled = busy;
    el.quickOpenReplaceAll.textContent = busy ? '正在替换…' : '全部替换';
  }
  if (el.quickOpenUndoReplace) {
    el.quickOpenUndoReplace.disabled = busy || !state.lastReplace?.snapshotId;
  }
  el.quickOpenList?.querySelectorAll('.quick-open-hit-replace, .quick-open-file-replace').forEach((btn) => {
    btn.disabled = busy;
  });
}

/** 列出面板中所有已打开且有未保存修改的标签（含非当前项目）。 */
function listOpenDirtyTabs() {
  const out = [];
  const seen = new Set();
  const add = (item) => {
    const key = pathKey(item.abs);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(item);
  };
  if (state.openAbs && state.dirty) {
    add({ abs: state.openAbs, projectId: state.selectedProjectId, active: true });
  }
  for (const [pid, sess] of state.tabSessions) {
    for (const rec of sess.tabs ?? []) {
      const isActive = state.openAbs && pathEquals(rec.abs, state.openAbs);
      if (isActive) {
        if (state.dirty) add({ abs: rec.abs, projectId: pid, active: true });
        continue;
      }
      if (rec.cache?.dirty) {
        add({ abs: rec.abs, projectId: pid, active: false, rec });
      }
    }
  }
  return out;
}

function findTabRecordInSession(projectId, abs) {
  const sess = state.tabSessions.get(projectId);
  if (!sess) return null;
  return (sess.tabs ?? []).find((t) => pathEquals(t.abs, abs)) || null;
}

/** 保存指定的已打开未保存标签；返回 { ok, versions, error }。 */
async function saveDirtyTabs(dirtyTabs) {
  const versions = {};
  const saveOne = async (abs, content, version) => {
    try {
      return await callTool('save_file', { abs, content, expectedVersion: version });
    } catch (error) {
      if (!isSaveConflictError(error.message)) throw error;
      const resolved = await resolveSaveConflict(abs, content, error.message);
      if (!resolved) throw new Error(`${basename(abs)} 未保存：磁盘上的文件已被外部修改或删除。`);
      return null;
    }
  };
  try {
    let savedAny = false;
    for (const tab of dirtyTabs) {
      if (tab.active && state.openAbs && pathEquals(tab.abs, state.openAbs)) {
        if (!state.dirty || state.docKind === 'image' || state.docKind === 'binary') continue;
        const doc = await saveOne(state.openAbs, editorValue(), state.version);
        if (doc) {
          state.version = doc.version;
          state.dirty = false;
          state.conflicted = false;
          state.diskMissing = false;
          state.imageCache.delete(pathKey(doc.abs));
          refreshFileStateLabel();
          setStatus(`${doc.abs} · ${formatSize(doc.bytes)} · 已保存`);
          versions[doc.abs] = doc.version;
        }
        flushEditorToTabRecord();
        renderFileTabs();
        updateExternalChangeBar();
        savedAny = true;
        continue;
      }
      const rec = tab.rec || findTabRecordInSession(tab.projectId, tab.abs);
      const cache = rec?.cache;
      if (!rec || !cache?.dirty || cache.docKind === 'image' || cache.docKind === 'binary') continue;
      const doc = await saveOne(tab.abs, cache.text ?? '', cache.version || '');
      if (doc) {
        cache.version = doc.version;
        cache.dirty = false;
        cache.conflicted = false;
        versions[doc.abs] = doc.version;
      }
      savedAny = true;
    }
    if (savedAny) renderFileTabs();
    return { ok: true, versions };
  } catch (error) {
    return { ok: false, error: error?.message || '保存未保存文件失败' };
  }
}

/** 处理替换前已打开但未保存的标签：保存继续、按需跳过或取消。 */
async function resolveDirtyTabsForReplace(dirtyTabs, { allowSkip = true } = {}) {
  if (!dirtyTabs.length) return { ok: true, skipPaths: [], expectedVersions: {} };
  const names = dirtyTabs.slice(0, 3).map((t) => basename(t.abs)).join('、')
    + (dirtyTabs.length > 3 ? ` 等 ${dirtyTabs.length} 个文件` : '');
  const actions = [
    { label: '取消', value: 'cancel' },
    ...(allowSkip ? [{ label: '跳过未保存文件', value: 'skip' }] : []),
    { label: '保存并继续', value: 'save', primary: true },
  ];
  const choice = await showChoiceDialog({
    title: '有未保存的修改',
    message: `以下已打开文件有未保存修改：${names}。是否先保存再替换？`,
    actions,
  });
  if (choice === 'save') {
    const saved = await saveDirtyTabs(dirtyTabs);
    if (!saved.ok) {
      toast(saved.error || '保存失败，已取消替换');
      return { ok: false };
    }
    return { ok: true, skipPaths: [], expectedVersions: saved.versions };
  }
  if (choice === 'skip' && allowSkip) {
    return { ok: true, skipPaths: dirtyTabs.map((t) => t.abs), expectedVersions: {} };
  }
  return { ok: false };
}

/** 替换后刷新已打开标签：当前干净文件原地重读，其他标签丢弃旧缓存。 */
async function refreshOpenTabsAfterReplace(changedFiles) {
  if (!Array.isArray(changedFiles) || !changedFiles.length) return;
  const changedKeys = new Set(changedFiles.map((item) => pathKey(item.abs)));
  let activeChanged = false;
  for (const sess of state.tabSessions.values()) {
    for (const rec of sess.tabs ?? []) {
      if (!changedKeys.has(pathKey(rec.abs))) continue;
      const isActive = state.openAbs && pathEquals(state.openAbs, rec.abs);
      if (isActive) {
        if (state.dirty) {
          state.conflicted = true;
          setFileState(`${basename(state.openAbs)} · 冲突`, 'error');
          continue;
        }
        try {
          const doc = await callTool('read_file', { abs: rec.abs });
          state.version = doc.version;
          state.conflicted = false;
          state.dirty = false;
          state.imageCache.delete(pathKey(doc.abs));
          if (state.docKind === 'text' && typeof doc.content === 'string') {
            applyDocToEditor(doc.abs, doc.content);
            refreshFileStateLabel();
            setStatus(`${doc.abs} · ${formatSize(doc.bytes)} · 已更新`);
            scheduleMarkdownPreview();
          }
          flushEditorToTabRecord();
          activeChanged = true;
        } catch {
          /* 保持原内容 */
        }
      } else if (rec.cache && !rec.cache.dirty) {
        rec.cache = null;
      }
    }
  }
  renderFileTabs();
  if (activeChanged) await refreshGitForOpenFile().catch(() => {});
}

async function handleReplaceResult(result, { mode = 'all' } = {}) {
  const changed = Array.isArray(result?.changedFiles) ? result.changedFiles : [];
  const skipped = Array.isArray(result?.skipped) ? result.skipped : [];
  if (result?.snapshotId && changed.length) {
    state.lastReplace = {
      snapshotId: result.snapshotId,
      filesCount: Number(result.filesCount) || changed.length,
      hitsCount: Number(result.hitsCount) || 0,
      skipped,
      at: Date.now(),
    };
  }
  renderReplaceStatus();
  if (changed.length) {
    await refreshOpenTabsAfterReplace(changed);
    if (state.searchEverywhere && !el.quickOpen.classList.contains('hidden')) {
      resetCodeSearch();
      scheduleCodeSearch(true);
    } else {
      resetCodeSearch();
    }
    const skipText = skipped.length ? `，${skippedSummary(skipped)}` : '';
    toast(`已在 ${result.filesCount} 个文件中替换 ${result.hitsCount} 处${skipText}`, {
      actionLabel: result.snapshotId ? '撤回' : '',
      onAction: result.snapshotId ? () => { void revertLastReplace(); } : null,
    });
    return;
  }
  if (skipped.length) {
    toast(`未替换：${skippedSummary(skipped)}`);
  } else {
    toast('没有匹配的内容。');
  }
  if (state.searchEverywhere) {
    resetCodeSearch();
    scheduleCodeSearch(true);
  }
}

async function replaceAllHits() {
  if (!state.searchEverywhere || state.replaceBusy) return;
  const query = el.quickOpenInput.value.trim();
  if (query.length < 2) {
    toast('请至少输入 2 个字符后再替换。');
    return;
  }
  const replaceWith = el.quickOpenReplaceInput?.value ?? state.replaceWith ?? '';
  const baseParams = buildSearchParams(query);
  setReplaceBusy(true);
  try {
    let skipPaths = [];
    let expectedVersions = {};
    let plan = await callTool('replace_in_files', {
      ...baseParams,
      replaceWith,
      mode: 'all',
      searchId: state.codeSearchId || undefined,
      dryRun: true,
    });
    if (!plan?.filesCount) {
      const skipped = Array.isArray(plan?.skipped) ? plan.skipped : [];
      toast(skipped.length ? `没有可替换的匹配（${skippedSummary(skipped)}）` : '没有可替换的匹配。');
      return;
    }
    const affectedKeys = new Set((plan.files || []).map((item) => pathKey(item.abs)));
    const dirtyTabs = listOpenDirtyTabs().filter((tab) => affectedKeys.has(pathKey(tab.abs)));
    if (dirtyTabs.length) {
      const resolved = await resolveDirtyTabsForReplace(dirtyTabs, { allowSkip: true });
      if (!resolved.ok) return;
      skipPaths = resolved.skipPaths;
      expectedVersions = resolved.expectedVersions;
      plan = await callTool('replace_in_files', {
        ...baseParams,
        replaceWith,
        mode: 'all',
        searchId: state.codeSearchId || undefined,
        skipPaths,
        expectedVersions: Object.keys(expectedVersions).length ? expectedVersions : undefined,
        dryRun: true,
      });
      if (!plan?.filesCount) {
        toast('没有可替换的匹配。');
        return;
      }
    }
    const skippedCount = Array.isArray(plan.skipped) ? plan.skipped.length : 0;
    const skipNote = skippedCount ? `，跳过 ${skippedCount} 个文件` : '';
    const confirmed = await showChoiceDialog({
      title: '全部替换？',
      message: `将在 ${plan.filesCount} 个文件中替换 ${plan.hitsCount} 处匹配${skipNote}。是否继续？`,
      actions: [
        { label: '取消', value: 'cancel' },
        { label: '全部替换', value: 'ok', primary: true },
      ],
    });
    if (confirmed !== 'ok') return;
    const result = await callTool('replace_in_files', {
      ...baseParams,
      replaceWith,
      mode: 'all',
      searchId: state.codeSearchId || undefined,
      expectedVersions: plan.expectedVersions || undefined,
      skipPaths,
      dryRun: false,
    });
    await handleReplaceResult(result, { mode: 'all' });
  } catch (error) {
    toast(error?.message || '替换失败');
  } finally {
    setReplaceBusy(false);
    renderReplaceStatus();
  }
}

async function replaceFileHits(hit) {
  if (!state.searchEverywhere || state.replaceBusy || !hit?.abs) return;
  const query = el.quickOpenInput.value.trim();
  if (query.length < 2) {
    toast('请至少输入 2 个字符后再替换。');
    return;
  }
  const replaceWith = el.quickOpenReplaceInput?.value ?? state.replaceWith ?? '';
  const baseParams = buildSearchParams(query);
  setReplaceBusy(true);
  try {
    const dirtyTabs = listOpenDirtyTabs().filter((tab) => pathEquals(tab.abs, hit.abs));
    let expectedVersions;
    if (dirtyTabs.length) {
      const resolved = await resolveDirtyTabsForReplace(dirtyTabs, { allowSkip: false });
      if (!resolved.ok) return;
      expectedVersions = resolved.expectedVersions;
    }
    const result = await callTool('replace_in_files', {
      ...baseParams,
      replaceWith,
      mode: 'file',
      abs: hit.abs,
      searchId: state.codeSearchId || undefined,
      expectedVersions: expectedVersions && Object.keys(expectedVersions).length ? expectedVersions : undefined,
      dryRun: false,
    });
    await handleReplaceResult(result, { mode: 'file' });
  } catch (error) {
    toast(error?.message || '替换失败');
  } finally {
    setReplaceBusy(false);
    renderReplaceStatus();
  }
}

async function replaceSingleHit(hit) {
  if (!state.searchEverywhere || state.replaceBusy || !hit?.abs) return;
  const query = el.quickOpenInput.value.trim();
  if (query.length < 2) {
    toast('请至少输入 2 个字符后再替换。');
    return;
  }
  const replaceWith = el.quickOpenReplaceInput?.value ?? state.replaceWith ?? '';
  const baseParams = buildSearchParams(query);
  setReplaceBusy(true);
  try {
    const dirtyTabs = listOpenDirtyTabs().filter((tab) => pathEquals(tab.abs, hit.abs));
    let expectedVersions;
    if (dirtyTabs.length) {
      const resolved = await resolveDirtyTabsForReplace(dirtyTabs, { allowSkip: false });
      if (!resolved.ok) return;
      expectedVersions = resolved.expectedVersions;
    }
    const result = await callTool('replace_in_files', {
      ...baseParams,
      replaceWith,
      mode: 'single',
      abs: hit.abs,
      line: hit.line,
      column: hit.column,
      length: hit.length,
      searchId: state.codeSearchId || undefined,
      expectedVersions: expectedVersions && Object.keys(expectedVersions).length ? expectedVersions : undefined,
      dryRun: false,
    });
    await handleReplaceResult(result, { mode: 'single' });
  } catch (error) {
    toast(error?.message || '替换失败');
  } finally {
    setReplaceBusy(false);
    renderReplaceStatus();
  }
}

async function revertLastReplace() {
  const last = state.lastReplace;
  if (!last?.snapshotId || state.replaceBusy) return;
  setReplaceBusy(true);
  try {
    const res = await callTool('revert_replace', { snapshotId: last.snapshotId });
    const restored = Array.isArray(res.restored) ? res.restored : [];
    const skipped = Array.isArray(res.skipped) ? res.skipped : [];
    state.lastReplace = null;
    renderReplaceStatus();
    if (restored.length) await refreshOpenTabsAfterReplace(restored);
    if (state.searchEverywhere && !el.quickOpen.classList.contains('hidden')) {
      resetCodeSearch();
      scheduleCodeSearch(true);
    } else {
      resetCodeSearch();
    }
    if (skipped.length) {
      toast(`已撤回 ${restored.length} 个文件，${skippedSummary(skipped)}`);
    } else if (restored.length) {
      toast(`已撤回替换（${restored.length} 个文件）`);
    } else {
      toast('未能撤回：文件已被外部修改或删除');
    }
  } catch (error) {
    if (/快照|过期/.test(error?.message || '')) {
      state.lastReplace = null;
      renderReplaceStatus();
    }
    toast(error?.message || '撤回失败');
  } finally {
    setReplaceBusy(false);
    renderReplaceStatus();
  }
}

function applySearchChrome() {
  if (!el.quickOpen) return;
  const everywhere = state.searchEverywhere;
  el.quickOpenHead?.classList.toggle('hidden', !everywhere);
  el.quickOpenOptions?.classList.toggle('hidden', !everywhere || state.searchTab === 'files');
  el.quickOpenReplaceRow?.classList.toggle('hidden', !everywhere || state.searchTab === 'files');
  el.quickOpen.setAttribute('aria-label', everywhere ? '搜索文件和代码' : '快速打开文件');
  const scopeText = state.searchScope === 'all' ? '所有项目' : '当前项目';
  el.quickOpenInput.placeholder = everywhere
    ? `搜索${scopeText}的文件和代码…`
    : '输入文件名快速打开…';
  el.quickOpenInput.setAttribute('aria-label', everywhere ? `搜索${scopeText}的文件和代码` : '搜索文件');
  el.quickOpenList?.setAttribute('aria-label', everywhere ? '搜索结果' : '文件列表');
  if (el.quickOpenHint) {
    el.quickOpenHint.textContent = everywhere
      ? 'Tab 切换 · ↑↓ 选择 · Enter 打开 · Esc 关闭'
      : '↑↓ 选择 · Enter 打开 · Esc 关闭';
  }
  el.quickOpenTabs?.querySelectorAll('.quick-open-tab').forEach((tab) => {
    const active = tab.dataset.mode === state.searchTab;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  el.quickOpenScope?.querySelectorAll('.quick-open-scope-btn').forEach((btn) => {
    const active = btn.dataset.scope === state.searchScope;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  const setToggle = (node, active) => {
    if (!node) return;
    node.classList.toggle('active', active);
    node.setAttribute('aria-pressed', String(active));
  };
  setToggle(el.quickOpenCase, state.searchCaseSensitive);
  setToggle(el.quickOpenWord, state.searchWholeWord);
  setToggle(el.quickOpenRegex, state.searchRegex);
  if (el.quickOpenGlob && el.quickOpenGlob.value !== state.searchGlob) {
    el.quickOpenGlob.value = state.searchGlob;
  }
  if (el.quickOpenReplaceInput && el.quickOpenReplaceInput.value !== state.replaceWith) {
    el.quickOpenReplaceInput.value = state.replaceWith;
  }
  renderReplaceStatus();
}

function setSearchTab(mode) {
  if (!state.searchEverywhere) return;
  const next = mode === 'files' || mode === 'code' ? mode : 'all';
  if (next === state.searchTab) return;
  state.searchTab = next;
  state.quickOpenActive = 0;
  applySearchChrome();
  // 先排上搜索再重绘，空列表才会显示「正在搜索」而不是「没有匹配」。
  scheduleCodeSearch();
  renderQuickOpen();
}

function setSearchScope(scope) {
  if (!state.searchEverywhere) return;
  const next = scope === 'all' ? 'all' : 'project';
  if (next === state.searchScope) return;
  state.searchScope = next;
  state.quickOpenActive = 0;
  resetCodeSearch();
  applySearchChrome();
  scheduleCodeSearch(true);
  renderQuickOpen();
}

function toggleSearchOption(key) {
  if (!state.searchEverywhere) return;
  state[key] = !state[key];
  state.quickOpenActive = 0;
  resetCodeSearch();
  applySearchChrome();
  scheduleCodeSearch(true);
  renderQuickOpen();
}

function openSearchPanel({ everywhere = false } = {}) {
  if (!el.quickOpen) return;
  const open = !el.quickOpen.classList.contains('hidden');
  if (open && everywhere === state.searchEverywhere) {
    el.quickOpenInput.select();
    el.quickOpenInput.focus();
    return;
  }
  // 打开搜索前收起项目下拉与文件树菜单，免得它们留在遮罩后面。
  setProjectSelectOpen(false);
  closeTreeMenu();
  if (!open) {
    state.quickOpenResults = [];
    state.quickOpenActive = 0;
    state.searchEverywhere = everywhere;
    state.searchTab = 'all';
    resetCodeSearch();
    el.quickOpenInput.value = '';
  } else {
    // 从 Ctrl+P 切到双击 Shift（或反向）时保留输入，按新范围重新检索。
    state.searchEverywhere = everywhere;
    state.searchTab = 'all';
    state.quickOpenActive = 0;
    resetCodeSearch();
  }
  el.quickOpen.classList.remove('hidden');
  applySearchChrome();
  renderQuickOpen();
  // 第一次打开时才建立索引，之后直接用缓存；刷新会清空缓存。
  if (!state.quickOpenReady && !state.quickOpenBusy) void buildQuickOpenIndex();
  el.quickOpenInput.focus();
  if (state.searchEverywhere) scheduleCodeSearch(true);
}

function openQuickOpen() {
  openSearchPanel({ everywhere: false });
}

function openSearchEverywhere() {
  openSearchPanel({ everywhere: true });
}

function closeQuickOpen(returnFocus = true) {
  if (!el.quickOpen || el.quickOpen.classList.contains('hidden')) return;
  el.quickOpen.classList.add('hidden');
  el.quickOpenInput.value = '';
  state.quickOpenResults = [];
  // 关闭后让进行中的代码搜索作废，避免白跑一轮再回填。
  if (state.codeTimer) {
    clearTimeout(state.codeTimer);
    state.codeTimer = null;
  }
  state.codeSeq += 1;
  state.codeBusy = false;
  if (returnFocus) codeEditor?.focus();
}

/** 打开命中位置：选中命中词并把该行滚到编辑器中间。 */
function revealEditorPosition(line, column, length = 0) {
  if (!codeEditor) return;
  const editor = codeEditor.editor;
  const model = editor?.getModel?.();
  if (!model) return;
  const lineNumber = Math.min(Math.max(1, Number(line) || 1), model.getLineCount());
  const maxColumn = model.getLineMaxColumn(lineNumber);
  const startColumn = Math.min(Math.max(1, Number(column) || 1), maxColumn);
  const endColumn = Math.min(maxColumn, startColumn + Math.max(0, Number(length) || 0));
  editor.setSelection({
    startLineNumber: lineNumber,
    startColumn,
    endLineNumber: lineNumber,
    endColumn,
  });
  editor.revealLineInCenter(lineNumber);
  editor.focus();
}

function switchProjectContext(projectId) {
  if (!projectId || projectId === state.selectedProjectId) return;
  flushEditorToTabRecord();
  schedulePersistTabSessions();
  state.selectedProjectId = projectId;
  try {
    localStorage.setItem(STORAGE_PROJECT, projectId);
  } catch {
    /* iframe storage */
  }
  populateProjectSelect();
  renderTree();
  renderFileTabs();
}

async function acceptCodeHit(hit) {
  if (!hit?.abs) return;
  await trackNavJump(async () => {
    closeQuickOpen(false);
    try {
      switchProjectContext(hit.projectId);
      if (!pathEquals(hit.abs, state.openAbs)) await requestOpenFile(hit.abs, { pinned: true });
    } catch {
      return;
    }
    if (!pathEquals(hit.abs, state.openAbs)) return;
    // Markdown / SVG 默认可能停在预览，命中跳转必须回到源码。
    if (canPreviewInPlace(hit.abs) && state.fileView !== 'source') {
      state.fileView = 'source';
      applyFileView();
    }
    revealEditorPosition(hit.line, hit.column, hit.length);
  });
}

/** 打开 LSP 返回的定义 / 引用 / 问题位置（支持跨项目与未打开的文件）。 */
async function openLspLocation(loc) {
  if (!loc?.abs) return;
  await trackNavJump(async () => {
    try {
      if (!pathEquals(loc.abs, state.openAbs)) {
        const owner = state.groups.find((group) => isAbsInProject(loc.abs, group));
        if (owner && owner.id !== state.selectedProjectId) {
          switchProjectContext(owner.id);
        }
        await requestOpenFile(loc.abs, { pinned: true });
      }
      if (!pathEquals(loc.abs, state.openAbs)) return;
      if (canPreviewInPlace(loc.abs) && state.fileView !== 'source') {
        state.fileView = 'source';
        applyFileView();
      }
      revealEditorPosition(loc.line, loc.column, loc.length || 0);
    } catch (error) {
      toast(error?.message || '无法打开目标位置');
    }
  });
}

async function acceptQuickOpen(index) {
  const row = state.quickOpenResults[index];
  if (!row) return;
  if (row.type === 'code') {
    await acceptCodeHit(row.hit);
    return;
  }
  const pick = row.entry;
  if (!pick) return;
  closeQuickOpen(false);
  if (pathEquals(pick.abs, state.openAbs)) {
    codeEditor?.focus();
    return;
  }
  switchProjectContext(pick.projectId);
  await requestOpenFile(pick.abs, { pinned: true });
}

async function saveCurrentFile() {
  if (!state.openAbs || !state.dirty) return;
  if (state.docKind === 'image' || state.docKind === 'binary') return;
  if (state.saving) return;

  state.saving = true;
  el.save.disabled = true;
  setFileState(`${basename(state.openAbs)} · 保存中…`, 'dirty');
  const savedContent = editorValue();
  const savedAbs = state.openAbs;
  let conflictMessage = '';

  try {
    const doc = await callTool('save_file', {
      abs: savedAbs,
      content: savedContent,
      expectedVersion: state.version,
    });
    state.version = doc.version;
    state.diskStamp = doc.version;
    state.dirty = editorValue() !== savedContent;
    state.conflicted = false;
    state.diskMissing = false;
    // 该文件可能被 README 当作图片引用，保存后丢弃旧缓存。
    state.imageCache.delete(pathKey(doc.abs));
    lspController?.onSaved(doc.abs, savedContent);
    refreshFileStateLabel();
    setStatus(`${doc.abs} · ${formatSize(doc.bytes)} · 已保存`);
    flushEditorToTabRecord();
    renderFileTabs();
    updateExternalChangeBar();
    await refreshGitForOpenFile();
  } catch (error) {
    const message = error.message || '保存失败';
    if (isSaveConflictError(message)) {
      conflictMessage = message;
    } else {
      toast(message);
    }
    el.save.disabled = false;
  } finally {
    state.saving = false;
  }
  if (conflictMessage && isActiveAbs(savedAbs)) {
    await resolveSaveConflict(savedAbs, savedContent, conflictMessage);
  }
}

/* ------------------------------------------------------------------ events */

async function onProjectSelectChange(nextId) {
  if (!nextId || nextId === state.selectedProjectId) {
    setProjectSelectOpen(false);
    return;
  }

  if (state.dirty) {
    toast('有未保存的更改，无法切换项目。请先 Ctrl+S 保存。');
    setProjectSelectOpen(false);
    syncProjectSelectLabel();
    renderProjectOptions();
    return;
  }

  flushEditorToTabRecord();
  schedulePersistTabSessions();

  state.selectedProjectId = nextId;
  // 代码搜索只看当前项目，切项目后旧命中作废。
  resetCodeSearch();
  try {
    localStorage.setItem(STORAGE_PROJECT, nextId);
  } catch {
    /* ignore */
  }
  renderProjectOptions();
  syncProjectSelectLabel();
  setProjectSelectOpen(false);
  renderTree();
  await restoreProjectTabsIfAny();
  const active = findGroupById(nextId);
  if (active) {
    setStatus(`已切换到 ${active.name}`);
  }
  if (state.viewMode === 'history') {
    renderHistoryRepos();
    const repo = preferredHistoryRepo();
    if (repo) void openHistoryForRepo(repo);
  }
}

/* ---------------------------------------------------------- quick open UI */

el.quickOpenInput?.addEventListener('input', () => {
  state.quickOpenActive = 0;
  if (state.searchEverywhere) {
    // 关键词变了就先丢掉旧命中，避免旧结果挂在新关键词下。
    if (el.quickOpenInput.value.trim() !== state.codeQuery) resetCodeSearch();
    scheduleCodeSearch();
  }
  renderQuickOpen();
});

el.quickOpenInput?.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    moveQuickOpen(1);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    moveQuickOpen(-1);
  } else if (event.key === 'Home') {
    event.preventDefault();
    setQuickOpenActive(0);
  } else if (event.key === 'End') {
    event.preventDefault();
    setQuickOpenActive(state.quickOpenResults.length - 1);
  } else if (event.key === 'Enter') {
    event.preventDefault();
    void acceptQuickOpen(state.quickOpenActive);
  } else if (event.key === 'Tab' && state.searchEverywhere) {
    // Tab 在「全部 / 文件 / 代码」之间循环，焦点始终留在输入框里。
    event.preventDefault();
    const tabs = ['all', 'files', 'code'];
    const index = Math.max(0, tabs.indexOf(state.searchTab));
    const step = event.shiftKey ? -1 : 1;
    setSearchTab(tabs[(index + step + tabs.length) % tabs.length]);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    closeQuickOpen();
  }
});

el.quickOpenTabs?.addEventListener('click', (event) => {
  const tab = event.target.closest('.quick-open-tab');
  if (!tab?.dataset.mode) return;
  setSearchTab(tab.dataset.mode);
  el.quickOpenInput.focus();
});

el.quickOpenScope?.addEventListener('click', (event) => {
  const btn = event.target.closest('.quick-open-scope-btn');
  if (!btn?.dataset.scope) return;
  setSearchScope(btn.dataset.scope);
  el.quickOpenInput.focus();
});

el.quickOpenCase?.addEventListener('click', () => toggleSearchOption('searchCaseSensitive'));
el.quickOpenWord?.addEventListener('click', () => toggleSearchOption('searchWholeWord'));
el.quickOpenRegex?.addEventListener('click', () => toggleSearchOption('searchRegex'));

el.quickOpenGlob?.addEventListener('input', () => {
  state.searchGlob = el.quickOpenGlob.value;
  state.quickOpenActive = 0;
  if (state.searchEverywhere) {
    resetCodeSearch();
    scheduleCodeSearch();
  }
  renderQuickOpen();
});

el.quickOpenReplaceInput?.addEventListener('input', () => {
  state.replaceWith = el.quickOpenReplaceInput.value;
});

el.quickOpenReplaceInput?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    void replaceAllHits();
  } else if (event.key === 'Escape') {
    event.preventDefault();
    closeQuickOpen();
  }
});

el.quickOpenReplaceAll?.addEventListener('click', () => {
  void replaceAllHits();
});

el.quickOpenUndoReplace?.addEventListener('click', () => {
  void revertLastReplace();
});

el.quickOpen?.addEventListener('mousedown', (event) => {
  if (event.target === el.quickOpen) closeQuickOpen();
});

// 编辑器内的 Ctrl+P 由 Monaco 命令处理；这里覆盖焦点在侧栏/按钮上的情况。
document.addEventListener('keydown', (event) => {
  const mod = event.ctrlKey || event.metaKey;
  if (!mod || event.altKey) return;
  if (!event.shiftKey && (event.key === 'p' || event.key === 'P')) {
    if (state.surfaceMode !== 'editor') return;
    if (!el.quickOpen.classList.contains('hidden')) return;
    event.preventDefault();
    openQuickOpen();
    return;
  }
  if (event.shiftKey && (event.key === 'o' || event.key === 'O')) {
    if (state.surfaceMode !== 'editor' || state.viewMode !== 'editor' || !state.openAbs) return;
    if (event.target instanceof Element && event.target.closest('.monaco-editor')) return;
    if (!el.quickOpen.classList.contains('hidden')) return;
    if (el.lspPicker && !el.lspPicker.classList.contains('hidden')) return;
    event.preventDefault();
    lspController?.triggerQuickOutline();
    return;
  }
  if (!event.shiftKey && (event.key === 'w' || event.key === 'W')) {
    if (state.surfaceMode !== 'editor' || !state.openAbs) return;
    if (state.viewMode !== 'editor') return;
    event.preventDefault();
    void closeFileTab(state.openAbs);
  }
});

/* 双击 Shift 打开「文件 + 代码」搜索（只在当前项目内）。 */

let shiftPressAt = 0;
let shiftArmed = false;

/** 输入框/可编辑区域里的 Shift 是普通输入行为，不能当成快捷键。 */
function shiftTypingContext(target) {
  if (!(target instanceof Element)) return false;
  // Monaco 的输入落在它自己的 textarea 上，仍属于编辑器焦点。
  if (target.closest('.monaco-editor')) return false;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

/** 终端或其它弹窗占着键盘时，不抢快捷键。 */
function canTriggerDoubleShift() {
  if (state.surfaceMode === 'terminal') return false;
  for (const dialog of document.querySelectorAll('.overlay:not(.hidden)')) {
    if (dialog !== el.quickOpen) return false;
  }
  return true;
}

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Shift') {
    // 中间按了别的键（含 Shift+字母），连按链路中断。
    shiftPressAt = 0;
    shiftArmed = false;
    return;
  }
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) {
    shiftPressAt = 0;
    shiftArmed = false;
    return;
  }
  const now = Date.now();
  if (shiftPressAt && now - shiftPressAt <= DOUBLE_SHIFT_MS) {
    // 第二次按下：等它抬起再触发，避免和浏览器的按键语义抢时序。
    shiftArmed = true;
    shiftPressAt = 0;
  } else {
    shiftArmed = false;
    shiftPressAt = now;
  }
}, true);

document.addEventListener('keyup', (event) => {
  if (event.key !== 'Shift') return;
  if (!shiftArmed) return;
  shiftArmed = false;
  if (shiftTypingContext(event.target) || !canTriggerDoubleShift()) return;
  event.preventDefault();
  openSearchEverywhere();
}, true);

el.projectSelectBtn.addEventListener('click', () => {
  if (el.projectSelectBtn.disabled) return;
  const open = !el.projectSelectWrap.classList.contains('open');
  // 每次展开都按当前 git 数据重绘，红色数字始终是最新的。
  if (open) renderProjectOptions();
  setProjectSelectOpen(open);
});

el.projectSelectList.addEventListener('click', (event) => {
  const row = event.target.closest('.custom-select-option');
  if (row?.dataset.projectManage) {
    openProjectSelectionSettings();
    return;
  }
  if (!row?.dataset.projectId) return;
  void onProjectSelectChange(row.dataset.projectId);
});

el.projectSelectWrap.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    setProjectSelectOpen(false);
    el.projectSelectBtn.focus();
  }
});

/* 点击外部收起下拉。 */
document.addEventListener('mousedown', (event) => {
  if (!el.projectSelectWrap.classList.contains('open')) return;
  if (el.projectSelectWrap.contains(event.target)) return;
  setProjectSelectOpen(false);
});

el.historyRepoSelectBtn?.addEventListener('click', () => {
  if (el.historyRepoSelectBtn.disabled) return;
  const open = !el.historyRepoSelectWrap?.classList.contains('open');
  if (open) renderHistoryRepoSelectOptions();
  setHistoryRepoSelectOpen(open);
});

el.historyRepoSelectList?.addEventListener('click', (event) => {
  const row = event.target.closest('.custom-select-option');
  if (!row?.dataset.repoRoot) return;
  const next = row.dataset.repoRoot;
  setHistoryRepoSelectOpen(false);
  if (pathEquals(next, state.historyRepo)) return;
  void openHistoryForRepo(next);
});

el.historyRepoSelectWrap?.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    setHistoryRepoSelectOpen(false);
    el.historyRepoSelectBtn?.focus();
  }
});

document.addEventListener('mousedown', (event) => {
  if (!el.historyRepoSelectWrap?.classList.contains('open')) return;
  if (el.historyRepoSelectWrap?.contains(event.target)) return;
  setHistoryRepoSelectOpen(false);
});

/* 源代码管理里的分支下拉：点外部收起。面板每次重绘都会重建，统一在 document 上处理。 */
document.addEventListener('mousedown', (event) => {
  for (const list of document.querySelectorAll('.scm-branch-list.open')) {
    const wrap = list.closest('.scm-branch-wrap');
    if (wrap?.contains(event.target)) continue;
    list.classList.remove('open', 'up');
    wrap?.querySelector('.scm-branch-trigger')?.setAttribute('aria-expanded', 'false');
  }
});

el.overlayOk.addEventListener('click', async () => {
  if (state.checkoutPending) {
    el.overlay.classList.add('hidden');
    await runCheckoutIfPending();
    return;
  }
  if (state.revertTarget || state.revertBatch) {
    el.overlay.classList.add('hidden');
    await runGitRevertIfPending();
    return;
  }
  closeDiscardDialog(true);
});
el.overlayCancel.addEventListener('click', () => {
  if (state.checkoutPending) {
    state.checkoutPending = null;
    el.overlayOk.textContent = '放弃未保存并继续';
    el.overlay.classList.add('hidden');
    return;
  }
  if (state.revertTarget || state.revertBatch) {
    state.revertTarget = '';
    state.revertBatch = null;
    el.overlayOk.textContent = '放弃未保存并继续';
    el.overlay.classList.add('hidden');
    return;
  }
  closeDiscardDialog(false);
});

el.tabEditor.addEventListener('click', () => {
  if (state.viewMode === 'editor') return;
  switchViewMode('editor');
});
el.tabDiff.addEventListener('click', () => {
  if (!state.openAbs) {
    toast('请先从左侧选择一个文件。');
    return;
  }
  const repoRoot = findRepoRootForAbs(state.openAbs);
  if (!repoRoot) {
    toast('当前文件不在 Git 仓库中，无法对比。');
    return;
  }
  switchViewMode('diff');
  void openGitDiff({ repoRoot, abs: state.openAbs, mode: 'worktree' });
});
el.modeEditor?.addEventListener('click', () => {
  if (state.surfaceMode === 'editor') return;
  switchSurfaceMode('editor');
});

el.modeTerminal?.addEventListener('click', () => {
  if (state.surfaceMode === 'terminal') return;
  switchSurfaceMode('terminal');
});

el.tabHistory.addEventListener('click', () => {
  const repo = preferredHistoryRepo();
  switchViewMode('history');
  if (!repo) {
    el.historyMeta.textContent = '当前项目文件夹不在 Git 仓库中，或 Git 信息尚未加载。';
    el.historyList.replaceChildren();
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = '未检测到 Git 仓库';
    el.historyList.append(hint);
    el.historyRemoteBanner?.classList.add('hidden');
    if (el.historySyncLabel) el.historySyncLabel.textContent = '';
    toast('当前项目文件夹不在 Git 仓库中。');
    return;
  }
  void openHistoryForRepo(repo);
});

for (const btn of document.querySelectorAll('[data-history-scope]')) {
  btn.addEventListener('click', () => {
    const scope = btn.dataset.historyScope;
    if (!['local', 'remote', 'all'].includes(scope) || scope === state.historyScope) return;
    state.historyScope = scope;
    if (!state.historyRepo) state.historyRepo = preferredHistoryRepo();
    if (state.historyRepo) void openHistoryForRepo(state.historyRepo, { fetchRemote: false });
  });
}

el.historyFetchBtn?.addEventListener('click', () => {
  const repo = state.historyRepo || preferredHistoryRepo();
  if (!repo) { toast('当前项目未找到 Git 仓库。'); return; }
  void fetchRemoteForRepo(repo, { silent: false, reloadHistory: true });
});
el.diffClose.addEventListener('click', () => {
  if (state.openAbs) switchViewMode('editor');
  else if (state.historyRepo) switchViewMode('history');
  else switchViewMode('editor');
});

el.diffViewInline?.addEventListener('click', () => {
  state.diffSideBySide = false;
  applyDiffDisplayOptions();
});

el.diffViewSplit?.addEventListener('click', () => {
  state.diffSideBySide = true;
  applyDiffDisplayOptions();
});

el.collapseSidebar?.addEventListener('click', () => setSidebarCollapsed(true));
el.expandSidebar?.addEventListener('click', () => setSidebarCollapsed(false));

el.navBackBtn?.addEventListener('click', () => void goNavHistory(-1));
el.navForwardBtn?.addEventListener('click', () => void goNavHistory(1));

function repoFromSelectedProject() {
  const group = findGroupById(state.selectedProjectId);
  if (!group) return '';
  for (const { git } of group.folders) {
    if (git?.repoRoot) return git.repoRoot;
  }
  return '';
}

/** 兜底：扫描所有项目里任意 Git 仓库（首次点击历史、SCM 尚未加载时用）。 */
function findAnyGitRepo() {
  for (const group of state.groups ?? []) {
    for (const { git } of group.folders ?? []) {
      if (git?.repoRoot) return git.repoRoot;
    }
  }
  return '';
}

el.save.addEventListener('click', () => saveCurrentFile());

for (const btn of document.querySelectorAll('[data-settings-open]')) {
  btn.addEventListener('click', () => openSettings());
}

el.refresh.addEventListener('click', async () => {
  if (state.dirty) {
    const ok = await confirmDiscardUnsaved(basename(state.openAbs));
    if (!ok) {
      toast('未刷新：请先保存或放弃未保存的更改。');
      return;
    }
    state.dirty = false;
    el.save.disabled = true;
  }
  await loadAll();
  void runBackgroundGitFetch({ force: true, notifyNew: true });
  if (state.openAbs && state.docKind === 'binary') {
    try {
      await reloadBinaryPreview();
    } catch (error) {
      toast(error.message || '无法读取文件');
    }
  } else if (state.openAbs) {
    try {
      const doc = await callTool('read_file', { abs: state.openAbs });
      state.version = doc.version;
      state.dirty = false;
      state.conflicted = false;
      applyDocToEditor(doc.abs, doc.content);
      if (doc.bytes > LARGE_FILE_MB * 1_000_000) {
        toast(`文件较大（${formatSize(doc.bytes)}），编辑器可能会变慢。`);
      }
      el.save.disabled = true;
      setFileState(basename(doc.abs), 'saved');
    } catch {
      /* file may have been deleted */
    }
  }
});

function openTreeCreateBar(kind) {
  const parent = requireTreeCreateParent();
  if (!parent) return;
  el.newFileBar.classList.remove('hidden');
  el.newFileBar.dataset.kind = kind;
  el.newFileBar.dataset.parent = parent;
  el.newFileIcon?.replaceChildren(iconEl(kind === 'dir' ? 'folder' : 'file-plus'));
  el.newFileTarget.textContent = `位置：${basename(parent)}`;
  el.newFileTarget.title = parent;
  el.newFilePath.value = kind === 'dir' ? 'new-folder' : 'new-file.txt';
  el.newFilePath.focus();
  el.newFilePath.select();
}

el.newFileCancel.addEventListener('click', () => el.newFileBar.classList.add('hidden'));

el.newFilePath.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    createFile();
  }
  if (e.key === 'Escape') el.newFileBar.classList.add('hidden');
});

el.newFileCreate.addEventListener('click', () => createFile());

async function createFile() {
  const name = el.newFilePath.value.trim();
  if (!name) {
    toast('请填写名称。');
    return;
  }
  if (name === '.' || name === '..' || /[\\/]/.test(name)) {
    toast('名称不能包含路径分隔符。');
    return;
  }
  if (state.dirty) {
    const ok = await confirmDiscardUnsaved(basename(state.openAbs));
    if (!ok) return;
    state.dirty = false;
    el.save.disabled = true;
  }
  const parent = el.newFileBar.dataset.parent || requireTreeCreateParent();
  if (!parent) return;
  const abs = `${parent}${pathSepFor(parent)}${name}`;
  try {
    const kind = el.newFileBar.dataset.kind || 'file';
    let doc;
    if (kind === 'dir') {
      await callTool('create_dir', { abs });
      doc = { abs };
    } else {
      doc = await callTool('create_file', { abs, content: '' });
    }
    el.newFileBar.classList.add('hidden');
    setTreeTarget(doc.abs, kind === 'dir' ? 'directory' : 'file');
    setStatus(`已创建 ${doc.abs}`);
    toast(`已创建 ${basename(doc.abs)}`);
    invalidateDirCache(parent);
    state.expanded.add(parent);
    await loadAll(true);
    await reloadExpandedDirs();
    if (kind === 'dir') {
      state.expanded.add(doc.abs);
      await reloadExpandedDirs();
      renderTree();
      setTreeTarget(doc.abs, 'directory');
    } else {
      await requestOpenFile(doc.abs, { pinned: true });
      codeEditor.focus();
    }
  } catch (error) {
    toast(error.message || '创建失败');
  }
}
/* ------------------------------------------------------------------ host */

/** Repaint the surfaces that show file / folder glyphs. */
function renderIconSurfaces() {
  renderTree();
  renderFileTabs();
  if (state.quickOpenReady && !el.quickOpen.classList.contains('hidden')) renderQuickOpen();
}

/** Apply the saved icon settings, then repaint. */
function refreshFileGlyphs() {
  setIconSet(getSettings().iconTheme);
  setIconContrast(getSettings().iconContrast);
  renderIconSurfaces();
}

function syncAppearance(ctx) {
  if (!ctx) return;
  try {
    if (ctx.theme) applyDocumentTheme(ctx.theme);
  } catch {
    /* older SDK */
  }
  try {
    if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables, document.documentElement);
  } catch {
    /* ignore */
  }
  try {
    if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
  } catch {
    /* ignore */
  }
  if (ctx.theme === 'dark' || ctx.theme === 'light') {
    document.documentElement.dataset.theme = ctx.theme;
  }
  // 宿主主题变化后重新施加插件设置：强制浅/深色时插件颜色必须盖过宿主变量。
  noteHostTheme(ctx.theme);
  applyAppearance();
  // 统一刷新 Monaco 主题与字体（必须在 host 变量注入之后）。
  refreshMonacoAppearance();
  // diff2html 的配色跟随当前主题重绘。
  applyDiffDisplayOptions();
  termManager?.applyTheme();
  refreshFileGlyphs();
}

app.onhostcontextchanged = (ctx) => syncAppearance(ctx);

app.ontoolinput = () => {};
app.ontoolresult = () => {};

/* ------------------------------------------------------------------ boot */

function initEditor() {
  codeEditor = createCodeEditor(el.editorMount, {
    onChange: markDirty,
    onSave: saveCurrentFile,
    onQuickOpen: openQuickOpen,
  });
  lspController = createLspController({
    callTool,
    onOpenLocation: openLspLocation,
    onToast: (message) => toast(message),
    getEditor: () => codeEditor?.editor || null,
    els: {
      drawer: el.lspDrawer,
      outlineBtn: el.lspOutlineBtn,
      summaryBtn: el.lspSummaryBtn,
      errorCount: el.lspErrorCount,
      warningCount: el.lspWarningCount,
      tabOutline: el.lspTabOutline,
      tabProblems: el.lspTabProblems,
      problemsBadge: el.lspProblemsBadge,
      refreshBtn: el.lspDrawerRefresh,
      closeBtn: el.lspDrawerClose,
      status: el.lspDrawerStatus,
      body: el.lspDrawerBody,
      picker: el.lspPicker,
      pickerTitle: el.lspPickerTitle,
      pickerList: el.lspPickerList,
      pickerHint: el.lspPickerHint,
      pickerClose: el.lspPickerClose,
    },
  });
  lspController.attachEditor(codeEditor.editor);
  gitGutter = createGitGutter({
    monaco,
    callTool,
    getEditor: () => codeEditor?.editor || null,
    getActive: () => ({ abs: state.openAbs, docKind: state.docKind }),
    markEdited: () => {
      // A revert is an ordinary edit: mark unsaved unless it restored the saved text.
      markDirty();
    },
  });
  gitGutter.bind();
}

function hideBootScreen() {
  document.body.classList.add('boot-ready');
  if (el.bootScreen) {
    el.bootScreen.setAttribute('aria-busy', 'false');
  }
}

async function boot() {
  hydrateIcons();
  applyStoredSidebarWidths();
  applyAppearance();
  refreshFileGlyphs();
  bindSettingsStorage({
    load: async () => (await callTool('settings_load'))?.settings ?? null,
    save: (settings) => callTool('settings_save', { settings }),
  });
  bindLanguageServerCard();
  initSettingsPanel({
    onApply: () => {
      refreshMonacoAppearance();
      applyDiffDisplayOptions();
      termManager?.applyTheme();
      termManager?.onWindowResize?.();
      refreshFileGlyphs();
    },
    onPersistResult: (persisted) => {
      toast(persisted ? '设置已应用' : '设置已应用，但未能保存到磁盘');
    },
    // 设置面板里拖动对比度或切换图标主题时先即时预览，取消则恢复。
    onPreviewIcons: (theme, contrast) => {
      setIconSet(theme);
      setIconContrast(contrast);
      renderIconSurfaces();
    },
    getTerminalInfo: () => termManager?.getFontInfo?.(),
  });
  try {
    setSidebarCollapsed(localStorage.getItem(STORAGE_SIDEBAR) === '1');
  } catch {
    /* iframe storage */
  }
  await preloadEditorFont();
  initEditor();
  el.viewSourceBtn?.addEventListener('click', () => setFileView('source'));
  el.viewPreviewBtn?.addEventListener('click', () => setFileView('preview'));
  el.previewImage?.addEventListener('click', () => {
    if (state.docKind !== 'image' || !state.openAbs) return;
    el.previewImage.classList.toggle('actual');
  });
  el.previewImageEl?.addEventListener('load', noteImageDimensions);
  updateViewToggle();
  syncDiffViewButtons();
  updatePaneTabs();
  updateSurfaceChrome();
  setStatus('正在连接 antigravity-sidebench…');
  try {
    await app.connect();
    setDiagReporter((payload) => {
      void callTool('client_diag', { payload }).catch(() => {});
    });
    // 本地文件里的设置优先于本次会话的默认值。
    if (await hydrateSettings()) {
      applyAppearance();
      refreshMonacoAppearance();
      applyDiffDisplayOptions();
    }
    syncAppearance(app.getHostContext?.());
    termManager = createTerminalManager({
      callTool,
      els: {
        terminalList: el.terminalList,
        terminalSubTabs: el.terminalSubTabs,
        terminalStage: el.terminalStage,
        terminalNewBtn: el.terminalNewBtn,
        terminalNewBtnSide: el.terminalNewBtnSide,
      },
      onStatus: setStatus,
      onActionStart: startAction,
      onActionEnd: finishAction,
    });
    initSidebarResize(() => state.sidebarCollapsed, {
      editor: afterEditorSidebarLayout,
      terminal: afterTerminalSidebarLayout,
    });
    loadTabSessionsFromStorage();
    await loadAll();
    await restoreProjectTabsIfAny();
    hideBootScreen();
    startGitAutoFetch();
    startFileSystemPolling();
  } catch (error) {
    hideBootScreen();
    setStatus('antigravity-sidebench 连接失败');
    toast(error?.message || '请确认 MCP 服务已启动。');
  }
}


/* ------------------------------------------------- automatic external refresh */

/**
 * VS Code 的做法：磁盘上的文件被外部改动时，没有未保存修改的文件直接重新载入；
 * 有未保存修改的文件保留用户内容并标记冲突，保存时再让用户选择（比较 / 覆盖 / 放弃本地修改）。
 * 面板是沙箱 iframe，无法接收文件系统事件，所以定时向服务端查询已打开文件的内容哈希
 * 和已列出目录的条目签名。
 */
const FS_POLL_INTERVAL_MS = 1500;
state.diskStamp = '';
state.tabStamps = new Map();
state.tabMissing = new Set();
state.diskMissing = false;
state.missingSeen = new Map();
state.dirSignatures = new Map();
state.fsPollBusy = false;
state.fsPollTimer = null;
state.treeRefreshDeferred = false;
state.conflictDialogOpen = false;

function collectOpenTabRecords() {
  const out = [];
  for (const [projectId, sess] of state.tabSessions) {
    for (const rec of sess.tabs ?? []) out.push({ projectId, rec });
  }
  return out;
}

function isActiveAbs(abs) {
  return Boolean(state.openAbs) && pathEquals(abs, state.openAbs);
}

function renderTreeKeepingScroll() {
  const top = el.tree.scrollTop;
  const left = el.tree.scrollLeft;
  renderTree();
  el.tree.scrollTop = top;
  el.tree.scrollLeft = left;
}

function treeInteractionActive() {
  if (state.treeInlineCreate) return true;
  if (el.treeMenu && !el.treeMenu.classList.contains('hidden')) return true;
  if (el.newFileBar && !el.newFileBar.classList.contains('hidden')) return true;
  return false;
}

async function refreshChangedDirs(changed) {
  let updated = false;
  for (const dir of changed) {
    const key = dirKey(dir.abs);
    if (!dir.exists) {
      state.dirCache.delete(key);
      state.dirSignatures.delete(key);
      updated = true;
      continue;
    }
    if (!state.dirCache.has(key)) {
      state.dirSignatures.set(key, dir.signature);
      continue;
    }
    try {
      const data = await callTool('list_dir', { abs: dir.abs });
      state.dirCache.set(key, {
        items: Array.isArray(data.items) ? data.items : [],
        truncated: Boolean(data.truncated),
      });
      state.dirSignatures.set(key, dir.signature);
      updated = true;
    } catch {
      /* 目录可能刚被删除，下一轮再处理 */
    }
  }
  if (!updated) return;
  if (treeInteractionActive()) {
    state.treeRefreshDeferred = true;
    return;
  }
  renderTreeKeepingScroll();
  // 文件增删后 Git 改动数也可能变化。
  void refreshGitForOpenFile().catch(() => {});
}

/** 把磁盘上的最新内容载入当前文件（仅用于没有未保存修改的情况），保留光标与滚动位置。 */
async function reloadActiveFromDisk({ quiet = false } = {}) {
  const abs = state.openAbs;
  if (!abs) return;
  if (state.docKind === 'binary') {
    try { await reloadBinaryPreview(); } catch { /* 下一轮再试 */ }
    await stampActiveDisk();
    return;
  }
  if (state.docKind === 'image') {
    state.imageCache.delete(pathKey(abs));
    await loadImageIntoEditor(abs);
    await stampActiveDisk();
    flushEditorToTabRecord();
    return;
  }
  let doc;
  try {
    doc = await callTool('read_file', { abs, preview: true });
  } catch {
    return;
  }
  if (!isActiveAbs(abs) || state.dirty) return;
  if (doc.kind === 'binary') {
    await loadFileIntoEditor(abs);
    await stampActiveDisk();
    return;
  }
  saveEditorViewStateFor(abs);
  applyDocToEditor(abs, doc.content);
  restoreEditorViewStateFor(abs);
  state.version = doc.version;
  state.diskStamp = doc.version;
  state.diskMissing = false;
  state.conflicted = false;
  state.imageCache.delete(pathKey(abs));
  el.save.disabled = true;
  refreshFileStateLabel();
  scheduleMarkdownPreview();
  if (!quiet) setStatus(abs + ' · 已自动更新为磁盘上的最新内容');
  flushEditorToTabRecord();
  renderFileTabs();
  updateExternalChangeBar();
  void gitGutter?.refresh();
}

/** 二进制 / 图片没有内容版本号，打开后记录一次磁盘哈希作为基准。 */
async function stampActiveDisk() {
  const abs = state.openAbs;
  if (!abs || (state.docKind !== 'binary' && state.docKind !== 'image')) return;
  try {
    const snap = await callTool('fs_snapshot', { files: [abs] });
    const info = snap.files?.[0];
    if (isActiveAbs(abs) && info?.exists) {
      state.diskStamp = info.version;
      state.diskMissing = false;
    }
  } catch {
    /* ignore */
  }
}

function markActiveConflict({ missing }) {
  state.conflicted = true;
  state.diskMissing = Boolean(missing);
  setFileState(basename(state.openAbs) + (missing ? ' · 已在磁盘上删除' : ' · 外部修改冲突'), 'error');
  flushEditorToTabRecord();
  renderFileTabs();
  updateExternalChangeBar();
}

async function handleActiveFileSnapshot(info) {
  const abs = state.openAbs;
  if (!abs || state.saving) return;
  const key = pathKey(abs);
  if (!info.exists) {
    if (state.diskMissing) return;
    // 许多编辑器保存时先写临时文件再改名，短暂消失不算删除，连续两次看不到才算。
    const seen = (state.missingSeen.get(key) || 0) + 1;
    state.missingSeen.set(key, seen);
    if (seen < 2) return;
    if (state.dirty) {
      markActiveConflict({ missing: true });
    } else {
      state.diskMissing = true;
      setFileState(basename(abs) + ' · 已在磁盘上删除', 'error');
      updateExternalChangeBar();
    }
    return;
  }
  state.missingSeen.delete(key);
  const reappeared = state.diskMissing;
  state.diskMissing = false;
  const isText = state.docKind === 'text';
  const known = isText ? state.version : state.diskStamp;
  if (!known) {
    if (!isText) state.diskStamp = info.version;
    if (reappeared) updateExternalChangeBar();
    return;
  }
  if (info.version === known && !reappeared) {
    if (state.conflicted) {
      state.conflicted = false;
      refreshFileStateLabel();
    }
    updateExternalChangeBar();
    return;
  }
  if (info.version === known && reappeared) {
    updateExternalChangeBar();
    return;
  }
  if (state.dirty) {
    state.diskStamp = info.version;
    markActiveConflict({ missing: false });
    return;
  }
  await reloadActiveFromDisk();
  if (!isText && isActiveAbs(abs)) state.diskStamp = info.version;
}

function handleInactiveTabSnapshot(rec, info) {
  const cache = rec.cache;
  if (!cache) return; // 没有缓存的标签，打开时本来就会从磁盘读取。
  const isText = (cache.docKind || 'text') === 'text';
  const tkey = pathKey(rec.abs);
  if (!info.exists) {
    state.tabMissing.add(tkey);
    if (cache.dirty) cache.conflicted = true;
    return;
  }
  const reappeared = state.tabMissing.has(tkey);
  state.tabMissing.delete(tkey);
  const known = isText ? cache.version : state.tabStamps.get(tkey);
  if (!known) {
    if (!isText) state.tabStamps.set(tkey, info.version);
    return;
  }
  if (info.version === known && !reappeared) return;
  if (info.version === known) return;
  if (cache.dirty) {
    cache.conflicted = true;
  } else {
    rec.cache = null; // 下次切到这个标签时从磁盘重新读取。
  }
}

async function pollFileSystem() {
  if (state.fsPollBusy || document.visibilityState === 'hidden') return;
  if (!state.groups.length) return;
  state.fsPollBusy = true;
  try {
    if (state.treeRefreshDeferred && !treeInteractionActive()) {
      state.treeRefreshDeferred = false;
      renderTreeKeepingScroll();
    }
    flushEditorToTabRecord();
    const tabs = collectOpenTabRecords();
    const files = [...new Set(tabs.map(({ rec }) => rec.abs))];
    const dirs = [];
    for (const [key] of state.dirCache) {
      // dirCache 的键是规范化路径；找回原始路径。
      const abs = originalDirPath(key);
      if (abs) dirs.push(abs);
    }
    const snap = await callTool('fs_snapshot', { files: files.slice(0, 200), dirs: dirs.slice(0, 500) });
    const byAbs = new Map((snap.files ?? []).map((f) => [pathKey(f.abs), f]));
    let tabsChanged = false;
    for (const { rec } of tabs) {
      const info = byAbs.get(pathKey(rec.abs));
      if (!info) continue;
      if (isActiveAbs(rec.abs) && state.selectedProjectId) {
        const sess = getCurrentProjectSession();
        if (sess?.tabs.includes(rec)) {
          await handleActiveFileSnapshot(info);
          continue;
        }
      }
      const before = rec.cache;
      handleInactiveTabSnapshot(rec, info);
      if (rec.cache !== before) tabsChanged = true;
    }
    if (tabsChanged) renderFileTabs();

    const changed = [];
    for (const dir of snap.dirs ?? []) {
      const key = dirKey(dir.abs);
      const prev = state.dirSignatures.get(key);
      if (prev === undefined) {
        if (dir.exists) state.dirSignatures.set(key, dir.signature);
        continue;
      }
      if (!dir.exists || prev !== dir.signature) changed.push(dir);
    }
    if (changed.length) await refreshChangedDirs(changed);
    // 外部的 git add / commit / checkout 不会改变文件内容，但会改变标记基准。
    if (state.openAbs && state.docKind === 'text') void gitGutter?.refresh();
  } catch {
    /* 服务端暂时不可用时下一轮再试 */
  } finally {
    state.fsPollBusy = false;
  }
}

function originalDirPath(key) {
  for (const group of state.groups ?? []) {
    for (const folder of group.folders ?? []) {
      if (dirKey(folder.folder) === key) return folder.folder;
    }
  }
  for (const entry of state.dirCache.values()) {
    for (const item of entry.items ?? []) {
      if (item.type === 'directory' && dirKey(item.abs) === key) return item.abs;
    }
  }
  return '';
}

function startFileSystemPolling() {
  if (state.fsPollTimer) clearInterval(state.fsPollTimer);
  state.fsPollTimer = setInterval(() => void pollFileSystem(), FS_POLL_INTERVAL_MS);
  setTimeout(() => void pollFileSystem(), 300);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void pollFileSystem();
  });
  window.addEventListener('focus', () => void pollFileSystem());
}

/* --------------------------------------------------------- conflict UI */

function ensureExternalChangeBar() {
  let bar = document.getElementById('externalChangeBar');
  if (bar) return bar;
  bar = document.createElement('div');
  bar.id = 'externalChangeBar';
  bar.className = 'external-change-bar hidden';
  bar.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.className = 'external-change-text';
  bar.append(text);
  for (const [act, label] of [['compare', '比较'], ['reload', '重新加载磁盘内容'], ['recreate', '重新创建文件']]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.act = act;
    btn.textContent = label;
    btn.addEventListener('click', () => void onExternalBarAction(act));
    bar.append(btn);
  }
  const anchor = el.fileTabsBar || document.getElementById('code');
  anchor.parentNode.insertBefore(bar, anchor.nextSibling);
  return bar;
}

function updateExternalChangeBar() {
  const bar = ensureExternalChangeBar();
  const abs = state.openAbs;
  const show = Boolean(abs) && (state.conflicted || state.diskMissing) && state.docKind === 'text';
  bar.classList.toggle('hidden', !show);
  if (!show) return;
  const text = bar.querySelector('.external-change-text');
  const missing = state.diskMissing;
  if (missing && state.dirty) {
    text.textContent = '「' + basename(abs) + '」已在磁盘上被删除。你的未保存修改仍保留在这里。';
  } else if (missing) {
    text.textContent = '「' + basename(abs) + '」已在磁盘上被删除。这里保留的是删除前的内容。';
  } else {
    text.textContent = '「' + basename(abs) + '」已被其他程序修改。你的未保存修改已保留，保存时可以选择如何处理。';
  }
  bar.querySelector('[data-act="compare"]').classList.toggle('hidden', missing);
  bar.querySelector('[data-act="recreate"]').classList.toggle('hidden', !missing);
  bar.querySelector('[data-act="reload"]').textContent = missing ? '关闭提示' : '重新加载磁盘内容';
}

async function onExternalBarAction(act) {
  const abs = state.openAbs;
  if (!abs) return;
  if (act === 'compare') {
    await openConflictCompare(abs, editorValue());
    return;
  }
  if (act === 'recreate') {
    await overwriteDiskWithLocal(abs, editorValue(), { recreate: true });
    return;
  }
  if (state.diskMissing) {
    state.diskMissing = false;
    updateExternalChangeBar();
    return;
  }
  if (state.dirty) {
    const ok = await confirmDiscardUnsaved(basename(abs));
    if (!ok) return;
    state.dirty = false;
  }
  state.conflicted = false;
  await reloadActiveFromDisk({ quiet: true });
  setStatus(abs + ' · 已重新加载磁盘内容');
}

let conflictDiffEditor = null;

async function openConflictCompare(abs, localText) {
  let disk;
  try {
    disk = await callTool('read_file', { abs, preview: true });
  } catch (error) {
    toast(error.message || '无法读取磁盘上的文件');
    return;
  }
  if (disk.kind === 'binary' || typeof disk.content !== 'string') {
    toast('磁盘上的文件已不是文本，无法比较。');
    return;
  }
  let overlay = document.getElementById('conflictCompareOverlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'conflictCompareOverlay';
    overlay.className = 'conflict-compare-overlay hidden';
    overlay.innerHTML = '<div class="conflict-compare-panel" role="dialog" aria-modal="true">'
      + '<div class="conflict-compare-head"><strong class="conflict-compare-title"></strong>'
      + '<span>左侧：磁盘上的内容 · 右侧：这里的内容（只读比较）</span></div>'
      + '<div class="conflict-compare-body"></div>'
      + '<div class="conflict-compare-actions"></div></div>';
    document.body.append(overlay);
  }
  overlay.querySelector('.conflict-compare-title').textContent = '比较 · ' + basename(abs);
  const body = overlay.querySelector('.conflict-compare-body');
  conflictDiffEditor?.dispose();
  conflictDiffEditor = monaco.editor.createDiffEditor(body, {
    readOnly: true,
    originalEditable: false,
    automaticLayout: true,
    renderSideBySide: true,
  });
  const language = codeEditor?.getModel?.()?.getLanguageId?.() || 'plaintext';
  const original = monaco.editor.createModel(disk.content, undefined);
  const modified = monaco.editor.createModel(localText, undefined);
  conflictDiffEditor.setModel({ original, modified });
  const actions = overlay.querySelector('.conflict-compare-actions');
  actions.replaceChildren();
  const close = () => {
    overlay.classList.add('hidden');
    const model = conflictDiffEditor?.getModel();
    conflictDiffEditor?.dispose();
    conflictDiffEditor = null;
    model?.original?.dispose();
    model?.modified?.dispose();
  };
  const addBtn = (label, fn, primary = false) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (primary) b.className = 'primary';
    b.addEventListener('click', fn);
    actions.append(b);
  };
  if (isActiveAbs(abs) && state.dirty) {
    addBtn('使用磁盘上的内容', async () => {
      close();
      state.dirty = false;
      state.conflicted = false;
      await reloadActiveFromDisk({ quiet: true });
    });
    addBtn('用这里的内容覆盖磁盘', async () => {
      close();
      await overwriteDiskWithLocal(abs, editorValue());
    }, true);
  }
  addBtn('关闭', close);
  overlay.classList.remove('hidden');
}

async function overwriteDiskWithLocal(abs, content, { recreate = false } = {}) {
  try {
    const doc = await callTool('save_file', {
      abs,
      content,
      expectedVersion: state.version || '0'.repeat(64),
      force: true,
    });
    if (isActiveAbs(abs)) {
      state.version = doc.version;
      state.diskStamp = doc.version;
      state.dirty = editorValue() !== content;
      state.conflicted = false;
      state.diskMissing = false;
      state.imageCache.delete(pathKey(doc.abs));
      lspController?.onSaved(doc.abs, content);
      el.save.disabled = !state.dirty;
      refreshFileStateLabel();
      setStatus(doc.abs + ' · ' + (recreate ? '已重新创建' : '已覆盖保存'));
      flushEditorToTabRecord();
      renderFileTabs();
      updateExternalChangeBar();
      await refreshGitForOpenFile().catch(() => {});
    } else {
      for (const { rec } of collectOpenTabRecords()) {
        if (!pathEquals(rec.abs, abs) || !rec.cache) continue;
        rec.cache.version = doc.version;
        rec.cache.dirty = (rec.cache.text ?? '') !== content;
        rec.cache.conflicted = false;
      }
      state.tabMissing?.delete(pathKey(abs));
      renderFileTabs();
    }
    return true;
  } catch (error) {
    toast(error.message || '保存失败');
    return false;
  }
}

/**
 * 保存时发现磁盘版本不同（或文件已删除）：不静默覆盖，让用户选择。
 * 返回 true 表示冲突已处理（已覆盖或已载入磁盘内容）。
 */
async function resolveSaveConflict(abs, localText, errorMessage) {
  if (state.conflictDialogOpen) return false;
  state.conflictDialogOpen = true;
  try {
    let missing = /不存在/.test(errorMessage || '');
    let diskVersion = '';
    try {
      const snap = await callTool('fs_snapshot', { files: [abs] });
      const info = snap.files?.[0];
      missing = !info?.exists;
      diskVersion = info?.version || '';
    } catch {
      /* 用错误信息判断 */
    }
    if (isActiveAbs(abs)) {
      state.conflicted = true;
      state.diskMissing = missing;
      updateExternalChangeBar();
    }
    const name = basename(abs);
    const choice = await showChoiceDialog(missing
      ? {
        title: '无法保存：文件已在磁盘上被删除',
        message: '「' + name + '」在你编辑期间被删除或移动。可以用这里的内容重新创建它。',
        actions: [
          { label: '重新创建文件', value: 'overwrite', primary: true },
          { label: '取消', value: null },
        ],
      }
      : {
        title: '无法保存：磁盘上的文件已被修改',
        message: '「' + name + '」在你编辑期间被其他程序修改。为避免覆盖外部修改，本次没有保存。你可以先比较两边的内容，再决定保留哪一份。',
        actions: [
          { label: '比较', value: 'compare', primary: true },
          { label: '用我的内容覆盖', value: 'overwrite' },
          { label: '放弃我的修改，载入磁盘内容', value: 'reload' },
          { label: '取消', value: null },
        ],
      });
    if (choice === 'compare') {
      await openConflictCompare(abs, localText);
      return false;
    }
    if (choice === 'overwrite') {
      return await overwriteDiskWithLocal(abs, localText, { recreate: missing });
    }
    if (choice === 'reload') {
      if (isActiveAbs(abs)) {
        state.dirty = false;
        state.conflicted = false;
        await reloadActiveFromDisk({ quiet: true });
      } else {
        for (const { rec } of collectOpenTabRecords()) {
          if (pathEquals(rec.abs, abs)) rec.cache = null;
        }
      }
      return true;
    }
    if (isActiveAbs(abs)) {
      setFileState(name + (missing ? ' · 已在磁盘上删除' : ' · 外部修改冲突'), 'error');
      setStatus('未保存 · 磁盘上的文件已变化');
    }
    void diskVersion;
    return false;
  } finally {
    state.conflictDialogOpen = false;
  }
}

function isSaveConflictError(message) {
  return /外部修改|不存在/.test(message || '');
}

void boot();
