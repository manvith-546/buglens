import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  LuBookOpen, LuBug, LuCheck, LuFlaskConical, LuFolderGit2, LuGauge, LuGithub, LuMessagesSquare, LuPlus, LuScanSearch,
  LuSparkles, LuTerminal, LuTrash2, LuUpload, LuWandSparkles, LuX,
} from 'react-icons/lu';
import { api } from '../api/endpoints';
import { LanguageBar, SeverityBars, WeeklyBars } from '../components/charts';
import { useCrumbs } from '../components/layout/ShellContext';
import { EmptyState, ErrorNote, Grade, Loading } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useAsync } from '../hooks/useAsync';
import { CountUp } from '../hooks/useCountUp';
import { TypeIcon } from './History';
import { compact, greeting, plural, timeAgo } from '../lib/format';
import { langColor } from '../lib/languages';

const ACTIVITY = {
  ANALYSIS: { icon: LuGauge, tone: 'nav' },
  BUGS: { icon: LuBug, tone: 'ap' },
  REVIEW: { icon: LuScanSearch, tone: 'ap' },
  TESTS: { icon: LuFlaskConical, tone: 'ap' },
  DOCS: { icon: LuBookOpen, tone: 'ap' },
  ERROR_EXPLAINED: { icon: LuTerminal, tone: 'ap' },
  FIX: { icon: LuWandSparkles, tone: 'ap' },
  CHAT: { icon: LuMessagesSquare, tone: 'ap' },
  PROJECT_CREATED: { icon: LuFolderGit2, tone: 'nav' },
  PROJECT_DELETED: { icon: LuTrash2, tone: '' },
  REPO_TRACKED: { icon: LuGithub, tone: 'nav' },
  REPO_SYNCED: { icon: LuGithub, tone: '' },
  REPO_REMOVED: { icon: LuGithub, tone: '' },
  WELCOME: { icon: LuSparkles, tone: 'ap' },
};

export function ActivityItem({ item }) {
  const meta = ACTIVITY[item.type] || { icon: LuSparkles, tone: '' };
  const Icon = meta.icon;
  const text = item.projectId ? <Link to={`/projects/${item.projectId}`} style={{ color: 'var(--ink)' }}>{item.message}</Link> : item.message;
  return (
    <div className="timeline__item">
      <span className={`timeline__icon${meta.tone ? ` timeline__icon--${meta.tone}` : ''}`}>
        <Icon aria-hidden />
      </span>
      <div>
        <div className="timeline__text">{text}</div>
        <div className="timeline__time">{timeAgo(item.createdAt)}</div>
      </div>
    </div>
  );
}

const ONBOARD_KEY = 'buglens.onboarding.hidden';

function readHidden() {
  try {
    return localStorage.getItem(ONBOARD_KEY) === '1';
  } catch {
    return false;
  }
}

function Onboarding({ stats, analyzed, firstProject, onNewProject }) {
  const [hidden, setHidden] = useState(readHidden);
  const steps = [
    { label: 'Add a project', done: stats.projects > 0, action: onNewProject },
    { label: 'Run an analysis', done: analyzed > 0, to: firstProject ? `/projects/${firstProject}` : null },
    { label: 'Fix a file with Fix it', done: stats.fixes > 0, to: firstProject ? `/projects/${firstProject}/issues` : null },
    { label: 'Ask a question about the code', done: stats.chats > 0, to: firstProject ? `/projects/${firstProject}/ask` : null },
    { label: 'Explain an error message', done: stats.errorsExplained > 0, to: '/explain' },
    { label: 'Track a GitHub repository', done: stats.trackedRepos > 0, to: '/github' },
  ];
  const done = steps.filter((s) => s.done).length;
  if (hidden || done === steps.length) return null;
  const hide = () => {
    setHidden(true);
    try {
      localStorage.setItem(ONBOARD_KEY, '1');
    } catch {
      /* storage can be unavailable; hiding for this visit is enough */
    }
  };
  return (
    <section className="onboard reveal" style={{ '--i': 1, marginBottom: 20 }} aria-label="Getting started">
      <div className="onboard__top">
        <div>
          <h2 style={{ fontSize: 'var(--text-lg)' }}>Get to know BugLens</h2>
          <p className="muted" style={{ marginTop: 4, fontSize: 'var(--text-sm)' }}>
            {done} of {steps.length} done. Each step takes about a minute.
          </p>
        </div>
        <button className="icon-btn" onClick={hide} aria-label="Hide getting started">
          <LuX />
        </button>
      </div>
      <div className="onboard__bar" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done}>
        <span style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <div className="onboard__steps">
        {steps.map((s) => {
          const inner = (
            <>
              <span className="step__check">
                <LuCheck aria-hidden />
              </span>
              <span className="step__label">{s.label}</span>
            </>
          );
          const cls = `step${s.done ? ' is-done' : ''}`;
          if (s.done || (!s.to && !s.action)) return <div key={s.label} className={cls}>{inner}</div>;
          if (s.action) {
            return (
              <button key={s.label} className={cls} onClick={s.action}>
                {inner}
              </button>
            );
          }
          return (
            <Link key={s.label} className={cls} to={s.to}>
              {inner}
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function RecentWork() {
  const { data } = useAsync(() => api.history.list({ size: 6 }), []);
  const items = data?.items || [];
  return (
    <section className="panel">
      <div className="panel__head">
        <h2>Recent work</h2>
        <Link to="/history" style={{ fontSize: 'var(--text-sm)' }}>Open history</Link>
      </div>
      <div className="list">
        {!data && (
          <div style={{ padding: 18 }}>
            <div className="skeleton skel-line" style={{ width: '70%' }} />
          </div>
        )}
        {data && items.length === 0 && <p className="faint" style={{ padding: '12px 18px' }}>Analyses, fixes and questions you run show up here.</p>}
        {items.map((h) => (
          <Link key={h.id} to="/history" className="list__item" style={{ alignItems: 'center' }}>
            <TypeIcon type={h.type} />
            <div style={{ minWidth: 0 }}>
              <div className="list__title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.title.replace(/`|\*\*/g, '')}</div>
              <div className="list__meta">
                {h.projectName ? `${h.projectName}, ` : ''}
                {timeAgo(h.createdAt)}
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default function Dashboard() {
  useCrumbs([{ label: 'Dashboard' }]);
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useAsync(() => api.dashboard(), []);
  const newProject = () => navigate('/projects', { state: { openNew: true } });

  if (loading && !data) return <Loading label="Loading your workspace" />;
  if (error) {
    return (
      <div className="page">
        <ErrorNote error={error} onRetry={reload} />
      </div>
    );
  }

  const { stats, severity, recentProjects, repos, activity } = data;
  const first = (user?.name || '').split(' ')[0];
  const analyzed = recentProjects.filter((p) => p.qualityScore != null).length;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>
            {greeting()}
            {first ? `, ${first}` : ''}
          </h1>
          <p>
            {stats.projects
              ? `${plural(stats.projects, 'project')} with ${plural(stats.openIssues, 'open finding')}.`
              : 'Add your first project to get a health report.'}
          </p>
        </div>
        <div className="page-head__actions">
          <Link to="/explain" className="btn">
            <LuTerminal /> Explain an error
          </Link>
          <button className="btn btn--primary" onClick={newProject}>
            <LuPlus /> New project
          </button>
        </div>
      </div>

      {stats.projects === 0 ? (
        <>
        <Onboarding stats={stats} analyzed={0} onNewProject={newProject} />
        <div className="panel reveal" style={{ '--i': 2 }}>
          <EmptyState
            icon={LuFolderGit2}
            title="Start with a project"
            actions={
              <>
                <button className="btn btn--primary" onClick={newProject}>
                  <LuUpload /> Upload a zip
                </button>
                <button className="btn" onClick={newProject}>
                  <LuGithub /> Import from GitHub
                </button>
              </>
            }
          >
            BugLens scores the code, lists bugs and security issues by severity, fixes them for you, and writes tests and docs for any file.
          </EmptyState>
        </div>
        </>
      ) : (
        <>
          <Onboarding stats={stats} analyzed={analyzed} firstProject={recentProjects[0]?.id} onNewProject={newProject} />
          <section className="cluster reveal" style={{ '--i': 2 }} aria-label="Workspace totals">
            <div className="cluster__cell">
              <span className="cluster__label">Average quality</span>
              <span className="cluster__value">
                <CountUp value={stats.avgQuality != null ? Math.round(stats.avgQuality) : null} />
                <small>/ 100</small>
              </span>
              <span className="cluster__sub">across {plural(analyzed, 'analyzed project')}</span>
            </div>
            <div className="cluster__cell">
              <span className="cluster__label">Open findings</span>
              <span className="cluster__value">
                <CountUp value={stats.openIssues} />
              </span>
              <span className="cluster__sub">
                {severity.critical} critical, {severity.high} high
              </span>
            </div>
            <div className="cluster__cell">
              <span className="cluster__label">Lines of code</span>
              <span className="cluster__value">
                <CountUp value={stats.linesOfCode} format={(v) => compact(Math.round(v))} />
              </span>
              <span className="cluster__sub">in {plural(stats.files, 'file')}</span>
            </div>
            <div className="cluster__cell">
              <span className="cluster__label">AI actions</span>
              <span className="cluster__value">
                <CountUp value={stats.reviews + stats.testsGenerated + stats.docsGenerated + stats.errorsExplained + (stats.fixes || 0) + (stats.chats || 0)} />
              </span>
              <span className="cluster__sub">
                {plural(stats.fixes || 0, 'fix', 'fixes')}, {plural(stats.reviews, 'review')}, {plural(stats.chats || 0, 'question')}
              </span>
            </div>
            <div className="cluster__cell">
              <span className="cluster__label">Tracked repositories</span>
              <span className="cluster__value">
                <CountUp value={stats.trackedRepos} />
              </span>
              <span className="cluster__sub">on GitHub</span>
            </div>
          </section>

          <div className="grid-2 reveal" style={{ marginTop: 20, '--i': 4 }}>
            <div className="stack">
              <section className="panel">
                <div className="panel__head">
                  <h2>Projects</h2>
                  <Link to="/projects" style={{ fontSize: 'var(--text-sm)' }}>All projects</Link>
                </div>
                <div className="rows">
                  {recentProjects.map((p) => (
                    <Link key={p.id} to={`/projects/${p.id}`} className="row">
                      <div style={{ minWidth: 0 }}>
                        <div className="row__title">
                          <span className="dot" style={{ background: langColor(p.primaryLanguage || 'other') }} />
                          <strong>{p.name}</strong>
                          {p.source === 'GITHUB' && <LuGithub className="faint" aria-label="Imported from GitHub" />}
                        </div>
                        <div className="row__meta">{p.lastAnalyzedAt ? `Analyzed ${timeAgo(p.lastAnalyzedAt)}` : 'Not analyzed yet'}</div>
                      </div>
                      <LanguageBar languages={p.languages} legend={false} height={6} />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'flex-end' }}>
                        <span className="readout" style={{ fontSize: 20, fontWeight: 600 }}>
                          {p.qualityScore != null ? Math.round(p.qualityScore) : '—'}
                        </span>
                        <Grade grade={p.grade} />
                      </div>
                      <div className="num" style={{ color: p.issueCount ? 'var(--ink)' : 'var(--ink-3)' }}>
                        {plural(p.issueCount, 'finding')}
                      </div>
                    </Link>
                  ))}
                </div>
              </section>

              {repos.length > 0 && (
                <section className="panel">
                  <div className="panel__head">
                    <h2>Tracked repositories</h2>
                    <Link to="/github" style={{ fontSize: 'var(--text-sm)' }}>Manage</Link>
                  </div>
                  <div className="list">
                    {repos.map((r) => (
                      <Link key={r.id} to={`/github/${r.id}`} className="list__item" style={{ alignItems: 'center' }}>
                        <LuGithub className="faint" style={{ fontSize: 18 }} aria-hidden />
                        <div style={{ minWidth: 0 }}>
                          <div className="list__title">{r.fullName}</div>
                          <div className="list__meta">
                            {r.openPulls} open pull requests, {r.openIssues} open issues, pushed {timeAgo(r.pushedAt)}
                          </div>
                        </div>
                        <WeeklyBars values={r.weeklyCommits} width={132} height={26} />
                      </Link>
                    ))}
                  </div>
                </section>
              )}
            </div>

            <div className="stack">
              <section className="panel">
                <div className="panel__head">
                  <h2>Open findings by severity</h2>
                </div>
                <div className="panel__body">
                  <SeverityBars counts={severity} />
                </div>
              </section>
              <RecentWork />
              {activity.length > 0 && (
                <section className="panel">
                  <div className="panel__head">
                    <h2>Activity</h2>
                  </div>
                  <div className="timeline">
                    {activity.slice(0, 5).map((a) => (
                      <ActivityItem key={a.id} item={a} />
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
