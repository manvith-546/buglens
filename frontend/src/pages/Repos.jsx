import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LuCircleDot, LuGitFork, LuGitPullRequest, LuGithub, LuStar } from 'react-icons/lu';
import { api } from '../api/endpoints';
import { WeeklyBars } from '../components/charts';
import { useCrumbs } from '../components/layout/ShellContext';
import { EmptyState, ErrorNote, Loading, Spinner } from '../components/ui';
import { useToast } from '../context/ToastContext';
import { useAsync } from '../hooks/useAsync';
import { compact, timeAgo } from '../lib/format';
import { langColor } from '../lib/languages';

export function RepoStats({ r }) {
  return (
    <div className="repo-stats">
      {r.language && (
        <span>
          <span className="dot" style={{ background: langColor(r.language) }} /> {r.language}
        </span>
      )}
      <span title="Stars">
        <LuStar aria-hidden /> {compact(r.stars)}
      </span>
      <span title="Forks">
        <LuGitFork aria-hidden /> {compact(r.forks)}
      </span>
      <span title="Open pull requests">
        <LuGitPullRequest aria-hidden /> {r.openPulls}
      </span>
      <span title="Open issues">
        <LuCircleDot aria-hidden /> {r.openIssues}
      </span>
    </div>
  );
}

export default function Repos() {
  useCrumbs([{ label: 'GitHub' }]);
  const toast = useToast();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useAsync(() => api.github.list(), []);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);

  const track = async (e) => {
    e.preventDefault();
    if (!input.trim()) return;
    setBusy(true);
    try {
      const res = await api.github.track(input.trim());
      toast.success(`Tracking ${res.repo.fullName}.`);
      setInput('');
      navigate(`/github/${res.repo.id}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>GitHub repositories</h1>
          <p>Follow commits, pull requests, issues and contributors for the repositories you care about.</p>
        </div>
      </div>

      <form className="track-bar" onSubmit={track}>
        <div className="input-group">
          <LuGithub aria-hidden />
          <input className="input" placeholder="owner/name or https://github.com/owner/name" value={input} onChange={(e) => setInput(e.target.value)} aria-label="Repository" />
        </div>
        <button className="btn btn--primary" disabled={busy || !input.trim()}>
          {busy && <Spinner />} Track repository
        </button>
      </form>

      {loading && !data && <Loading label="Loading repositories" />}
      {error && <ErrorNote error={error} onRetry={reload} />}
      {data && data.length === 0 && (
        <div className="panel">
          <EmptyState icon={LuGithub} title="No repositories tracked yet">
            Enter a public repository above, for example spring-projects/spring-petclinic. Add GITHUB_TOKEN on the server for private ones.
          </EmptyState>
        </div>
      )}
      {data && data.length > 0 && (
        <section className="panel">
          {data.map((r) => {
            const total = (r.weeklyCommits || []).reduce((a, b) => a + b, 0);
            return (
              <Link key={r.id} to={`/github/${r.id}`} className="repo-row">
                <div style={{ minWidth: 0 }}>
                  <div className="repo-row__name">{r.fullName}</div>
                  <div className="repo-row__desc">{r.description || 'No description.'}</div>
                </div>
                <RepoStats r={r} />
                <div>
                  <WeeklyBars values={r.weeklyCommits} width={200} height={30} />
                  <div className="faint" style={{ fontSize: 'var(--text-xs)', marginTop: 6 }}>
                    {total} commits in 12 weeks, pushed {timeAgo(r.pushedAt)}
                  </div>
                </div>
              </Link>
            );
          })}
        </section>
      )}
    </div>
  );
}
