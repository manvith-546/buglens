import { useCallback, useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { api } from '../../api/endpoints';
import { useAsync } from '../../hooks/useAsync';
import CommandPalette from './CommandPalette';
import { ShellContext } from './ShellContext';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import { Ambient } from '../ui';

export default function AppShell() {
  const projects = useAsync(() => api.projects.list(), []);
  const [status, setStatus] = useState(null);
  const [crumbs, setCrumbs] = useState([]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    api.system.status().then(setStatus).catch(() => setStatus({ ai: { status: 'down' } }));
  }, []);

  useEffect(() => {
    setNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const reloadProjects = projects.reload;
  const stableSetCrumbs = useCallback((c) => setCrumbs(c), []);
  const value = useMemo(
    () => ({ projects: projects.data || [], reloadProjects, status, setCrumbs: stableSetCrumbs }),
    [projects.data, reloadProjects, status, stableSetCrumbs],
  );

  return (
    <ShellContext.Provider value={value}>
      <Ambient />
      <div className={`shell${navOpen ? ' nav-open' : ''}`}>
        <Sidebar projects={projects.data || []} />
        <div className="main" onClick={navOpen ? () => setNavOpen(false) : undefined}>
          <Topbar crumbs={crumbs} status={status} onSearch={() => setPaletteOpen(true)} onMenu={(e) => { e.stopPropagation(); setNavOpen(true); }} />
          <main className="content" id="main">
            <div className="route" key={location.pathname.split('/').slice(0, 3).join('/')}>
              <Outlet />
            </div>
          </main>
        </div>
      </div>
      {paletteOpen && <CommandPalette projects={projects.data || []} onClose={() => setPaletteOpen(false)} />}
    </ShellContext.Provider>
  );
}
