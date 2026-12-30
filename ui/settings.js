/**
 * Plugin appearance settings: UI font, sizes, theme, density, editor and
 * terminal preferences.
 *
 * Everything is stored in localStorage (same origin as the panel iframe) and
 * applied by writing CSS variables on <html>. Antigravity injects its own
 * variables inline on the same element, so `applyAppearance()` must be called
 * again after every host-context update — otherwise a forced light/dark theme
 * would be silently replaced by the host palette.
 */

import { icon, iconEl } from './icons.js';
import { ICON_SET_IDS } from './icon-sets.js';

const STORAGE_KEY = ['sidebench', 'settings', 'v1'].join('.');

const CJK =
  '"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Hiragino Sans GB", sans-serif';

export const UI_FONTS = {
  'google-sans-flex': `"Google Sans Text", "Google Sans", "Google Sans Flex", "Segoe UI", ${CJK}`,
  'segoe-ui': `"Segoe UI", ${CJK}`,
  'microsoft-yahei': `"Microsoft YaHei", "Segoe UI", sans-serif`,
  'system-sans': `ui-sans-serif, system-ui, -apple-system, "Segoe UI", ${CJK}`,
  'follow-host': '',
};

export const MONO_FONTS = {
  'google-sans-code': '"Google Sans Code", "Cascadia Mono", "Cascadia Code", Consolas, monospace',
  'cascadia-mono': '"Cascadia Mono", "Cascadia Code", Consolas, monospace',
  consolas: 'Consolas, "Cascadia Mono", monospace',
  'jetbrains-mono': '"JetBrainsMono NFM", "JetBrains Mono", "Cascadia Mono", Consolas, monospace',
  'follow-host': '',
};

export const DEFAULTS = {
  version: 1,
  updatedAt: 0,
  uiFont: 'google-sans-flex',
  codeFont: 'google-sans-code',
  uiFontSize: null, // null = follow Antigravity
  codeFontSize: null, // null = follow UI size
  density: 'standard', // compact | standard | comfortable
  theme: 'follow', // follow | light | dark
  iconTheme: 'material', // one of ICON_SET_IDS
  iconContrast: 3.2, // light-mode tint target, contrast against white
  editor: {
    wordWrap: false,
    minimap: false,
    tabSize: 2,
    ligatures: false,
  },
  terminal: {
    theme: 'follow', // follow | light | dark
    fontMode: 'windows-terminal', // windows-terminal | custom
    fontFace: 'google-sans-code',
    fontSize: null, // null = follow Windows Terminal
  },
  disabledProjectIds: [], // 项目选择：在 sidebench 中取消勾选的 Antigravity 项目 ID
};

const LIMITS = {
  uiFontSize: [11, 18],
  codeFontSize: [10, 20],
  terminalFontSize: [9, 24],
};

const UI_FONT_OPTIONS = [
  ['google-sans-flex', 'Google Sans（推荐）'],
  ['follow-host', '跟随 Antigravity'],
  ['segoe-ui', 'Segoe UI'],
  ['microsoft-yahei', '微软雅黑'],
  ['system-sans', '系统无衬线'],
];

const MONO_FONT_OPTIONS = [
  ['google-sans-code', 'Google Sans Code（推荐）'],
  ['cascadia-mono', 'Cascadia Mono'],
  ['consolas', 'Consolas'],
  ['jetbrains-mono', 'JetBrains Mono'],
  ['follow-host', '跟随 Antigravity'],
];

const TERMINAL_FONT_OPTIONS = [
  ['windows-terminal', '跟随 Windows Terminal'],
  ['google-sans-code', 'Google Sans Code'],
  ['cascadia-mono', 'Cascadia Mono'],
  ['consolas', 'Consolas'],
  ['jetbrains-mono', 'JetBrains Mono'],
];

const uiFontFamily = (value) => UI_FONTS[value] || '';
const monoFontFamily = (value) => (value === 'windows-terminal' ? '' : MONO_FONTS[value] || '');

/** Light / dark palettes in the same GitHub-ish range the plugin already uses. */
const PALETTE = {
  light: {
    '--fg': '#1f2328',
    '--fg-soft': '#59636e',
    '--fg-mute': '#6e7781',
    '--bg': '#ffffff',
    '--bg-hover': '#f6f8fa',
    '--bg-active': '#eaeef2',
    '--bg-inverse': '#1f2328',
    '--line': '#d1d9e0',
    '--line-soft': '#e6eaef',
    '--ok': '#1a7f37',
    '--warn': '#9a6700',
    '--err': '#cf222e',
    '--ring': '#0969da',
    '--accent-fg': '#ffffff',
    '--color-scrim': 'rgba(31, 35, 40, .42)',
  },
  dark: {
    '--fg': '#e6edf3',
    '--fg-soft': '#9198a1',
    '--fg-mute': '#7d8590',
    '--bg': '#0d1117',
    '--bg-hover': '#151b23',
    '--bg-active': '#1e252e',
    '--bg-inverse': '#e6edf3',
    '--line': '#30363d',
    '--line-soft': '#21262d',
    '--ok': '#3fb950',
    '--warn': '#d29922',
    '--err': '#f85149',
    '--ring': '#4184e4',
    '--accent-fg': '#ffffff',
    '--color-scrim': 'rgba(1, 4, 9, .6)',
  },
};

/* ------------------------------------------------------------------ terminal */

/**
 * xterm未解析var()，终端配色必须是具体颜色值，因此按主题维护两套 ANSI 色板。
 * 浅色沿用 GitHub Light，深色沿用 GitHub Dark，与插件界面同一色系。
 */
export const TERMINAL_PALETTE = {
  light: {
    background: '#ffffff',
    foreground: '#1f2328',
    cursor: '#1f2328',
    cursorAccent: '#ffffff',
    selectionBackground: 'rgba(9, 105, 218, .22)',
    black: '#24292f',
    red: '#cf222e',
    green: '#116329',
    yellow: '#7d4e00',
    blue: '#0969da',
    magenta: '#8250df',
    cyan: '#1b7c83',
    white: '#6e7781',
    brightBlack: '#57606a',
    brightRed: '#a40e26',
    brightGreen: '#1a7f37',
    brightYellow: '#976a00',
    brightBlue: '#218bff',
    brightMagenta: '#a475f9',
    brightCyan: '#3192aa',
    brightWhite: '#8c959f',
  },
  dark: {
    background: '#0d1117',
    foreground: '#e6edf3',
    cursor: '#e6edf3',
    cursorAccent: '#0d1117',
    selectionBackground: 'rgba(65, 132, 228, .34)',
    black: '#484f58',
    red: '#ff7b72',
    green: '#3fb950',
    yellow: '#d29922',
    blue: '#58a6ff',
    magenta: '#bc8cff',
    cyan: '#39c5cf',
    white: '#b1bac4',
    brightBlack: '#6e7681',
    brightRed: '#ffa198',
    brightGreen: '#56d364',
    brightYellow: '#e3b341',
    brightBlue: '#79c0ff',
    brightMagenta: '#d2a8ff',
    brightCyan: '#56d4dd',
    brightWhite: '#f0f6fc',
  },
};

let state = null;
let lastHostTheme = '';
let probeEl = null;
let storageBridge = null;
let persistReporter = null;
let iconPreviewHandler = null;

const clone = (value) => JSON.parse(JSON.stringify(value));

function clamp(value, [min, max]) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function normalize(raw) {
  const base = clone(DEFAULTS);
  if (!raw || typeof raw !== 'object') return base;
  base.updatedAt = Number(raw.updatedAt) || 0;
  if (raw.uiFont in UI_FONTS) base.uiFont = raw.uiFont;
  if (raw.codeFont in MONO_FONTS) base.codeFont = raw.codeFont;
  base.uiFontSize = raw.uiFontSize == null ? null : clamp(raw.uiFontSize, LIMITS.uiFontSize);
  base.codeFontSize = raw.codeFontSize == null ? null : clamp(raw.codeFontSize, LIMITS.codeFontSize);
  if (['compact', 'standard', 'comfortable'].includes(raw.density)) base.density = raw.density;
  if (['follow', 'light', 'dark'].includes(raw.theme)) base.theme = raw.theme;
  if (ICON_SET_IDS.includes(raw.iconTheme)) base.iconTheme = raw.iconTheme;
  const iconContrast = Number(raw.iconContrast);
  if (Number.isFinite(iconContrast)) {
    base.iconContrast = Math.min(5.5, Math.max(1.4, Math.round(iconContrast * 10) / 10));
  }
  const ed = raw.editor || {};
  base.editor.wordWrap = ed.wordWrap === true;
  base.editor.minimap = ed.minimap === true;
  base.editor.tabSize = Number(ed.tabSize) === 4 ? 4 : 2;
  base.editor.ligatures = ed.ligatures === true;
  const term = raw.terminal || {};
  if (['follow', 'light', 'dark'].includes(term.theme)) base.terminal.theme = term.theme;
  base.terminal.fontMode = term.fontMode === 'custom' ? 'custom' : 'windows-terminal';
  if (term.fontFace in MONO_FONTS && term.fontFace !== 'follow-host') base.terminal.fontFace = term.fontFace;
  base.terminal.fontSize = term.fontSize == null ? null : clamp(term.fontSize, LIMITS.terminalFontSize);
  base.disabledProjectIds = normalizeDisabledProjectIds(raw.disabledProjectIds);
  return base;
}

export function normalizeDisabledProjectIds(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  const seen = new Set();
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const id = String(item).trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function getSettings() {
  if (!state) loadSettings();
  return state;
}

export function loadSettings() {
  let raw = null;
  try {
    raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  } catch {
    raw = null;
  }
  state = normalize(raw);
  return state;
}

export function saveSettings(next) {
  // 外观设置的草稿是打开设置时的快照；项目选择是即时保存的，不能被旧草稿覆盖。
  const liveDisabled = state ? normalizeDisabledProjectIds(state.disabledProjectIds) : null;
  state = normalize(next);
  if (liveDisabled) state.disabledProjectIds = liveDisabled;
  state.updatedAt = Date.now();
  writeLocal(state);
  return state;
}

/** localStorage 只当缓存：沙箱 iframe 里它常常直接抛 SecurityError。 */
function writeLocal(value) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    /* 没有可用存储时忽略 */
  }
}

/**
 * 把真实的持久化通道（本地 MCP 服务的 settings_load / settings_save）接进来。
 */
export function bindSettingsStorage(bridge) {
  storageBridge = bridge || null;
}

/** 启动时从磁盘拉回设置；确实覆盖了内存中的值时返回 true。 */
export async function hydrateSettings() {
  if (!storageBridge?.load) return false;
  let remote = null;
  try {
    remote = await storageBridge.load();
  } catch {
    return false;
  }
  if (!remote || typeof remote !== 'object') return false;
  const local = getSettings();
  if ((Number(local.updatedAt) || 0) > (Number(remote.updatedAt) || 0)) {
    void persistSettings(local);
    return false;
  }
  state = normalize(remote);
  writeLocal(state);
  return true;
}

/** 写入本机设置文件；没有可用通道时视为成功（localStorage 就是存储）。 */
export async function persistSettings(value = getSettings()) {
  if (!storageBridge?.save) return true;
  try {
    await storageBridge.save(JSON.parse(JSON.stringify(value)));
    return true;
  } catch {
    return false;
  }
}

/** 项目选择即时保存：更新内存与本地缓存，返回新的设置对象。 */
export function setDisabledProjectIds(ids) {
  const s = getSettings();
  s.disabledProjectIds = normalizeDisabledProjectIds(ids);
  s.updatedAt = Date.now();
  writeLocal(s);
  return s;
}

export function getDisabledProjectIds() {
  return [...normalizeDisabledProjectIds(getSettings().disabledProjectIds)];
}

/* ------------------------------------------------------------------ sizing */

function hostPx(varName) {
  if (!probeEl) {
    probeEl = document.createElement('div');
    probeEl.setAttribute('aria-hidden', 'true');
    probeEl.style.cssText =
      'position:absolute;left:-9999px;top:-9999px;visibility:hidden;pointer-events:none;'
      + 'margin:0;padding:0;border:0;line-height:normal';
    (document.body || document.documentElement).appendChild(probeEl);
  }
  probeEl.style.fontSize = `var(${varName})`;
  const value = Number.parseFloat(getComputedStyle(probeEl).fontSize);
  probeEl.style.fontSize = '';
  return Number.isFinite(value) && value >= 8 && value <= 32 ? value : null;
}

export function hostBaseFontSize() {
  const fromVar = hostPx('--font-text-md-size');
  if (fromVar) return fromVar;
  const body = document.body ? Number.parseFloat(getComputedStyle(document.body).fontSize) : NaN;
  return Number.isFinite(body) && body >= 8 && body <= 32 ? body : 12;
}

export function resolvedUiFontSize() {
  const s = getSettings();
  return s.uiFontSize ?? hostBaseFontSize();
}

export function resolvedCodeFontSize() {
  const s = getSettings();
  return s.codeFontSize ?? resolvedUiFontSize();
}

export function getEditorOptions() {
  const e = getSettings().editor;
  return {
    wordWrap: e.wordWrap ? 'on' : 'off',
    minimap: { enabled: e.minimap },
    tabSize: e.tabSize,
    insertSpaces: true,
    fontLigatures: e.ligatures,
  };
}

/** Terminal font override; `fallback` comes from Windows Terminal. */
export function terminalFontOverride(fallback = {}) {
  const t = getSettings().terminal;
  if (t.fontMode !== 'custom') return null;
  return {
    family: MONO_FONTS[t.fontFace] || MONO_FONTS['google-sans-code'],
    size: t.fontSize ?? fallback.size ?? 12,
  };
}

/* ------------------------------------------------------------------ theme */

/** 界面实际生效的明暗：强制主题优先，其次是宿主主题，最后看系统偏好。 */
export function effectiveTheme() {
  const s = getSettings();
  if (s.theme === 'light' || s.theme === 'dark') return s.theme;
  if (lastHostTheme === 'light' || lastHostTheme === 'dark') return lastHostTheme;
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)')?.matches;
  return prefersDark ? 'dark' : 'light';
}

/** 终端实际生效的明暗：跟随界面，或在设置里单独指定。 */
export function effectiveTerminalTheme() {
  const t = getSettings().terminal;
  return t.theme === 'light' || t.theme === 'dark' ? t.theme : effectiveTheme();
}

export function terminalPalette() {
  return TERMINAL_PALETTE[effectiveTerminalTheme()];
}

/* ------------------------------------------------------------------ apply */

function setVar(name, value) {
  const root = document.documentElement;
  if (value) root.style.setProperty(name, value);
  else root.style.removeProperty(name);
}

function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'follow') {
    for (const name of Object.keys(PALETTE.dark)) root.style.removeProperty(name);
    if (lastHostTheme === 'light' || lastHostTheme === 'dark') {
      root.dataset.theme = lastHostTheme;
      root.style.colorScheme = lastHostTheme;
    }
    return;
  }
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  for (const [name, value] of Object.entries(PALETTE[theme])) root.style.setProperty(name, value);
}

/** Called from the host-context handler so "follow" can restore the host theme. */
export function noteHostTheme(theme) {
  if (theme === 'light' || theme === 'dark') lastHostTheme = theme;
}

export function applyAppearance() {
  const s = getSettings();
  const base = resolvedUiFontSize();
  const px = (v) => `${Math.round(v * 10) / 10}px`;

  setVar('--fs-md', px(base));
  setVar('--fs-sm', px(Math.max(9, base - 0.5)));
  setVar('--fs-xs', px(Math.max(9, base - 1)));
  setVar('--fs-lg', px(base + 1));
  setVar('--font', UI_FONTS[s.uiFont] || UI_FONTS[DEFAULTS.uiFont]);
  setVar('--mono', MONO_FONTS[s.codeFont] || MONO_FONTS[DEFAULTS.codeFont]);

  document.documentElement.dataset.density = s.density;
  applyTheme(s.theme);
}

/* ------------------------------------------------------------------ modal */

const els = {};
let selects = {};
let draft = null;
let applyHandler = null;
let terminalInfoGetter = null;
let openFlag = false;
let lastPreviewKey = '';
let customSelectsReady = false;

function getPath(obj, path) {
  return path.split('.').reduce((acc, key) => (acc == null ? acc : acc[key]), obj);
}

function setPath(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((acc, key) => acc[key], obj);
  target[last] = value;
}

function defaultFor(path) {
  return getPath(DEFAULTS, path);
}

function hostSizeText(path) {
  if (path === 'uiFontSize') return `自动 · ${Math.round(hostBaseFontSize())}px`;
  if (path === 'codeFontSize') {
    const base = draft?.uiFontSize ?? hostBaseFontSize();
    return `跟随界面 · ${Math.round(base)}px`;
  }
  if (path === 'terminal.fontSize') {
    const info = terminalInfoGetter?.();
    return `跟随终端 · ${Math.round(info?.size || 12)}px`;
  }
  return '自动';
}

function previewFonts() {
  const text = els.previewText;
  const code = els.previewCode;
  if (!text || !code || !draft) return;
  const key = `${draft.uiFont}|${draft.uiFontSize}|${draft.codeFont}|${draft.codeFontSize}`;
  if (lastPreviewKey && key !== lastPreviewKey) {
    for (const el of [text, code]) {
      el.classList.remove('preview-pulse');
      void el.offsetWidth;
      el.classList.add('preview-pulse');
    }
  }
  lastPreviewKey = key;
  text.style.fontFamily = UI_FONTS[draft.uiFont] || '';
  text.style.fontSize = `${draft.uiFontSize ?? hostBaseFontSize()}px`;
  code.style.fontFamily = MONO_FONTS[draft.codeFont] || '';
  code.style.fontSize = `${draft.codeFontSize ?? draft.uiFontSize ?? hostBaseFontSize()}px`;
}

function syncRangeFill(input) {
  if (!input || input.type !== 'range') return;
  const min = Number(input.min);
  const max = Number(input.max);
  const val = Number(input.value);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return;
  const pct = ((val - min) / (max - min)) * 100;
  input.style.setProperty('--fill', `${Math.min(100, Math.max(0, pct))}%`);
}

function updateSegThumb(group) {
  if (!group) return;
  const thumb = group.querySelector('.seg-thumb');
  if (!thumb) return;
  const active = group.querySelector('button[data-value][aria-pressed="true"]');
  if (!active) {
    group.classList.remove('has-thumb');
    return;
  }
  const groupRect = group.getBoundingClientRect();
  const activeRect = active.getBoundingClientRect();
  const width = activeRect.width;
  const x = activeRect.left - groupRect.left + group.scrollLeft;
  thumb.style.width = `${width}px`;
  thumb.style.transform = `translateX(${x}px)`;
  group.classList.add('has-thumb');
}

function updateAllSegThumbs() {
  if (!els.overlay) return;
  for (const group of els.overlay.querySelectorAll('.seg')) updateSegThumb(group);
}

function closeAllCustomSelects() {
  for (const ctrl of Object.values(selects)) ctrl?.close?.();
}

function setupCustomSelect(rootId, { options, fontFamily, onChange }) {
  const root = document.getElementById(rootId);
  if (!root) return null;
  const trigger = root.querySelector('.custom-select-trigger');
  const valueEl = root.querySelector('.custom-select-value');
  const menu = root.querySelector('.custom-select-menu');
  if (!trigger || !valueEl || !menu) return null;

  menu.innerHTML = '';
  const optionEls = options.map(([value, label], i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'custom-select-option';
    btn.role = 'option';
    btn.id = `${rootId}-opt-${i}`;
    btn.dataset.value = value;
    btn.setAttribute('aria-selected', 'false');
    const span = document.createElement('span');
    span.className = 'custom-select-option-label';
    span.textContent = label;
    const fam = fontFamily(value);
    if (fam) span.style.fontFamily = fam;
    btn.append(span, iconEl('check', 'custom-select-check'));
    menu.appendChild(btn);
    return btn;
  });

  let currentValue = '';
  let activeIndex = -1;
  let open = false;

  const labelFor = (value) => options.find(([v]) => v === value)?.[1] || '';

  const setActive = (index) => {
    activeIndex = index;
    for (let i = 0; i < optionEls.length; i++) {
      optionEls[i].classList.toggle('is-active', i === index);
    }
    if (index >= 0 && optionEls[index]) {
      menu.setAttribute('aria-activedescendant', optionEls[index].id);
      optionEls[index].scrollIntoView({ block: 'nearest' });
    } else {
      menu.removeAttribute('aria-activedescendant');
    }
  };

  const positionMenu = () => {
    root.classList.remove('is-up');
    const body = els.overlay?.querySelector('.settings-body');
    if (!body) return;
    const menuHeight = Math.min(menu.scrollHeight, 240);
    const triggerRect = trigger.getBoundingClientRect();
    const bodyRect = body.getBoundingClientRect();
    const spaceBelow = bodyRect.bottom - triggerRect.bottom;
    const spaceAbove = triggerRect.top - bodyRect.top;
    if (spaceBelow < menuHeight + 12 && spaceAbove > spaceBelow) root.classList.add('is-up');
  };

  const close = () => {
    if (!open) return;
    open = false;
    root.classList.remove('open');
    root.classList.remove('is-up');
    trigger.setAttribute('aria-expanded', 'false');
    setActive(-1);
  };

  const openMenu = () => {
    closeAllCustomSelects();
    open = true;
    root.classList.add('open');
    trigger.setAttribute('aria-expanded', 'true');
    positionMenu();
    const selectedIndex = optionEls.findIndex((el) => el.dataset.value === currentValue);
    setActive(selectedIndex >= 0 ? selectedIndex : 0);
  };

  const pick = (value) => {
    if (value === currentValue) {
      close();
      return;
    }
    currentValue = value;
    onChange?.(value);
    close();
  };

  const setValue = (value) => {
    currentValue = value;
    const label = labelFor(value);
    valueEl.textContent = label;
    const fam = fontFamily(value);
    valueEl.style.fontFamily = fam || '';
    for (const el of optionEls) {
      const selected = el.dataset.value === value;
      el.setAttribute('aria-selected', String(selected));
      el.classList.toggle('is-selected', selected);
    }
  };

  const getValue = () => currentValue;

  trigger.addEventListener('click', () => {
    if (open) close();
    else openMenu();
  });

  trigger.addEventListener('keydown', (event) => {
    const { key } = event;
    if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ' || key === 'Home' || key === 'End') {
      event.preventDefault();
    }
    if (!open && (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ')) {
      openMenu();
      return;
    }
    if (!open) return;
    if (key === 'Escape') {
      close();
      return;
    }
    if (key === 'ArrowDown') setActive(Math.min(optionEls.length - 1, activeIndex < 0 ? 0 : activeIndex + 1));
    else if (key === 'ArrowUp') setActive(Math.max(0, activeIndex < 0 ? 0 : activeIndex - 1));
    else if (key === 'Home') setActive(0);
    else if (key === 'End') setActive(optionEls.length - 1);
    else if (key === 'Enter' || key === ' ') {
      if (activeIndex >= 0 && optionEls[activeIndex]) pick(optionEls[activeIndex].dataset.value);
    }
  });

  menu.addEventListener('pointerdown', (event) => event.preventDefault());
  menu.addEventListener('pointerleave', () => setActive(-1));
  for (let i = 0; i < optionEls.length; i++) {
    const el = optionEls[i];
    el.addEventListener('click', () => pick(el.dataset.value));
    el.addEventListener('pointerenter', () => setActive(i));
  }

  document.addEventListener('pointerdown', (event) => {
    if (!open) return;
    if (root.contains(/** @type {Node} */ (event.target))) return;
    close();
  });

  return { setValue, getValue, open: openMenu, close, trigger, root };
}

function initCustomSelects() {
  if (customSelectsReady) return;
  customSelectsReady = true;
  selects.uiFont = setupCustomSelect('setUiFont', {
    options: UI_FONT_OPTIONS,
    fontFamily: uiFontFamily,
    onChange: (value) => {
      draft.uiFont = value;
      syncControls();
    },
  });
  selects.codeFont = setupCustomSelect('setCodeFont', {
    options: MONO_FONT_OPTIONS,
    fontFamily: monoFontFamily,
    onChange: (value) => {
      draft.codeFont = value;
      syncControls();
    },
  });
  selects.terminalFont = setupCustomSelect('setTerminalFont', {
    options: TERMINAL_FONT_OPTIONS,
    fontFamily: monoFontFamily,
    onChange: (value) => {
      if (value === 'windows-terminal') {
        draft.terminal.fontMode = 'windows-terminal';
        draft.terminal.fontSize = null;
      } else {
        draft.terminal.fontMode = 'custom';
        draft.terminal.fontFace = value;
      }
      syncControls();
    },
  });
}

function updateValueLabel(path, input, label) {
  if (!label) return;
  const value = getPath(draft, path);
  label.textContent = value == null ? hostSizeText(path) : `${value}px`;
  if (path === 'terminal.fontSize' && input) input.disabled = draft.terminal.fontMode !== 'custom';
}

function settingsEqual(a, b) {
  const left = normalize(clone(a));
  const right = normalize(clone(b));
  left.updatedAt = 0;
  right.updatedAt = 0;
  return JSON.stringify(left) === JSON.stringify(right);
}

function syncApplyButton() {
  if (!els.apply || !draft) return;
  const dirty = !settingsEqual(draft, getSettings());
  els.apply.disabled = !dirty;
}

function syncResetButtons() {
  for (const btn of document.querySelectorAll('[data-reset]')) {
    const path = btn.dataset.reset;
    const def = defaultFor(path);
    btn.disabled = getPath(draft, path) === def;
  }
}

function syncControls() {
  const s = draft;
  if (!els.overlay || !s) return;

  selects.uiFont?.setValue(s.uiFont);
  selects.codeFont?.setValue(s.codeFont);
  selects.terminalFont?.setValue(s.terminal.fontMode === 'custom' ? s.terminal.fontFace : 'windows-terminal');

  els.uiFontSize.value = String(s.uiFontSize ?? Math.round(hostBaseFontSize()));
  els.codeFontSize.value = String(s.codeFontSize ?? Math.round(s.uiFontSize ?? hostBaseFontSize()));
  els.terminalFontSize.value = String(s.terminal.fontSize ?? Math.round(terminalInfoGetter?.()?.size || 12));
  updateValueLabel('uiFontSize', els.uiFontSize, els.uiFontSizeValue);
  updateValueLabel('codeFontSize', els.codeFontSize, els.codeFontSizeValue);
  updateValueLabel('terminal.fontSize', els.terminalFontSize, els.terminalFontSizeValue);
  syncRangeFill(els.uiFontSize);
  syncRangeFill(els.codeFontSize);
  syncRangeFill(els.terminalFontSize);
  syncRangeFill(els.iconContrast);

  for (const btn of els.densityGroup.querySelectorAll('button[data-value]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.value === s.density));
  }
  for (const btn of els.themeGroup.querySelectorAll('button[data-value]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.value === s.theme));
  }
  for (const btn of els.iconThemeGroup.querySelectorAll('button[data-value]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.value === s.iconTheme));
  }
  els.iconContrast.value = String(s.iconContrast);
  if (els.iconContrastValue) els.iconContrastValue.textContent = `${s.iconContrast.toFixed(1)}:1`;
  for (const btn of els.terminalThemeGroup.querySelectorAll('button[data-value]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.value === s.terminal.theme));
  }
  for (const btn of els.tabSizeGroup.querySelectorAll('button[data-value]')) {
    btn.setAttribute('aria-pressed', String(Number(btn.dataset.value) === s.editor.tabSize));
  }
  els.wordWrap.setAttribute('aria-pressed', String(s.editor.wordWrap));
  els.minimap.setAttribute('aria-pressed', String(s.editor.minimap));
  els.ligatures.setAttribute('aria-pressed', String(s.editor.ligatures));

  els.terminalFontSize.disabled = s.terminal.fontMode !== 'custom';

  previewFonts();
  syncResetButtons();
  syncApplyButton();
  requestAnimationFrame(updateAllSegThumbs);
}

function cacheEls() {
  const byId = (id) => document.getElementById(id);
  els.overlay = byId('settingsOverlay');
  els.uiFontSize = byId('setUiFontSize');
  els.uiFontSizeValue = byId('setUiFontSizeValue');
  els.codeFontSize = byId('setCodeFontSize');
  els.codeFontSizeValue = byId('setCodeFontSizeValue');
  els.terminalFontSize = byId('setTerminalFontSize');
  els.terminalFontSizeValue = byId('setTerminalFontSizeValue');
  els.densityGroup = byId('setDensity');
  els.themeGroup = byId('setTheme');
  els.iconThemeGroup = byId('setIconTheme');
  els.iconContrast = byId('setIconContrast');
  els.iconContrastValue = byId('setIconContrastValue');
  els.terminalThemeGroup = byId('setTerminalTheme');
  els.tabSizeGroup = byId('setTabSize');
  els.wordWrap = byId('setWordWrap');
  els.minimap = byId('setMinimap');
  els.ligatures = byId('setLigatures');
  els.previewText = byId('settingsPreviewText');
  els.previewCode = byId('settingsPreviewCode');
  els.body = els.overlay?.querySelector('.settings-body') || null;
  els.apply = byId('settingsApply');
  els.cancel = byId('settingsCancel');
  els.close = byId('settingsClose');
  initCustomSelects();
}

function bindControls() {
  els.uiFontSize.addEventListener('input', () => {
    draft.uiFontSize = clamp(els.uiFontSize.value, LIMITS.uiFontSize);
    syncRangeFill(els.uiFontSize);
    syncControls();
  });
  els.codeFontSize.addEventListener('input', () => {
    draft.codeFontSize = clamp(els.codeFontSize.value, LIMITS.codeFontSize);
    syncRangeFill(els.codeFontSize);
    syncControls();
  });
  els.terminalFontSize.addEventListener('input', () => {
    draft.terminal.fontSize = clamp(els.terminalFontSize.value, LIMITS.terminalFontSize);
    syncRangeFill(els.terminalFontSize);
    syncControls();
  });

  const segBind = (group, onPick) => {
    group.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-value]');
      if (!btn) return;
      onPick(btn.dataset.value);
      syncControls();
    });
  };
  segBind(els.densityGroup, (value) => {
    draft.density = value;
  });
  segBind(els.themeGroup, (value) => {
    draft.theme = value;
  });
  segBind(els.iconThemeGroup, (value) => {
    draft.iconTheme = value;
    iconPreviewHandler?.(draft.iconTheme, draft.iconContrast);
  });
  els.iconContrast.addEventListener('input', () => {
    draft.iconContrast = Math.min(5.5, Math.max(1.4, Math.round(Number(els.iconContrast.value) * 10) / 10));
    syncRangeFill(els.iconContrast);
    syncControls();
    iconPreviewHandler?.(draft.iconTheme, draft.iconContrast);
  });
  segBind(els.terminalThemeGroup, (value) => {
    draft.terminal.theme = value;
  });
  segBind(els.tabSizeGroup, (value) => {
    draft.editor.tabSize = Number(value) === 4 ? 4 : 2;
  });

  const switchBind = (node, path) => {
    node.addEventListener('click', () => {
      setPath(draft, path, !getPath(draft, path));
      syncControls();
    });
  };
  switchBind(els.wordWrap, 'editor.wordWrap');
  switchBind(els.minimap, 'editor.minimap');
  switchBind(els.ligatures, 'editor.ligatures');

  for (const btn of document.querySelectorAll('[data-reset]')) {
    if (!btn.querySelector('svg')) btn.innerHTML = icon('undo-2');
    btn.addEventListener('click', () => {
      const path = btn.dataset.reset;
      if (path === 'terminal.fontMode') {
        draft.terminal.fontMode = DEFAULTS.terminal.fontMode;
        draft.terminal.fontFace = DEFAULTS.terminal.fontFace;
        draft.terminal.fontSize = DEFAULTS.terminal.fontSize;
      } else {
        setPath(draft, path, defaultFor(path));
      }
      syncControls();
    });
  }

  const tablist = els.overlay.querySelector('.settings-nav');
  tablist?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-settings-tab]');
    if (!btn) return;
    setSettingsTab(btn.dataset.settingsTab);
  });
  tablist?.addEventListener('keydown', (event) => {
    const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const tabs = [...tablist.querySelectorAll('[data-settings-tab]')];
    const index = tabs.findIndex((t) => t.dataset.settingsTab === activeSettingsTab);
    if (index < 0) return;
    event.preventDefault();
    let next = index;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    setSettingsTab(tabs[next].dataset.settingsTab, { focusTab: true });
  });

  els.apply?.addEventListener('click', async () => {
    if (els.apply.disabled || !draftHasChanges()) return;
    closeAllCustomSelects();
    const saved = saveSettings(draft);
    applyAppearance();
    applyHandler?.(saved);
    closeSettings(true);
    const persisted = await persistSettings(saved);
    persistReporter?.(persisted);
  });
  els.cancel?.addEventListener('click', () => closeSettings(false));
  els.close?.addEventListener('click', () => closeSettings(false));
  els.overlay?.addEventListener('click', (event) => {
    if (event.target === els.overlay) closeSettings(false);
  });
  document.addEventListener('keydown', (event) => {
    if (!openFlag) return;
    if (event.key === 'Escape') {
      const openSelect = document.querySelector('.custom-select.open');
      if (openSelect) {
        event.preventDefault();
        event.stopPropagation();
        closeAllCustomSelects();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      closeSettings(false);
    }
  }, true);

  window.addEventListener('resize', () => {
    if (!openFlag) return;
    requestAnimationFrame(updateAllSegThumbs);
  });
}

function draftHasChanges() {
  return draft ? !settingsEqual(draft, getSettings()) : false;
}

const SETTINGS_TABS = {
  projects: { title: '项目', sub: '选择要在 sidebench 中显示和使用的 Antigravity 项目' },
  appearance: { title: '外观', sub: '字体、字号、主题与界面显示' },
  editor: { title: '编辑器', sub: '换行、小地图、缩进与字体连字' },
  terminal: { title: '终端', sub: '终端的主题、字体与字号' },
  languageServers: { title: '语言服务器', sub: '安装、关闭或开启 sidebench 使用的语言服务器' },
};
let activeSettingsTab = 'appearance';

/** 切换设置分类。只改变显示，不影响任何设置值。 */
export function setSettingsTab(tab, { focusTab = false } = {}) {
  const key = Object.hasOwn(SETTINGS_TABS, tab) ? tab : 'appearance';
  activeSettingsTab = key;
  if (!els.overlay) return;
  closeAllCustomSelects();
  const dialog = els.overlay.querySelector('.settings-dialog');
  if (dialog) dialog.dataset.settingsActive = key;
  for (const btn of els.overlay.querySelectorAll('[data-settings-tab]')) {
    const on = btn.dataset.settingsTab === key;
    btn.setAttribute('aria-selected', String(on));
    btn.tabIndex = on ? 0 : -1;
    if (on && focusTab) btn.focus();
  }
  for (const pane of els.overlay.querySelectorAll('[data-settings-pane]')) {
    pane.hidden = pane.dataset.settingsPane !== key;
  }
  const title = document.getElementById('settingsTitle');
  const sub = document.getElementById('settingsSub');
  if (title) title.textContent = SETTINGS_TABS[key].title;
  if (sub) sub.textContent = SETTINGS_TABS[key].sub;
  if (els.body) els.body.scrollTop = 0;
  // 隐藏面板里的分段控件量不到尺寸，显示后再重新计算滑块位置。
  requestAnimationFrame(updateAllSegThumbs);
}

export function openSettings(options = {}) {
  if (!els.overlay) return;
  lastPreviewKey = '';
  draft = clone(getSettings());
  openFlag = true;
  syncControls();
  const tab = options && typeof options === 'object' && options.tab ? options.tab : 'appearance';
  setSettingsTab(tab);
  els.overlay.classList.remove('hidden');
  requestAnimationFrame(() => {
    updateAllSegThumbs();
    if (activeSettingsTab === 'appearance') selects.uiFont?.trigger?.focus();
    else els.overlay.querySelector(`[data-settings-tab="${activeSettingsTab}"]`)?.focus();
  });
}

export function closeSettings(applied) {
  openFlag = false;
  closeAllCustomSelects();
  els.overlay?.classList.add('hidden');
  if (!applied) {
    draft = null;
    // 未应用就关闭：把预览过的图标恢复成已保存的设置。
    const saved = getSettings();
    iconPreviewHandler?.(saved.iconTheme, saved.iconContrast);
  }
}

export function initSettingsPanel({ onApply, getTerminalInfo, onPersistResult, onPreviewIcons } = {}) {
  applyHandler = onApply || null;
  terminalInfoGetter = getTerminalInfo || null;
  persistReporter = onPersistResult || null;
  iconPreviewHandler = onPreviewIcons || null;
  cacheEls();
  if (!els.overlay) return;
  if (!els.overlay.dataset.bound) {
    els.overlay.dataset.bound = '1';
    bindControls();
  }
  els.overlay.classList.add('hidden');
}
