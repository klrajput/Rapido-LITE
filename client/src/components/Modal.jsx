import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

/** Accessible-enough mobile dialog: backdrop click + Escape close, body scroll lock. */
export default function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer = null,
  dismissable = true,
  className = '',
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && dismissable) onClose?.();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, dismissable, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[900] flex items-end justify-center bg-ink/50 backdrop-blur-[1px] sm:items-center sm:p-4"
      role="presentation"
      onClick={(e) => {
        if (dismissable && e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title || 'Dialog'}
        className={`w-full max-w-md rounded-t-3xl bg-white p-4 shadow-xl sm:rounded-2xl ${className}`}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title ? <h2 className="text-base font-bold">{title}</h2> : null}
            {subtitle ? <p className="mt-0.5 text-xs text-neutral-500">{subtitle}</p> : null}
          </div>
          {dismissable ? (
            <button
              type="button"
              aria-label="Close"
              onClick={() => onClose?.()}
              className="rounded-full p-1 text-neutral-500 hover:bg-neutral-100"
            >
              <X size={18} />
            </button>
          ) : null}
        </div>
        <div className="max-h-[65dvh] overflow-y-auto">{children}</div>
        {footer ? <div className="mt-4 flex gap-2">{footer}</div> : null}
      </div>
    </div>,
    document.body
  );
}
