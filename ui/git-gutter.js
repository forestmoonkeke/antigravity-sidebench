import { computeGutterHunks } from './git-gutter-diff.js';
import { iconEl } from './icons.js';

/**
 * Wires per-line Git change markers into the single Monaco editor.
 *
 * host provides:
 * - getEditor(): monaco editor
 * - monaco
 * - callTool(name, args)
 * - getActive(): { abs, docKind, viewMode } current editor state
 * - markEdited(): called after a revert edit so the app marks the file unsaved
 */
export function createGitGutter(host) {
  const { monaco } = host;
  let decorations = null;
  let baseline = null; // { abs, index, head }
  let baselineAbs = '';
  let hunks = [];
  let fetchSeq = 0;
  let recomputeTimer = null;
  let peek = null; // { zoneId, node, hunkKey }
  let bound = false;

  const editor = () => host.getEditor();

  function activeText() {
    const a = host.getActive();
    return Boolean(a.abs) && a.docKind === 'text';
  }

  function clearDecorations() {
    decorations?.clear();
    hunks = [];
  }

  function closePeek() {
    if (!peek) return;
    const id = peek.zoneId;
    const ed = editor();
    if (ed) ed.changeViewZones((acc) => acc.removeZone(id));
    peek = null;
  }

  function clearAll() {
    closePeek();
    clearDecorations();
    baseline = null;
    baselineAbs = '';
  }

  function hunkKey(h) {
    return [h.scope, h.type, h.start, h.end, h.original.join('\n')].join('\u0001');
  }

  function render() {
    const ed = editor();
    if (!ed) return;
    const model = ed.getModel();
    if (!model || !baseline || !activeText() || baselineAbs !== host.getActive().abs) {
      clearDecorations();
      closePeek();
      return;
    }
    hunks = computeGutterHunks(baseline, model.getValue());
    const lineCount = model.getLineCount();
    const decos = [];
    for (const h of hunks) {
      const staged = h.scope === 'staged';
      const suffix = staged ? ' staged' : '';
      const tip = staged ? '已暂存的改动（点击查看）' : '改动（点击查看并撤回）';
      if (h.type === 'deleted') {
        let line = h.start;
        let cls = 'sb-git-deleted';
        if (line > lineCount) {
          line = lineCount;
          cls = 'sb-git-deleted-bottom';
        }
        line = Math.max(1, line);
        decos.push({
          range: new monaco.Range(line, 1, line, 1),
          options: {
            linesDecorationsClassName: cls + suffix,
            linesDecorationsTooltip: tip,
            stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
          },
        });
        continue;
      }
      const start = Math.max(1, Math.min(h.start, lineCount));
      const end = Math.max(start, Math.min(h.end, lineCount));
      decos.push({
        range: new monaco.Range(start, 1, end, 1),
        options: {
          linesDecorationsClassName: 'sb-git-' + h.type + suffix,
          linesDecorationsTooltip: tip,
          isWholeLine: true,
        },
      });
    }
    if (!decorations) decorations = ed.createDecorationsCollection([]);
    decorations.set(decos);
    if (peek && !hunks.some((h) => hunkKey(h) === peek.hunkKey)) closePeek();
  }

  function scheduleRender() {
    if (recomputeTimer) clearTimeout(recomputeTimer);
    recomputeTimer = setTimeout(() => {
      recomputeTimer = null;
      render();
    }, 150);
  }

  /** Fetch the baseline for the active file and redraw. Safe to call often. */
  async function refresh({ force = false } = {}) {
    const a = host.getActive();
    if (!a.abs || a.docKind !== 'text') {
      clearAll();
      return;
    }
    const abs = a.abs;
    if (!force && baselineAbs === abs && baseline === null && !baselinePending(abs)) {
      // previously determined to have no baseline; still re-check below (cheap)
    }
    const seq = ++fetchSeq;
    let data;
    try {
      data = await host.callTool('git_gutter_baseline', { abs });
    } catch {
      data = { enabled: false };
    }
    if (seq !== fetchSeq || host.getActive().abs !== abs) return;
    if (!data?.enabled) {
      closePeek();
      clearDecorations();
      baseline = null;
      baselineAbs = abs;
      return;
    }
    const changed = !baseline || baselineAbs !== abs || baseline.index !== data.index || baseline.head !== data.head;
    baseline = { index: data.index ?? '', head: data.head ?? '' };
    baselineAbs = abs;
    if (changed) closePeek();
    render();
  }
  function baselinePending() { return false; }

  function hunkAtLine(line, preferDeleted = false) {
    const deleted = hunks.find((h) => h.type === 'deleted' && deletedMarkerLine(h) === line);
    if (preferDeleted && deleted) return deleted;
    const normal = hunks.find((h) => h.type !== 'deleted' && line >= h.start && line <= h.end);
    return normal || deleted || null;
  }

  function deletedMarkerLine(h) {
    const model = editor()?.getModel();
    const lineCount = model?.getLineCount() ?? 1;
    return Math.max(1, Math.min(h.start, lineCount));
  }

  function revertHunk(h) {
    const ed = editor();
    const model = ed?.getModel();
    if (!model || !activeText()) return;
    if (ed.getOption(monaco.editor.EditorOption.readOnly)) return;
    const eol = model.getEOL();
    const lineCount = model.getLineCount();
    const orig = h.original;
    let range;
    let text;
    if (h.type === 'deleted') {
      if (h.start > lineCount) {
        // deleted after the last line
        const lastLen = model.getLineMaxColumn(lineCount);
        range = new monaco.Range(lineCount, lastLen, lineCount, lastLen);
        const lastEmpty = lineCount === 1 && lastLen === 1;
        text = (lastEmpty ? '' : eol) + orig.join(eol);
      } else {
        const at = Math.max(1, h.start);
        range = new monaco.Range(at, 1, at, 1);
        text = orig.join(eol) + eol;
      }
    } else {
      const start = Math.max(1, h.start);
      const end = Math.max(start, Math.min(h.end, lineCount));
      if (orig.length === 0) {
        // added lines: remove them (and one line break)
        if (end < lineCount) {
          range = new monaco.Range(start, 1, end + 1, 1);
        } else if (start > 1) {
          range = new monaco.Range(start - 1, model.getLineMaxColumn(start - 1), end, model.getLineMaxColumn(end));
        } else {
          range = new monaco.Range(1, 1, end, model.getLineMaxColumn(end));
        }
        text = '';
      } else {
        range = new monaco.Range(start, 1, end, model.getLineMaxColumn(end));
        text = orig.join(eol);
      }
    }
    closePeek();
    ed.pushUndoStop();
    ed.executeEdits('sidebench-git-revert', [{ range, text, forceMoveMarkers: true }]);
    ed.pushUndoStop();
    host.markEdited?.();
    render();
    ed.focus();
  }

  function openPeek(h) {
    const ed = editor();
    const model = ed?.getModel();
    if (!ed || !model) return;
    if (peek && peek.hunkKey === hunkKey(h)) {
      closePeek();
      return;
    }
    closePeek();
    const node = document.createElement('div');
    node.className = 'sb-git-peek';
    node.dataset.change = h.type;
    const head = document.createElement('div');
    head.className = 'sb-git-peek-head';
    const title = document.createElement('span');
    title.className = 'sb-git-peek-title';
    const kind = h.type === 'added' ? '新增' : h.type === 'deleted' ? '删除' : '修改';
    const kindLabel = document.createElement('span');
    kindLabel.className = 'sb-git-peek-kind';
    kindLabel.textContent = h.scope === 'staged' ? '已暂存的' + kind : kind;
    const basis = document.createElement('span');
    basis.className = 'sb-git-peek-basis';
    basis.textContent = h.scope === 'staged' ? '对比上次提交' : '对比暂存区';
    title.append(kindLabel, basis);
    title.title = kindLabel.textContent + '（' + basis.textContent + '）';
    const actions = document.createElement('span');
    actions.className = 'sb-git-peek-actions';
    const revert = document.createElement('button');
    revert.type = 'button';
    revert.className = 'sb-git-peek-revert';
    const revertLabel = document.createElement('span');
    revertLabel.textContent = '撤回更改';
    revert.append(iconEl('undo-2', 'ic-sm'), revertLabel);
    revert.title = '只撤回这一处改动，其他内容不变；可用 Ctrl+Z 撤销';
    revert.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      revertHunk(h);
    });
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '关闭';
    close.title = '关闭（Esc）';
    close.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      closePeek();
      ed.focus();
    });
    actions.append(revert, close);
    head.append(title, actions);
    node.append(head);
    const body = document.createElement('div');
    body.className = 'sb-git-peek-body';
    for (const line of h.original) {
      const row = document.createElement('div');
      row.className = 'sb-git-peek-line original';
      row.textContent = '- ' + line;
      body.append(row);
    }
    for (const line of h.current) {
      const row = document.createElement('div');
      row.className = 'sb-git-peek-line current';
      row.textContent = '+ ' + line;
      body.append(row);
    }
    if (!h.original.length && !h.current.length) body.textContent = '（无内容）';
    node.append(body);
    node.addEventListener('mousedown', (e) => e.stopPropagation());
    // Monaco gives the zone itself the full reserved height. The wrapper keeps
    // that height separate from the panel, preserving space above and below it.
    const zoneNode = document.createElement('div');
    zoneNode.className = 'sb-git-peek-zone';
    zoneNode.append(node);

    const lineCount = model.getLineCount();
    let afterLine;
    if (h.type === 'deleted') afterLine = Math.max(0, Math.min(h.start - 1, lineCount));
    else afterLine = Math.max(0, Math.min(h.end, lineCount));
    const rows = Math.min(14, Math.max(1, h.original.length + h.current.length));
    const lineHeight = ed.getOption(monaco.editor.EditorOption.lineHeight) || 20;
    let zoneId = null;
    const zone = {
      afterLineNumber: afterLine,
      heightInPx: rows * Math.max(lineHeight, 20) + 60,
      domNode: zoneNode,
      suppressMouseDown: true,
    };
    peek = { zoneId: null, node, zoneNode, head, zone, hunkKey: hunkKey(h), baseHeight: zone.heightInPx };
    layoutPeek();
    ed.changeViewZones((acc) => {
      zoneId = acc.addZone(zone);
    });
    peek.zoneId = zoneId;
    requestAnimationFrame(() => {
      if (peek?.node === node) layoutPeek();
    });
    const reveal = h.type === 'deleted' ? deletedMarkerLine(h) : Math.max(1, h.start);
    ed.revealLineInCenterIfOutsideViewport(reveal);
  }

  // Monaco view zones span the full horizontal scroll width of the file.
  // Keep this panel compact and within the visible part of the editor.
  function layoutPeek({ horizontalOnly = false } = {}) {
    if (!peek) return;
    const ed = editor();
    if (!ed) return;
    const node = peek.node;
    peek.zoneNode.style.transform = 'translateX(' + ed.getScrollLeft() + 'px)';
    if (horizontalOnly) return;
    const layout = ed.getLayoutInfo();
    const panelStyle = getComputedStyle(node);
    const zoneStyle = getComputedStyle(peek.zoneNode);
    const horizontalMargins = (parseFloat(zoneStyle.paddingLeft) || 0) + (parseFloat(zoneStyle.paddingRight) || 0);
    const available = layout.contentWidth - Math.max(0, layout.verticalScrollbarWidth || 0) - horizontalMargins;
    const width = Math.max(0, Math.min(480, Math.floor(available)));
    node.style.width = width + 'px';
    if (peek.zoneId == null) return;
    const headerHeight = peek.head.offsetHeight;
    if (!headerHeight) return;
    const body = node.querySelector('.sb-git-peek-body');
    const lh = Math.max(ed.getOption(monaco.editor.EditorOption.lineHeight) || 20, 20);
    const bodyStyle = getComputedStyle(body);
    const padding = (parseFloat(bodyStyle.paddingTop) || 0) + (parseFloat(bodyStyle.paddingBottom) || 0);
    const diffRows = [...body.querySelectorAll('.sb-git-peek-line')];
    const contentHeight = diffRows.length
      ? diffRows.reduce((sum, row) => sum + row.getBoundingClientRect().height, 0)
      : lh;
    const maxContentHeight = Math.max(14 * lh, peek.baseHeight - 60);
    const contentRows = Math.min(Math.max(lh, contentHeight), maxContentHeight);
    const verticalFrame = ['paddingTop', 'paddingBottom']
      .reduce((sum, key) => sum + (parseFloat(zoneStyle[key]) || 0), 0)
      + (parseFloat(panelStyle.borderTopWidth) || 0) + (parseFloat(panelStyle.borderBottomWidth) || 0);
    const desired = Math.ceil(contentRows + headerHeight + padding + verticalFrame);
    if (desired !== peek.zone.heightInPx) {
      peek.zone.heightInPx = desired;
      ed.changeViewZones((acc) => acc.layoutZone(peek.zoneId));
    }
  }

  function bind() {
    const ed = editor();
    if (!ed || bound) return;
    bound = true;
    ed.onMouseDown((e) => {
      const t = e.target;
      if (t?.type !== monaco.editor.MouseTargetType.GUTTER_LINE_DECORATIONS) return;
      if (!e.event.leftButton) return;
      const line = t.position?.lineNumber;
      if (!line) return;
      const h = hunkAtLine(line);
      if (!h) return;
      e.event.preventDefault();
      e.event.stopPropagation();
      openPeek(h);
    });
    ed.onDidLayoutChange(() => layoutPeek());
    ed.onDidScrollChange((e) => {
      if (e.scrollLeftChanged) layoutPeek({ horizontalOnly: true });
    });
    ed.onDidChangeModelContent(() => {
      if (baseline) scheduleRender();
    });
    ed.onKeyDown((e) => {
      if (peek && e.keyCode === monaco.KeyCode.Escape) closePeek();
    });
  }

  return {
    bind,
    refresh,
    clearAll,
    closePeek,
    /** For tests / debugging. */
    getHunks: () => hunks.map((h) => ({ ...h })),
  };
}
