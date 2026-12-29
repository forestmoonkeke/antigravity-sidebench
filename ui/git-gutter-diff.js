/**
 * Per-line Git change markers inside the editor (VS Code "diff decorations").
 *
 * Baseline, same as VS Code's quick diff:
 * - primary: editor buffer vs the index (unstaged changes), bright bars;
 * - secondary: HEAD vs index (staged changes), dimmer bars, mapped onto the
 *   current buffer through the index -> buffer diff.
 *
 * Clicking a marker opens an inline peek of that change with "撤回更改",
 * which edits only that hunk in the buffer (undoable with Ctrl+Z) and never
 * writes to disk or touches the index by itself.
 */

/** @typedef {{ type: 'added'|'modified'|'deleted', scope: 'primary'|'staged', start: number, end: number, origStart: number, origEnd: number, original: string[], current: string[] }} GutterHunk */

export function splitLines(text) {
  const norm = String(text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (norm === '') return [];
  const lines = norm.split('\n');
  if (norm.endsWith('\n')) lines.pop();
  return lines;
}

/**
 * Myers diff on lines. Returns edit ops, or null when the edit distance is
 * larger than maxD (caller then falls back to one big modified hunk).
 * @returns {{ t: 'eq'|'del'|'ins', a: number, b: number }[] | null}
 */
function myersOps(a, b, maxD = 3000) {
  const n = a.length;
  const m = b.length;
  const max = Math.min(maxD, n + m);
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace = [];
  for (let d = 0; d <= max; d += 1) {
    trace.push(v.slice(offset - d - 1, offset + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x;
      if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) x = v[offset + k + 1];
      else x = v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) return backtrack(trace, a, b, d, offset);
    }
  }
  return null;
}

function backtrack(trace, a, b, dEnd, offset) {
  const ops = [];
  let x = a.length;
  let y = b.length;
  for (let d = dEnd; d > 0; d -= 1) {
    const v = trace[d];
    // v is stored as slice(offset - d - 1 ...), so index of k is k + d + 1
    const at = (k) => v[k + d + 1];
    const k = x - y;
    let prevK;
    if (k === -d || (k !== d && at(k - 1) < at(k + 1))) prevK = k + 1;
    else prevK = k - 1;
    const prevX = at(prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      ops.push({ t: 'eq', a: x - 1, b: y - 1 });
      x -= 1;
      y -= 1;
    }
    if (x === prevX) {
      ops.push({ t: 'ins', a: x, b: y - 1 });
      y -= 1;
    } else {
      ops.push({ t: 'del', a: x - 1, b: y });
      x -= 1;
    }
  }
  while (x > 0 && y > 0) {
    ops.push({ t: 'eq', a: x - 1, b: y - 1 });
    x -= 1;
    y -= 1;
  }
  return ops.reverse();
}

/**
 * Line diff hunks between original and current.
 * Line numbers are 1-based. For a hunk:
 * - origStart..origEnd: original lines replaced (inclusive); if origEnd < origStart the
 *   hunk is an insertion after original line origStart (origStart may be 0).
 * - start..end: current lines (inclusive); for a pure deletion end < start and the
 *   deletion sits before current line start (start may be lineCount + 1).
 */
export function diffHunks(originalText, currentText) {
  const a = splitLines(originalText);
  const b = splitLines(currentText);
  // Trim common prefix/suffix first: cheap and keeps Myers small for typical edits.
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p += 1;
  let sa = a.length;
  let sb = b.length;
  while (sa > p && sb > p && a[sa - 1] === b[sb - 1]) {
    sa -= 1;
    sb -= 1;
  }
  const midA = a.slice(p, sa);
  const midB = b.slice(p, sb);
  let ops;
  if (!midA.length || !midB.length) {
    ops = [
      ...midA.map((_, i) => ({ t: 'del', a: i, b: 0 })),
      ...midB.map((_, i) => ({ t: 'ins', a: midA.length, b: i })),
    ];
  } else {
    ops = myersOps(midA, midB);
  }
  if (!ops) {
    if (!midA.length && !midB.length) return [];
    return [makeHunk(a, b, p, sa, p, sb)];
  }
  const hunks = [];
  let i = 0;
  while (i < ops.length) {
    if (ops[i].t === 'eq') {
      i += 1;
      continue;
    }
    const aStart = ops[i].t === 'del' ? ops[i].a : ops[i].a;
    let aEnd = aStart; // exclusive within mid
    const bStart = ops[i].b;
    let bEnd = bStart;
    while (i < ops.length && ops[i].t !== 'eq') {
      if (ops[i].t === 'del') aEnd = ops[i].a + 1;
      else bEnd = ops[i].b + 1;
      i += 1;
    }
    hunks.push(makeHunk(a, b, p + aStart, p + aEnd, p + bStart, p + bEnd));
  }
  return hunks;
}

function makeHunk(a, b, aStart, aEnd, bStart, bEnd) {
  const origCount = aEnd - aStart;
  const curCount = bEnd - bStart;
  const type = origCount === 0 ? 'added' : curCount === 0 ? 'deleted' : 'modified';
  return {
    type,
    origStart: origCount ? aStart + 1 : aStart, // insertion: after original line aStart
    origEnd: origCount ? aEnd : aStart,
    start: curCount ? bStart + 1 : bStart + 1, // deletion: before current line bStart+1
    end: curCount ? bEnd : bStart,
    original: a.slice(aStart, aEnd),
    current: b.slice(bStart, bEnd),
  };
}

/**
 * Map a staged hunk (HEAD -> index) onto buffer lines through the
 * index -> buffer hunks. Returns null when the staged change overlaps an
 * unstaged change, because the primary marker already covers that place.
 */
function mapStagedToBuffer(staged, primary) {
  const deltaOf = (h) => h.current.length - h.original.length;
  if (staged.type === 'deleted') {
    // The deletion sits in the gap before index line K = staged.start.
    const K = staged.start;
    let delta = 0;
    for (const h of primary) {
      if (h.original.length === 0) {
        // unstaged insertion after index line k: same gap when k === K - 1
        if (h.origStart === K - 1) return null;
        if (h.origStart < K - 1) delta += deltaOf(h);
        continue;
      }
      // unstaged replacement/deletion of index lines origStart..origEnd
      if (h.origEnd >= K - 1 && h.origStart <= K) return null;
      if (h.origEnd < K - 1) delta += deltaOf(h);
    }
    const at = K + delta;
    return { start: at, end: at - 1 };
  }
  // added or modified in the index: staged lines are index lines S..E
  const S = staged.start;
  const E = staged.end;
  let delta = 0;
  for (const h of primary) {
    if (h.original.length === 0) {
      // insertion directly before S or after E is adjacent: skip to avoid ambiguity
      if (h.origStart >= S - 1 && h.origStart <= E) return null;
      if (h.origStart < S - 1) delta += deltaOf(h);
      continue;
    }
    if (h.origStart <= E && h.origEnd >= S) return null;
    if (h.origEnd < S) delta += deltaOf(h);
  }
  return { start: S + delta, end: E + delta };
}

/**
 * Compute markers for the current buffer.
 * @param {{ index: string, head: string }} baseline
 * @param {string} bufferText
 * @returns {GutterHunk[]}
 */
export function computeGutterHunks(baseline, bufferText) {
  const primary = diffHunks(baseline.index, bufferText).map((h) => ({ ...h, scope: 'primary' }));
  const staged = [];
  for (const h of diffHunks(baseline.head, baseline.index)) {
    const mapped = mapStagedToBuffer(h, primary);
    if (!mapped) continue;
    staged.push({ ...h, scope: 'staged', start: mapped.start, end: mapped.end });
  }
  return [...primary, ...staged].sort((x, y) => x.start - y.start || (x.scope === 'primary' ? -1 : 1));
}
