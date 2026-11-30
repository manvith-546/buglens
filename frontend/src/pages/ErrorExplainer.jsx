import { useState } from 'react';
import { LuSparkles, LuTerminal } from 'react-icons/lu';
import { api } from '../api/endpoints';
import { useCrumbs } from '../components/layout/ShellContext';
import { EmptyState, Loading, Spinner } from '../components/ui';
import { Diagnosis } from '../components/workspace/Results';
import { useToast } from '../context/ToastContext';
import { useAsync } from '../hooks/useAsync';
import { timeAgo } from '../lib/format';

const SAMPLES = [
  {
    label: 'Java NullPointerException',
    language: 'java',
    error:
      'Exception in thread "main" java.lang.NullPointerException: Cannot invoke "java.math.BigDecimal.compareTo(java.math.BigDecimal)" because the return value of "com.northwind.payments.model.Payment.getAmount()" is null\n' +
      '\tat com.northwind.payments.service.PaymentService.processPayment(PaymentService.java:33)\n' +
      '\tat com.northwind.payments.controller.PaymentController.create(PaymentController.java:29)\n' +
      '\tat java.base/jdk.internal.reflect.DirectMethodHandleAccessor.invoke(DirectMethodHandleAccessor.java:103)',
  },
  {
    label: 'Python KeyError',
    language: 'python',
    error:
      'Traceback (most recent call last):\n  File "/srv/pipeline/serve.py", line 15, in score\n    features = [payload[name] for name in CONFIG["features"]]\nKeyError: \'tenure_months\'',
  },
  {
    label: 'React undefined map',
    language: 'javascript',
    error:
      "Uncaught TypeError: Cannot read properties of undefined (reading 'map')\n    at ProductList (src/components/ProductList.jsx:14:17)\n    at renderWithHooks (node_modules/react-dom/cjs/react-dom.development.js:16305:18)",
  },
  {
    label: 'Spring missing bean',
    language: 'java',
    error:
      "***************************\nAPPLICATION FAILED TO START\n***************************\n\nDescription:\n\nParameter 1 of constructor in com.northwind.payments.service.PaymentService required a bean of type 'com.northwind.payments.gateway.StripeGateway' that could not be found.\n\nAction:\n\nConsider defining a bean of type 'com.northwind.payments.gateway.StripeGateway' in your configuration.",
  },
];

const LANGUAGES = [
  ['', 'Detect automatically'],
  ['java', 'Java / Spring'],
  ['python', 'Python'],
  ['javascript', 'JavaScript / React'],
  ['typescript', 'TypeScript'],
  ['go', 'Go'],
  ['csharp', 'C#'],
  ['general', 'Other'],
];

export default function ErrorExplainer() {
  useCrumbs([{ label: 'Error explainer' }]);
  const toast = useToast();
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [language, setLanguage] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const history = useAsync(() => api.ai.errorHistory(), []);

  const explain = async (text = error, lang = language) => {
    if (!text.trim()) {
      toast.error('Paste an error message or stack trace first.');
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const res = await api.ai.explainError(text, code.trim() || null, lang || null);
      setResult(res);
      history.reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const trySample = (s) => {
    setError(s.error);
    setLanguage(s.language);
    explain(s.error, s.language);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Error explainer</h1>
          <p>Paste an error or stack trace. BugLens finds the failing line, explains the cause, and gives you the fix.</p>
        </div>
      </div>

      <div className="explainer">
        <div className="stack">
          <section className="panel">
            <div className="panel__body">
              <div className="field">
                <label className="label" htmlFor="err">Error message or stack trace</label>
                <textarea
                  id="err"
                  className="textarea textarea--code"
                  rows={12}
                  value={error}
                  onChange={(e) => setError(e.target.value)}
                  placeholder={'Exception in thread "main" java.lang.NullPointerException\n    at com.example.App.main(App.java:12)'}
                  spellCheck={false}
                />
              </div>
              {showCode ? (
                <div className="field">
                  <label className="label" htmlFor="code">Code around the error</label>
                  <textarea id="code" className="textarea textarea--code" rows={8} value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} placeholder="Paste the function that failed" />
                </div>
              ) : (
                <button className="btn btn--ghost btn--sm" style={{ marginTop: 10, paddingLeft: 0, color: 'var(--nav)' }} onClick={() => setShowCode(true)}>
                  Add the code around the error (optional)
                </button>
              )}
              <div className="field">
                <label className="label" htmlFor="lang">Language</label>
                <select id="lang" className="select" value={language} onChange={(e) => setLanguage(e.target.value)}>
                  {LANGUAGES.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <button className="btn btn--ap btn--block" style={{ height: 40, marginTop: 20 }} onClick={() => explain()} disabled={busy}>
                {busy ? <Spinner /> : <LuSparkles />} {busy ? 'Reading the stack trace' : 'Explain error'}
              </button>
              <div className="samples">
                <span>Try a sample:</span>
                {SAMPLES.map((s) => (
                  <button key={s.label} className="sample-btn" onClick={() => trySample(s)} disabled={busy}>
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {history.data?.length > 0 && (
            <section className="panel">
              <div className="panel__head">
                <h3>Recent explanations</h3>
              </div>
              <div>
                {history.data.slice(0, 8).map((h) => (
                  <button key={h.id} className="history-item" onClick={() => setResult(h.payload)}>
                    {h.payload?.title || 'Explanation'}
                    <span>
                      {h.payload?.errorType}, {timeAgo(h.createdAt)}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        <section className="panel" aria-live="polite">
          <div className="panel__body">
            {busy && <Loading label="Finding the root cause" />}
            {!busy && !result && (
              <EmptyState icon={LuTerminal} title="Your diagnosis appears here">
                You get the failing file and line, a plain explanation, numbered fix steps and, when a model is connected, corrected code.
              </EmptyState>
            )}
            {!busy && result && <Diagnosis result={result} />}
          </div>
        </section>
      </div>
    </div>
  );
}
