import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  LuBookOpen, LuBug, LuClock, LuCpu, LuFileCode, LuFlaskConical, LuFolderGit2, LuGauge, LuHistory, LuLock,
  LuMessagesSquare, LuScanSearch, LuSearch, LuTerminal, LuTrash2, LuWandSparkles,
} from 'react-icons/lu';
import { api } from '../api/endpoints';
import { useCrumbs, useShell } from '../components/layout/ShellContext';
import { Drawer, EmptyState, ErrorNote, Markdown, Modal, Skeleton, Spinner } from '../components/ui';
import {
  AnalysisResult, BugsResult, Diagnosis, DocsResult, FixResult, Provider, ReviewResult, TestsResult,
} from '../components/workspace/Results';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { fileName, plural } from '../lib/format';

/** How each kind of saved result looks and reads. */
export const KINDS = {
  ANALYSIS: { label: 'Analyses', one: 'Analysis', icon: LuGauge, tone: 'nav' },
  FIX: { label: 'Fixes', one: 'Fix', icon: LuWandSparkles, tone: 'ap' },
  BUGS: { label: 'Bug scans', one: 'Bug scan', icon: LuBug, tone: 'caution' },
  REVIEW: { label: 'Reviews', one: 'Review', icon: LuScanSearch, tone: 'ap' },
  TESTS: { label: 'Tests', one: 'Unit tests', icon: LuFlaskConical, tone: 'ok' },
  DOCS: { label: 'Docs', one: 'Docs', icon: LuBookOpen, tone: 'nav' },
  CHAT: { label: 'Questions', one: 'Question', icon: LuMessagesSquare, tone: 'ap' },
  EXPLAIN_ERROR: { label: 'Errors explained', one: 'Error explained', icon: LuTerminal, tone: 'caution' },
};

const PAGE = 30;

function dayLabel(iso) {
  const d = new Date(iso);
  const today = new Date();
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(today) - start(d)) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: today.getFullYear() === d.getFullYear() ? undefined : 'numeric' });
}

/** Summaries come from model answers; show them as plain text in the list. */
const plain = (text = '') => text.replace(/\*\*|__|`/g, '').replace(/^#+\s*/, '');

function clock(iso) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function TypeIcon({ type }) {
  const k = KINDS[type] || KINDS.ANALYSIS;
  const Icon = k.icon;
  return (
    <span className={`type-icon type-icon--${k.tone}`}>
      <Icon aria-hidden />
    </span>
  );
}

function Detail({ detail }) {
  const { item, payload } = detail;
  switch (item.type) {
    case 'ANALYSIS':
      return <AnalysisResult result={payload} />;
    case 'BUGS':
      return <BugsResult result={payload} />;
    case 'REVIEW':
      return <ReviewResult result={payload} />;
    case 'TESTS':
      return <TestsResult result={payload} />;
    case 'DOCS':
      return <DocsResult result={payload} />;
    case 'FIX':
      return <FixResult result={{ ...payload, path: payload.path || item.path }} />;
    case 'EXPLAIN_ERROR':
      return <Diagnosis result={payload} />;
    case 'CHAT':
      return (
        <>
          <div className="asked">
            <span className="faint">You asked</span>
            <p>{payload.question}</p>
          </div>
          <Markdown source={payload.reply || ''} />
          {payload.sources?.length > 0 && (
            <div className="msg__sources">
              {payload.sources.map((s) => (
                <span key={s} className="chip" title={s}>
                  <LuFileCode aria-hidden /> {fileName(s)}
                </span>
              ))}
            </div>
          )}
          <Provider provider={payload.provider} />
        </>
      );
    default:
      return <pre className="mono">{JSON.stringify(payload, null, 2)}</pre>;
  }
}

export default function History() {
  useCrumbs([{ label: 'History' }]);
  const { user } = useAuth();
  const { projects } = useShell();
  const toast = useToast();
  const navigate = useNavigate();

  const [type, setType] = useState(null);
  const [projectId, setProjectId] = useState('');
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({});
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(null); // { item, detail }
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const request = useRef(0);

  // Debounce typing in the search box.
  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), 280);
    return () => clearTimeout(t);
  }, [query]);

  const load = async (nextPage = 0) => {
    const ticket = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const res = await api.history.list({ type: type || undefined, projectId: projectId || undefined, q: q || undefined, page: nextPage, size: PAGE });
      if (ticket !== request.current) return;
      setItems((prev) => (nextPage === 0 ? res.items : [...prev, ...res.items]));
      setCounts(res.counts || {});
      setTotal(res.total);
      setHasMore(res.hasMore);
      setPage(nextPage);
    } catch (err) {
      if (ticket === request.current) setError(err);
    } finally {
      if (ticket === request.current) setLoading(false);
    }
  };

  useEffect(() => {
    load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, projectId, q]);

  const groups = useMemo(() => {
    const out = [];
    for (const item of items) {
      const label = dayLabel(item.createdAt);
      if (!out.length || out[out.length - 1].label !== label) out.push({ label, items: [] });
      out[out.length - 1].items.push(item);
    }
    return out;
  }, [items]);

  const all = Object.values(counts).reduce((a, b) => a + b, 0);

  const openItem = async (item) => {
    setOpen({ item, detail: null });
    try {
      const detail = await api.history.get(item.id);
      setOpen((o) => (o?.item.id === item.id ? { item, detail } : o));
    } catch (err) {
      toast.error(err.message);
      setOpen(null);
    }
  };

  const removeItem = async (item) => {
    setBusy(true);
    try {
      await api.history.remove(item.id);
      setItems((list) => list.filter((x) => x.id !== item.id));
      setCounts((c) => ({ ...c, [item.type]: Math.max(0, (c[item.type] || 1) - 1) }));
      setTotal((t) => t - 1);
      setOpen(null);
      toast.info('Removed from your history.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const clearAll = async () => {
    setBusy(true);
    try {
      await api.history.clear(type || undefined);
      setConfirmClear(false);
      toast.success(type ? `Cleared ${KINDS[type].label.toLowerCase()} from your history.` : 'Your history is cleared.');
      load(0);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const projectExists = (id) => projects.some((p) => p.id === id);
  const openInProject = (item) => {
    const base = `/projects/${item.projectId}`;
    const tab = { CHAT: 'ask', ANALYSIS: '', DOCS: 'docs' }[item.type] ?? 'code';
    navigate(tab ? `${base}/${tab}` : base);
  };

  const filtering = type || projectId || q;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>History</h1>
          <p>Every analysis, fix, review and question you have run, newest first.</p>
          <span className="history-head-note">
            <LuLock aria-hidden /> Private to {user?.name || 'you'}. Nobody else can see this list.
          </span>
        </div>
        <div className="page-head__actions">
          <button className="btn btn--ghost" onClick={() => setConfirmClear(true)} disabled={!total}>
            <LuTrash2 /> {type ? `Clear ${KINDS[type].label.toLowerCase()}` : 'Clear history'}
          </button>
        </div>
      </header>

      <div className="type-filters" role="group" aria-label="Filter by kind">
        <button className="type-filter" aria-pressed={!type} onClick={() => setType(null)}>
          <LuHistory aria-hidden /> All <b>{all}</b>
        </button>
        {Object.entries(KINDS).map(([key, k]) => {
          const Icon = k.icon;
          return (
            <button key={key} className="type-filter" aria-pressed={type === key} onClick={() => setType(type === key ? null : key)}>
              <Icon aria-hidden /> {k.label} <b>{counts[key] || 0}</b>
            </button>
          );
        })}
      </div>

      <div className="history-toolbar">
        <div className="input-group" style={{ flex: '1 1 260px', maxWidth: 420 }}>
          <LuSearch aria-hidden />
          <input className="input" placeholder="Search titles, files and answers" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search history" />
        </div>
        <select className="select" style={{ width: 220 }} value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Project">
          <option value="">All projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {error && <ErrorNote error={error} onRetry={() => load(0)} />}

      {loading && items.length === 0 && !error && (
        <div className="day__list" style={{ paddingLeft: 0 }}>
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="h-item" style={{ '--i': i }}>
              <span className="type-icon skeleton" />
              <Skeleton lines={2} widths={[48, 80]} />
            </div>
          ))}
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <div className="panel">
          {filtering ? (
            <EmptyState
              icon={LuSearch}
              title="Nothing matches these filters"
              actions={
                <button
                  className="btn"
                  onClick={() => {
                    setType(null);
                    setProjectId('');
                    setQuery('');
                  }}
                >
                  Show everything
                </button>
              }
            />
          ) : (
            <EmptyState icon={LuHistory} title="Your history is empty" actions={<Link className="btn btn--primary" to="/projects">Open a project</Link>}>
              Analyze a project, fix a file or ask a question, and it will be saved here so you can come back to it.
            </EmptyState>
          )}
        </div>
      )}

      {groups.map((g) => (
        <section key={g.label} className="day">
          <h2 className="day__label">{g.label}</h2>
          <div className="day__list">
            {g.items.map((item, i) => {
              const k = KINDS[item.type] || KINDS.ANALYSIS;
              return (
                <button
                  key={item.id}
                  className={`h-item h-item--${k.tone} lift reveal${open?.item.id === item.id ? ' is-active' : ''}`}
                  style={{ '--i': i }}
                  onClick={() => openItem(item)}
                >
                  <TypeIcon type={item.type} />
                  <div style={{ minWidth: 0 }}>
                    <div className="h-item__title">{plain(item.title)}</div>
                    {item.summary && <div className="h-item__summary">{plain(item.summary)}</div>}
                    <div className="h-item__meta">
                      <span>{k.one}</span>
                      {item.projectName && (
                        <span>
                          <LuFolderGit2 aria-hidden /> {item.projectName}
                        </span>
                      )}
                      {item.path && (
                        <span title={item.path}>
                          <LuFileCode aria-hidden /> {fileName(item.path)}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="h-item__time">{clock(item.createdAt)}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}

      {items.length > 0 && (
        <div className="load-more">
          {hasMore ? (
            <button className="btn" onClick={() => load(page + 1)} disabled={loading}>
              {loading && <Spinner />} Show more
            </button>
          ) : (
            <span className="faint" style={{ fontSize: 'var(--text-sm)' }}>
              {plural(total, 'entry', 'entries')}. That is everything.
            </span>
          )}
        </div>
      )}

      {open && (
        <Drawer
          title={plain(open.item.title)}
          icon={<TypeIcon type={open.item.type} />}
          onClose={() => setOpen(null)}
          meta={
            <>
              <span>
                <LuClock aria-hidden /> {new Date(open.item.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
              </span>
              {open.item.projectName && (
                <span>
                  <LuFolderGit2 aria-hidden /> {open.item.projectName}
                </span>
              )}
              {open.item.path && (
                <span className="mono" title={open.item.path}>
                  <LuFileCode aria-hidden /> {open.item.path}
                </span>
              )}
              {open.item.provider && (
                <span>
                  <LuCpu aria-hidden /> {open.item.provider}
                </span>
              )}
            </>
          }
          footer={
            <>
              <button className="btn btn--ghost" onClick={() => removeItem(open.item)} disabled={busy} style={{ marginRight: 'auto' }}>
                <LuTrash2 /> Remove from history
              </button>
              {open.item.projectId && projectExists(open.item.projectId) && (
                <button className="btn btn--primary" onClick={() => openInProject(open.item)}>
                  <LuFolderGit2 /> Open in project
                </button>
              )}
              {open.item.type === 'EXPLAIN_ERROR' && (
                <Link className="btn btn--primary" to="/explain">
                  <LuTerminal /> Explain another error
                </Link>
              )}
            </>
          }
        >
          {open.detail ? <Detail detail={open.detail} /> : <Skeleton lines={8} />}
        </Drawer>
      )}

      {confirmClear && (
        <Modal
          title={type ? `Clear ${KINDS[type].label.toLowerCase()}?` : 'Clear your whole history?'}
          description="This permanently removes these entries from your history. Projects, files and findings are not affected."
          onClose={() => !busy && setConfirmClear(false)}
          footer={
            <>
              <button className="btn btn--ghost" onClick={() => setConfirmClear(false)} disabled={busy}>
                Keep history
              </button>
              <button className="btn btn--danger" onClick={clearAll} disabled={busy}>
                {busy && <Spinner />} {type ? `Clear ${KINDS[type].label.toLowerCase()}` : 'Clear history'}
              </button>
            </>
          }
        >
          <p className="muted">{plural(type ? counts[type] || 0 : all, 'entry', 'entries')} will be removed.</p>
        </Modal>
      )}
    </div>
  );
}
