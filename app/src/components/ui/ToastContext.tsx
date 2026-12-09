import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { IconAlert, IconCheck, IconClose } from '../Icons';

export type ToastKind = 'ok' | 'err' | 'info';

interface ToastItem {
  id: number;
  text: string;
  kind: ToastKind;
}

interface ToastContextValue {
  push: (text: string, kind?: ToastKind, durationMs?: number) => void;
  success: (text: string) => void;
  error: (text: string) => void;
  info: (text: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

type PushFn = (text: string, kind?: ToastKind, durationMs?: number) => void;
let globalPush: PushFn | null = null;

/** เรียกใช้ได้จากนอก React tree (เช่น MutationCache.onError ใน App.tsx) */
export function notifyToast(text: string, kind: ToastKind = 'info', durationMs = 4500) {
  if (globalPush) {
    globalPush(text, kind, durationMs);
  }
}

let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback<PushFn>((text, kind = 'info', durationMs = 3800) => {
    const id = nextId++;
    setItems((prev) => [...prev.slice(-3), { id, text, kind }]);
    if (durationMs > 0) {
      window.setTimeout(() => dismiss(id), durationMs);
    }
  }, [dismiss]);

  useEffect(() => {
    globalPush = push;
    return () => {
      if (globalPush === push) globalPush = null;
    };
  }, [push]);

  const value: ToastContextValue = {
    push,
    success: (text) => push(text, 'ok', 3200),
    error: (text) => push(text, 'err', 5500),
    info: (text) => push(text, 'info', 3800),
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      {items.length > 0 && (
        <div className="toast-stack" role="status" aria-live="polite">
          {items.map((t) => (
            <div key={t.id} className={`toast-item ${t.kind}`}>
              <span className="mt-0.5 shrink-0" style={{ color: t.kind === 'ok' ? 'var(--green)' : t.kind === 'err' ? 'var(--red)' : 'var(--primary-ink)' }}>
                {t.kind === 'ok' ? <IconCheck width={18} height={18} /> : <IconAlert width={18} height={18} />}
              </span>
              <span className="flex-1 min-w-0 leading-snug">{t.text}</span>
              <button
                type="button"
                className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)] -mr-1 -mt-0.5 shrink-0"
                onClick={() => dismiss(t.id)}
                aria-label="ปิดการแจ้งเตือน"
              >
                <IconClose width={15} height={15} />
              </button>
            </div>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
