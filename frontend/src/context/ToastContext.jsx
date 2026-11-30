import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { LuCircleAlert, LuCircleCheck, LuInfo, LuX } from 'react-icons/lu';

const ToastContext = createContext(null);
const ICONS = { success: LuCircleCheck, error: LuCircleAlert, info: LuInfo };

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const push = useCallback(
    (kind, message) => {
      const id = nextId.current++;
      const life = kind === 'error' ? 7000 : 4500;
      setToasts((list) => [...list.slice(-3), { id, kind, message, life }]);
      setTimeout(() => dismiss(id), life);
    },
    [dismiss],
  );

  const toast = useMemo(
    () => ({
      success: (m) => push('success', m),
      error: (m) => push('error', m),
      info: (m) => push('info', m),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => {
          const Icon = ICONS[t.kind];
          return (
            <div key={t.id} className={`toast toast--${t.kind}`}>
              <Icon aria-hidden />
              <span style={{ flex: 1 }}>{t.message}</span>
              <button className="icon-btn" style={{ width: 22, height: 22, fontSize: 14 }} onClick={() => dismiss(t.id)} aria-label="Dismiss">
                <LuX />
              </button>
              <span className="toast__life" style={{ animationDuration: `${t.life}ms` }} aria-hidden />
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
