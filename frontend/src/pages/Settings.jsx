import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LuCheck, LuCpu, LuGithub, LuHistory, LuKeyRound, LuLock, LuLogOut, LuServer } from 'react-icons/lu';
import { api } from '../api/endpoints';
import { useCrumbs } from '../components/layout/ShellContext';
import { Avatar, CodeBlock, Loading, PasswordInput, Spinner } from '../components/ui';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { useAsync } from '../hooks/useAsync';

const SNIPPETS = {
  groq: `# ai-service/.env  (free key at console.groq.com)
LLM_PROVIDER=groq
LLM_API_KEY=gsk_your_key
# optional: LLM_MODEL=llama-3.3-70b-versatile`,
  ollama: `# ai-service/.env  (runs on your machine, no key)
# first: ollama pull qwen2.5-coder:7b
LLM_PROVIDER=ollama
LLM_MODEL=qwen2.5-coder:7b`,
  openai: `# ai-service/.env
LLM_PROVIDER=openai
LLM_API_KEY=sk-your_key
LLM_MODEL=gpt-4o-mini`,
  anthropic: `# ai-service/.env
LLM_PROVIDER=anthropic
LLM_API_KEY=sk-ant-your_key
LLM_MODEL=claude-haiku-5-5`,
  gemini: `# ai-service/.env
LLM_PROVIDER=gemini
LLM_API_KEY=your_key
LLM_MODEL=gemini-2.5-flash`,
};

function Pill({ tone, children }) {
  return (
    <span className={`status-pill status-pill--${tone}`}>
      <span className="dot" style={{ background: 'currentColor' }} />
      {children}
    </span>
  );
}

function ProfileForm() {
  const { user, updateProfile } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user?.name || '');
  const [saving, setSaving] = useState(false);
  const dirty = name.trim() && name.trim() !== user?.name;
  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile(name.trim());
      toast.success('Name saved.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <form className="settings-form" onSubmit={save}>
      <div className="field">
        <label className="label" htmlFor="set-name">Display name</label>
        <input id="set-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required />
      </div>
      <div className="field">
        <label className="label" htmlFor="set-email">Email</label>
        <input id="set-email" className="input" value={user?.email || ''} disabled />
      </div>
      <button className="btn btn--primary" disabled={!dirty || saving} style={{ justifySelf: 'start' }}>
        {saving ? <Spinner /> : <LuCheck />} Save name
      </button>
    </form>
  );
}

function PasswordForm() {
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const mismatch = confirm && next !== confirm;
  const save = async (e) => {
    e.preventDefault();
    if (next !== confirm) return;
    setSaving(true);
    setError(null);
    try {
      await api.auth.changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      toast.success('Password changed. Use the new one next time you sign in.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <form className="settings-form" onSubmit={save}>
      <div className="field">
        <label className="label" htmlFor="pw-current">Current password</label>
        <PasswordInput id="pw-current" value={current} onChange={(e) => setCurrent(e.target.value)} />
      </div>
      <div className="field">
        <label className="label" htmlFor="pw-new">New password</label>
        <PasswordInput id="pw-new" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={8} placeholder="At least 8 characters" />
      </div>
      <div className="field">
        <label className="label" htmlFor="pw-confirm">Repeat new password</label>
        <PasswordInput id="pw-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" minLength={8} />
        {mismatch && <span className="field-error">The two new passwords are different.</span>}
      </div>
      {error && <div className="form-error">{error}</div>}
      <button className="btn" disabled={!current || next.length < 8 || mismatch || saving} style={{ justifySelf: 'start' }}>
        {saving ? <Spinner /> : <LuKeyRound />} Change password
      </button>
    </form>
  );
}

export default function Settings() {
  useCrumbs([{ label: 'Settings' }]);
  const { user, signOut } = useAuth();
  const status = useAsync(() => api.system.status(), []);
  const [provider, setProvider] = useState('groq');
  const s = status.data;
  const ai = s?.ai || {};

  return (
    <div className="page" style={{ maxWidth: 920 }}>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p>Your account and the services BugLens depends on.</p>
        </div>
      </div>

      <div className="stack">
        <section className="panel">
          <div className="panel__head">
            <h2>Account</h2>
            <button className="btn btn--sm" onClick={signOut}>
              <LuLogOut /> Sign out
            </button>
          </div>
          <div className="panel__body" style={{ display: 'grid', gap: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <Avatar name={user?.name} size={52} />
              <div>
                <div style={{ fontSize: 'var(--text-lg)', fontWeight: 600 }}>{user?.name}</div>
                <div className="muted">{user?.email}</div>
                {user?.createdAt && (
                  <div className="faint" style={{ fontSize: 'var(--text-xs)' }}>
                    Member since {new Date(user.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
                  </div>
                )}
              </div>
            </div>
            <div className="settings-grid">
              <div>
                <h3 className="settings-sub">Profile</h3>
                <ProfileForm />
              </div>
              <div>
                <h3 className="settings-sub">Password</h3>
                <PasswordForm />
              </div>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel__head">
            <h2>Your data</h2>
          </div>
          <div className="panel__body privacy-card">
            <span className="type-icon type-icon--ok">
              <LuLock aria-hidden />
            </span>
            <div style={{ flex: 1 }}>
              <strong>Your projects and history are private</strong>
              <p className="muted" style={{ marginTop: 4, fontSize: 'var(--text-sm)' }}>
                Everything you upload, analyze, fix or ask is stored under your account only. Other people signed in to the same BugLens server cannot
                see or open it. You can remove single entries or clear everything from the History page.
              </p>
            </div>
            <Link className="btn" to="/history">
              <LuHistory /> Open history
            </Link>
          </div>
        </section>

        <section className="panel">
          <div className="panel__head">
            <h2>Services</h2>
            <button className="btn btn--ghost btn--sm" onClick={status.reload}>
              Check again
            </button>
          </div>
          {status.loading && !s ? (
            <Loading label="Checking services" />
          ) : (
            <div className="status-list">
              <div className="status-item">
                <span className="status-item__icon">
                  <LuServer />
                </span>
                <div>
                  <strong>Backend API</strong>
                  <div className="faint" style={{ fontSize: 'var(--text-sm)' }}>Spring Boot, version {s?.backend?.version || 'unknown'}</div>
                </div>
                <Pill tone={s?.backend?.status === 'ok' ? 'ok' : 'down'}>{s?.backend?.status === 'ok' ? 'Running' : 'Not reachable'}</Pill>
              </div>
              <div className="status-item">
                <span className="status-item__icon" style={ai.llmEnabled ? { color: 'var(--ap-strong)', background: 'var(--ap-soft)' } : undefined}>
                  <LuCpu />
                </span>
                <div>
                  <strong>AI service</strong>
                  <div className="faint" style={{ fontSize: 'var(--text-sm)' }}>
                    {ai.status !== 'ok'
                      ? `Not reachable at ${ai.url || 'http://localhost:8000'}`
                      : ai.llmEnabled
                        ? `Answers come from ${ai.label}`
                        : 'Static analysis, test scaffolds and the error knowledge base. Connect a model for full answers.'}
                  </div>
                </div>
                <Pill tone={ai.status !== 'ok' ? 'down' : ai.llmEnabled ? 'ok' : 'warn'}>
                  {ai.status !== 'ok' ? 'Offline' : ai.llmEnabled ? 'Model connected' : 'Offline engine'}
                </Pill>
              </div>
              <div className="status-item">
                <span className="status-item__icon">
                  <LuGithub />
                </span>
                <div>
                  <strong>GitHub</strong>
                  <div className="faint" style={{ fontSize: 'var(--text-sm)' }}>
                    {s?.github?.tokenConfigured ? 'Token configured: private repositories and 5,000 requests per hour.' : 'No token: public repositories only, 60 requests per hour.'}
                    {s?.github?.rateRemaining != null && ` ${s.github.rateRemaining} of ${s.github.rateLimit} requests left.`}
                  </div>
                </div>
                <Pill tone={s?.github?.tokenConfigured ? 'ok' : 'warn'}>{s?.github?.tokenConfigured ? 'Authenticated' : 'Anonymous'}</Pill>
              </div>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel__head">
            <h2>Connect a language model</h2>
          </div>
          <div className="panel__body" style={{ display: 'grid', gap: 14 }}>
            <p className="muted">
              BugLens works without a model. Connecting one adds semantic bug finding, written reviews, complete tests and chat. Set these
              variables for the AI service and restart it.
            </p>
            <div className="segmented" role="group" aria-label="Provider" style={{ justifySelf: 'start', flexWrap: 'wrap' }}>
              {Object.keys(SNIPPETS).map((p) => (
                <button key={p} aria-pressed={provider === p} onClick={() => setProvider(p)}>
                  {{ groq: 'Groq', ollama: 'Ollama', openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Gemini' }[p]}
                </button>
              ))}
            </div>
            <CodeBlock code={SNIPPETS[provider]} language="properties" title=".env" />
          </div>
        </section>
      </div>
    </div>
  );
}
