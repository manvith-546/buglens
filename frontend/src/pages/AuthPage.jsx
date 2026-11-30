import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/endpoints';
import { isDemo } from '../api/client';
import HealthGauge from '../components/charts/HealthGauge';
import { LuFolderOpen, LuLock, LuServerOff } from 'react-icons/lu';
import { Logo, PasswordInput, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';

export default function AuthPage({ mode }) {
  const isRegister = mode === 'register';
  const { signIn, register, openSample } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [serverDown, setServerDown] = useState(false);
  const demo = isDemo();

  // Without a running server nothing can work, so say so before anyone types a password.
  useEffect(() => {
    if (demo) return undefined;
    let cancelled = false;
    api.system.status().catch((err) => {
      if (!cancelled && err?.status === 0) setServerDown(true);
    });
    return () => {
      cancelled = true;
    };
  }, [demo]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const sample = async () => {
    setBusy(true);
    setError(null);
    try {
      await openSample();
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (isRegister) await register(form.name.trim(), form.email.trim(), form.password);
      else await signIn(form.email.trim(), form.password);
      navigate(location.state?.from || '/', { replace: true });
    } catch (err) {
      if (err?.status === 0) setServerDown(true);
      else setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth__form reveal">
        <Link to="/login" className="brand" style={{ padding: 0 }}>
          <Logo size={30} />
          <span className="brand__word">BugLens</span>
        </Link>
        <h1>{isRegister ? 'Create your workspace' : 'Sign in to BugLens'}</h1>
        <p>{isRegister ? 'Analyze, fix and document code in 50+ languages.' : 'Pick up where you left off. Your history is waiting.'}</p>

        {serverDown && !demo && (
          <div className="notice notice--warn" role="alert">
            <LuServerOff aria-hidden />
            <div>
              <strong>The BugLens server is not running</strong>
              <p>
                Sign-in, projects and history are stored by the server, so start it first: double-click <code>start-windows.bat</code> in the BugLens
                folder (or run <code>./start.sh</code> on Mac and Linux, or <code>docker compose up --build</code>), wait until it says it is ready, then
                reload this page.
              </p>
              <button type="button" className="btn btn--sm" onClick={sample} disabled={busy}>
                <LuFolderOpen /> Explore the demo instead
              </button>
            </div>
          </div>
        )}
        {demo && (
          <div className="notice">
            <LuFolderOpen aria-hidden />
            <div>
              <strong>Try it two ways</strong>
              <p>
                Create your own account below: it starts empty and only you see its projects and history. Or open the sample workspace of a team that
                already uses BugLens.
              </p>
              <button type="button" className="btn btn--sm" onClick={sample} disabled={busy}>
                <LuFolderOpen /> Open the sample workspace
              </button>
            </div>
          </div>
        )}

        <form onSubmit={submit} noValidate>
          {isRegister && (
            <div className="field">
              <label className="label" htmlFor="name">Name</label>
              <input id="name" className="input" autoComplete="name" value={form.name} onChange={set('name')} required />
            </div>
          )}
          <div className="field">
            <label className="label" htmlFor="email">Email</label>
            <input id="email" type="email" className="input" autoComplete="email" value={form.email} onChange={set('email')} required />
          </div>
          <div className="field">
            <label className="label" htmlFor="password">Password</label>
            <PasswordInput
              id="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              value={form.password}
              onChange={set('password')}
            />
            {isRegister && <span className="hint">At least 8 characters.</span>}
          </div>
          {error && (
            <div className="form-error" role="alert" style={{ marginTop: 16 }}>
              {error}
            </div>
          )}
          <button className="btn btn--primary btn--block" style={{ height: 42, marginTop: 22 }} disabled={busy}>
            {busy && <Spinner />}
            {isRegister ? 'Create account' : 'Sign in'}
          </button>
        </form>

        <p className="auth__switch">
          {isRegister ? (
            <>Already have an account? <Link to="/login">Sign in</Link></>
          ) : (
            <>New to BugLens? <Link to="/register">Create an account</Link></>
          )}
        </p>
        <p className="privacy-note">
          <LuLock aria-hidden /> Your projects, fixes and history are visible only to your account.
        </p>
        <p className="copyright-note">© 2026 Manvith. All rights reserved.</p>
        {demo && (
          <div className="auth__demo">
            Demo mode runs in your browser. Accounts and work are kept until you close or reload this page. Sample account:{' '}
            <span className="mono">asha@northwind.dev</span> / <span className="mono">demo1234</span>
          </div>
        )}
      </div>

      <aside className="auth__side" aria-hidden>
        <span className="orb" style={{ width: 380, height: 380, top: -80, right: -60, background: 'rgba(227, 107, 217, 0.22)' }} />
        <span className="orb" style={{ width: 420, height: 420, bottom: -140, left: -80, background: 'rgba(93, 205, 227, 0.18)', animationDuration: '34s' }} />
        <div className="reveal" style={{ '--i': 1 }}>
          <HealthGauge score={82} grade="B" width={340} />
        </div>
        <h2 className="reveal" style={{ '--i': 3 }}>Point it at a repository. Get a health score, real bugs, and the fixed code.</h2>
        <div className="auth__readouts">
          <div className="reveal" style={{ '--i': 5 }}>
            <b>Fix it</b>
            <span>corrected code, reviewed as a diff</span>
          </div>
          <div className="reveal" style={{ '--i': 6 }}>
            <b>50+</b>
            <span>languages, from Java and Python to Rust and SQL</span>
          </div>
          <div className="reveal" style={{ '--i': 7 }}>
            <b>History</b>
            <span>every run saved, private to you</span>
          </div>
        </div>
      </aside>
    </div>
  );
}
