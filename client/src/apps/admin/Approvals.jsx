import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import {
  BadgeCheck,
  Ban,
  Bike,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldCheck,
  UserX,
  XCircle,
} from 'lucide-react';
import Skeleton from '../../components/Skeleton.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import api from '../../lib/api.js';
import { formatDate } from '../../lib/money.js';

const FILTERS = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'all', label: 'All' },
];

function StatusPill({ status }) {
  const tone =
    status === 'ONLINE'
      ? 'bg-green-100 text-green-800'
      : status === 'ON_TRIP'
        ? 'bg-blue-100 text-blue-800'
        : 'bg-neutral-200 text-neutral-700';
  return <span className={`badge ${tone}`}>{String(status || 'OFFLINE').replace('_', ' ')}</span>;
}

/** Admin captain approvals: approve, revoke and block captains from the live captain list. */
export default function Approvals() {
  const [captains, setCaptains] = useState([]);
  const [blocked, setBlocked] = useState(() => new Set());
  const [filter, setFilter] = useState('pending');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const load = useCallback(async () => {
    try {
      const data = await api.get('/admin/live');
      setCaptains(data?.captains || []);
      setLastUpdated(Date.now());
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const patchCaptain = async (id, body, message) => {
    if (busyId) return;
    setBusyId(id);
    try {
      const res = await api.patch(`/admin/captains/${id}`, body);
      setCaptains((prev) =>
        prev.map((c) =>
          String(c.id) === String(id)
            ? {
                ...c,
                ...(typeof res?.approved === 'boolean' ? { approved: res.approved } : {}),
                ...(res?.status ? { status: res.status } : {}),
              }
            : c
        )
      );
      if (typeof res?.isActive === 'boolean') {
        setBlocked((prev) => {
          const next = new Set(prev);
          if (res.isActive) next.delete(String(id));
          else next.add(String(id));
          return next;
        });
      }
      toast.success(message);
    } catch (err) {
      toast.error(err?.message || 'Could not update captain');
    } finally {
      setBusyId(null);
    }
  };

  const approve = (id) => patchCaptain(id, { approved: true }, 'Captain approved');
  const revoke = (id) => patchCaptain(id, { approved: false }, 'Approval revoked');
  const block = (id) => patchCaptain(id, { block: true }, 'Captain blocked');
  const unblock = (id) => patchCaptain(id, { block: false }, 'Captain unblocked');

  const counts = useMemo(
    () => ({
      pending: captains.filter((c) => !c.approved && !blocked.has(String(c.id))).length,
      approved: captains.filter((c) => c.approved && !blocked.has(String(c.id))).length,
      all: captains.length,
    }),
    [captains, blocked]
  );

  const visible = useMemo(() => {
    if (filter === 'pending') return captains.filter((c) => !c.approved && !blocked.has(String(c.id)));
    if (filter === 'approved') return captains.filter((c) => c.approved && !blocked.has(String(c.id)));
    return captains;
  }, [captains, blocked, filter]);

  if (loading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (error && !captains.length) return <ErrorState error={error} onRetry={load} title="Could not load captains" />;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-bold">
          <ShieldCheck size={15} /> Captain approvals
        </p>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-neutral-500">{lastUpdated ? new Date(lastUpdated).toLocaleTimeString('en-IN') : ''}</span>
          <button type="button" onClick={load} aria-label="Refresh captains" className="rounded-full bg-neutral-100 p-1.5 text-ink">
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1 rounded-xl bg-white p-1 shadow-sm">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            aria-pressed={filter === f.key}
            className={`flex min-h-[40px] items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition ${
              filter === f.key ? 'bg-brand text-ink' : 'text-neutral-500 hover:bg-neutral-50'
            }`}
          >
            {f.label} <span className="opacity-70">{counts[f.key]}</span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={filter === 'pending' ? CheckCircle2 : UserX}
          title={filter === 'pending' ? 'No pending approvals' : 'No captains here'}
          description={
            filter === 'pending'
              ? 'Every captain application has been reviewed. New applications will appear here.'
              : 'Captains appear once they finish onboarding.'
          }
        />
      ) : (
        <div className="space-y-2">
          {visible.map((captain) => {
            const isBlocked = blocked.has(String(captain.id));
            const busy = busyId === captain.id;
            const initials = String(captain.name || 'C')
              .split(' ')
              .map((part) => part[0])
              .slice(0, 2)
              .join('')
              .toUpperCase();
            return (
              <div key={captain.id} className={`card space-y-2 ${isBlocked ? 'opacity-80' : ''}`}>
                <div className="flex items-start gap-2">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand/25 text-xs font-black">
                    {initials || 'C'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1">
                      <p className="truncate text-sm font-bold">{captain.name || 'Captain'}</p>
                      {isBlocked ? (
                        <span className="badge bg-red-100 text-danger">
                          <Ban size={11} /> Blocked
                        </span>
                      ) : captain.approved ? (
                        <span className="badge bg-green-100 text-green-800">
                          <BadgeCheck size={11} /> Approved
                        </span>
                      ) : (
                        <span className="badge bg-amber-100 text-amber-800">
                          <Clock size={11} /> Pending
                        </span>
                      )}
                      <StatusPill status={captain.status} />
                    </div>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-neutral-500">
                      <Bike size={11} /> {captain.vehicle?.number || 'No vehicle'}
                      {captain.vehicle?.model ? ` · ${captain.vehicle.model}` : ''}
                    </p>
                    <p className="truncate text-[10px] text-neutral-400">
                      {captain.stats
                        ? `${captain.stats.totalRides || 0} rides · cancel rate ${(Number(captain.stats.cancelRate || 0) * 100).toFixed(0)}%`
                        : 'No stats yet'}
                      {captain.lastSeenAt ? ` · seen ${formatDate(captain.lastSeenAt)}` : ''}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {captain.approved ? (
                    <button
                      type="button"
                      className="btn-secondary min-h-[40px] text-xs"
                      onClick={() => revoke(captain.id)}
                      disabled={busy}
                    >
                      <XCircle size={14} /> Revoke
                    </button>
                  ) : (
                    <button type="button" className="btn-primary min-h-[40px] text-xs" onClick={() => approve(captain.id)} disabled={busy}>
                      <CheckCircle2 size={14} /> Approve
                    </button>
                  )}
                  {isBlocked ? (
                    <button
                      type="button"
                      className="btn-secondary min-h-[40px] text-xs"
                      onClick={() => unblock(captain.id)}
                      disabled={busy}
                    >
                      <CheckCircle2 size={14} /> Unblock
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-danger min-h-[40px] text-xs"
                      onClick={() => block(captain.id)}
                      disabled={busy}
                    >
                      <Ban size={14} /> Block
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="px-1 text-[10px] text-neutral-500">
        Approving unlocks the captain&apos;s online toggle. Blocking sets the account inactive and forces them offline; it does not
        delete their history.
      </p>
    </div>
  );
}
