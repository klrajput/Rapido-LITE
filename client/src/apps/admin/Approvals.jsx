import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import {
  BadgeCheck,
  Ban,
  Bike,
  CheckCircle2,
  Clock,
  RefreshCw,
  Search,
  ShieldCheck,
  UserX,
  XCircle,
} from 'lucide-react';
import Skeleton from '../../components/Skeleton.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Segmented from '../../components/ui/Segmented.jsx';
import Modal from '../../components/ui/Modal.jsx';
import api from '../../lib/api.js';
import { formatDate } from '../../lib/money.js';
import cn from '../../lib/cn.js';

const FILTERS = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'all', label: 'All' },
];

const STATUS_TONE = { ONLINE: 'success', ON_TRIP: 'info', OFFLINE: 'soft' };
const statusLabel = (status) => String(status || 'OFFLINE').replace('_', ' ');

const initialsOf = (name) =>
  String(name || 'C')
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

const approvalMeta = (captain, isBlocked) => {
  if (isBlocked) return { label: 'Blocked', tone: 'danger', icon: Ban };
  if (captain.approved) return { label: 'Approved', tone: 'success', icon: BadgeCheck };
  return { label: 'Pending', tone: 'warning', icon: Clock };
};

const vehicleLabel = (captain) => {
  const number = captain.vehicle?.number || 'No vehicle';
  return captain.vehicle?.model ? `${number} · ${captain.vehicle.model}` : number;
};

const ridesLabel = (captain) =>
  captain.stats
    ? `${captain.stats.totalRides || 0} rides · cancel ${(Number(captain.stats.cancelRate || 0) * 100).toFixed(0)}%`
    : 'No stats yet';

function CaptainActions({ captain, isBlocked, busy, onApprove, onRevoke, onBlock, onUnblock }) {
  return (
    <div className="flex items-center gap-1.5">
      {captain.approved ? (
        <Button variant="secondary" size="sm" icon={XCircle} onClick={() => onRevoke(captain)} disabled={busy}>
          Revoke
        </Button>
      ) : (
        <Button size="sm" icon={CheckCircle2} onClick={() => onApprove(captain.id)} disabled={busy} loading={busy}>
          Approve
        </Button>
      )}
      {isBlocked ? (
        <Button variant="secondary" size="sm" icon={CheckCircle2} onClick={() => onUnblock(captain.id)} disabled={busy}>
          Unblock
        </Button>
      ) : (
        <Button variant="danger" size="sm" icon={Ban} onClick={() => onBlock(captain)} disabled={busy}>
          Block
        </Button>
      )}
    </div>
  );
}

/** Admin captain approvals: approve, revoke and block captains from the live captain list. */
export default function Approvals() {
  const [captains, setCaptains] = useState([]);
  const [blocked, setBlocked] = useState(() => new Set());
  const [filter, setFilter] = useState('pending');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [confirm, setConfirm] = useState(null);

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

  const ask = (captain, kind) => setConfirm({ captain, kind });

  const counts = useMemo(
    () => ({
      pending: captains.filter((c) => !c.approved && !blocked.has(String(c.id))).length,
      approved: captains.filter((c) => c.approved && !blocked.has(String(c.id))).length,
      all: captains.length,
    }),
    [captains, blocked]
  );

  const visible = useMemo(() => {
    let list = captains;
    if (filter === 'pending') list = list.filter((c) => !c.approved && !blocked.has(String(c.id)));
    if (filter === 'approved') list = list.filter((c) => c.approved && !blocked.has(String(c.id)));
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter((c) =>
        [c.name, c.vehicle?.number, c.vehicle?.model]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q)
      );
    }
    return list;
  }, [captains, blocked, filter, query]);

  const confirmMeta =
    confirm?.kind === 'block'
      ? {
          title: 'Block this captain?',
          description: `${confirm.captain.name || 'This captain'} will be deactivated and forced offline immediately. Ride history is preserved.`,
          label: 'Block captain',
          tone: 'danger',
          icon: Ban,
        }
      : confirm?.kind === 'revoke'
        ? {
            title: 'Revoke approval?',
            description: `${confirm.captain.name || 'This captain'} will no longer be able to go online or receive ride offers.`,
            label: 'Revoke approval',
            tone: 'dark',
            icon: XCircle,
          }
        : null;

  const confirmAction = () => {
    if (!confirm) return;
    const { captain, kind } = confirm;
    setConfirm(null);
    if (kind === 'block') block(captain.id);
    else if (kind === 'revoke') revoke(captain.id);
  };

  const emptyState =
    query.trim() && visible.length === 0
      ? { icon: Search, title: 'No matching captains', description: 'Try a different name or vehicle number.' }
      : filter === 'pending'
        ? {
            icon: CheckCircle2,
            title: 'No pending approvals',
            description: 'Every captain application has been reviewed. New applications will appear here.',
          }
        : filter === 'approved'
          ? { icon: UserX, title: 'No approved captains yet', description: 'Approve a pending captain to unlock their online toggle.' }
          : { icon: UserX, title: 'No captains yet', description: 'Captains appear once they finish onboarding.' };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-full max-w-sm" />
        <Skeleton className="h-11 w-full" />
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[92px] w-full" />
        ))}
      </div>
    );
  }

  if (error && !captains.length) return <ErrorState error={error} onRetry={load} title="Could not load captains" />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink-muted">Captain ops</p>
          <h2 className="mt-1 flex items-center gap-1.5 text-xl font-black tracking-tight sm:text-2xl">
            <ShieldCheck size={18} /> Approvals &amp; access
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            {counts.pending} pending · {counts.approved} approved
            {lastUpdated ? ` · updated ${new Date(lastUpdated).toLocaleTimeString('en-IN')}` : ''}
          </p>
        </div>
        <button type="button" onClick={load} aria-label="Refresh captains" className="icon-btn h-9 w-9">
          <RefreshCw size={15} />
        </button>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <Segmented
          size="sm"
          className="w-full sm:max-w-sm"
          value={filter}
          onChange={setFilter}
          options={FILTERS.map((f) => ({ ...f, label: `${f.label} · ${counts[f.value]}` }))}
        />
        <label className="relative block w-full sm:w-64">
          <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name or vehicle"
            aria-label="Search captains"
            className="input pl-10 text-sm"
          />
        </label>
      </div>

      {error ? (
        <p className="rounded-2xl bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
          Refresh failed — showing the last known captain list.
        </p>
      ) : null}

      {visible.length === 0 ? (
        <EmptyState icon={emptyState.icon} title={emptyState.title} description={emptyState.description} />
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-hidden rounded-3xl border border-line bg-white shadow-card xl:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-line bg-surface-sunken/70 text-[9px] font-bold uppercase tracking-[0.1em] text-ink-muted">
                  <th scope="col" className="px-4 py-3 font-bold">
                    Captain
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Vehicle
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Presence
                  </th>
                  <th scope="col" className="px-4 py-3 font-bold">
                    Approval
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-bold">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visible.map((captain) => {
                  const isBlocked = blocked.has(String(captain.id));
                  const busy = busyId === captain.id;
                  const meta = approvalMeta(captain, isBlocked);
                  return (
                    <tr key={captain.id} className={cn('transition hover:bg-surface', isBlocked && 'opacity-60')}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand/25 text-xs font-black">
                            {initialsOf(captain.name)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold leading-tight">{captain.name || 'Captain'}</p>
                            <p className="truncate text-[10px] text-ink-muted">
                              {captain.lastSeenAt ? `seen ${formatDate(captain.lastSeenAt)}` : 'not seen yet'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                          <Bike size={12} className="shrink-0 text-ink-muted" />
                          <span className="truncate">{vehicleLabel(captain)}</span>
                        </p>
                        <p className="mt-0.5 text-[10px] text-ink-muted">{ridesLabel(captain)}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={STATUS_TONE[captain.status] || 'soft'}>{statusLabel(captain.status)}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={meta.tone}>
                          <meta.icon size={11} /> {meta.label}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end">
                          <CaptainActions
                            captain={captain}
                            isBlocked={isBlocked}
                            busy={busy}
                            onApprove={approve}
                            onRevoke={(c) => ask(c, 'revoke')}
                            onBlock={(c) => ask(c, 'block')}
                            onUnblock={unblock}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-3 xl:hidden">
            {visible.map((captain) => {
              const isBlocked = blocked.has(String(captain.id));
              const busy = busyId === captain.id;
              const meta = approvalMeta(captain, isBlocked);
              return (
                <div
                  key={captain.id}
                  className={cn('rounded-3xl border border-line bg-white p-4 shadow-card', isBlocked && 'opacity-60')}
                >
                  <div className="flex items-start gap-2.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand/25 text-xs font-black">
                      {initialsOf(captain.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1">
                        <p className="truncate text-sm font-black tracking-tight">{captain.name || 'Captain'}</p>
                        <Badge tone={meta.tone}>
                          <meta.icon size={11} /> {meta.label}
                        </Badge>
                        <Badge tone={STATUS_TONE[captain.status] || 'soft'}>{statusLabel(captain.status)}</Badge>
                      </div>
                      <p className="mt-1 flex items-center gap-1 truncate text-[11px] text-ink-muted">
                        <Bike size={11} className="shrink-0" /> {vehicleLabel(captain)}
                      </p>
                      <p className="truncate text-[10px] text-ink-muted">
                        {ridesLabel(captain)}
                        {captain.lastSeenAt ? ` · seen ${formatDate(captain.lastSeenAt)}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {captain.approved ? (
                      <Button
                        variant="secondary"
                        className="min-h-[42px] text-xs"
                        icon={XCircle}
                        onClick={() => ask(captain, 'revoke')}
                        disabled={busy}
                      >
                        Revoke
                      </Button>
                    ) : (
                      <Button
                        className="min-h-[42px] text-xs"
                        icon={CheckCircle2}
                        onClick={() => approve(captain.id)}
                        disabled={busy}
                        loading={busy}
                      >
                        Approve
                      </Button>
                    )}
                    {isBlocked ? (
                      <Button
                        variant="secondary"
                        className="min-h-[42px] text-xs"
                        icon={CheckCircle2}
                        onClick={() => unblock(captain.id)}
                        disabled={busy}
                      >
                        Unblock
                      </Button>
                    ) : (
                      <Button
                        variant="danger"
                        className="min-h-[42px] text-xs"
                        icon={Ban}
                        onClick={() => ask(captain, 'block')}
                        disabled={busy}
                      >
                        Block
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <p className="px-1 text-[10px] leading-relaxed text-ink-muted">
        Approving unlocks the captain&apos;s online toggle. Blocking sets the account inactive and forces them offline; it does not
        delete their history.
      </p>

      <Modal
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        title={confirmMeta?.title}
        description={confirmMeta?.description}
        footer={
          <>
            <Button variant="secondary" block onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button variant={confirmMeta?.tone || 'dark'} block icon={confirmMeta?.icon} onClick={confirmAction}>
              {confirmMeta?.label}
            </Button>
          </>
        }
      >
        {confirm ? (
          <div className="flex items-center gap-2.5 rounded-2xl bg-surface p-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand/25 text-xs font-black">
              {initialsOf(confirm.captain.name)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{confirm.captain.name || 'Captain'}</p>
              <p className="truncate text-[11px] text-ink-muted">{vehicleLabel(confirm.captain)}</p>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
