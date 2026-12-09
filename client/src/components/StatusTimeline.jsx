import { Check, Circle, Clock, X } from 'lucide-react';
import { formatDate, formatRupees } from '../lib/money.js';

const STEPS = [
  { key: 'REQUESTED', label: 'Requested' },
  { key: 'ACCEPTED', label: 'Captain assigned' },
  { key: 'ARRIVED', label: 'Captain arrived' },
  { key: 'STARTED', label: 'Ride started' },
  { key: 'COMPLETED', label: 'Completed' },
];

const ORDER = Object.fromEntries(STEPS.map((s, i) => [s.key, i]));
const STAMPS = {
  REQUESTED: 'createdAt',
  ACCEPTED: 'acceptedAt',
  ARRIVED: 'arrivedAt',
  STARTED: 'startedAt',
  COMPLETED: 'completedAt',
};

/** Status is always shown with text + icon + colour, never colour alone. */
export default function StatusTimeline({ ride, showHeader = true }) {
  if (!ride) return null;
  if (['CANCELLED', 'NO_CAPTAIN'].includes(ride.status)) {
    return (
      <div className="rounded-xl bg-red-50 p-3 text-sm">
        <p className="flex items-center gap-2 font-semibold text-danger">
          <X size={16} /> {ride.status === 'CANCELLED' ? 'Ride cancelled' : 'No captain found'}
        </p>
        {ride.cancelReason ? <p className="mt-1 text-xs text-neutral-600">{ride.cancelReason}</p> : null}
        {ride.cancelledBy ? <p className="mt-0.5 text-[11px] text-neutral-500">Cancelled by {String(ride.cancelledBy).toLowerCase()}</p> : null}
        {ride.cancelFeePaise ? (
          <p className="mt-1 text-xs font-semibold text-danger">Cancellation fee {formatRupees(ride.cancelFeePaise)}</p>
        ) : null}
        {ride.cancelledAt ? <p className="mt-0.5 text-[11px] text-neutral-500">{formatDate(ride.cancelledAt)}</p> : null}
      </div>
    );
  }
  const current = ORDER[ride.status] ?? 0;
  return (
    <div className="space-y-2">
      {showHeader ? <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Trip progress</p> : null}
      <ol className="space-y-2">
        {STEPS.map((step, i) => {
          const done = i <= current;
          const active = i === current;
          const stamp = ride[STAMPS[step.key]];
          return (
            <li key={step.key} className="flex items-center gap-3 text-sm" aria-current={active ? 'step' : undefined}>
              <span
                className={`relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                  done ? 'bg-success text-white' : 'bg-neutral-200 text-neutral-500'
                }`}
              >
                {active ? <span className="absolute inset-0 animate-ping rounded-full bg-success/40" /> : null}
                {done ? <Check size={14} /> : <Circle size={10} />}
              </span>
              <span className={done ? 'font-semibold' : 'text-neutral-500'}>{step.label}</span>
              <span className="ml-auto flex items-center gap-1 text-[11px] text-neutral-400">
                {stamp ? (
                  <>
                    <Clock size={11} />
                    {new Date(stamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                  </>
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}