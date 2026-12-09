import { useEffect } from 'react';
import { motion } from 'framer-motion';

const HEIGHT = { expanded: '72dvh', peek: '34dvh' };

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
  }, [expanded]);

  const snap = (nextExpanded) => {
    onToggle?.(nextExpanded);
  };

  return (
    <motion.section
      initial={false}
      animate={{ height: expanded ? HEIGHT.expanded : peekHeight || HEIGHT.peek }}
      transition={{ type: 'spring', stiffness: 260, damping: 32 }}
      className={`absolute inset-x-0 bottom-0 z-[500] flex flex-col overflow-hidden rounded-t-3xl bg-white shadow-sheet ${className}`}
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
        className="flex w-full shrink-0 cursor-grab justify-center py-2 active:cursor-grabbing"
      >
        <span className="h-1.5 w-12 rounded-full bg-neutral-300" />
      </motion.button>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">{children}</div>
      {footer ? <div className="shrink-0 border-t border-neutral-200 bg-white px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">{footer}</div> : null}
    </motion.section>
  );
}
