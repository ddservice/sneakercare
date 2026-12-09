import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import Modal from './Modal';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

const ConfirmContext = createContext<((opts: ConfirmOptions) => Promise<boolean>) | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);

  const confirm = useCallback((opts: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setPending({ ...opts, resolve });
    });
  }, []);

  const close = (result: boolean) => {
    if (!pending) return;
    pending.resolve(result);
    setPending(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && (
        <Modal title={pending.title} onClose={() => close(false)} maxWidth={400}>
          <p className="text-sm leading-relaxed text-[var(--muted)] m-0 mb-5">{pending.message}</p>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={() => close(false)}>
              {pending.cancelLabel || 'ยกเลิก'}
            </button>
            <button
              type="button"
              className={`btn w-full sm:w-auto ${pending.danger ? 'btn-danger' : 'btn-primary'}`}
              onClick={() => close(true)}
            >
              {pending.confirmLabel || 'ยืนยัน'}
            </button>
          </div>
        </Modal>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used within ConfirmProvider');
  return ctx;
}
