import { useCallback, useEffect, useState } from 'react';
import {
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
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import api from '../../lib/api.js';
import { formatRupees } from '../../lib/money.js';
import cn from '../../lib/cn.js';

const matchTime = (seconds) => {
  const s = Number(seconds) || 0;
  if (s < 60) return `${s}s`;
  const m = s / 60;
  return `${m.toFixed(m >= 10 ? 0 : 1)} min`;
};

const clampPct = (value) => Math.min(100, Math.max(0, Number(value) || 0));

/** Deterministic decorative bars — no randomness, no chart library. */
const sparkBars = (value) => {
  const v = Math.max(0, Math.round(Number(value) || 0));
  return Array.from({ length: 7 }, (_, i) => 22 + ((v * (i + 3) * 7) % 70));
};

function SparkRow({ value, tone = 'bg-brand' }) {
  return (
    <div className="mt-2.5 flex h-5 items-end gap-1" aria-hidden="true">
      {sparkBars(value).map((height, i) => (
        <span
          key={i}
          className={cn('w-1.5 rounded-full', tone)}
          style={{ height: `${height}%`, opacity: 0.3 + (i / 7) * 0.7 }}
        />
      ))}
    </div>
  );
}

function KpiTile({ icon: Icon, label, value, hint, sparkValue = 0, tone = 'bg-brand-100 text-ink', bar = 'bg-brand' }) {
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-white p-3.5 shadow-card transition hover:-translate-y-0.5 hover:shadow-float sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[10px] font-bold uppercase leading-tight tracking-[0.1em] text-ink-muted">{label}</p>
        <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-xl', tone)}>
          <Icon size={14} strokeWidth={2.4} />
        </span>
      </div>
      <p className="mt-2 truncate text-[26px] font-black leading-none tracking-tight">{value}</p>
      {hint ? <p className="mt-1 truncate text-[11px] text-ink-muted">{hint}</p> : null}
      <SparkRow value={sparkValue} tone={bar} />
    </div>
  );
}

function StatRow({ label, value, icon: Icon, tone = 'text-ink' }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line/70 py-2">
      <span className="flex min-w-0 items-center gap-1.5 truncate text-[11px] text-ink-muted">
        {Icon ? <Icon size={12} className="shrink-0" /> : null}
        {label}
      </span>
      <span className={cn('shrink-0 text-xs font-black', tone)}>{value}</span>
    </div>
  );
}

function Meter({ label, value, total, tone = 'bg-brand', hint }) {
  const pct = clampPct((Number(value) / Math.max(1, Number(total))) * 100);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[11px] font-semibold text-ink-soft">{label}</p>
        <p className="text-[11px] font-bold text-ink-muted">{pct.toFixed(0)}%</p>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-sunken">
        <div className={cn('h-full rounded-full transition-all', tone)} style={{ width: `${pct}%` }} />
      </div>
      {hint ? <p className="mt-1 text-[10px] text-ink-muted">{hint}</p> : null}
    </div>
  );
}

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
      <div className="space-y-4">
        <Skeleton className="h-12 w-full max-w-sm" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[118px] w-full" />
          ))}
        </div>
        <div className="grid gap-3 lg:grid-cols-3">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full lg:col-span-2" />
        </div>
      </div>
    );
  }

  if (error && !stats) return <ErrorState error={error} onRetry={load} title="Could not load KPIs" />;

  const s = stats || {};
  const ridesToday = Number(s.ridesToday) || 0;
  const completedToday = Number(s.completedToday) || 0;
  const cancelledToday = Number(s.cancelledToday) || 0;
  const completionPct = ridesToday ? (completedToday / ridesToday) * 100 : 0;
  const cancelPct = ridesToday ? (cancelledToday / ridesToday) * 100 : 0;
  const pendingApprovals = Math.max(0, (Number(s.totalCaptains) || 0) - (Number(s.approvedCaptains) || 0));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink-muted">Today · {s.date || '—'}</p>
          <h2 className="mt-1 text-xl font-black tracking-tight sm:text-2xl">Platform pulse</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Auto-refreshes every 15 s
            {lastUpdated ? ` · updated ${new Date(lastUpdated).toLocaleTimeString('en-IN')}` : ''}
          </p>
        </div>
        <Button variant="secondary" size="sm" icon={RefreshCw} onClick={load}>
          Refresh
        </Button>
      </div>

      {error ? (
        <p className="rounded-2xl bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
          Refresh failed — showing the last successful snapshot.
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiTile
          icon={Bike}
          label="Active rides"
          value={s.activeRides ?? 0}
          hint="Requested → started"
          sparkValue={s.activeRides ?? 0}
          tone="bg-blue-50 text-route"
          bar="bg-route"
        />
        <KpiTile
          icon={Users}
          label="Online captains"
          value={s.onlineCaptains ?? 0}
          hint={`${s.onTripCaptains ?? 0} on a trip`}
          sparkValue={s.onlineCaptains ?? 0}
          tone="bg-brand-100 text-ink"
          bar="bg-brand"
        />
        <KpiTile
          icon={Timer}
          label="Avg match time"
          value={matchTime(s.avgMatchTimeS)}
          hint="Request → accept"
          sparkValue={s.avgMatchTimeS ?? 0}
          tone="bg-purple-100 text-purple-700"
          bar="bg-purple-400"
        />
        <KpiTile
          icon={Ban}
          label="Cancellation rate"
          value={`${Number(s.cancellationRatePct ?? 0).toFixed(1)}%`}
          hint={`${s.cancelledToday ?? 0} of ${s.ridesToday ?? 0} today`}
          sparkValue={s.cancellationRatePct ?? 0}
          tone="bg-danger-soft text-danger"
          bar="bg-danger"
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <section className="relative overflow-hidden rounded-3xl bg-ink p-5 text-white shadow-float lg:col-span-1">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.14]"
            style={{
              backgroundImage: 'radial-gradient(circle at 1px 1px, #FFD400 1px, transparent 0)',
              backgroundSize: '16px 16px',
            }}
          />
          <div className="relative">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-brand">
              <IndianRupee size={12} /> Platform fees today
            </p>
            <p className="mt-2 truncate text-[30px] font-black leading-none tracking-tight">
              {formatRupees(s.platformFeeTodayPaise || 0)}
            </p>
            <p className="mt-1.5 text-[11px] leading-snug text-white/55">
              Commission on completed rides · metered in paise, configured share applies.
            </p>
            <div className="mt-3 flex h-8 items-end gap-1.5" aria-hidden="true">
              {sparkBars(Math.round(Number(s.platformFeeTodayPaise || 0) / 100)).map((height, i) => (
                <span
                  key={i}
                  className="w-1.5 rounded-full bg-brand"
                  style={{ height: `${height}%`, opacity: 0.35 + (i / 7) * 0.65 }}
                />
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/10 pt-3">
              <div className="min-w-0">
                <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-white/45">Avg fare</p>
                <p className="mt-0.5 truncate text-sm font-black">{formatRupees(s.avgFarePaise || 0)}</p>
              </div>
              <div className="min-w-0">
                <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-white/45">Gross fares</p>
                <p className="mt-0.5 truncate text-sm font-black">{formatRupees(s.grossFarePaise || 0)}</p>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-3xl border border-line bg-white p-4 shadow-card sm:p-5 lg:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-sm font-black tracking-tight">
              <TrendingUp size={15} /> Today at a glance
            </p>
            <Badge tone="soft">{s.date || '—'}</Badge>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
            <StatRow label="Rides today" value={ridesToday} />
            <StatRow
              label="Completed"
              value={completedToday}
              icon={CheckCircle2}
              tone="text-success"
            />
            <StatRow label="Cancelled" value={cancelledToday} icon={XCircle} tone="text-danger" />
            <StatRow label="Average fare" value={formatRupees(s.avgFarePaise || 0)} />
            <StatRow label="Gross fare (completed)" value={formatRupees(s.grossFarePaise || 0)} />
            <StatRow label="Completed (all time)" value={s.completedRidesTotal ?? 0} />
          </div>
        </section>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="rounded-3xl border border-line bg-white p-4 shadow-card sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-sm font-black tracking-tight">
              <Users size={15} /> Captains &amp; approvals
            </p>
            <Badge tone="brand">
              {s.approvedCaptains ?? 0}/{s.totalCaptains ?? 0} approved
            </Badge>
          </div>
          <div className="mt-4">
            <Meter
              label="Approval coverage"
              value={s.approvedCaptains ?? 0}
              total={s.totalCaptains ?? 0}
              tone="bg-brand"
              hint={`${pendingApprovals} captain${pendingApprovals === 1 ? '' : 's'} waiting for review`}
            />
          </div>
          <div className="mt-3 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
            <StatRow label="Captain accounts" value={s.captainUsers ?? 0} />
            <StatRow label="Registered captains" value={s.totalCaptains ?? 0} />
            <StatRow label="Approved" value={s.approvedCaptains ?? 0} icon={CheckCircle2} tone="text-success" />
            <StatRow
              label="Pending approval"
              value={pendingApprovals}
              icon={Clock}
              tone={pendingApprovals ? 'text-amber-700' : 'text-ink'}
            />
          </div>
          <p className="mt-3 flex items-center gap-1.5 rounded-2xl bg-surface px-3 py-2 text-[11px] text-ink-muted">
            <Star size={12} className="shrink-0 fill-brand text-brand" /> Fleet quality target: 4.5+ rider rating, under 1% cancellations.
          </p>
        </section>

        <section className="rounded-3xl border border-line bg-white p-4 shadow-card sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-sm font-black tracking-tight">
              <TrendingUp size={15} /> Ride funnel today
            </p>
            <span className="rounded-full bg-ink px-2.5 py-1 text-[10px] font-black text-brand">
              {completionPct.toFixed(0)}% completion
            </span>
          </div>
          <div className="mt-4 space-y-3">
            <Meter
              label="Completed"
              value={completedToday}
              total={ridesToday}
              tone="bg-success"
              hint={`${completedToday} of ${ridesToday} rides finished`}
            />
            <Meter
              label="Cancelled"
              value={cancelledToday}
              total={ridesToday}
              tone="bg-danger"
              hint={`${cancelPct.toFixed(1)}% cancellation rate`}
            />
            <Meter
              label="Still in flight"
              value={Math.max(0, ridesToday - completedToday - cancelledToday)}
              total={ridesToday}
              tone="bg-route"
              hint="Requested, accepted, arrived or started"
            />
          </div>
          <p className="mt-3 flex items-center gap-1.5 rounded-2xl bg-surface px-3 py-2 text-[11px] text-ink-muted">
            <Timer size={12} className="shrink-0" /> Average match time {matchTime(s.avgMatchTimeS)} from request to accept.
          </p>
        </section>
      </div>
    </div>
  );
}
