import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { buildRows, diffLines } from '../../lib/diff';
import { highlightLines } from '../../lib/highlight';

/**
 * Side-by-side (split) or unified diff with syntax highlighting.
 * Unchanged stretches collapse into "Show N unchanged lines" bars.
 */
const DiffView = forwardRef(function DiffView({ before, after, language, mode = 'split', wrap = false }, ref) {
  const [expanded, setExpanded] = useState(() => new Set());
  const rowRefs = useRef({});

  const { rows, oldHtml, newHtml } = useMemo(() => {
    const a = before.split('\n');
    const b = after.split('\n');
    return { rows: buildRows(diffLines(a, b)), oldHtml: highlightLines(before, language), newHtml: highlightLines(after, language) };
  }, [before, after, language]);

  useImperativeHandle(ref, () => ({
    scrollToNewLine(n) {
      const el = rowRefs.current[`r${n}`] || rowRefs.current[`l${n}`];
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    },
  }));

  let changedIndex = 0;
  const renderRow = (r, key) => {
    const changed = r.kind !== 'eq';
    const style = changed ? { '--i': changedIndex++ } : undefined;
    const leftCls = r.kind === 'del' || r.kind === 'mod' ? 'diff__cell--del' : !r.left ? 'diff__cell--empty' : '';
    const rightCls = r.kind === 'add' || r.kind === 'mod' ? 'diff__cell--add' : !r.right ? 'diff__cell--empty' : '';
    const setRef = (el) => {
      if (r.right) rowRefs.current[`r${r.right.n}`] = el;
      if (r.left) rowRefs.current[`l${r.left.n}`] = el;
    };
    if (mode === 'unified') {
      if (r.kind === 'mod') {
        return [
          <div key={`${key}-d`} ref={setRef} className="diff__row diff__row--changed" style={style}>
            <span className="diff__num diff__cell--del">{r.left.n}</span>
            <span className="diff__num diff__cell--del" />
            <span className="diff__sign diff__cell--del">−</span>
            <span className="diff__code diff__cell--del" dangerouslySetInnerHTML={{ __html: oldHtml[r.left.i] || ' ' }} />
          </div>,
          <div key={`${key}-a`} className="diff__row diff__row--changed" style={style}>
            <span className="diff__num diff__cell--add" />
            <span className="diff__num diff__cell--add">{r.right.n}</span>
            <span className="diff__sign diff__cell--add">+</span>
            <span className="diff__code diff__cell--add" dangerouslySetInnerHTML={{ __html: newHtml[r.right.i] || ' ' }} />
          </div>,
        ];
      }
      const cls = r.kind === 'del' ? 'diff__cell--del' : r.kind === 'add' ? 'diff__cell--add' : '';
      const html = r.right ? newHtml[r.right.i] : oldHtml[r.left.i];
      return (
        <div key={key} ref={setRef} className={`diff__row${changed ? ' diff__row--changed' : ''}`} style={style}>
          <span className={`diff__num ${cls}`}>{r.left?.n ?? ''}</span>
          <span className={`diff__num ${cls}`}>{r.right?.n ?? ''}</span>
          <span className={`diff__sign ${cls}`}>{r.kind === 'del' ? '−' : r.kind === 'add' ? '+' : ''}</span>
          <span className={`diff__code ${cls}`} dangerouslySetInnerHTML={{ __html: html || ' ' }} />
        </div>
      );
    }
    return (
      <div key={key} ref={setRef} className={`diff__row${changed ? ' diff__row--changed' : ''}`} style={style}>
        <span className={`diff__num ${leftCls}`}>{r.left?.n ?? ''}</span>
        <span className={`diff__code ${leftCls}`} dangerouslySetInnerHTML={{ __html: r.left ? oldHtml[r.left.i] || ' ' : ' ' }} />
        <span className={`diff__num ${rightCls}`} style={{ borderLeft: '1px solid var(--line)' }}>{r.right?.n ?? ''}</span>
        <span className={`diff__code ${rightCls}`} dangerouslySetInnerHTML={{ __html: r.right ? newHtml[r.right.i] || ' ' : ' ' }} />
      </div>
    );
  };

  return (
    <div className={`diff${mode === 'unified' ? ' diff--unified' : ''}${wrap ? ' diff--wrap' : ''}`} role="region" aria-label="Changes">
      {rows.map((r, idx) => {
        if (r.kind !== 'gap') return renderRow(r, idx);
        if (expanded.has(idx)) return r.rows.map((inner, j) => renderRow(inner, `${idx}-${j}`));
        return (
          <button key={idx} className="diff__gap" onClick={() => setExpanded((s) => new Set(s).add(idx))}>
            Show {r.count} unchanged line{r.count === 1 ? '' : 's'}
          </button>
        );
      })}
    </div>
  );
});

export default DiffView;
