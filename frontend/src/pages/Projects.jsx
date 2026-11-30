import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LuFolderGit2, LuGithub, LuPlus, LuSearch, LuUpload } from 'react-icons/lu';
import { LanguageBar } from '../components/charts';
import { useCrumbs, useShell } from '../components/layout/ShellContext';
import NewProjectModal from '../components/projects/NewProjectModal';
import { EmptyState, Grade } from '../components/ui';
import { useToast } from '../context/ToastContext';
import { compact, timeAgo } from '../lib/format';

const SORTS = {
  updated: { label: 'Recently updated', fn: (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt) },
  score: { label: 'Lowest score first', fn: (a, b) => (a.qualityScore ?? 101) - (b.qualityScore ?? 101) },
  findings: { label: 'Most findings', fn: (a, b) => b.issueCount - a.issueCount },
  name: { label: 'Name', fn: (a, b) => a.name.localeCompare(b.name) },
};

function ProjectCard({ p, index = 0 }) {
  const SourceIcon = p.source === 'GITHUB' ? LuGithub : LuUpload;
  return (
    <Link to={`/projects/${p.id}`} className="project-card lift reveal" style={{ '--i': index }}>
      <div className="project-card__top">
        <div className="project-card__name">
          <SourceIcon aria-label={p.source === 'GITHUB' ? 'Imported from GitHub' : 'Uploaded'} />
          {p.name}
        </div>
        <Grade grade={p.grade} />
      </div>
      <p className="project-card__desc">{p.description || 'No description.'}</p>
      <LanguageBar languages={p.languages} legend={false} height={6} />
      <div className="project-card__stats">
        <div>
          <b>{p.qualityScore != null ? Math.round(p.qualityScore) : '—'}</b>
          <span>Score</span>
        </div>
        <div>
          <b>{p.issueCount}</b>
          <span>Findings</span>
        </div>
        <div>
          <b>{compact(p.totalLines)}</b>
          <span>Lines</span>
        </div>
      </div>
      <div className="project-card__foot">
        <span>{p.lastAnalyzedAt ? `Analyzed ${timeAgo(p.lastAnalyzedAt)}` : 'Not analyzed yet'}</span>
        <span>{p.primaryLanguage}</span>
      </div>
    </Link>
  );
}

export default function Projects() {
  useCrumbs([{ label: 'Projects' }]);
  const { projects, reloadProjects } = useShell();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const [modal, setModal] = useState(location.state?.openNew ? 'upload' : null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('updated');

  useEffect(() => {
    if (location.state?.openNew) setModal('upload');
  }, [location.state]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects
      .filter((p) => !q || `${p.name} ${p.description || ''} ${p.primaryLanguage || ''}`.toLowerCase().includes(q))
      .sort(SORTS[sort].fn);
  }, [projects, query, sort]);

  const created = (p) => {
    setModal(null);
    toast.success(`${p.name} is ready. Running the first analysis.`);
    reloadProjects();
    navigate(`/projects/${p.id}`, { state: { autoAnalyze: true } });
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Projects</h1>
          <p>Upload a zip or import a GitHub repository to get a health report.</p>
        </div>
        <div className="page-head__actions">
          <button className="btn" onClick={() => setModal('github')}>
            <LuGithub /> Import from GitHub
          </button>
          <button className="btn btn--primary" onClick={() => setModal('upload')}>
            <LuPlus /> New project
          </button>
        </div>
      </div>

      {projects.length > 0 && (
        <div className="filters">
          <div className="input-group" style={{ flex: '1 1 260px', maxWidth: 380 }}>
            <LuSearch aria-hidden />
            <input className="input" placeholder="Filter projects" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter projects" />
          </div>
          <select className="select" style={{ width: 200 }} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort projects">
            {Object.entries(SORTS).map(([key, s]) => (
              <option key={key} value={key}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {projects.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={LuFolderGit2}
            title="No projects yet"
            actions={
              <>
                <button className="btn btn--primary" onClick={() => setModal('upload')}>
                  <LuUpload /> Upload a zip
                </button>
                <button className="btn" onClick={() => setModal('github')}>
                  <LuGithub /> Import from GitHub
                </button>
              </>
            }
          >
            Upload a zip of your code or import a public GitHub repository. The first analysis starts automatically.
          </EmptyState>
        </div>
      ) : shown.length === 0 ? (
        <div className="panel">
          <EmptyState icon={LuSearch} title={`No projects match “${query}”`} actions={<button className="btn" onClick={() => setQuery('')}>Clear filter</button>} />
        </div>
      ) : (
        <div className="card-grid">
          {shown.map((p, i) => (
            <ProjectCard key={p.id} p={p} index={i} />
          ))}
        </div>
      )}

      {modal && <NewProjectModal initialMode={modal} onClose={() => setModal(null)} onCreated={created} />}
    </div>
  );
}
