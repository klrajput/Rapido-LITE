import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Ban,
  Bike,
  CheckCircle2,
  Clock,
  IndianRupee,
  RefreshCw,
  Star,
  Timer,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import Skeleton from '../../components/Skeleton.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import api from '../../lib/api.js';
import { formatRupees } from '../../lib/money.js';

function KpiCard({ icon: Icon, label, value, hint, tone = 'bg-brand/20 text-ink' }) {
  return (
    <div className="card min-w-0">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
        <span className={`rounded-full p-1 ${tone}`}>
          <Icon size={12} />
        </span>
        <span className="truncate">{label}</span>
      </div>
      <p className="mt-1 truncate text-xl font-black">{value}</p>
      {hint ? <p className="truncate text-[11px] text-neutral-500">{hint}</p> : null}
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1 text-xs">
      <span className="text-neutral-500">{label}</span>
      <span className="truncate font-semibold">{value}</span>
    </div>
  );
}

const matchTime = (seconds) => {
  const s = Number(seconds) || 0;
  if (s < 60) return `${s}s`;
  const m = s / 60;
  return `${m.toFixed(m >= 10 ? 0 : 1)} min`;
};

/** Admin KPIs from GET /admin/stats. */
export default function Kpis() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const load = useCallback(async () => {
    try {
      const data = await api.get('/admin/stats');
      setStats(data);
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
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [load]);

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (error && !stats) return <ErrorState error={error} onRetry={load} title="Could not load KPIs" />;

  const s = stats || {};
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-bold">
          <Activity size={15} /> Platform KPIs
        </p>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-neutral-500">{lastUpdated ? new Date(lastUpdated).toLocaleTimeString('en-IN') : ''}</span>
          <button type="button" onClick={load} aria-label="Refresh KPIs" className="rounded-full bg-neutral-100 p-1.5 text-ink">
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <KpiCard icon={Bike} label="Active rides" value={s.activeRides ?? 0} hint="Requested → started" tone="bg-blue-100 text-route" />
        <KpiCard icon={Users} label="Online captains" value={s.onlineCaptains ?? 0} hint={`${s.onTripCaptains ?? 0} on a trip`} tone="bg-brand/30 text-ink" />
        <KpiCard icon={Timer} label="Avg match time" value={matchTime(s.avgMatchTimeS)} hint="Request → accept" tone="bg-purple-100 text-purple-700" />
        <KpiCard icon={Ban} label="Cancellation rate" value={`${Number(s.cancellationRatePct ?? 0).toFixed(1)}%`} hint={`${s.cancelledToday ?? 0} of ${s.ridesToday ?? 0} today`} tone="bg-red-100 text-danger" />
      </div>

      <div className="card">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <IndianRupee size={15} /> Platform fees today
        </p>
        <p className="mt-1 text-2xl font-black">{formatRupees(s.platformFeeTodayPaise || 0)}</p>
        <p className="mt-0.5 text-[11px] text-neutral-500">20% platform commission on completed rides (configured share applies)</p>
      </div>

      <div className="card">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <TrendingUp size={15} /> Today at a glance
          </p>
          <span className="badge bg-neutral-100 text-neutral-600">{s.date || '—'}</span>
        </div>
        <div className="mt-2 divide-y divide-neutral-100">
          <Row label="Rides today" value={s.ridesToday ?? 0} />
          <Row label="Completed today" value={s.completedToday ?? 0} />
          <Row label="Cancelled today" value={s.cancelledToday ?? 0} />
          <Row label="Average fare" value={formatRupees(s.avgFarePaise || 0)} />
          <Row label="Gross fare (completed)" value={formatRupees(s.grossFarePaise || 0)} />
          <Row label="Completed rides (all time)" value={s.completedRidesTotal ?? 0} />
        </div>
      </div>

      <div className="card">
        <p className="text-sm font-semibold">Captains &amp; approvals</p>
        <div className="mt-2 divide-y divide-neutral-100">
          <Row label="Captain accounts" value={s.captainUsers ?? 0} />
          <Row label="Registered captains" value={s.totalCaptains ?? 0} />
          <Row
            label="Approved"
            value={
              <span className="inline-flex items-center gap-1 text-success">
                <CheckCircle2 size={12} /> {s.approvedCaptains ?? 0}
              </span>
            }
          />
          <Row
            label="Pending approval"
            value={
              <span className="inline-flex items-center gap-1 text-amber-700">
                <Clock size={12} /> {Math.max(0, (s.totalCaptains || 0) - (s.approvedCaptains || 0))}
              </span>
            }
          />
          <Row
            label="Cancelled today"
            value={
              <span className="inline-flex items-center gap-1 text-danger">
                <XCircle size={12} /> {s.cancelledToday ?? 0}
              </span>
            }
          />
          <Row label="Average rating target" value={<span className="inline-flex items-center gap-1"><Star size={12} className="fill-brand text-brand" /> 4.5+</span>} />
        </div>
      </div>
      {error ? (
        <p className="rounded-lg bg-amber-50 p-2 text-[11px] text-amber-900">Refresh failed — showing the last successful snapshot.</p>
      ) : null}
    </div>
  );
}
