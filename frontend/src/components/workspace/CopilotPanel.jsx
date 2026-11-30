import { useState } from 'react';
import { LuBookOpen, LuBug, LuFlaskConical, LuScanSearch, LuWandSparkles } from 'react-icons/lu';
import { api } from '../../api/endpoints';
import { useToast } from '../../context/ToastContext';
import { fileName } from '../../lib/format';
import { isSourcePath } from '../../lib/languages';
import { CopyButton, Spinner } from '../ui';
import { BugsResult, DocsResult, Provider, ReviewResult, TestsResult, Warning } from './Results';

export const ACTIONS = [
  { key: 'bugs', label: 'Find bugs', hint: 'Defects and security', icon: LuBug, running: 'Looking for bugs' },
  { key: 'review', label: 'Review code', hint: 'Scores and comments', icon: LuScanSearch, running: 'Reviewing' },
  { key: 'tests', label: 'Write tests', hint: 'Unit test file', icon: LuFlaskConical, running: 'Writing tests' },
  { key: 'docs', label: 'Write docs', hint: 'API documentation', icon: LuBookOpen, running: 'Writing documentation' },
];

/**
 * Runs AI actions on the open file. Results are cached per file+action by the parent
 * so switching files and coming back keeps them.
 */
export default function CopilotPanel({ projectId, path, results, setResult, onJump, onIssuesChanged, onFix, findings = 0 }) {
  const toast = useToast();
  const [running, setRunning] = useState(null);
  const [active, setActive] = useState('bugs');
  const supported = path && isSourcePath(path);
  const key = (action) => `${path}::${action}`;
  const result = path ? results[key(active)] : null;

  const run = async (action) => {
    setActive(action);
    if (!path || running) return;
    setRunning(action);
    try {
      let res;
      if (action === 'bugs') res = await api.ai.bugs(projectId, path);
      else if (action === 'review') res = await api.ai.review(projectId, path);
      else if (action === 'tests') res = await api.ai.tests(projectId, path);
      else res = await api.ai.docs(projectId, 'file', path);
      setResult(key(action), res);
      if (action === 'bugs') onIssuesChanged?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRunning(null);
    }
  };

  const meta = ACTIONS.find((a) => a.key === active);

  return (
    <>
      <div className="pane-head">
        <h3>Copilot</h3>
        {path && <span className="faint" style={{ fontSize: 'var(--text-xs)' }}>{fileName(path)}</span>}
      </div>
      <div style={{ padding: '14px 12px 4px', display: 'grid', gap: 8 }}>
        <button className="btn btn--glow btn--lg btn--block" onClick={onFix} disabled={!supported}>
          <LuWandSparkles aria-hidden /> Fix it
        </button>
        <span className="faint" style={{ fontSize: 'var(--text-xs)', textAlign: 'center' }}>
          {supported
            ? findings
              ? `Get corrected code for the ${findings} finding${findings === 1 ? '' : 's'} in this file`
              : 'Get corrected code for this file'
            : 'Open a source file to fix it'}
        </span>
      </div>
      <div className="copilot__actions">
        {ACTIONS.map(({ key: k, label, hint, icon: Icon }) => (
          <button
            key={k}
            className={`copilot__action${active === k ? ' is-active' : ''}`}
            onClick={() => (results[key(k)] && active !== k ? setActive(k) : run(k))}
            disabled={!supported || (running && running !== k)}
            aria-pressed={active === k}
          >
            {running === k ? <Spinner /> : <Icon aria-hidden />}
            <strong>{label}</strong>
            <span>{results[key(k)] ? 'Done. Click to view' : hint}</span>
          </button>
        ))}
      </div>
      <div className="pane-scroll">
        <div className="copilot__result">
          {!path && <p className="muted">Open a file to run the copilot on it.</p>}
          {path && !supported && <p className="muted">The copilot works on source code and config files. Choose a code file from the tree.</p>}
          {supported && running === active && (
            <div className="loading-block" style={{ padding: '32px 0' }}>
              <Spinner large />
              <span>{meta.running} in {fileName(path)}</span>
            </div>
          )}
          {supported && !result && running !== active && (
            <div style={{ display: 'grid', gap: 12 }}>
              <p className="muted">
                {meta.label} runs on <span className="mono">{fileName(path)}</span>. The result is saved to your history.
              </p>
              <button className="btn btn--ap" onClick={() => run(active)} disabled={!!running}>
                <meta.icon aria-hidden /> {meta.label}
              </button>
            </div>
          )}
          {supported && result && running !== active && (
            <div className="fade-in" style={{ display: 'grid', gap: 16 }} key={`${path}-${active}`}>
              <Provider
                provider={result.provider}
                extra={
                  active === 'docs' ? <CopyButton text={result.markdown} label="Copy Markdown" /> : (
                    <button className="btn btn--ghost btn--sm" onClick={() => run(active)} disabled={!!running}>Run again</button>
                  )
                }
              />
              <Warning text={result.warning} />
              {active === 'bugs' && <BugsResult result={result} onJump={onJump} />}
              {active === 'review' && <ReviewResult result={result} onJump={onJump} />}
              {active === 'tests' && <TestsResult result={result} />}
              {active === 'docs' && <DocsResult result={result} />}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
