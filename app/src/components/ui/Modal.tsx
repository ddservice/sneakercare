import { useEffect, useId, type ReactNode } from 'react';
import { IconClose } from '../Icons';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  maxWidth?: number;
}

/** Responsive Dialog: Bottom Sheet บนมือถือ (<640px) และ Centered Dialog บนจอใหญ่
 *  รองรับการปิดด้วยปุ่ม Esc และการแตะพื้นที่ด้านนอก (backdrop) */
export default function Modal({ title, onClose, children, maxWidth }: ModalProps) {
  const titleId = useId();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  return (
    <div
      className="modal-overlay"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={maxWidth ? { maxWidth } : undefined}
      >
        <div className="modal-header">
          <h3 id={titleId} className="text-base font-semibold truncate">{title}</h3>
          <button
            type="button"
            className="btn btn-ghost btn-icon shrink-0"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
          >
            <IconClose width={18} height={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
