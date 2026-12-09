import cn from '../../lib/cn.js';

export default function Segmented({ options = [], value, onChange, className = '', size = 'md' }) {
  return (
    <div className={cn('grid gap-1 rounded-2xl border border-line bg-surface-sunken p-1', className)} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange?.(opt.value)}
            className={cn(
              'flex items-center justify-center gap-1.5 rounded-xl font-semibold transition',
              size === 'sm' ? 'min-h-[34px] text-xs' : 'min-h-[42px] text-sm',
              active ? 'bg-white text-ink shadow-card' : 'text-ink-muted hover:text-ink'
            )}
          >
            {opt.icon ? <opt.icon size={15} strokeWidth={2.3} /> : null}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
