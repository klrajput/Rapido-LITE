import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Bike, ChevronRight, Loader2, MapPin, Receipt, Wallet as WalletIcon } from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import { SkeletonRows } from '../../components/Skeleton.jsx';
import { formatRupees, formatDate } from '../../lib/money.js';
import useRide from '../../store/ride.js';

const STATUS_STYLE = {
  COMPLETED: 'bg-green-100 text-success',
  CANCELLED: 'bg-red-100 text-danger',
  NO_CAPTAIN: 'bg-red-100 text-danger',
  STARTED: 'bg-blue-100 text-route',
  ARRIVED: 'bg-brand/40 text-ink',
  ACCEPTED: 'bg-brand/40 text-ink',
  REQUESTED: 'bg-neutral-200 text-neutral-700',
};

const STATUS_LABEL = {
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  NO_CAPTAIN: 'No captain',
  STARTED: 'In progress',
  ARRIVED: 'Captain arrived',
  ACCEPTED: 'Accepted',
  REQUESTED: 'Searching',
};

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

  return (
    <Layout
      title="Your rides"
      subtitle={historyTotal ? `${historyTotal} trip${historyTotal === 1 ? '' : 's'} on this account` : 'History & receipts'}
      headerRight={
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => navigate('/rider')} className="rounded-full p-2 hover:bg-neutral-100" aria-label="Back home">
            <ArrowLeft size={18} />
          </button>
          <Link to="/rider/wallet" className="rounded-full p-2 hover:bg-neutral-100" aria-label="Wallet">
            <WalletIcon size={18} />
          </Link>
        </div>
      }
    >
      <div className="space-y-3 p-4">
        {loading ? (
          <SkeletonRows rows={4} />
        ) : error && !items.length ? (
          <ErrorState error={error} title="Could not load ride history" onRetry={() => load(1)} />
        ) : !items.length ? (
          <EmptyState
            icon={Bike}
            title="No rides yet"
            description="Your completed and cancelled rides will appear here with receipts."
            action={
              <button type="button" className="btn-primary" onClick={() => navigate('/rider')}>
                Book your first ride
              </button>
            }
          />
        ) : (
          <>
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Recent trips</p>
              <button
                type="button"
                className="rounded-full p-1.5 text-neutral-500 hover:bg-white"
                onClick={() => load(1)}
                aria-label="Refresh history"
              >
                <Loader2 size={14} className={loadingMore ? 'animate-spin' : ''} />
              </button>
            </div>
            <ul className="space-y-2">
              {items.map((ride) => {
                const terminal = ride.status === 'COMPLETED' || ride.status === 'CANCELLED' || ride.status === 'NO_CAPTAIN';
                const captainName = ride.captain?.name;
                return (
                  <li key={ride.id}>
                    <Link
                      to={`/rider/ride/${ride.id}`}
                      className="card block space-y-2 active:scale-[0.995]"
                      aria-label={`Ride to ${ride.drop?.address || 'destination'}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 text-sm font-semibold">
                            <MapPin size={13} className="shrink-0 text-danger" />
                            <span className="truncate">{ride.drop?.address || 'Destination'}</span>
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-neutral-500">
                            From {ride.pickup?.address || 'pickup'} · {formatDate(ride.completedAt || ride.cancelledAt || ride.createdAt)}
                          </p>
                        </div>
                        <span className={`badge shrink-0 ${STATUS_STYLE[ride.status] || 'bg-neutral-200 text-neutral-700'}`}>
                          {STATUS_LABEL[ride.status] || ride.status}
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-t border-neutral-100 pt-2 text-xs">
                        <div className="flex min-w-0 items-center gap-2 text-neutral-500">
                          <span className="font-bold text-ink">{formatRupees(ride.fare?.total)}</span>
                          <span className="truncate">
                            {ride.paymentMethod ? String(ride.paymentMethod).toLowerCase() : 'cash'}
                            {captainName ? ` · ${captainName}` : ''}
                          </span>
                        </div>
                        <span className="flex shrink-0 items-center gap-1 font-semibold text-route">
                          {terminal ? <Receipt size={13} /> : <Bike size={13} />}
                          {terminal ? 'Receipt' : 'Track'}
                          <ChevronRight size={13} />
                        </span>
                      </div>
                      {ride.cancelFeePaise ? (
                        <p className="text-[10px] font-semibold text-danger">Cancellation fee {formatRupees(ride.cancelFeePaise)}</p>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>

            {error ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-2 text-center text-[11px] text-danger">
                Could not load more rides.{' '}
                <button type="button" className="font-semibold underline" onClick={() => load(page, { append: true })}>
                  Retry
                </button>
              </div>
            ) : null}

            {historyHasMore ? (
              <button
                type="button"
                className="btn-secondary w-full"
                onClick={() => load(page + 1, { append: true })}
                disabled={loadingMore}
              >
                {loadingMore ? <Loader2 size={15} className="animate-spin" /> : null}
                {loadingMore ? 'Loading…' : 'Load more rides'}
              </button>
            ) : (
              <p className="pb-2 text-center text-[10px] text-neutral-400">End of history</p>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
