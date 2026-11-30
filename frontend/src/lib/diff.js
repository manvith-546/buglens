/*
 * Line diff (Myers' O(ND) algorithm) used by the Fix it view.
 * Returns operations { type: 'eq' | 'del' | 'add', a: lineIndexInOld, b: lineIndexInNew }.
 */
const MAX_EDIT_DISTANCE = 800;

export function diffLines(oldLines, newLines) {
  const n = oldLines.length;
  const m = newLines.length;
  const max = n + m;
  const off = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace = [];

  for (let d = 0; d <= Math.min(max, MAX_EDIT_DISTANCE); d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[k - 1 + off] < v[k + 1 + off]) ? v[k + 1 + off] : v[k - 1 + off] + 1;
      let y = x - k;
      while (x < n && y < m && oldLines[x] === newLines[y]) {
        x += 1;
        y += 1;
      }
      v[k + off] = x;
      if (x >= n && y >= m) return backtrack(trace, oldLines, newLines, off);
    }
  }
  // Too different to align: show everything as replaced.
  return [
    ...oldLines.map((_, a) => ({ type: 'del', a, b: -1 })),
    ...newLines.map((_, b) => ({ type: 'add', a: -1, b })),
  ];
}

function backtrack(trace, oldLines, newLines, off) {
  let x = oldLines.length;
  let y = newLines.length;
  const ops = [];
  for (let d = trace.length - 1; d > 0; d--) {
    const v = trace[d];
    const k = x - y;
    const prevK = k === -d || (k !== d && v[k - 1 + off] < v[k + 1 + off]) ? k + 1 : k - 1;
    const prevX = v[prevK + off];
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      ops.push({ type: 'eq', a: x - 1, b: y - 1 });
      x -= 1;
      y -= 1;
    }
    if (x === prevX) ops.push({ type: 'add', a: -1, b: y - 1 });
    else ops.push({ type: 'del', a: x - 1, b: -1 });
    x = prevX;
    y = prevY;
  }
  while (x > 0 && y > 0) {
    ops.push({ type: 'eq', a: x - 1, b: y - 1 });
    x -= 1;
    y -= 1;
  }
  return ops.reverse();
}

/**
 * Turns diff operations into display rows with collapsed unchanged stretches.
 * Each row: { kind: 'eq'|'del'|'add'|'mod'|'gap', left, right, count }
 * where left/right are { n: lineNumber, i: index } or null. 'mod' pairs a deleted and an added line.
 */
export function buildRows(ops, context = 3) {
  const rows = [];
  let i = 0;
  while (i < ops.length) {
    if (ops[i].type === 'eq') {
      rows.push({ kind: 'eq', left: { i: ops[i].a, n: ops[i].a + 1 }, right: { i: ops[i].b, n: ops[i].b + 1 } });
      i += 1;
      continue;
    }
    const dels = [];
    const adds = [];
    while (i < ops.length && ops[i].type !== 'eq') {
      if (ops[i].type === 'del') dels.push(ops[i]);
      else adds.push(ops[i]);
      i += 1;
    }
    const len = Math.max(dels.length, adds.length);
    for (let j = 0; j < len; j++) {
      const d = dels[j];
      const a = adds[j];
      rows.push({
        kind: d && a ? 'mod' : d ? 'del' : 'add',
        left: d ? { i: d.a, n: d.a + 1 } : null,
        right: a ? { i: a.b, n: a.b + 1 } : null,
      });
    }
  }
  // Collapse unchanged stretches longer than 2 * context.
  const changed = rows.map((r) => r.kind !== 'eq');
  const keep = rows.map((_, idx) => {
    for (let d = -context; d <= context; d++) if (changed[idx + d]) return true;
    return false;
  });
  const out = [];
  let gap = [];
  rows.forEach((r, idx) => {
    if (keep[idx]) {
      if (gap.length) out.push({ kind: 'gap', count: gap.length, rows: gap });
      gap = [];
      out.push(r);
    } else {
      gap.push(r);
    }
  });
  if (gap.length) out.push({ kind: 'gap', count: gap.length, rows: gap });
  return out;
}

export function diffStats(ops) {
  return ops.reduce(
    (s, o) => {
      if (o.type === 'add') s.added += 1;
      if (o.type === 'del') s.removed += 1;
      return s;
    },
    { added: 0, removed: 0 },
  );
}
