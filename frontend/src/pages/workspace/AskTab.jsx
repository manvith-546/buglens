import { useEffect, useRef, useState } from 'react';
import { LuFileCode, LuMessageSquarePlus, LuSend, LuSparkles, LuTrash2, LuUser } from 'react-icons/lu';
import { api } from '../../api/endpoints';
import { Markdown, Spinner } from '../../components/ui';
import { Provider } from '../../components/workspace/Results';
import { useToast } from '../../context/ToastContext';
import { fileName, timeAgo } from '../../lib/format';

export default function AskTab({ projectId, project, report, activePath, onOpenFile }) {
  const toast = useToast();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [threadId, setThreadId] = useState(null);
  const [threads, setThreads] = useState([]);
  const [opening, setOpening] = useState(false);
  const endRef = useRef(null);
  const boxRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, sending]);

  const loadThreads = () =>
    api.ai
      .threads(projectId)
      .then(setThreads)
      .catch(() => setThreads([]));

  useEffect(() => {
    loadThreads();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  const openThread = async (id) => {
    if (id === threadId) return;
    setOpening(true);
    try {
      const turns = await api.ai.thread(id);
      setThreadId(id);
      setMessages(
        turns.flatMap((t) => [
          { role: 'user', content: t.question },
          { role: 'assistant', content: t.answer.reply, sources: t.answer.sources, provider: t.answer.provider, warning: t.answer.warning },
        ]),
      );
    } catch (err) {
      toast.error(err.message);
    } finally {
      setOpening(false);
    }
  };

  const newChat = () => {
    setThreadId(null);
    setMessages([]);
    setInput('');
    boxRef.current?.focus();
  };

  const removeThread = async (id) => {
    try {
      await api.ai.deleteThread(id);
      setThreads((t) => t.filter((x) => x.threadId !== id));
      if (id === threadId) newChat();
      toast.info('Conversation deleted.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const hotspot = report?.hotspots?.[0]?.path;
  const suggestions = [
    `Give me a tour of ${project?.name || 'this project'}`,
    hotspot ? `What are the riskiest parts of ${fileName(hotspot)}?` : 'Which parts of this project are the riskiest to change?',
    'How are errors and retries handled?',
    'Where could SQL injection happen?',
  ];

  const send = async (text) => {
    const content = (text ?? input).trim();
    if (!content || sending) return;
    const next = [...messages, { role: 'user', content }];
    setMessages(next);
    setInput('');
    setSending(true);
    try {
      const res = await api.ai.chat(projectId, next.map(({ role, content: c }) => ({ role, content: c })), activePath, threadId);
      setMessages((m) => [...m, { role: 'assistant', content: res.reply, sources: res.sources, provider: res.provider, warning: res.warning }]);
      if (res.threadId) setThreadId(res.threadId);
      loadThreads();
    } catch (err) {
      toast.error(err.message);
      setMessages((m) => m.slice(0, -1));
      setInput(content);
    } finally {
      setSending(false);
      boxRef.current?.focus();
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  return (
    <div className="chat-layout">
      <aside className="threads" aria-label="Saved conversations">
        <div style={{ padding: 10 }}>
          <button className="btn btn--block" onClick={newChat}>
            <LuMessageSquarePlus /> New chat
          </button>
        </div>
        <div className="threads__list">
          {threads.length === 0 && (
            <p className="faint" style={{ padding: '8px 10px', fontSize: 'var(--text-sm)' }}>
              Your conversations about this project are saved here. Only you can see them.
            </p>
          )}
          {threads.map((t) => (
            <div
              key={t.threadId}
              role="button"
              tabIndex={0}
              className={`thread${t.threadId === threadId ? ' is-active' : ''}`}
              onClick={() => openThread(t.threadId)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && openThread(t.threadId)}
            >
              <span className="thread__title">{t.title}</span>
              <button
                className="icon-btn thread__del"
                aria-label={`Delete conversation: ${t.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  removeThread(t.threadId);
                }}
              >
                <LuTrash2 />
              </button>
              <span className="thread__time">{timeAgo(t.lastAt)}</span>
            </div>
          ))}
        </div>
      </aside>
    <div className="chat">
      <div className="chat__scroll">
        <div className="chat__inner">
          {opening && (
            <div style={{ display: 'grid', gap: 12 }}>
              {[70, 92, 55, 85].map((w, i) => (
                <div key={i} className="skeleton skel-line" style={{ width: `${w}%`, height: 14 }} />
              ))}
            </div>
          )}
          {!opening && messages.length === 0 && (
            <div>
              <h2 style={{ fontSize: 'var(--text-xl)' }}>Ask about {project?.name || 'this project'}</h2>
              <p className="muted" style={{ marginTop: 6 }}>
                BugLens searches the project for relevant files and answers with references you can open.
              </p>
              <div className="suggestions">
                {suggestions.map((s) => (
                  <button key={s} className="suggestion" onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={`msg fade-in${m.role === 'assistant' ? ' msg--ai' : ''}`}>
              <span className="msg__who" aria-hidden>
                {m.role === 'assistant' ? <LuSparkles /> : <LuUser />}
              </span>
              <div className="msg__body">
                {m.role === 'assistant' ? (
                  <>
                    <Markdown source={m.content} />
                    {m.sources?.length > 0 && (
                      <div className="msg__sources">
                        {m.sources.map((s) => (
                          <button key={s} className="chip" style={{ border: 0, cursor: 'pointer' }} onClick={() => onOpenFile(s)} title={s}>
                            <LuFileCode aria-hidden /> {fileName(s)}
                          </button>
                        ))}
                      </div>
                    )}
                    <div style={{ marginTop: 10 }}>
                      <Provider provider={m.provider} />
                    </div>
                  </>
                ) : (
                  <p style={{ whiteSpace: 'pre-wrap' }}>{m.content}</p>
                )}
              </div>
            </div>
          ))}
          {sending && (
            <div className="msg msg--ai">
              <span className="msg__who" aria-hidden>
                <LuSparkles />
              </span>
              <div className="msg__body muted" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Spinner /> Reading the relevant files
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>
      <div className="chat__composer">
        <div className="composer">
          <div className="composer__box">
            <textarea
              ref={boxRef}
              rows={1}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(180, e.target.scrollHeight)}px`;
              }}
              onKeyDown={onKeyDown}
              placeholder="Ask how something works, where it lives, or what would break"
              aria-label="Message"
            />
            <button className="btn btn--primary" onClick={() => send()} disabled={!input.trim() || sending} aria-label="Send">
              <LuSend />
            </button>
          </div>
          <div className="composer__hint">
            {activePath ? (
              <>
                <LuFileCode aria-hidden /> Includes {fileName(activePath)} from the code view.
              </>
            ) : (
              'Enter to send, Shift+Enter for a new line.'
            )}
          </div>
        </div>
      </div>
    </div>
    </div>
  );
}
