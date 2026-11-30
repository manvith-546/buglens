import { useLayoutEffect, useRef, useState } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { LuFolderGit2, LuGithub, LuHistory, LuLayoutDashboard, LuLogOut, LuSettings, LuTerminal } from 'react-icons/lu';
import { useAuth } from '../../context/AuthContext';
import { langColor } from '../../lib/languages';
import { Avatar, Logo } from '../ui';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LuLayoutDashboard, end: true },
  { to: '/projects', label: 'Projects', icon: LuFolderGit2, count: true },
  { to: '/history', label: 'History', icon: LuHistory },
  { to: '/explain', label: 'Error explainer', icon: LuTerminal },
  { to: '/github', label: 'GitHub', icon: LuGithub },
  { to: '/settings', label: 'Settings', icon: LuSettings },
];

export default function Sidebar({ projects }) {
  const { user, signOut } = useAuth();
  const { pathname } = useLocation();
  const id = pathname.match(/^\/projects\/(\d+)/)?.[1];
  const navRef = useRef(null);
  const [pill, setPill] = useState({ opacity: 0 });

  // A single highlight slides between nav items instead of jumping.
  useLayoutEffect(() => {
    const active = navRef.current?.querySelector('.nav__link.active');
    setPill(active ? { transform: `translateY(${active.offsetTop}px)`, height: active.offsetHeight, opacity: 1 } : { opacity: 0 });
  }, [pathname]);
  return (
    <aside className="sidebar" aria-label="Main navigation">
      <Link to="/" className="brand" aria-label="BugLens home">
        <Logo />
        <span className="brand__word">BugLens</span>
      </Link>

      <nav className="nav" ref={navRef}>
        <span className="nav__pill" style={pill} aria-hidden />
        {NAV.map(({ to, label, icon: Icon, end, count }) => (
          <NavLink key={to} to={to} end={end} className="nav__link">
            <Icon aria-hidden />
            {label}
            {count && projects.length > 0 && <small>{projects.length}</small>}
          </NavLink>
        ))}
      </nav>

      {projects.length > 0 && (
        <>
          <div className="nav__section">Recent projects</div>
          <div className="sidebar__projects">
            {projects.slice(0, 6).map((p) => (
              <Link key={p.id} to={`/projects/${p.id}`} className={`sidebar__project${String(p.id) === id ? ' active' : ''}`}>
                <span className="dot" style={{ background: langColor(p.primaryLanguage || 'other') }} />
                <span>{p.name}</span>
              </Link>
            ))}
          </div>
        </>
      )}

      <div className="sidebar__foot">
        <Avatar name={user?.name} size={32} />
        <div className="sidebar__user">
          <strong>{user?.name}</strong>
          <span>{user?.email}</span>
        </div>
        <button className="icon-btn" onClick={signOut} aria-label="Sign out" title="Sign out">
          <LuLogOut />
        </button>
      </div>
    </aside>
  );
}
