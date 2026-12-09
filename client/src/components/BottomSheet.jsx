import { useEffect } from 'react';
import { motion } from 'framer-motion';
import cn from '../lib/cn.js';

const HEIGHT = { expanded: '70dvh', peek: '30dvh' };

/**
 * Mobile-first bottom sheet with a draggable handle.
 * Props are backward compatible (`children`, `expanded`, `onToggle`, `className`);
 * `footer` pins a CTA below the scroll area and `onResize` lets the map invalidate size.
 */
export default function BottomSheet({
  children,
  expanded = true,
  className = '',
  onToggle,
  onResize,
  footer = null,
  peekHeight,
}) {
  useEffect(() => {
    const t = setTimeout(() => onResize?.(), 380);
    return () => clearTimeout(t);
  }, [expanded, onResize]);

  const snap = (nextExpanded) => {
    onToggle?.(nextExpanded);
  };

  return (
    <motion.section
      initial={false}
      animate={{ height: expanded ? HEIGHT.expanded : peekHeight || HEIGHT.peek }}
      transition={{ type: 'spring', stiffness: 300, damping: 34 }}
      className={cn(
        'absolute inset-x-0 bottom-0 z-[600] flex flex-col overflow-hidden rounded-t-[28px] border border-line bg-white shadow-sheet',
        'md:inset-x-auto md:bottom-4 md:right-4 md:w-[420px] md:rounded-3xl md:border',
        className
      )}
      aria-expanded={expanded}
    >
      <motion.button
        type="button"
        aria-label={expanded ? 'Collapse panel' : 'Expand panel'}
        onClick={() => snap(!expanded)}
        drag="y"
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={0.35}
        onDragEnd={(_, info) => {
          if (info.offset.y > 50 || info.velocity.y > 450) snap(false);
          else if (info.offset.y < -50 || info.velocity.y < -450) snap(true);
        }}
        className="flex w-full shrink-0 cursor-grab justify-center py-2.5 active:cursor-grabbing"
      >
        <span className="h-1.5 w-11 rounded-full bg-line-strong" />
      </motion.button>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 scrollbar-none sm:px-5">{children}</div>
      {footer ? (
        <div className="shrink-0 border-t border-line bg-white px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 sm:px-5">
          {footer}
        </div>
      ) : null}
    </motion.section>
  );
}
