import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useToast } from '../../context/ToastContext';
import { copyText } from '../../lib/clipboard';
import { LuCheck, LuCopy, LuEye, LuEyeOff, LuX } from 'react-icons/lu';
import { highlight } from '../../lib/highlight';
import { renderMarkdown } from '../../lib/markdown';
import { hueFor, initials } from '../../lib/format';

export function Logo({ size = 26 }) {
  // A lens over a bug: the app finds problems in code. Cyan is navigation, magenta marks what the AI found.
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" fill="var(--surface)" stroke="var(--line-strong)" />
      <circle cx="13.5" cy="13.5" r="7.4" fill="none" stroke="var(--nav)" strokeWidth="2.4" />
      <path d="M19 19l6.2 6.2" stroke="var(--nav)" strokeWidth="3.2" strokeLinecap="round" />
      <path
        d="M11.2 12.6 9.6 11.6M11 14.8H9.3M11.2 17l-1.6 1M15.8 12.6l1.6-1M16 14.8h1.7M15.8 17l1.6 1"
        stroke="var(--ap)"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <ellipse cx="13.5" cy="15" rx="2.6" ry="3.3" fill="var(--ap)" />
      <circle cx="13.5" cy="10.6" r="1.5" fill="var(--ap)" />
    </svg>
  );
}

export function Spinner({ large }) {
  return <span className={`spinner${large ? ' spinner--lg' : ''}`} role="progressbar" aria-label="Loading" />;
}

export function Loading({ label = 'Loading' }) {
  return (
    <div className="loading-block">
      <Spinner large />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, actions }) {
  return (
    <div className="empty">
      {Icon && (
        <div className="empty__icon">
          <Icon aria-hidden />
        </div>
      )}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {actions && <div className="empty__actions">{actions}</div>}
    </div>
  );
}

export function ErrorNote({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="form-error" role="alert" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <span style={{ flex: 1 }}>{error.message || String(error)}</span>
      {onRetry && (
        <button className="btn btn--sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function SeverityBadge({ severity }) {
  return <span className={`sev sev--${severity}`}>{severity}</span>;
}

export function Grade({ grade }) {
  return (
    <span className={`grade grade--${grade || 'none'}`} title={grade ? `Grade ${grade}` : 'Not analyzed yet'}>
      {grade || '–'}
    </span>
  );
}

export function Avatar({ name = '', src, size = 28 }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42, background: hueFor(name) }}>
      {src && !failed ? <img src={src} alt="" onError={() => setFailed(true)} /> : initials(name)}
    </span>
  );
}

export function Modal({ title, description, onClose, children, footer, width }) {
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const first = ref.current?.querySelector('input, textarea, select, button:not(.icon-btn)');
    first?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={ref} style={width ? { width } : undefined}>
        <div className="modal__head">
          <div>
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <LuX />
          </button>
        </div>
        <div className="modal__body">{children}</div>
        {footer && <div className="modal__foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function useCopy() {
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  const copy = async (text) => {
    if (await copyText(text)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } else {
      setCopied(false);
      toast.error('This browser blocked copying. Select the text and press Ctrl+C (Cmd+C on a Mac).');
    }
  };
  return [copied, copy];
}

export function CopyButton({ text, label = 'Copy' }) {
  const [copied, copy] = useCopy();
  return (
    <button className="btn btn--ghost btn--sm" onClick={() => copy(text)}>
      {copied ? <LuCheck /> : <LuCopy />}
      {copied ? 'Copied' : label}
    </button>
  );
}

export function CodeBlock({ code, language, title, actions }) {
  return (
    <div className="codeblock">
      <div className="codeblock__bar">
        <span className="mono">{title || language}</span>
        <span style={{ display: 'flex', gap: 4 }}>
          {actions}
          <CopyButton text={code} />
        </span>
      </div>
      <pre>
        <code className="hljs" dangerouslySetInnerHTML={{ __html: highlight(code, language) }} />
      </pre>
    </div>
  );
}

/** Renders sanitised Markdown; code blocks get a working Copy button. */
export function Markdown({ source, className = '' }) {
  const onClick = async (e) => {
    const btn = e.target.closest('.md-copy');
    if (!btn) return;
    const code = btn.parentElement.querySelector('code')?.textContent || '';
    const ok = await copyText(code);
    btn.textContent = ok ? 'Copied' : 'Select the text and press Ctrl+C';
    setTimeout(() => (btn.textContent = 'Copy'), ok ? 1500 : 3500);
  };
  return <div className={`md ${className}`} onClick={onClick} dangerouslySetInnerHTML={{ __html: renderMarkdown(source) }} />;
}

/** Slide-in panel from the right, for details that keep the list visible behind them. */
export function Drawer({ title, icon, meta, onClose, children, footer, label }) {
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={label || title} ref={ref} tabIndex={-1}>
        <header className="drawer__head">
          {icon}
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>{title}</h2>
            {meta && <div className="drawer__meta">{meta}</div>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <LuX />
          </button>
        </header>
        <div className="drawer__body">{children}</div>
        {footer && <footer className="drawer__foot">{footer}</footer>}
      </aside>
    </>,
    document.body,
  );
}

export function Skeleton({ lines = 3, widths = [92, 76, 84, 60, 70], height = 12 }) {
  return (
    <div style={{ display: 'grid', gap: 10 }} aria-hidden>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton skel-line" style={{ width: `${widths[i % widths.length]}%`, height }} />
      ))}
    </div>
  );
}

/** Slow drifting light behind the app. Hidden when the OS asks for reduced motion. */
export function Ambient() {
  return (
    <div className="ambient" aria-hidden>
      <span />
      <span />
      <span />
    </div>
  );
}

/** Password field with a show/hide toggle. */
export function PasswordInput({ id, value, onChange, autoComplete = 'current-password', placeholder, minLength, required = true }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="pw-field">
      <input
        id={id}
        className="input"
        type={shown ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        placeholder={placeholder}
        minLength={minLength}
        required={required}
      />
      <button type="button" className="icon-btn pw-toggle" onClick={() => setShown((v) => !v)} aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown}>
        {shown ? <LuEyeOff /> : <LuEye />}
      </button>
    </div>
  );
}
