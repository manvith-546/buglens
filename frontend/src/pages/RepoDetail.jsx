import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LuDownload, LuExternalLink, LuGitBranch, LuGitCommitHorizontal, LuRefreshCw, LuTrash2 } from 'react-icons/lu';
import { api } from '../api/endpoints';
import { LanguageBar, WeeklyBars } from '../components/charts';
import { useCrumbs, useShell } from '../components/layout/ShellContext';
import { Avatar, ErrorNote, Loading, Modal, Spinner } from '../components/ui';
import { useToast } from '../context/ToastContext';
import { useAsync } from '../hooks/useAsync';
import { timeAgo } from '../lib/format';

function labelStyle(color = '888888') {
  // GitHub label colours are chosen for white pages; lift them so text stays readable on dark panels.
  return {
    color: `color-mix(in srgb, #${color} 62%, white)`,
    borderColor: `#${color}80`,
    background: `#${color}26`,
  };
}

export default function RepoDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { reloadProjects } = useShell();
  const { data, error, loading, reload, setData } = useAsync(() => api.github.get(id), [id]);
  const [busy, setBusy] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const r = data?.repo;
  useCrumbs([{ label: 'GitHub', to: '/github' }, { label: r?.fullName || 'Repository' }]);

  const act = async (kind) => {
    setBusy(kind);
    try {
      if (kind === 'sync') {
        setData(await api.github.sync(id));
        toast.success('Synced with GitHub.');
      } else if (kind === 'import') {
        const p = await api.projects.importGithub(r.fullName, r.defaultBranch, null);
        toast.success(`${p.name} imported. Running the first analysis.`);
        reloadProjects();
        navigate(`/projects/${p.id}`, { state: { autoAnalyze: true } });
      } else if (kind === 'remove') {
        await api.github.remove(id);
        toast.success(`Stopped tracking ${r.fullName}.`);
        navigate('/github', { replace: true });
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  if (loading && !data) return <Loading label="Loading repository" />;
  if (error) {
    return (
      <div className="page">
        <ErrorNote error={error} onRetry={reload} />
      </div>
    );
  }

  const weekly = r.weeklyCommits || [];
  const total = weekly.reduce((a, b) => a + b, 0);
  const languages = Object.entries(data.languages || {}).map(([name, bytes]) => ({ name, lines: bytes }));

  return (
    <div className="page">
      <div className="page-head">
        <div style={{ minWidth: 0 }}>
          <h1>{r.fullName}</h1>
          <p>{r.description || 'No description.'}</p>
          <div className="ws-head__meta" style={{ marginTop: 10 }}>
            {r.defaultBranch && (
              <span>
                <LuGitBranch aria-hidden /> {r.defaultBranch}
              </span>
            )}
            <span>Pushed {timeAgo(r.pushedAt)}</span>
            <span>Synced {timeAgo(r.lastSyncedAt)}</span>
            {r.topics?.map((t) => (
              <span key={t} className="chip">
                {t}
              </span>
            ))}
          </div>
        </div>
        <div className="page-head__actions">
          {r.htmlUrl && (
            <a className="btn btn--ghost" href={r.htmlUrl} target="_blank" rel="noreferrer">
              <LuExternalLink /> Open on GitHub
            </a>
          )}
          <button className="btn" onClick={() => act('sync')} disabled={!!busy}>
            {busy === 'sync' ? <Spinner /> : <LuRefreshCw />} Sync now
          </button>
          <button className="btn btn--primary" onClick={() => act('import')} disabled={!!busy}>
            {busy === 'import' ? <Spinner /> : <LuDownload />} Import as project
          </button>
          <button className="btn btn--ghost" onClick={() => setConfirm(true)} aria-label="Stop tracking">
            <LuTrash2 />
          </button>
        </div>
      </div>

      <section className="cluster" style={{ '--cols': 5 }} aria-label="Repository stats">
        {[
          ['Stars', r.stars],
          ['Forks', r.forks],
          ['Watchers', r.watchers],
          ['Open pull requests', r.openPulls],
          ['Open issues', r.openIssues],
        ].map(([label, value]) => (
          <div key={label} className="cluster__cell">
            <span className="cluster__label">{label}</span>
            <span className="cluster__value">{value.toLocaleString()}</span>
          </div>
        ))}
      </section>

      <div className="grid-2" style={{ marginTop: 20 }}>
        <div className="stack">
          <section className="panel">
            <div className="panel__head">
              <h2>Commit activity</h2>
              <span className="faint" style={{ fontSize: 'var(--text-sm)' }}>
                {total} commits in the last 12 weeks
              </span>
            </div>
            <div className="panel__body">
              <WeeklyBars values={weekly} width={640} height={96} fluid />
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, color: 'var(--ink-3)', fontSize: 'var(--text-xs)' }}>
                <span>12 weeks ago</span>
                <span>This week</span>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel__head">
              <h2>Recent commits</h2>
            </div>
            <div className="list">
              {data.commits?.length === 0 && <p className="panel__body faint">No commits found.</p>}
              {data.commits?.map((c) => {
                const Row = c.url ? 'a' : 'div';
                return (
                  <Row key={c.sha} className="list__item" {...(c.url ? { href: c.url, target: '_blank', rel: 'noreferrer' } : {})}>
                    <LuGitCommitHorizontal className="faint" style={{ marginTop: 3 }} aria-hidden />
                    <div style={{ minWidth: 0 }}>
                      <div className="list__title">{c.message}</div>
                      <div className="list__meta">
                        {c.author}, {timeAgo(c.date)}
                      </div>
                    </div>
                    <code className="chip" style={{ fontFamily: 'var(--font-code)' }}>{c.sha}</code>
                  </Row>
                );
              })}
            </div>
          </section>
        </div>

        <div className="stack">
          <section className="panel">
            <div className="panel__head">
              <h2>Open pull requests</h2>
              <span className="tab__count">{data.pulls?.length || 0}</span>
            </div>
            <div className="list">
              {data.pulls?.length === 0 && <p className="panel__body faint">No open pull requests.</p>}
              {data.pulls?.map((p) => (
                <div key={p.number} className="list__item">
                  <span className="faint readout">#{p.number}</span>
                  <div style={{ minWidth: 0 }}>
                    <div className="list__title">{p.url ? <a href={p.url} target="_blank" rel="noreferrer" style={{ color: 'var(--ink)' }}>{p.title}</a> : p.title}</div>
                    <div className="list__meta">
                      {p.author}, opened {timeAgo(p.createdAt)}
                    </div>
                  </div>
                  {p.draft && <span className="chip">Draft</span>}
                </div>
              ))}
            </div>
          </section>

          <section className="panel">
            <div className="panel__head">
              <h2>Open issues</h2>
              <span className="tab__count">{data.issues?.length || 0}</span>
            </div>
            <div className="list">
              {data.issues?.length === 0 && <p className="panel__body faint">No open issues.</p>}
              {data.issues?.map((i) => (
                <div key={i.number} className="list__item">
                  <span className="faint readout">#{i.number}</span>
                  <div style={{ minWidth: 0 }}>
                    <div className="list__title">{i.title}</div>
                    <div>
                      {i.labels?.map((l) => (
                        <span key={l.name} className="label-chip" style={labelStyle(l.color)}>
                          {l.name}
                        </span>
                      ))}
                    </div>
                    <div className="list__meta">
                      {i.author}, {timeAgo(i.createdAt)}, {i.comments} comments
                    </div>
                  </div>
                  <span />
                </div>
              ))}
            </div>
          </section>

          {languages.length > 0 && (
            <section className="panel">
              <div className="panel__head">
                <h2>Languages</h2>
              </div>
              <div className="panel__body">
                <LanguageBar languages={languages} />
              </div>
            </section>
          )}

          {data.contributors?.length > 0 && (
            <section className="panel">
              <div className="panel__head">
                <h2>Top contributors</h2>
              </div>
              <div className="contributors">
                {data.contributors.map((c) => (
                  <div key={c.login} className="contributor">
                    <Avatar name={c.login} src={c.avatarUrl} size={28} />
                    <div>
                      <div>{c.login}</div>
                      <div className="faint" style={{ fontSize: 'var(--text-xs)' }}>
                        {c.contributions} commits
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {confirm && (
        <Modal
          title={`Stop tracking ${r.fullName}?`}
          description="The repository stays on GitHub. You can track it again at any time."
          onClose={() => setConfirm(false)}
          footer={
            <>
              <button className="btn btn--ghost" onClick={() => setConfirm(false)}>
                Keep tracking
              </button>
              <button className="btn btn--danger" onClick={() => act('remove')} disabled={!!busy}>
                {busy === 'remove' && <Spinner />} Stop tracking
              </button>
            </>
          }
        >
          <p className="muted">
            Imported projects are not affected. <Link to="/projects">See projects</Link>
          </p>
        </Modal>
      )}
    </div>
  );
}
