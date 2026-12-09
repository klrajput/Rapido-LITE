import { BadgeCheck, Clock, Power, Star } from 'lucide-react';
import cn from '../../lib/cn.js';

/** Small uppercase eyebrow label used across captain screens. */
export function SectionLabel({ icon: Icon, children, className = '' }) {
  return (
    <p className={cn('flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-muted', className)}>
      {Icon ? <Icon size={12} strokeWidth={2.6} /> : null}
      <span className="truncate">{children}</span>
    </p>
  );
}

/** Card header: bold title + one-line hint + optional right-hand action. */
export function CardHeading({ icon: Icon, title, hint, action = null, className = '' }) {
  return (
    <div className={cn('flex items-start justify-between gap-3', className)}>
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm font-black tracking-tight text-ink">
          {Icon ? <Icon size={15} strokeWidth={2.4} className="shrink-0" /> : null}
          <span className="truncate">{title}</span>
        </p>
        {hint ? <p className="mt-0.5 text-[11px] leading-snug text-ink-muted">{hint}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/** Captain presence pill: online / offline / on trip / approval pending. */
export function CaptainStatusPill({ status, approved, dark = false, className = '' }) {
  const pending = !approved;
  const onTrip = status === 'ON_TRIP';
  const online = approved && status === 'ONLINE';
  const label = pending ? 'Approval pending' : onTrip ? 'On a trip' : online ? 'You are online' : 'You are offline';
  const tone = pending
    ? dark
      ? 'bg-brand/15 text-brand'
      : 'bg-brand-100 text-brand-800'
    : onTrip
      ? dark
        ? 'bg-blue-400/15 text-blue-200'
        : 'bg-blue-50 text-route'
      : online
        ? dark
          ? 'bg-success/20 text-[#7EE2A8]'
          : 'bg-success-soft text-success'
        : dark
          ? 'bg-white/10 text-white/60'
          : 'bg-surface-sunken text-ink-muted';
  const Icon = pending ? Clock : onTrip ? null : online ? null : Power;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em]',
        tone,
        className
      )}
    >
      {online || onTrip ? (
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-60" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
        </span>
      ) : Icon ? (
        <Icon size={11} />
      ) : null}
      {label}
    </span>
  );
}

/** Approval-only pill for onboarding / vehicle cards. */
export function ApprovalPill({ approved, className = '' }) {
  return approved ? (
    <span className={cn('badge bg-success-soft text-success', className)}>
      <BadgeCheck size={12} /> Approved
    </span>
  ) : (
    <span className={cn('badge bg-brand-100 text-brand-800', className)}>
      <Clock size={12} /> Pending approval
    </span>
  );
}

/** Big brand online/offline switch. Knob carries the power glyph; state pill lives next to it. */
export function OnlineSwitch({ online, busy = false, disabled = false, onToggle }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(online)}
      aria-label={online ? 'Go offline' : 'Go online'}
      disabled={disabled || busy}
      onClick={onToggle}
      className={cn(
        'relative flex h-11 w-[76px] shrink-0 items-center rounded-full p-1 transition-colors duration-200 focus-ring',
        online ? 'bg-brand shadow-glow' : 'bg-white/15 ring-1 ring-inset ring-white/25',
        (disabled || busy) && 'opacity-50'
      )}
    >
      <span
        className={cn(
          'flex h-9 w-9 items-center justify-center rounded-full bg-white shadow-float transition-transform duration-200',
          online ? 'translate-x-[34px] text-success' : 'translate-x-0 text-ink-muted'
        )}
      >
        {busy ? (
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
        ) : (
          <Power size={15} strokeWidth={2.6} />
        )}
      </span>
    </button>
  );
}

/** Compact KPI tile (also handy inside dark hero sections via tone="dark"). */
export function StatTile({ icon: Icon, label, value, hint, tone = 'light', className = '' }) {
  const brand = tone === 'brand';
  const dark = tone === 'dark';
  return (
    <div
      className={cn(
        'min-w-0 rounded-2xl border p-3.5 shadow-card',
        brand ? 'border-brand-300 bg-brand text-ink' : dark ? 'border-white/10 bg-white/10 text-white' : 'border-line bg-white',
        className
      )}
    >
      <div className="flex items-center justify-between gap-1.5">
        <p className={cn('truncate text-[10px] font-bold uppercase tracking-[0.12em]', dark ? 'text-white/50' : brand ? 'text-ink/60' : 'text-ink-muted')}>
          {label}
        </p>
        {Icon ? <Icon size={13} strokeWidth={2.5} className={dark ? 'text-white/60' : brand ? 'text-ink/70' : 'text-ink-muted'} /> : null}
      </div>
      <p className="mt-1.5 truncate text-xl font-black tracking-tight tabular-nums">{value}</p>
      {hint ? <p className={cn('mt-0.5 truncate text-[10px]', dark ? 'text-white/50' : brand ? 'text-ink/60' : 'text-ink-muted')}>{hint}</p> : null}
    </div>
  );
}

/** Star row used for rating summaries. */
export function Stars({ avg = 0, size = 13, className = '' }) {
  const rounded = Math.round(Number(avg) || 0);
  return (
    <span className={cn('inline-flex items-center gap-0.5', className)} aria-label={`${Number(avg || 0).toFixed(1)} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} className={n <= rounded ? 'fill-brand text-brand-500' : 'text-line-strong'} />
      ))}
    </span>
  );
}

/** Seven-day micro bar chart for darker hero sections (pure CSS, no chart lib). */
export function WeekBars({ days = [], className = '' }) {
  const values = (days || []).map((d) => Number(d.paise) || 0);
  if (!values.length) return null;
  const max = Math.max(1, ...values);
  return (
    <div className={cn('flex h-14 items-end gap-1.5', className)} aria-hidden="true">
      {values.map((value, i) => (
        <span key={days[i]?.date || i} className="flex h-full flex-1 items-end overflow-hidden rounded-full bg-white/10">
          <span className="w-full rounded-full bg-brand" style={{ height: `${Math.max(10, (value / max) * 100)}%` }} />
        </span>
      ))}
    </div>
  );
}

/** Pickup -> drop timeline rows with room for per-row meta. */
export function RouteTimeline({ pickup, drop, pickupMeta = null, dropMeta = null, className = '' }) {
  return (
    <div className={cn('flex gap-3', className)}>
      <div className="flex flex-col items-center pt-1.5">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-success ring-4 ring-success/15" />
        <span className="my-1 w-px flex-1 border-l border-dashed border-line-strong" />
        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-danger ring-4 ring-danger/15" />
      </div>
      <div className="min-w-0 flex-1 space-y-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-muted">Pickup</p>
          <p className="break-words text-sm font-semibold leading-snug text-ink">{pickup || 'Pickup point'}</p>
          {pickupMeta}
        </div>
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-muted">Drop</p>
          <p className="break-words text-sm font-semibold leading-snug text-ink">{drop || 'Drop point'}</p>
          {dropMeta}
        </div>
      </div>
    </div>
  );
}

export default {
  SectionLabel,
  CardHeading,
  CaptainStatusPill,
  ApprovalPill,
  OnlineSwitch,
  StatTile,
  Stars,
  WeekBars,
  RouteTimeline,
};
