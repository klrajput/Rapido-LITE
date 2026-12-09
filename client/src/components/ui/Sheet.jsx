import { AnimatePresence, motion } from 'framer-motion';
import cn from '../../lib/cn.js';

/**
 * Mobile-first bottom sheet: rounded top, drag handle and a scrollable body.
 * On md+ screens it turns into a floating card docked at the bottom of the viewport.
 */
export default function Sheet({ open = true, onClose, children, className = '', height = 'auto', dismissible = false }) {
  return (
    <AnimatePresence>
      {open ? (
        <motion.section
          key="sheet"
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', stiffness: 320, damping: 34 }}
          drag={dismissible ? 'y' : false}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={0.15}
          onDragEnd={(_e, info) => {
            if (dismissible && info.offset.y > 120) onClose?.();
          }}
          style={height === 'auto' ? undefined : { height }}
          className={cn(
            'pointer-events-auto absolute inset-x-0 bottom-0 z-[600] flex max-h-[86dvh] flex-col overflow-hidden',
            'rounded-t-[28px] border border-line bg-white shadow-sheet md:inset-x-4 md:bottom-4 md:rounded-3xl',
            className
          )}
        >
          <div className="flex shrink-0 justify-center pb-1 pt-2.5">
            <span className="h-1.5 w-11 rounded-full bg-line-strong" />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 scrollbar-none sm:px-5">{children}</div>
        </motion.section>
      ) : null}
    </AnimatePresence>
  );
}
