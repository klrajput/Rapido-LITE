import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowRight,
  Bike,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Receipt,
  RefreshCw,
  Star,
  Wallet as WalletIcon,
} from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import Button from '../../components/ui/Button.jsx';
import Segmented from '../../components/ui/Segmented.jsx';
import AvatarMenu from '../../components/ui/AvatarMenu.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import StarRating from '../../components/StarRating.jsx';
import { formatDate, formatRupees } from '../../lib/money.js';
import useRide from '../../store/ride.js';
import { EmptyNotice, ErrorNotice, FareRows, PlaceTimeline, SectionLabel, StatusBadge } from './components.jsx';

const FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

const TERMINAL = ['COMPLETED', 'CANCELLED', 'NO_CAPTAIN'];
const CANCELLED_STATUSES = ['CANCELLED', 'NO_CAPTAIN'];

function HistoryCard({ ride, expanded, onToggle }) {
  const terminal = TERMINAL.includes(ride.status);
  const captainName = ride.captain?.name;
  const captainRating = Number(ride.captain?.rating?.avg || 0);
  const when = ride.completedAt || ride.cancelledAt || ride.createdAt;
  const fare = Number(ride.fare?.total || 0);
  return (
    <li className="overflow-hidden rounded-2xl border border-line bg-white shadow-card transition hover:shadow-float">
      <Link
        to={`/rider/ride/${ride.id}`}
        className="block p-4 active:scale-[0.995]"
        aria-label={`Ride to ${ride.drop?.address || 'destination'}`}
      >
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            <CalendarDays size={10} className="text-ink-muted" strokeWidth={2.6} /> {formatDate(when)}
          </p>
          <StatusBadge status={ride.status} />
        </div>
        <PlaceTimeline className="mt-2.5" compact pickup={ride.pickup?.address} drop={ride.drop?.address} />
        {captainName && ride.status === 'COMPLETED' ? (
          <div className="mt-2 flex items-center gap-1.5">
            <StarRating value={Math.round(captainRating)} readOnly size={11} label="Captain rating" />
            <span className="truncate text-[10px] font-semibold text-ink-muted">with {captainName}</span>
          </div>
        ) : null}
      </Link>

      <div className="flex items-center justify-between gap-2 border-t border-line bg-surface/70 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <p className="shrink-0 text-sm font-black tracking-tight">
            {fare > 0 ? formatRupees(fare) : terminal ? '—' : 'In progress'}
          </p>
          <span className="shrink-0 rounded-full border border-line bg-white px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-ink-muted">
            {String(ride.paymentMethod || 'CASH').toLowerCase()}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {terminal ? (
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={expanded}
              className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold text-ink-muted transition hover:bg-white hover:text-ink"
            >
              <Receipt size={12} /> Receipt
              {expanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
            </button>
          ) : null}
          <Link
            to={`/rider/ride/${ride.id}`}
            className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold text-route transition hover:bg-white"
          >
            {terminal ? 'Details' : 'Track'} <ArrowRight size={12} />
          </Link>
        </div>
      </div>

      {expanded ? (
        <div className="animate-slide-up border-t border-line bg-surface px-3 py-3">
          <FareRows bare title="Receipt" fare={ride.fare} paymentMethod={ride.paymentMethod} />
          {Number(ride.cancelFeePaise || 0) > 0 ? (
            <p className="mt-2 text-[11px] font-bold text-danger">Cancellation fee {formatRupees(ride.cancelFeePaise)}</p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function CardsSkeleton({ rows = 4 }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading rides">
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => (
          <span key={i} className="skeleton block h-[86px] rounded-2xl" />
        ))}
      </div>
      <span className="skeleton block h-[46px] rounded-2xl" />
      <div className="grid gap-3 md:grid-cols-2">
        {Array.from({ length: rows }).map((_, i) => (
          <span key={i} className="skeleton block h-[168px] rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

export default function History() {
  const navigate = useNavigate();
  const history = useRide((s) => s.history);
  const historyHasMore = useRide((s) => s.historyHasMore);
  const historyTotal = useRide((s) => s.historyTotal);
  const fetchHistory = useRide((s) => s.fetchHistory);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('ALL');
  const [expandedId, setExpandedId] = useState(null);

  const load = useCallback(
    async (target = 1, { append = false } = {}) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        await fetchHistory(target, { append });
        setPage(target);
      } catch (err) {
        setError(err);
        if (!append) toast.error(err?.message || 'Could not load your rides');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [fetchHistory]
  );

  useEffect(() => {
    load(1);
  }, []);

  const items = Array.isArray(history) ? history : [];

  const visible = useMemo(() => {
    if (filter === 'ALL') return items;
    if (filter === 'COMPLETED') return items.filter((ride) => ride.status === 'COMPLETED');
    return items.filter((ride) => CANCELLED_STATUSES.includes(ride.status));
  }, [items, filter]);

  const summary = useMemo(() => {
    const completed = items.filter((ride) => ride.status === 'COMPLETED');
    const spent = completed.reduce((sum, ride) => sum + Number(ride.fare?.total || 0), 0);
    return { completed: completed.length, spent };
  }, [items]);

  return (
    <Layout
      title="Your rides"
      subtitle={historyTotal ? `${historyTotal} trip${historyTotal === 1 ? '' : 's'} on this account` : 'History & receipts'}
      back="/rider"
      className="max-w-5xl py-3 md:py-5"
      headerRight={
        <div className="flex items-center gap-2">
          <Link
            to="/rider/wallet"
            className="hidden items-center gap-1.5 rounded-full border border-line bg-white px-3 py-2 text-xs font-bold shadow-sm transition hover:bg-surface sm:flex"
          >
            <WalletIcon size={14} /> Wallet
          </Link>
          <AvatarMenu />
        </div>
      }
    >
      {loading && !items.length ? (
        <CardsSkeleton rows={4} />
      ) : error && !items.length ? (
        <ErrorNotice error={error} title="Could not load ride history" onRetry={() => load(1)} />
      ) : !items.length ? (
        <EmptyNotice
          icon={Bike}
          title="No rides yet"
          description="Your completed and cancelled rides will appear here with receipts."
          action={
            <Button onClick={() => navigate('/rider')}>Book your first ride</Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {/* Summary strip */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
            <StatCard label="Trips" value={historyTotal ?? items.length} icon={Bike} hint="on this account" className="p-3.5" />
            <StatCard label="Completed" value={summary.completed} icon={CheckCircle2} hint="in loaded rides" className="p-3.5" />
            <StatCard
              label="Trip spend"
              value={formatRupees(summary.spent)}
              icon={WalletIcon}
              hint="loaded rides"
              className="col-span-2 p-3.5 sm:col-span-1"
            />
          </div>

          {/* Filter + refresh */}
          <div className="flex items-center gap-2">
            <Segmented className="min-w-0 flex-1 md:max-w-md" options={FILTERS} value={filter} onChange={setFilter} />
            <button
              type="button"
              onClick={() => load(1)}
              disabled={loading}
              aria-label="Refresh history"
              className="icon-btn h-11 w-11 shrink-0 disabled:opacity-60"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin text-ink-muted' : 'text-ink'} />
            </button>
          </div>

          <SectionLabel icon={Receipt} right={<span className="text-[10px] font-semibold text-ink-muted">{visible.length} shown</span>}>
            Recent trips
          </SectionLabel>

          {error ? (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-danger/20 bg-danger-soft px-3 py-2 text-[11px] font-semibold text-danger">
              <span>Could not refresh rides.</span>
              <button type="button" className="rounded-full bg-white px-2.5 py-1 font-bold" onClick={() => load(1)}>
                Retry
              </button>
            </div>
          ) : null}

          {!visible.length ? (
            <EmptyNotice
              icon={Bike}
              title={filter === 'COMPLETED' ? 'No completed rides yet' : 'No cancelled rides'}
              description="Try another filter to see the rest of your trip history."
              action={
                <Button variant="secondary" onClick={() => setFilter('ALL')}>
                  Show all rides
                </Button>
              }
            />
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {visible.map((ride) => (
                <HistoryCard
                  key={ride.id}
                  ride={ride}
                  expanded={expandedId === ride.id}
                  onToggle={() => setExpandedId((current) => (current === ride.id ? null : ride.id))}
                />
              ))}
            </ul>
          )}

          {historyHasMore ? (
            <Button variant="secondary" block onClick={() => load(page + 1, { append: true })} loading={loadingMore}>
              {loadingMore ? 'Loading rides…' : 'Load more rides'}
            </Button>
          ) : (
            <p className="pb-2 text-center text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
              End of history
            </p>
          )}
        </div>
      )}
    </Layout>
  );
}
