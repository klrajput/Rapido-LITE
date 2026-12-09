import { AlertTriangle, Check, Inbox, RefreshCw } from 'lucide-react';
import cn from '../../lib/cn.js';
import { formatRupees } from '../../lib/money.js';
import Badge from '../../components/ui/Badge.jsx';

/* ------------------------------------------------------------------ status ------ */

export const STATUS_META = {
  REQUESTED: { label: 'Searching', tone: 'brand' },
  ACCEPTED: { label: 'Captain assigned', tone: 'brand' },
  ARRIVED: { label: 'Captain arrived', tone: 'success' },
  STARTED: { label: 'On the way', tone: 'info' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  CANCELLED: { label: 'Cancelled', tone: 'danger' },
  NO_CAPTAIN: { label: 'No captain', tone: 'danger' },
};

export const statusMeta = (status) => STATUS_META[status] || { label: status || 'Ride', tone: 'soft' };

export function StatusBadge({ status, className = '' }) {
  const meta = statusMeta(status);
  return (
    <Badge tone={meta.tone} dot className={cn('shrink-0', className)}>
      {meta.label}
    </Badge>
  );
}

/* -------------------------------------------------------------- section label --- */

export function SectionLabel({ icon: Icon, children, right = null, className = '' }) {
  return (
    <div className={cn('flex items-center justify-between gap-2', className)}>
      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-muted">
        {Icon ? <Icon size={12} strokeWidth={2.6} /> : null}
        {children}
      </p>
      {right}
    </div>
  );
}

/* ------------------------------------------------------------------ stepper ---- */

const STEPS = [
  { key: 'REQUESTED', short: 'Requested' },
  { key: 'ACCEPTED', short: 'Assigned' },
  { key: 'ARRIVED', short: 'Arrived' },
  { key: 'STARTED', short: 'Started' },
  { key: 'COMPLETED', short: 'Done' },
];

/** Horizontal five-step ride progress. Text label under every node, never colour alone. */
export function StatusStepper({ status, className = '' }) {
  const current = STEPS.findIndex((s) => s.key === status);
  const cancelled = status === 'CANCELLED' || status === 'NO_CAPTAIN';
  const active = cancelled ? -1 : current;

  return (
    <div className={cn('px-1', className)} aria-label="Ride progress">
      <ol className="flex items-start">
        {STEPS.map((step, i) => {
          const done = active >= 0 && i <= active;
          const isCurrent = active >= 0 && i === active;
          return (
            <li key={step.key} className="flex min-w-0 flex-1 flex-col items-center gap-1.5" aria-current={isCurrent ? 'step' : undefined}>
              <div className="relative flex w-full items-center justify-center">
                {i > 0 ? (
                  <span
                    aria-hidden="true"
                    className={cn('absolute right-1/2 top-1/2 h-[2px] w-full -translate-y-1/2', done ? 'bg-success/50' : 'bg-line')}
                  />
                ) : null}
                <span
                  className={cn(
                    'relative z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 transition',
                    isCurrent
                      ? 'border-brand bg-brand text-ink shadow-glow'
                      : done
                        ? 'border-success bg-success text-white'
                        : 'border-line bg-white text-ink-muted'
                  )}
                >
                  {isCurrent ? <span className="h-2 w-2 rounded-full bg-ink" /> : done ? <Check size={12} strokeWidth={3.2} /> : null}
                </span>
              </div>
              <span
                className={cn(
                  'w-full truncate text-center text-[9px] font-bold uppercase tracking-[0.04em]',
                  isCurrent ? 'text-ink' : done ? 'text-ink-soft' : 'text-ink-muted'
                )}
              >
                {step.short}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ----------------------------------------------------------------- timeline ---- */

/** Pickup → drop timeline card with dashed connector. Values are plain address strings. */
export function PlaceTimeline({ pickup, drop, className = '', compact = false }) {
  const rows = [
    { key: 'pickup', label: 'Pickup', value: pickup, dot: 'bg-success ring-success/15' },
    { key: 'drop', label: 'Drop', value: drop, dot: 'bg-danger ring-danger/15' },
  ];
  return (
    <div className={cn('relative rounded-2xl border border-line bg-white shadow-card', compact ? 'px-3.5 py-2.5' : 'p-4', className)}>
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute bottom-7 top-7 w-px border-l border-dashed border-line-strong',
          compact ? 'left-[19px]' : 'left-[21px]'
        )}
      />
      <div className="space-y-2.5">
        {rows.map((row) => (
          <div key={row.key} className="flex items-start gap-3">
            <span className={cn('relative z-10 mt-1 h-2.5 w-2.5 shrink-0 rounded-full ring-4', row.dot)} />
            <div className="min-w-0 flex-1">
              <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-ink-muted">{row.label}</p>
              <p className="truncate text-[13px] font-semibold leading-snug text-ink">{row.value || 'Not set'}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ fare ------- */

/** Fare rows in paise (display only). Matches FareBreakdown data but in the app design language. */
export function FareRows({
  fare,
  paymentMethod = null,
  receipt = null,
  title = 'Fare breakdown',
  bare = false,
  className = '',
}) {
  if (!fare) return null;
  const surge = Number(fare.surge || 1);
  const total = receipt?.totalPaise ?? fare.total;
  const rows = [
    ['Base fare', fare.base],
    ['Distance', fare.distance],
    ['Time', fare.time],
  ];
  return (
    <div className={cn(!bare && 'rounded-2xl border border-line bg-white shadow-card', !bare && 'p-4', className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-black tracking-tight">{title}</p>
        {surge > 1 ? <Badge tone="warning">Surge {surge.toFixed(2)}×</Badge> : null}
      </div>
      <dl className="mt-2.5 space-y-1.5">
        {rows.map(([label, paise]) => (
          <div key={label} className="flex items-baseline justify-between gap-3">
            <dt className="text-xs text-ink-muted">{label}</dt>
            <dd className="text-xs font-semibold tabular-nums text-ink-soft">{formatRupees(paise)}</dd>
          </div>
        ))}
        {surge > 1 ? (
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-xs text-ink-muted">Surge multiplier</dt>
            <dd className="text-xs font-semibold tabular-nums text-ink-soft">{surge.toFixed(2)}×</dd>
          </div>
        ) : null}
      </dl>
      <div className="mt-2.5 flex items-end justify-between gap-3 border-t border-dashed border-line pt-2.5">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-ink-muted">Total payable</p>
          {paymentMethod ? <Badge tone="soft" className="mt-1">{String(paymentMethod).toLowerCase()}</Badge> : null}
        </div>
        <p className="text-xl font-black tracking-tight text-ink">{formatRupees(total)}</p>
      </div>
      {receipt ? (
        <div className="mt-2.5 space-y-1.5 border-t border-dashed border-line pt-2.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[11px] text-ink-muted">Captain earns</span>
            <span className="text-[11px] font-semibold tabular-nums text-success">{formatRupees(receipt.captainPaise)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[11px] text-ink-muted">Platform fee</span>
            <span className="text-[11px] font-semibold tabular-nums text-ink-soft">{formatRupees(receipt.platformPaise)}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ notices ---- */

const NOTICE_TONES = {
  brand: 'border-brand-300 bg-brand-50 text-ink',
  warning: 'border-brand-300 bg-brand-50 text-brand-800',
  danger: 'border-danger/25 bg-danger-soft text-danger',
  success: 'border-success/25 bg-success-soft text-success',
  info: 'border-route/20 bg-blue-50 text-route',
};

/** Inline banner for map overlays / sheet hints. */
export function Notice({ tone = 'brand', icon: Icon, title, children, className = '' }) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : undefined}
      className={cn('flex items-start gap-2.5 rounded-2xl border p-3 shadow-card', NOTICE_TONES[tone] || NOTICE_TONES.brand, className)}
    >
      {Icon ? <Icon size={15} className="mt-0.5 shrink-0" strokeWidth={2.4} /> : null}
      <div className="min-w-0 text-[11px] leading-snug">
        {title ? <p className="font-bold">{title}</p> : null}
        {children ? <div className={cn(title && 'mt-0.5 opacity-90')}>{children}</div> : null}
      </div>
    </div>
  );
}

export function EmptyNotice({ icon: Icon = Inbox, title = 'Nothing here yet', description = '', action = null, className = '' }) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-3 rounded-3xl border border-dashed border-line-strong bg-white/70 px-6 py-10 text-center',
        className
      )}
    >
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/20 text-ink">
        <Icon size={24} strokeWidth={2.2} />
      </span>
      <div>
        <p className="text-sm font-black tracking-tight">{title}</p>
        {description ? <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-ink-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function ErrorNotice({ error, title = 'Something went wrong', onRetry, action = null, className = '' }) {
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-2.5 rounded-3xl border border-danger/20 bg-danger-soft/60 px-5 py-8 text-center', className)}>
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-danger shadow-card">
        <AlertTriangle size={22} strokeWidth={2.3} />
      </span>
      <p className="text-sm font-black tracking-tight text-ink">{title}</p>
      <p className="mx-auto max-w-xs text-xs leading-relaxed text-ink-muted">{error?.message || 'Please try again.'}</p>
      {error?.code ? <Badge tone="danger">{error.code}</Badge> : null}
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        {onRetry ? (
          <button type="button" className="btn-secondary" onClick={onRetry}>
            <RefreshCw size={15} /> Retry
          </button>
        ) : null}
        {action}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- avatars --- */

export function CaptainAvatar({ name, size = 44, className = '', ring = true }) {
  const initials =
    String(name || 'Captain')
      .trim()
      .split(/\s+/)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'CP';
  return (
    <span
      style={{ height: size, width: size }}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-brand text-sm font-black text-ink',
        ring && 'ring-4 ring-brand/20',
        className
      )}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

/* ------------------------------------------------------------------ map pill --- */

export function MapPill({ icon: Icon, children, className = '', tone = 'light' }) {
  return (
    <div
      className={cn(
        'pointer-events-auto inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold shadow-float backdrop-blur',
        tone === 'dark' ? 'border-ink bg-ink text-white' : 'border-line bg-white/95 text-ink',
        className
      )}
    >
      {Icon ? <Icon size={12} strokeWidth={2.6} className={tone === 'dark' ? 'text-brand' : 'text-ink'} /> : null}
      <span className="truncate">{children}</span>
    </div>
  );
}
