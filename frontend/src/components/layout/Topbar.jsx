import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { LuChevronRight, LuMenu, LuSearch } from 'react-icons/lu';

function autopilot(status) {
  if (!status) return { tone: '', text: 'Checking AI service' };
  const ai = status.ai || {};
  if (ai.status !== 'ok') return { tone: 'down', text: 'AI service offline' };
  if (!ai.llmEnabled) return { tone: 'offline', text: 'Offline engine' };
  return { tone: 'on', text: ai.label || 'Model connected' };
}

export default function Topbar({ crumbs = [], status, onSearch, onMenu }) {
  const ap = autopilot(status);
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  return (
    <header className="topbar">
      <button className="icon-btn topbar__menu" onClick={onMenu} aria-label="Open navigation">
        <LuMenu />
      </button>
      <nav className="crumbs" aria-label="Breadcrumb">
        {crumbs.map((c, i) => (
          <Fragment key={`${c.label}-${i}`}>
            {i > 0 && <LuChevronRight aria-hidden />}
            {c.to && i < crumbs.length - 1 ? <Link to={c.to}>{c.label}</Link> : <strong>{c.label}</strong>}
          </Fragment>
        ))}
      </nav>
      <div className="topbar__spacer" />
      <button className="search-trigger" onClick={onSearch} aria-label="Search">
        <LuSearch aria-hidden />
        <span>Search</span>
        <kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd>
      </button>
      <Link to="/settings" className={`ap-status ap-status--${ap.tone}`} title="AI service status">
        <span className="ap-status__lamp" aria-hidden />
        <span>{ap.text}</span>
      </Link>
    </header>
  );
}
