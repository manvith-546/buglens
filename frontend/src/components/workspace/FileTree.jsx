import { useEffect, useMemo, useState } from 'react';
import { LuChevronDown, LuChevronRight, LuFile, LuFileCode, LuFolder, LuFolderOpen, LuSearch } from 'react-icons/lu';
import { SEVERITY_COLOR } from '../../lib/format';
import { langColor } from '../../lib/languages';

const CODE = new Set(['java', 'python', 'javascript', 'typescript', 'go', 'kotlin', 'rust', 'c', 'cpp', 'csharp', 'php', 'ruby', 'swift', 'dart', 'scala', 'groovy', 'vue', 'svelte', 'shell', 'sql']);

function collectDirs(node, out = new Set()) {
  if (node.type === 'dir') {
    out.add(node.path);
    node.children?.forEach((c) => collectDirs(c, out));
  }
  return out;
}

/** Collapse chains of single-folder directories (src/main/java/com/acme) into one row, like VS Code. */
function compactTree(node) {
  if (node.type !== 'dir') return node;
  let current = node;
  let name = node.name;
  while (current !== node || node.path !== '') {
    if (current.children?.length === 1 && current.children[0].type === 'dir') {
      current = current.children[0];
      name = `${name}/${current.name}`;
    } else {
      break;
    }
  }
  return { ...current, name: node.path === '' ? node.name : name, children: current.children.map(compactTree) };
}

function filterTree(node, q) {
  if (!q) return node;
  if (node.type === 'file') return node.path.toLowerCase().includes(q) ? node : null;
  const kids = node.children.map((c) => filterTree(c, q)).filter(Boolean);
  return kids.length ? { ...node, children: kids } : null;
}

function ancestorsOf(path) {
  const parts = path.split('/');
  return parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('/'));
}

export default function FileTree({ tree, activePath, onOpen }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(() => {
    // Start with the active file's folders and the top level expanded.
    const set = new Set(['']);
    tree.children?.forEach((c) => c.type === 'dir' && set.add(c.path));
    if (activePath) ancestorsOf(activePath).forEach((p) => set.add(p));
    return set;
  });

  useEffect(() => {
    if (!activePath) return;
    setOpen((s) => {
      const missing = ancestorsOf(activePath).filter((p) => !s.has(p));
      return missing.length ? new Set([...s, ...missing]) : s;
    });
  }, [activePath]);

  const q = query.trim().toLowerCase();
  const compacted = useMemo(() => compactTree(tree), [tree]);
  const visible = useMemo(() => filterTree(compacted, q), [compacted, q]);
  const expanded = q ? collectDirs(visible || tree) : open;

  const toggle = (path) =>
    setOpen((s) => {
      const next = new Set(s);
      next.has(path) ? next.delete(path) : next.add(path);
      return next;
    });

  const render = (node, depth) =>
    node.children.map((child) => {
      const pad = 8 + depth * 12;
      if (child.type === 'dir') {
        const isOpen = expanded.has(child.path);
        return (
          <div key={child.path}>
            <button className="tree__row" style={{ paddingLeft: pad }} onClick={() => toggle(child.path)} aria-expanded={isOpen}>
              {isOpen ? <LuChevronDown className="tree__chev" /> : <LuChevronRight className="tree__chev" />}
              {isOpen ? <LuFolderOpen style={{ color: 'var(--ink-3)' }} /> : <LuFolder style={{ color: 'var(--ink-3)' }} />}
              <span className="tree__name">{child.name}</span>
              {!isOpen && child.issues > 0 && <span className="tree__badge" style={{ color: 'var(--ink-3)' }}>{child.issues}</span>}
            </button>
            {isOpen && render(child, depth + 1)}
          </div>
        );
      }
      const Icon = CODE.has(child.language) ? LuFileCode : LuFile;
      return (
        <button
          key={child.path}
          className={`tree__row${child.path === activePath ? ' is-active' : ''}`}
          style={{ paddingLeft: pad + 19 }}
          onClick={() => onOpen(child.path)}
          title={child.path}
        >
          <Icon style={{ color: CODE.has(child.language) ? langColor(child.language) : 'var(--ink-3)' }} />
          <span className="tree__name">{child.name}</span>
          {child.issues > 0 && (
            <span className="tree__badge" style={{ background: 'var(--caution-soft)', color: child.issues >= 3 ? SEVERITY_COLOR.high : SEVERITY_COLOR.medium }}>
              {child.issues}
            </span>
          )}
        </button>
      );
    });

  return (
    <>
      <div className="tree-filter">
        <div className="input-group">
          <LuSearch aria-hidden />
          <input className="input" placeholder="Filter files" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter files" />
        </div>
      </div>
      <div className="pane-scroll">
        <nav className="tree" aria-label="Project files">
          {visible ? render(visible, 0) : <p className="faint" style={{ padding: 12, fontSize: 'var(--text-sm)' }}>No files match.</p>}
        </nav>
      </div>
    </>
  );
}
