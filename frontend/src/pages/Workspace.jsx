import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { LuClock, LuExternalLink, LuFileCode, LuGauge, LuGitBranch, LuGithub, LuTrash2, LuUpload } from 'react-icons/lu';
import { api } from '../api/endpoints';
import { useCrumbs, useShell } from '../components/layout/ShellContext';
import { ErrorNote, Loading, Modal, Spinner } from '../components/ui';
import { useToast } from '../context/ToastContext';
import { useAsync } from '../hooks/useAsync';
import { compact, plural, timeAgo } from '../lib/format';
import { isSourcePath } from '../lib/languages';
import { useInk } from '../hooks/useInk';
import AskTab from './workspace/AskTab';
import CodeTab from './workspace/CodeTab';
import DocsTab from './workspace/DocsTab';
import IssuesTab from './workspace/IssuesTab';
import OverviewTab from './workspace/OverviewTab';

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'code', label: 'Code' },
  { key: 'issues', label: 'Findings' },
  { key: 'docs', label: 'Docs' },
  { key: 'ask', label: 'Ask BugLens' },
];

function firstFileToOpen(tree, report) {
  if (report?.hotspots?.length) return report.hotspots[0].path;
  const stack = [tree];
  while (stack.length) {
    const node = stack.shift();
    if (node.type === 'file' && isSourcePath(node.path)) return node.path;
    node.children?.forEach((c) => stack.push(c));
  }
  return null;
}

/** Remount the workspace when switching projects so per-project state starts fresh. */
export default function WorkspaceRoute() {
  const { id } = useParams();
  return <Workspace key={id} id={id} />;
}

function Workspace({ id }) {
  const { tab = 'overview' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { reloadProjects } = useShell();
  const detail = useAsync(() => api.projects.get(id), [id]);
  const tree = useAsync(() => api.projects.tree(id), [id]);
  const [analyzing, setAnalyzing] = useState(false);
  const [openPath, setOpenPath] = useState(null);
  const [focusLine, setFocusLine] = useState(null);
  const [issuesVersion, setIssuesVersion] = useState(0);
  const [severityFilter, setSeverityFilter] = useState(null);
  const [fixRequest, setFixRequest] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const headRef = useRef(null);
  const [headHeight, setHeadHeight] = useState(132);
  const autoRan = useRef(false);

  const project = detail.data?.project;
  const report = detail.data?.latestReport;
  const current = TABS.find((t) => t.key === tab) || TABS[0];
  const [tabsRef, ink] = useInk(current.key, project);

  useCrumbs([{ label: 'Projects', to: '/projects' }, { label: project?.name || 'Project', to: `/projects/${id}` }, { label: current.label }]);

  useLayoutEffect(() => {
    if (!headRef.current) return undefined;
    const update = () => setHeadHeight(headRef.current.offsetHeight);
    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(headRef.current);
    return () => ro?.disconnect();
  }, [project]);

  useEffect(() => {
    if (!openPath && tree.data && detail.data) setOpenPath(firstFileToOpen(tree.data, report));
  }, [tree.data, detail.data, report, openPath]);

  const analyze = async () => {
    setAnalyzing(true);
    try {
      const r = await api.projects.analyze(id);
      toast.success(`Analysis finished: ${Math.round(r.qualityScore)}/100 with ${plural(r.issueCount, 'finding')}.`);
      await Promise.all([detail.reload(), tree.reload()]);
      setIssuesVersion((v) => v + 1);
      reloadProjects();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  useEffect(() => {
    if (location.state?.autoAnalyze && !autoRan.current && detail.data && !detail.data.latestReport) {
      autoRan.current = true;
      analyze();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.data]);

  const openFile = (path, line = null) => {
    setOpenPath(path);
    setFocusLine(line);
    navigate(`/projects/${id}/code`);
  };

  const fixIssue = (issue) => {
    setOpenPath(issue.path);
    setFocusLine(issue.line);
    setFixRequest({ path: issue.path, issue });
    navigate(`/projects/${id}/code`);
  };
  const fixHandled = useCallback(() => setFixRequest(null), []);

  const remove = async () => {
    setDeleting(true);
    try {
      await api.projects.remove(id);
      toast.success(`${project.name} was deleted.`);
      reloadProjects();
      navigate('/projects', { replace: true });
    } catch (err) {
      toast.error(err.message);
      setDeleting(false);
    }
  };

  if (detail.loading && !detail.data) return <Loading label="Opening project" />;
  if (detail.error) {
    return (
      <div className="page">
        <ErrorNote error={detail.error} onRetry={detail.reload} />
        <p style={{ marginTop: 16 }}>
          <Link to="/projects">Back to projects</Link>
        </p>
      </div>
    );
  }

  const fullBleed = tab === 'code' || tab === 'ask';

  return (
    <div style={{ '--ws-head-h': `${headHeight}px` }}>
      <header className="ws-head" ref={headRef}>
        <div className="ws-head__top">
          <div style={{ minWidth: 0 }}>
            <h1>{project.name}</h1>
            <div className="ws-head__meta">
              {project.source === 'GITHUB' ? (
                <span>
                  <LuGithub aria-hidden />
                  {project.repoUrl ? (
                    <a href={project.repoUrl} target="_blank" rel="noreferrer">
                      {project.repoUrl.replace('https://github.com/', '')} <LuExternalLink aria-hidden style={{ verticalAlign: '-2px' }} />
                    </a>
                  ) : (
                    'GitHub'
                  )}
                </span>
              ) : (
                <span>
                  <LuUpload aria-hidden /> Uploaded
                </span>
              )}
              {project.branch && (
                <span>
                  <LuGitBranch aria-hidden /> {project.branch}
                </span>
              )}
              <span>
                <LuFileCode aria-hidden /> {plural(project.fileCount, 'file')}, {compact(project.totalLines)} lines
              </span>
              <span>
                <LuClock aria-hidden /> {project.lastAnalyzedAt ? `Analyzed ${timeAgo(project.lastAnalyzedAt)}` : 'Not analyzed yet'}
              </span>
            </div>
          </div>
          <div className="page-head__actions">
            <button className="btn btn--ghost" onClick={() => setConfirmDelete(true)} aria-label="Delete project">
              <LuTrash2 />
            </button>
            <button className="btn btn--ap" onClick={analyze} disabled={analyzing}>
              {analyzing ? <Spinner /> : <LuGauge />}
              {analyzing ? 'Analyzing' : report ? 'Run analysis again' : 'Run analysis'}
            </button>
          </div>
        </div>
        <nav className="tabs tabs--ink" role="tablist" aria-label="Project sections" ref={tabsRef}>
          {TABS.map((t) => (
            <Link
              key={t.key}
              to={t.key === 'overview' ? `/projects/${id}` : `/projects/${id}/${t.key}`}
              className="tab"
              role="tab"
              aria-selected={current.key === t.key}
            >
              {t.label}
              {t.key === 'issues' && <span className="tab__count">{project.issueCount}</span>}
            </Link>
          ))}
          <span className="tabs__ink" style={ink} aria-hidden />
        </nav>
      </header>

      <div className={fullBleed ? 'ws-body ws-body--flush' : 'ws-body route'} key={current.key}>
        {current.key === 'overview' && (
          <OverviewTab
            report={report}
            history={detail.data.history}
            analyzing={analyzing}
            onAnalyze={analyze}
            onOpenFile={(p) => openFile(p)}
            onShowSeverity={(s) => {
              setSeverityFilter(s);
              navigate(`/projects/${id}/issues`);
            }}
          />
        )}
        {current.key === 'code' &&
          (tree.data ? (
            <CodeTab
              projectId={id}
              tree={tree.data}
              openPath={openPath}
              focusLine={focusLine}
              onOpen={(p) => {
                setOpenPath(p);
                setFocusLine(null);
              }}
              onIssuesChanged={() => {
                setIssuesVersion((v) => v + 1);
                tree.reload();
                detail.reload();
              }}
              fixRequest={fixRequest}
              onFixHandled={fixHandled}
            />
          ) : tree.error ? (
            <div style={{ padding: 24 }}>
              <ErrorNote error={tree.error} onRetry={tree.reload} />
            </div>
          ) : (
            <Loading label="Loading files" />
          ))}
        {current.key === 'issues' && (
          <IssuesTab key={severityFilter || 'all'} projectId={id} version={issuesVersion} initialSeverity={severityFilter} onOpenFile={openFile} onFix={fixIssue} />
        )}
        {current.key === 'docs' && <DocsTab projectId={id} project={project} />}
        {current.key === 'ask' && <AskTab projectId={id} project={project} report={report} activePath={openPath} onOpenFile={(p) => openFile(p)} />}
      </div>

      {confirmDelete && (
        <Modal
          title={`Delete ${project.name}?`}
          description="This removes the project's files and findings from BugLens. Your saved history stays on the History page, and your GitHub repository and local copy are not touched."
          onClose={() => !deleting && setConfirmDelete(false)}
          footer={
            <>
              <button className="btn btn--ghost" onClick={() => setConfirmDelete(false)} disabled={deleting}>
                Keep project
              </button>
              <button className="btn btn--danger" onClick={remove} disabled={deleting}>
                {deleting && <Spinner />} Delete project
              </button>
            </>
          }
        >
          <p className="muted">
            {plural(project.fileCount, 'file')} and {plural(project.issueCount, 'finding')} will be removed.
          </p>
        </Modal>
      )}
    </div>
  );
}
