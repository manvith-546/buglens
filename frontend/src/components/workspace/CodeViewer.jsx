import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { LuRotateCcw, LuSparkles, LuWandSparkles } from 'react-icons/lu';
import { SEVERITIES, SEVERITY_COLOR, dirName, fileName } from '../../lib/format';
import { highlightLines } from '../../lib/highlight';
import { langName } from '../../lib/languages';
import { SeverityBadge } from '../ui';

const MAX_RENDER_LINES = 6000;

export default function CodeViewer({ file, focusLine, onFixIssue, onUndo, undoing }) {
  const [showFindings, setShowFindings] = useState(true);
  const [pinned, setPinned] = useState(() => new Set());
  const rowRefs = useRef({});
  const wrapRef = useRef(null);
  const [paneWidth, setPaneWidth] = useState(600);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const update = () => setPaneWidth(el.clientWidth);
    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  const lines = useMemo(() => {
    const all = highlightLines(file.content, file.language);
    return all.length > MAX_RENDER_LINES ? all.slice(0, MAX_RENDER_LINES) : all;
  }, [file.content, file.language]);

  const byLine = useMemo(() => {
    const map = {};
    file.issues.forEach((i) => {
      (map[i.line] = map[i.line] || []).push(i);
    });
    Object.values(map).forEach((list) => list.sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity)));
    return map;
  }, [file.issues]);

  useEffect(() => {
    setPinned(new Set());
    if (!focusLine) wrapRef.current?.scrollTo({ top: 0 });
  }, [file.path, focusLine]);

  useEffect(() => {
    if (!focusLine) return;
    const el = rowRefs.current[focusLine];
    if (el) el.scrollIntoView({ block: 'center' });
  }, [focusLine, file.path, lines]);

  const togglePin = (line) =>
    setPinned((s) => {
      const next = new Set(s);
      next.has(line) ? next.delete(line) : next.add(line);
      return next;
    });

  return (
    <>
      <div className="code-head">
        <div className="code-head__path" title={file.path}>
          <b>{fileName(file.path)}</b>
          <span>{dirName(file.path)}</span>
        </div>
        <div className="code-head__meta">
          {file.notebook && <span className="chip">Notebook shown as Python</span>}
          {file.canUndo && onUndo && (
            <button className="btn btn--ghost btn--sm" onClick={onUndo} disabled={undoing} title="Restore the version before the last applied fix">
              <LuRotateCcw /> Undo last fix
            </button>
          )}
          <span>{langName(file.language)}</span>
          <span>{file.lines} lines</span>
          {file.issues.length > 0 && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: 'var(--ink-2)' }}>
              <input type="checkbox" checked={showFindings} onChange={(e) => setShowFindings(e.target.checked)} />
              Show {file.issues.length} finding{file.issues.length === 1 ? '' : 's'}
            </label>
          )}
        </div>
      </div>
      <div className="code-wrap" ref={wrapRef}>
        <div className="code" role="region" aria-label={`Contents of ${file.path}`} style={{ '--pane-w': `${paneWidth}px` }}>
          {lines.map((html, idx) => {
            const n = idx + 1;
            const issues = byLine[n];
            const open = issues && (showFindings || pinned.has(n));
            return (
              <Fragment key={n}>
                <div
                  ref={(el) => (rowRefs.current[n] = el)}
                  className={`code__line${n === focusLine ? ' is-focus' : ''}${issues ? ' has-issue' : ''}`}
                >
                  {issues ? (
                    <button className="code__mark" onClick={() => togglePin(n)} aria-label={`${issues.length} finding(s) on line ${n}`} title={issues[0].title}>
                      <i style={{ background: SEVERITY_COLOR[issues[0].severity] }} />
                    </button>
                  ) : (
                    <span />
                  )}
                  <span className="code__num">{n}</span>
                  <span className="code__text" dangerouslySetInnerHTML={{ __html: html || ' ' }} />
                </div>
                {open && (
                  <div className="ann">
                    <span />
                    <div style={{ display: 'grid', gap: 6 }}>
                      {issues.map((i) => (
                        <div key={i.id ?? `${i.rule}-${i.title}`} className={`ann__card${i.source === 'ai' ? ' ann__card--ai' : ''}`} style={i.source === 'ai' ? undefined : { borderLeftColor: SEVERITY_COLOR[i.severity] }}>
                          <div className="ann__title">
                            <SeverityBadge severity={i.severity} />
                            {i.title}
                            {i.source === 'ai' && (
                              <span className="ap-tag" style={{ marginLeft: 'auto' }}>
                                <LuSparkles aria-hidden /> AI
                              </span>
                            )}
                          </div>
                          {i.message && <div className="ann__msg">{i.message}</div>}
                          {i.suggestion && <div className="ann__fix">{i.suggestion}</div>}
                          {onFixIssue && (
                            <button className="btn btn--ap btn--sm" style={{ marginTop: 8 }} onClick={() => onFixIssue(i)}>
                              <LuWandSparkles /> Fix this
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </Fragment>
            );
          })}
          {lines.length >= MAX_RENDER_LINES && (
            <p className="faint" style={{ padding: '12px 66px', fontFamily: 'var(--font-ui)' }}>
              Showing the first {MAX_RENDER_LINES.toLocaleString()} lines.
            </p>
          )}
        </div>
      </div>
    </>
  );
}
