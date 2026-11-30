import { useEffect, useState } from 'react';
import { LuBookOpen, LuSparkles } from 'react-icons/lu';
import { api } from '../../api/endpoints';
import { CopyButton, EmptyState, ErrorNote, Loading, Markdown, Spinner } from '../../components/ui';
import { Provider, Warning } from '../../components/workspace/Results';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { fileName, timeAgo } from '../../lib/format';

export default function DocsTab({ projectId, project }) {
  const toast = useToast();
  const history = useAsync(() => api.ai.history(projectId, 'DOCS'), [projectId]);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!selected && history.data?.length) {
      setSelected(history.data.find((h) => !h.path) || history.data[0]);
    }
  }, [history.data, selected]);

  const generate = async () => {
    setBusy(true);
    try {
      const payload = await api.ai.docs(projectId, 'project');
      const entry = { id: `new-${Date.now()}`, type: 'DOCS', path: null, provider: payload.provider, payload, createdAt: new Date().toISOString() };
      history.setData((list) => [entry, ...(list || [])]);
      setSelected(entry);
      toast.success('README generated.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (history.loading && !history.data) return <Loading label="Loading documents" />;
  if (history.error) return <ErrorNote error={history.error} onRetry={history.reload} />;

  const docs = history.data || [];
  const action = (
    <button className="btn btn--ap" onClick={generate} disabled={busy}>
      {busy ? <Spinner /> : <LuSparkles />} {busy ? 'Writing README' : docs.some((d) => !d.path) ? 'Regenerate README' : 'Generate README'}
    </button>
  );

  if (!docs.length) {
    return (
      <div className="panel">
        <EmptyState icon={LuBookOpen} title="No documentation yet" actions={action}>
          Generate a README from {project?.name || 'the project'}'s structure and key files, or open a file in Code and choose Write docs.
        </EmptyState>
      </div>
    );
  }

  const doc = selected?.payload;
  return (
    <div className="docs-layout">
      <section className="panel">
        <div className="panel__head">
          <Provider provider={doc?.provider} />
          <div style={{ display: 'flex', gap: 8 }}>
            {doc && <CopyButton text={doc.markdown} label="Copy Markdown" />}
            {action}
          </div>
        </div>
        {doc && (
          <div className="doc-paper">
            <Warning text={doc.warning} />
            <Markdown source={doc.markdown} />
          </div>
        )}
      </section>
      <aside className="panel">
        <div className="panel__head">
          <h3>Saved documents</h3>
        </div>
        <div>
          {docs.map((d) => (
            <button key={d.id} className={`history-item${selected?.id === d.id ? ' is-active' : ''}`} onClick={() => setSelected(d)}>
              {d.path ? fileName(d.path) : 'README'}
              <span>{timeAgo(d.createdAt)}</span>
            </button>
          ))}
        </div>
      </aside>
    </div>
  );
}
