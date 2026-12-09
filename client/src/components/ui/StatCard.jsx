import cn from '../../lib/cn.js';

export default function StatCard({ label, value, hint, icon: Icon, tone = 'white', className = '' }) {
  const dark = tone === 'dark';
  const brand = tone === 'brand';
  return (
    <div
      className={cn(
        'rounded-2xl border p-4 shadow-card',
        dark ? 'border-ink bg-ink text-white' : brand ? 'border-brand-300 bg-brand' : 'border-line bg-white',
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className={cn('text-[11px] font-semibold uppercase tracking-[0.08em]', dark ? 'text-white/60' : 'text-ink-muted')}>
          {label}
        </p>
        {Icon ? (
          <span className={cn('rounded-full p-1.5', dark ? 'bg-white/10' : brand ? 'bg-ink/10' : 'bg-surface')}>
            <Icon size={14} strokeWidth={2.4} />
          </span>
        ) : null}
      </div>
      <p className="mt-2 text-2xl font-black tracking-tight">{value}</p>
      {hint ? <p className={cn('mt-0.5 text-[11px]', dark ? 'text-white/55' : 'text-ink-muted')}>{hint}</p> : null}
    </div>
  );
}
