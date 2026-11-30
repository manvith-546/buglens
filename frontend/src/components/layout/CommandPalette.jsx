import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LuCornerDownLeft, LuFolderGit2, LuGithub, LuHistory, LuLayoutDashboard, LuPlus, LuSearch, LuSettings, LuTerminal,
} from 'react-icons/lu';

export default function CommandPalette({ projects, onClose }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const items = useMemo(() => {
    const all = [
      { group: 'Actions', label: 'New project', hint: 'Upload or import', icon: LuPlus, run: () => navigate('/projects', { state: { openNew: true } }) },
      { group: 'Actions', label: 'Explain an error', hint: 'Paste a stack trace', icon: LuTerminal, run: () => navigate('/explain') },
      ...projects.map((p) => ({
        group: 'Projects', label: p.name, hint: p.primaryLanguage || '', icon: LuFolderGit2, run: () => navigate(`/projects/${p.id}`),
      })),
      { group: 'Pages', label: 'Dashboard', icon: LuLayoutDashboard, run: () => navigate('/') },
      { group: 'Pages', label: 'Projects', icon: LuFolderGit2, run: () => navigate('/projects') },
      { group: 'Pages', label: 'History', hint: 'Everything you ran', icon: LuHistory, run: () => navigate('/history') },
      { group: 'Pages', label: 'GitHub repositories', icon: LuGithub, run: () => navigate('/github') },
      { group: 'Pages', label: 'Settings', icon: LuSettings, run: () => navigate('/settings') },
    ];
    const q = query.trim().toLowerCase();
    return q ? all.filter((i) => `${i.label} ${i.hint || ''}`.toLowerCase().includes(q)) : all;
  }, [projects, query, navigate]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  const choose = (item) => {
    onClose();
    item.run();
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(items.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter' && items[active]) {
      choose(items[active]);
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  let lastGroup = null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="cmdk__input">
          <LuSearch aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search projects, pages and actions"
            aria-label="Search"
          />
          <kbd>Esc</kbd>
        </div>
        <div className="cmdk__list" role="listbox">
          {items.length === 0 && <div className="cmdk__empty">Nothing matches “{query}”.</div>}
          {items.map((item, i) => {
            const header = item.group !== lastGroup ? <div className="cmdk__group">{item.group}</div> : null;
            lastGroup = item.group;
            const Icon = item.icon;
            return (
              <div key={`${item.group}-${item.label}`}>
                {header}
                <button
                  className={`cmdk__item${i === active ? ' is-active' : ''}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(item)}
                >
                  <Icon aria-hidden />
                  {item.label}
                  <small>{i === active ? <LuCornerDownLeft aria-label="Enter" /> : item.hint}</small>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
