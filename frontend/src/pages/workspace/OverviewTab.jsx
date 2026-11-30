import { LuGauge } from 'react-icons/lu';
import HealthGauge from '../../components/charts/HealthGauge';
import { LanguageBar, ScoreTrend, SeverityBars } from '../../components/charts';
import { EmptyState, Grade, Spinner } from '../../components/ui';
import { Provider, Summary } from '../../components/workspace/Results';
import { compact, fileName, plural } from '../../lib/format';
import { langColor } from '../../lib/languages';

const GRADE_WORDS = { A: 'Excellent', B: 'Good', C: 'Fair', D: 'Needs work', F: 'At risk' };

const BREAKDOWN = [
  ['issues', 'Findings'],
  ['complexity', 'Complexity'],
  ['documentation', 'Comments'],
  ['fileSize', 'Large files'],
  ['criticalGate', 'Critical finding cap'],
];

export default function OverviewTab({ report, history, analyzing, onAnalyze, onOpenFile, onShowSeverity }) {
  if (!report) {
    return (
      <div className="panel">
        <EmptyState
          icon={LuGauge}
          title={analyzing ? 'Analyzing the project' : 'No health report yet'}
          actions={
            <button className="btn btn--ap" onClick={onAnalyze} disabled={analyzing}>
              {analyzing ? <Spinner /> : <LuGauge />} {analyzing ? 'Analyzing' : 'Run analysis'}
            </button>
          }
        >
          {analyzing
            ? 'Reading every source file, measuring complexity and checking for bugs and security issues.'
            : 'Run an analysis to score this project, find bugs and security issues, and see which files need attention first.'}
        </EmptyState>
      </div>
    );
  }

  const m = report.metrics || {};
  const categories = Object.entries(report.categoryCounts || {}).sort((a, b) => b[1] - a[1]);
  const maxCat = Math.max(1, ...categories.map(([, n]) => n));

  return (
    <div className="overview">
      <section className="panel health" aria-label="Project health">
        <div className="health__gauge">
          <HealthGauge score={report.qualityScore} grade={report.grade} target={80} />
          <div className="health__caption">
            <Grade grade={report.grade} />
            <span>{GRADE_WORDS[report.grade] || ''}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <svg width="12" height="10" viewBox="-8 -7 16 14" aria-hidden>
                <path d="M -8 -7 L 8 -7 L 8 3 L 3 3 L 0 7 L -3 3 L -8 3 Z" fill="var(--ap)" />
              </svg>
              Target 80
            </span>
          </div>
        </div>
        <Summary text={report.summary} provider={report.provider} />
        <Provider provider={report.provider} />
        <div className="breakdown">
          <h4 style={{ color: 'var(--ink)', marginBottom: 2 }}>Where the points went</h4>
          {BREAKDOWN.filter(([key]) => (report.scoreBreakdown?.[key] ?? 0) !== 0).map(([key, label]) => (
            <div key={key}>
              <span>{label}</span>
              <b>{report.scoreBreakdown[key].toFixed(1)}</b>
            </div>
          ))}
          {BREAKDOWN.every(([key]) => (report.scoreBreakdown?.[key] ?? 0) === 0) && <span>No deductions. Nicely done.</span>}
        </div>
        <div style={{ paddingTop: 16, borderTop: '1px solid var(--line)' }}>
          <h4 style={{ marginBottom: 10 }}>Score over time</h4>
          <ScoreTrend points={history} />
        </div>
      </section>

      <div className="stack">
        <section className="panel">
          <div className="panel__head">
            <h2>Codebase</h2>
          </div>
          <div className="metrics">
            <div className="metric">
              <b>{m.files}</b>
              <span>Files</span>
              <small>{m.codeFiles} with code</small>
            </div>
            <div className="metric">
              <b>{compact(m.loc)}</b>
              <span>Lines of code</span>
              <small>{compact(m.commentLines)} comment lines</small>
            </div>
            <div className="metric">
              <b>{m.functions}</b>
              <span>Functions</span>
              <small>{plural(m.largeFiles || 0, 'large file')}</small>
            </div>
            <div className="metric">
              <b>{m.avgComplexity?.toFixed(1)}</b>
              <span>Avg complexity</span>
              <small title={m.maxComplexityAt || ''}>max {m.maxComplexity}{m.maxComplexityAt ? ` in ${fileName(m.maxComplexityAt.split(':')[0])}` : ''}</small>
            </div>
            <div className="metric">
              <b>{Math.round((m.commentRatio || 0) * 100)}%</b>
              <span>Comment ratio</span>
              <small>{m.commentRatio < 0.1 ? 'below the 10% guideline' : 'healthy'}</small>
            </div>
            <div className="metric">
              <b>{report.issueCount}</b>
              <span>Findings</span>
              <small>{(report.severityCounts?.critical || 0) + (report.severityCounts?.high || 0)} critical or high</small>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel__head">
            <h2>Languages</h2>
          </div>
          <div className="panel__body">
            <LanguageBar languages={report.languages} />
          </div>
        </section>

        <div className="grid-halves">
          <section className="panel">
            <div className="panel__head">
              <h2>Findings by severity</h2>
            </div>
            <div className="panel__body">
              <SeverityBars counts={report.severityCounts} onSelect={onShowSeverity} />
            </div>
          </section>
          <section className="panel">
            <div className="panel__head">
              <h2>Findings by category</h2>
            </div>
            <div className="panel__body" style={{ display: 'grid', gap: 10 }}>
              {categories.length === 0 && <p className="faint">None.</p>}
              {categories.map(([cat, n]) => (
                <div key={cat} style={{ display: 'grid', gridTemplateColumns: '112px minmax(0,1fr) 30px', alignItems: 'center', gap: 12 }}>
                  <span style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-2)', textTransform: 'capitalize' }}>{cat}</span>
                  <span style={{ height: 8, borderRadius: 4, background: 'var(--raised)', overflow: 'hidden' }}>
                    <span style={{ display: 'block', height: '100%', width: `${(n / maxCat) * 100}%`, background: 'var(--ink-3)', borderRadius: 4 }} />
                  </span>
                  <span className="readout" style={{ textAlign: 'right', fontSize: 17, fontWeight: 600 }}>{n}</span>
                </div>
              ))}
            </div>
          </section>
        </div>

        <section className="panel">
          <div className="panel__head">
            <h2>Hotspots</h2>
            <span className="faint" style={{ fontSize: 'var(--text-xs)' }}>Files to fix first</span>
          </div>
          {report.hotspots?.length ? (
            <table className="table">
              <thead>
                <tr>
                  <th>File</th>
                  <th className="num">Findings</th>
                  <th className="num">Max complexity</th>
                  <th className="num">Lines</th>
                </tr>
              </thead>
              <tbody>
                {report.hotspots.map((h) => (
                  <tr key={h.path} className="is-clickable" onClick={() => onOpenFile(h.path)}>
                    <td style={{ maxWidth: 0, width: '60%' }}>
                      <div className="hotspot-path">
                        <span className="dot" style={{ background: langColor(h.language) }} />
                        <span title={h.path}>{h.path}</span>
                      </div>
                    </td>
                    <td className="num">{h.issues}</td>
                    <td className="num" style={{ color: h.complexity > 10 ? 'var(--caution)' : undefined }}>{h.complexity}</td>
                    <td className="num">{h.loc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="panel__body faint">No hotspots. Every file is under the complexity and findings thresholds.</p>
          )}
        </section>
      </div>
    </div>
  );
}
