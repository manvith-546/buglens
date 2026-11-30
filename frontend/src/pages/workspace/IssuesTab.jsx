import { useMemo, useState } from 'react';
import { LuCircleCheck, LuSearch, LuWandSparkles } from 'react-icons/lu';
import { api } from '../../api/endpoints';
import { EmptyState, ErrorNote, Loading, SeverityBadge } from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { SEVERITIES } from '../../lib/format';

const CATEGORIES = ['bug', 'security', 'performance', 'maintainability', 'style'];

export default function IssuesTab({ projectId, version, initialSeverity, onOpenFile, onFix }) {
  const { data, error, loading, reload } = useAsync(() => api.projects.issues(projectId), [projectId, version]);
  const [severity, setSeverity] = useState(initialSeverity || null);
  const [category, setCategory] = useState('');
  const [source, setSource] = useState('');
  const [query, setQuery] = useState('');

  const all = data || [];
  const counts = useMemo(() => Object.fromEntries(SEVERITIES.map((s) => [s, all.filter((i) => i.severity === s).length])), [all]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter(
      (i) =>
        (!severity || i.severity === severity) &&
        (!category || i.category === category) &&
        (!source || i.source === source) &&
        (!q || `${i.title} ${i.message} ${i.path}`.toLowerCase().includes(q)),
    );
  }, [all, severity, category, source, query]);

  if (loading && !data) return <Loading label="Loading findings" />;
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (all.length === 0) {
    return (
      <div className="panel">
        <EmptyState icon={LuCircleCheck} title="No findings">
          The analysis found nothing to fix. Run Find bugs on individual files for a deeper, model-based check.
        </EmptyState>
      </div>
    );
  }

  const clear = () => {
    setSeverity(null);
    setCategory('');
    setSource('');
    setQuery('');
  };

  return (
    <>
      <div className="filters">
        {SEVERITIES.map((s) => (
          <button key={s} className="filter-chip" aria-pressed={severity === s} onClick={() => setSeverity(severity === s ? null : s)}>
            <span className={`dot`} style={{ background: `var(--${{ critical: 'warn', high: 'high', medium: 'caution', low: 'nav' }[s]})` }} />
            {s} <b>{counts[s]}</b>
          </button>
        ))}
        <select className="select" style={{ width: 180, height: 32 }} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c[0].toUpperCase() + c.slice(1)}
            </option>
          ))}
        </select>
        <select className="select" style={{ width: 170, height: 32 }} value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source">
          <option value="">All sources</option>
          <option value="static">Static analysis</option>
          <option value="ai">AI bug finder</option>
        </select>
        <div className="input-group" style={{ flex: '1 1 200px', maxWidth: 320 }}>
          <LuSearch aria-hidden />
          <input className="input" style={{ height: 32 }} placeholder="Search findings" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search findings" />
        </div>
      </div>

      <section className="panel" style={{ overflowX: 'auto' }}>
        {shown.length === 0 ? (
          <EmptyState icon={LuSearch} title="No findings match these filters" actions={<button className="btn" onClick={clear}>Clear filters</button>} />
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 110 }}>Severity</th>
                <th>Finding</th>
                <th>Location</th>
                <th style={{ width: 90 }}>Source</th>
                <th style={{ width: 96 }}>
                  <span className="sr-only">Fix</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((i, n) => (
                <tr
                  key={i.id ?? `${i.path}:${i.line}:${i.title}`}
                  className="is-clickable fade-in"
                  style={{ animationDelay: `${Math.min(n, 16) * 25}ms` }}
                  onClick={() => onOpenFile(i.path, i.line)}
                >
                  <td>
                    <SeverityBadge severity={i.severity} />
                  </td>
                  <td>
                    <div className="issue-title">{i.title}</div>
                    <div className="issue-msg">{i.message}</div>
                  </td>
                  <td>
                    <span className="issue-loc" title={i.path}>
                      {i.path.split('/').pop()}:{i.line}
                    </span>
                  </td>
                  <td>
                    <span className={`source-tag${i.source === 'ai' ? ' source-tag--ai' : ''}`}>{i.source === 'ai' ? 'AI' : 'Static'}</span>
                  </td>
                  <td>
                    <button
                      className="btn btn--ap btn--sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        onFix(i);
                      }}
                      aria-label={`Fix ${i.title} in ${i.path.split('/').pop()}`}
                    >
                      <LuWandSparkles /> Fix
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <p className="faint" style={{ marginTop: 10, fontSize: 'var(--text-xs)' }}>
        Showing {shown.length} of {all.length}. Click a finding to open it in the code view, or press Fix to get corrected code.
      </p>
    </>
  );
}
