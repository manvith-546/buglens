import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  LuCheck, LuCircleAlert, LuCircleCheck, LuCopy, LuDownload, LuRotateCcw, LuSparkles, LuWandSparkles, LuX,
} from 'react-icons/lu';
import { api } from '../../api/endpoints';
import { useToast } from '../../context/ToastContext';
import { diffLines, diffStats } from '../../lib/diff';
import { fileName } from '../../lib/format';
import { Spinner, useCopy } from '../ui';
import DiffView from './DiffView';
import { Provider, Warning } from './Results';

const NOTEBOOK = /\.ipynb$/i;

async function download(name, text, toast) {
  // Inside a Claude artifact (the hosted demo) pages cannot trigger downloads; the viewer's save prompt is used
  // instead, and it only accepts a few extensions, so the code is offered as a .txt file there.
  const host = typeof window !== 'undefined' ? window.claude : null;
  if (host?.use) {
    const downloads = await host.use('downloads').catch(() => null);
    if (downloads) {
      try {
        await downloads.save({ filename: `${name}.txt`, data: text });
      } catch (err) {
        if (err?.code !== 'declined') toast.error('This preview could not save the file. Use Copy instead.');
      }
      return;
    }
  }
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Full-screen "Fix it" sheet: runs the fixer, shows a side-by-side diff,
 * and lets the user apply the change to the project (with undo), download it, or copy it.
 */
export default function FixSheet({ projectId, path, original, issue, onClose, onApplied }) {
  const toast = useToast();
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [mode, setMode] = useState(() => (typeof window !== 'undefined' && window.innerWidth < 900 ? 'unified' : 'split'));
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState(null);
  const [instruction, setInstruction] = useState('');
  const [wrap, setWrap] = useState(false);
  const [copied, copy] = useCopy();
  const diffRef = useRef(null);
  // The diff compares against the file as it was when this fix was requested, even after Apply updates the page.
  const latest = useRef(original);
  latest.current = original;
  const [base, setBase] = useState(original);

  const run = async (extra) => {
    setBase(latest.current);
    setResult(null);
    setError(null);
    setApplied(null);
    try {
      setResult(await api.ai.fix(projectId, path, issue?.id ? [issue.id] : null, extra || null));
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    run();
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stats = useMemo(() => (result ? diffStats(diffLines(base.split('\n'), result.fixedCode.split('\n'))) : null), [result, base]);
  const notebook = NOTEBOOK.test(path);
  const downloadName = notebook ? fileName(path).replace(/\.ipynb$/i, '.py') : fileName(path);

  const apply = async () => {
    setApplying(true);
    try {
      const res = await api.projects.applyFix(projectId, path, result.fixedCode);
      setApplied(res);
      onApplied?.(res.file);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setApplying(false);
    }
  };

  const undo = async () => {
    setApplying(true);
    try {
      const res = await api.projects.undoFix(projectId, path);
      setApplied(null);
      onApplied?.(res.file);
      toast.info(`Restored the previous version of ${fileName(path)}.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setApplying(false);
    }
  };

  return createPortal(
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={`Fix ${fileName(path)}`}>
        <header className="sheet__head">
          <span className="type-icon type-icon--ap">
            <LuWandSparkles aria-hidden />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ fontSize: 'var(--text-xl)' }}>
              Fix {fileName(path)}
              {issue && <span className="faint" style={{ fontWeight: 500 }}> (line {issue.line})</span>}
            </h2>
            <p className="muted" style={{ marginTop: 4, fontSize: 'var(--text-sm)' }}>
              {issue ? issue.title : 'All findings in this file'}. Review the changes, then save them to the project or download the file.
            </p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <LuX />
          </button>
        </header>

        <div className="sheet__body">
          <aside className="sheet__side">
            {!result && !error && (
              <div className="loading-block" style={{ padding: '40px 0' }}>
                <Spinner large />
                <span>Writing the fix</span>
              </div>
            )}
            {error && <div className="form-error">{error}</div>}
            {result && (
              <>
                <Provider provider={result.provider} />
                <Warning text={result.warning} />
                <p className={/offline/i.test(result.provider) ? 'muted' : 'ap-note'}>{result.summary}</p>
                {stats && result.changed && (
                  <div style={{ display: 'flex', gap: 14, fontSize: 'var(--text-sm)' }}>
                    <span className="diff-stat-add">+{stats.added}</span>
                    <span className="diff-stat-del">−{stats.removed}</span>
                    <span className="faint">lines changed</span>
                  </div>
                )}
                {result.changes.length > 0 && (
                  <div style={{ display: 'grid', gap: 8 }}>
                    <h4>Changes</h4>
                    {result.changes.map((c, i) => (
                      <button key={i} className="change fade-in" style={{ animationDelay: `${i * 60}ms` }} onClick={() => diffRef.current?.scrollToNewLine(c.line)}>
                        <LuCheck aria-hidden />
                        <strong>{c.title}</strong>
                        <span>
                          Line {c.line}. {c.description}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {result.remaining?.length > 0 && (
                  <div style={{ display: 'grid', gap: 8 }}>
                    <h4>Needs a manual change</h4>
                    <ul className="remaining">
                      {result.remaining.map((r) => (
                        <li key={r}>
                          <LuCircleAlert aria-hidden />
                          {r}
                        </li>
                      ))}
                    </ul>
                    {issue?.suggestion && !result.changed && (
                      <div className="ann__fix" style={{ fontSize: 'var(--text-sm)' }}>
                        {issue.suggestion}
                      </div>
                    )}
                  </div>
                )}
                <div className="field" style={{ marginTop: 4 }}>
                  <label className="label" htmlFor="fix-ins">Ask for something specific</label>
                  <textarea
                    id="fix-ins"
                    className="textarea"
                    style={{ minHeight: 70 }}
                    placeholder="For example: keep the public method names, use a logger instead of print"
                    value={instruction}
                    onChange={(e) => setInstruction(e.target.value)}
                  />
                  <button className="btn btn--ap btn--sm" style={{ justifySelf: 'start' }} onClick={() => run(instruction)} disabled={!instruction.trim()}>
                    <LuSparkles /> Fix again with this
                  </button>
                </div>
              </>
            )}
          </aside>

          <section className="sheet__main">
            <div className="diff-bar">
              <div className="segmented seg-sm" role="group" aria-label="Diff layout">
                <button aria-pressed={mode === 'split'} onClick={() => setMode('split')}>Side by side</button>
                <button aria-pressed={mode === 'unified'} onClick={() => setMode('unified')}>Unified</button>
              </div>
              <label className="check" style={{ fontSize: 'var(--text-sm)' }}>
                <input type="checkbox" checked={wrap} onChange={(e) => setWrap(e.target.checked)} /> Wrap long lines
              </label>
              <span className="faint" style={{ marginLeft: 'auto' }}>
                {mode === 'split' ? 'Left: current file. Right: fixed file.' : 'Red lines are removed, green lines are added.'}
              </span>
            </div>
            {result ? (
              result.changed ? (
                <DiffView ref={diffRef} before={base} after={result.fixedCode} language={result.language} mode={mode} wrap={wrap} />
              ) : (
                <div className="empty">
                  <div className="empty__icon">
                    <LuCircleCheck />
                  </div>
                  <h3>No automatic changes</h3>
                  <p>The findings listed on the left need a code change that is not safe to automate. Each one has a suggested fix in the findings list.</p>
                </div>
              )
            ) : (
              <div style={{ padding: 20, display: 'grid', gap: 10 }}>
                {Array.from({ length: 14 }, (_, i) => (
                  <div key={i} className="skeleton skel-line" style={{ width: `${40 + ((i * 37) % 55)}%` }} />
                ))}
              </div>
            )}
          </section>
        </div>

        <footer className="sheet__foot">
          {applied ? (
            <div className="applied-banner" style={{ flex: 1 }}>
              <LuCircleCheck aria-hidden />
              <span>
                Saved to the project. Findings in this file went from <b>{applied.findingsBefore}</b> to <b>{applied.findingsAfter}</b>.
              </span>
              <button className="btn btn--sm" style={{ marginLeft: 'auto' }} onClick={undo} disabled={applying}>
                <LuRotateCcw /> Undo
              </button>
            </div>
          ) : (
            <span className="faint" style={{ flex: 1, fontSize: 'var(--text-sm)' }}>
              {notebook ? 'Notebooks are not changed in place. Download the fixed script instead.' : 'Saving keeps a backup, so you can undo.'}
            </span>
          )}
          <button className="btn btn--ghost" onClick={() => copy(result?.fixedCode || '')} disabled={!result?.changed}>
            {copied ? <LuCheck /> : <LuCopy />} {copied ? 'Copied' : 'Copy'}
          </button>
          <button className="btn" onClick={() => download(downloadName, result.fixedCode, toast)} disabled={!result?.changed}>
            <LuDownload /> Download
          </button>
          {!applied && !notebook && (
            <button className="btn btn--glow" onClick={apply} disabled={!result?.changed || applying}>
              {applying ? <Spinner /> : <LuCheck />} Apply to project
            </button>
          )}
          {applied && (
            <button className="btn btn--primary" onClick={onClose}>
              Done
            </button>
          )}
        </footer>
      </div>
    </>,
    document.body,
  );
}
