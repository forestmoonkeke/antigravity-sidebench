/**
 * 全局统一的弹跳方块加载动画（与 shell.html 中 .bounce-cube-loader 样式配套）。
 */

/**
 * @param {{ small?: boolean, tag?: keyof HTMLElementTagNameMap }} [opts]
 * @returns {HTMLElement}
 */
export function bounceCubeLoader(opts = {}) {
  const tag = opts.tag || 'span';
  const el = document.createElement(tag);
  el.className = opts.small
    ? 'bounce-cube-loader bounce-cube-loader--sm'
    : 'bounce-cube-loader';
  el.setAttribute('aria-hidden', 'true');
  return el;
}

/**
 * 小号加载器 + 文案，用于列表空态、历史面板等。
 * @param {string} text
 * @param {{ small?: boolean, className?: string }} [opts]
 */
export function loadingInline(text, opts = {}) {
  const wrap = document.createElement('div');
  wrap.className = opts.className
    ? `loading-inline ${opts.className}`
    : 'loading-inline';
  wrap.setAttribute('role', 'status');
  wrap.append(bounceCubeLoader({ small: opts.small !== false }));
  const label = document.createElement('span');
  label.textContent = text;
  wrap.append(label);
  return wrap;
}
