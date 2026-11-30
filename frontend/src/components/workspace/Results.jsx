import { LuCheck, LuCircleAlert, LuCircleCheck, LuMapPin, LuSparkles } from 'react-icons/lu';
import { Meter } from '../charts';
import { CodeBlock, Grade, Markdown, SeverityBadge } from '../ui';
import { SeverityBars } from '../charts';

const OFFLINE = /offline|demo code search/i;

export function Provider({ provider, extra }) {
  if (!provider) return null;
  const ai = !OFFLINE.test(provider);
  return (
    <div className="copilot__provider">
      <span className={ai ? 'ap-tag' : ''}>
        {ai && <LuSparkles aria-hidden />}
        {provider}
      </span>
      {extra}
    </div>
  );
}

export function Warning({ text }) {
  return text ? <div className="warning-note">{text}</div> : null;
}

export function Summary({ text, provider }) {
  if (!text) return null;
  return OFFLINE.test(provider || '') ? <p className="muted">{text}</p> : <p className="ap-note">{text}</p>;
}

export function BugsResult({ result, onJump }) {
  return (
    <>
      <Summary text={result.summary} provider={result.provider} />
      {result.issues.length === 0 ? (
        <p className="muted" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <LuCircleCheck style={{ color: 'var(--ok)' }} /> No defects found in this file.
        </p>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {result.issues.map((i, k) => (
            <article key={k} className="finding">
              <div className="finding__top">
                <SeverityBadge severity={i.severity} />
                <strong>{i.title}</strong>
                <button className="finding__line" onClick={() => onJump?.(i.line)} title="Show in code">
                  L{i.line}
                </button>
              </div>
              {i.message && <p>{i.message}</p>}
              {i.suggestion && <p className="finding__fix">{i.suggestion}</p>}
            </article>
          ))}
        </div>
      )}
    </>
  );
}

export function ReviewResult({ result, onJump }) {
  return (
    <>
      <div className="score-head">
        <b>{result.score}</b>
        <div>
          <Grade grade={result.grade} />
          <div className="faint" style={{ fontSize: 'var(--text-xs)', marginTop: 4 }}>
            review score
          </div>
        </div>
      </div>
      <Summary text={result.summary} provider={result.provider} />
      <div className="meters">
        {result.categories.map((c) => (
          <Meter key={c.name} label={c.name} score={c.score} note={c.note} />
        ))}
      </div>
      {result.strengths?.length > 0 && (
        <div>
          <h4 style={{ marginBottom: 8 }}>What is working</h4>
          <ul className="strengths">
            {result.strengths.map((s) => (
              <li key={s}>
                <LuCircleCheck aria-hidden />
                {s}
              </li>
            ))}
          </ul>
        </div>
      )}
      {result.comments.length > 0 && (
        <div style={{ display: 'grid', gap: 10 }}>
          <h4>Line comments</h4>
          {result.comments.map((c, k) => (
            <article key={k} className="finding">
              <div className="finding__top">
                <SeverityBadge severity={c.severity} />
                <strong>{c.title}</strong>
                <button className="finding__line" onClick={() => onJump?.(c.line)} title="Show in code">
                  L{c.line}
                </button>
              </div>
              {c.message && <p>{c.message}</p>}
              {c.suggestion && <p className="finding__fix">{c.suggestion}</p>}
            </article>
          ))}
        </div>
      )}
    </>
  );
}

export function TestsResult({ result }) {
  if (!result.code) {
    return <p className="muted">{result.notes?.[0] || 'No tests were generated for this file.'}</p>;
  }
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <span className="chip">{result.framework}</span>
        <span className="chip">
          {result.cases} test case{result.cases === 1 ? '' : 's'}
        </span>
      </div>
      {result.notes?.length > 0 && (
        <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--ink-2)', fontSize: 'var(--text-sm)', display: 'grid', gap: 4 }}>
          {result.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      <CodeBlock code={result.code} language={result.language} title={result.fileName} />
    </>
  );
}

export function DocsResult({ result }) {
  return <Markdown source={result.markdown} />;
}

export function Diagnosis({ result }) {
  const confidenceTone = { high: 'var(--ok)', medium: 'var(--caution)', low: 'var(--ink-3)' }[result.confidence];
  return (
    <div className="diagnosis">
      <Provider provider={result.provider} />
      <Warning text={result.warning} />
      <div className="diagnosis__head">
        <div className="diagnosis__meta">
          <span className="chip">{result.errorType}</span>
          {result.location?.file && (
            <span className="chip" title="Where it failed">
              <LuMapPin aria-hidden /> {result.location.file}
              {result.location.line ? `:${result.location.line}` : ''}
            </span>
          )}
          <span className="chip" style={{ color: confidenceTone }}>
            {result.confidence} confidence
          </span>
        </div>
        <h2>{result.title}</h2>
        <p className="muted">{result.summary}</p>
      </div>
      <dl className="kv" style={{ margin: 0 }}>
        <dt>Root cause</dt>
        <dd className="ap-note" style={{ marginTop: 6 }}>
          {result.rootCause}
        </dd>
      </dl>
      <Markdown source={result.explanation} />
      {result.fixSteps?.length > 0 && (
        <div>
          <h3 style={{ marginBottom: 12 }}>How to fix it</h3>
          <ol className="steps">
            {result.fixSteps.map((s) => (
              <li key={s}>
                <Markdown source={s} />
              </li>
            ))}
          </ol>
        </div>
      )}
      {result.fixedCode && <CodeBlock code={result.fixedCode} language={result.language} title="Suggested fix" />}
    </div>
  );
}

export function AnalysisResult({ result }) {
  return (
    <>
      <div className="score-head">
        <b>{Math.round(result.qualityScore)}</b>
        <div>
          <Grade grade={result.grade} />
          <div className="faint" style={{ fontSize: 'var(--text-xs)', marginTop: 4 }}>
            quality score, {result.issueCount} findings
          </div>
        </div>
      </div>
      <Summary text={result.summary} provider={result.provider} />
      {result.severityCounts && <SeverityBars counts={result.severityCounts} />}
    </>
  );
}

export function FixResult({ result }) {
  return (
    <>
      <Summary text={result.summary} provider={result.provider} />
      {result.changes?.length > 0 && (
        <div style={{ display: 'grid', gap: 8 }}>
          {result.changes.map((c, i) => (
            <div key={i} className="change">
              <LuCheck aria-hidden />
              <strong>{c.title}</strong>
              <span>
                Line {c.line}. {c.description}
              </span>
            </div>
          ))}
        </div>
      )}
      {result.remaining?.length > 0 && (
        <ul className="remaining">
          {result.remaining.map((r) => (
            <li key={r}>
              <LuCircleAlert aria-hidden />
              {r}
            </li>
          ))}
        </ul>
      )}
      {result.changed && <CodeBlock code={result.fixedCode} language={result.language} title={`Fixed ${(result.path || '').split('/').pop()}`} />}
    </>
  );
}
