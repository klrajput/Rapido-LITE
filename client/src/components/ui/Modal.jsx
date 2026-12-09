import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import cn from '../../lib/cn.js';

export default function Modal({ open, onClose, title, description, children, footer, className = '' }) {
  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="fixed inset-0 z-[1200] flex items-end justify-center bg-ink/55 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className={cn('w-full max-w-md rounded-t-3xl border border-line bg-white p-5 shadow-float sm:rounded-3xl', className)}
            initial={{ y: 40, scale: 0.98, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: 30, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                {title ? <h2 className="text-lg font-black tracking-tight">{title}</h2> : null}
                {description ? <p className="mt-1 text-sm text-ink-muted">{description}</p> : null}
              </div>
              {onClose ? (
                <button type="button" className="icon-btn h-9 w-9" onClick={onClose} aria-label="Close">
                  <X size={16} />
                </button>
              ) : null}
            </div>
            <div className="space-y-3">{children}</div>
            {footer ? <div className="mt-4 flex gap-2">{footer}</div> : null}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
