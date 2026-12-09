import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, Bike, ChevronLeft, IndianRupee, ListChecks, Star, TrendingUp } from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import Skeleton from '../../components/Skeleton.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import api from '../../lib/api.js';
import { formatRupees, formatDate, toRupees } from '../../lib/money.js';

function Kpi({ icon: Icon, label, value, hint }) {
  return (
    <div className="card min-w-0">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
        <Icon size={13} /> {label}
      </div>
      <p className="mt-1 truncate text-xl font-black">{value}</p>
      {hint ? <p className="truncate text-[11px] text-neutral-500">{hint}</p> : null}
    </div>
  );
}

function Stars({ avg = 0 }) {
  const rounded = Math.round(Number(avg) || 0);
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${Number(avg || 0).toFixed(1)} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={13} className={n <= rounded ? 'fill-brand text-brand' : 'text-neutral-300'} />
      ))}
    </span>
  );
}

function weekdayLabel(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  return Number.isNaN(d.getTime()) ? dateStr : d.toLocaleDateString('en-IN', { weekday: 'short' });
}

/** Captain earnings: today/week KPIs, 7-day Recharts bar chart, per-ride table and rating. */
export default function Earnings() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/captains/me/earnings');
      setData(res);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const chartData = useMemo(
    () =>
      (data?.days || []).map((d) => ({
        day: weekdayLabel(d.date),
        date: d.date,
        rupees: toRupees(d.paise || 0),
      })),
    [data]
  );
  const weekFromDays = useMemo(() => (data?.days || []).reduce((sum, d) => sum + (Number(d.paise) || 0), 0), [data]);
  const weekPaise = Number(data?.weekPaise) || weekFromDays;
  const perRide = data?.perRide || [];

  return (
    <Layout
      title="Earnings"
      subtitle="Today & last 7 days"
      headerRight={
        <Link to="/captain" className="btn-secondary min-h-[36px] px-3 text-xs">
          <ChevronLeft size={14} /> Home
        </Link>
      }
    >
      <div className="mx-auto w-full max-w-md space-y-3 p-4 pb-24">
        {loading ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
            <Skeleton className="h-52 w-full" />
            <Skeleton className="h-40 w-full" />
          </>
        ) : error ? (
          <ErrorState error={error} onRetry={load} title="Could not load earnings" />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Kpi icon={IndianRupee} label="Today" value={formatRupees(data?.todayPaise || 0)} hint="Completed rides only" />
              <Kpi icon={TrendingUp} label="This week" value={formatRupees(weekPaise)} hint="Last 7 days" />
              <Kpi icon={ListChecks} label="Rides" value={perRide.length} hint="In this period" />
              <Kpi
                icon={Star}
                label="Rating"
                value={`${Number(data?.rating?.avg || 0).toFixed(1)} / 5`}
                hint={`${data?.rating?.count || 0} ratings`}
              />
            </div>

            <div className="card">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-sm font-semibold">
                  <BarChart3 size={15} /> Last 7 days
                </p>
                <span className="badge bg-brand/20 text-ink">{formatRupees(weekPaise)}</span>
              </div>
              {chartData.length === 0 ? (
                <div className="mt-3">
                  <EmptyState icon={BarChart3} title="No earnings yet" description="Complete rides to see your weekly chart." />
                </div>
              ) : (
                <div className="mt-3 h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
                      <XAxis dataKey="day" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} interval={0} />
                      <YAxis hide />
                      <Tooltip
                        cursor={{ fill: 'rgba(255,212,0,0.12)' }}
                        contentStyle={{ borderRadius: 12, border: '1px solid #E5E7EB', fontSize: 12 }}
                        formatter={(value) => [`\u20b9${Number(value).toFixed(0)}`, 'Earned']}
                        labelFormatter={(_label, payload) => (payload?.[0]?.payload?.date ? formatDate(payload[0].payload.date).split(',')[0] : '')}
                      />
                      <Bar dataKey="rupees" fill="#FFD400" radius={[6, 6, 0, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="card">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">Per-ride earnings</p>
                <span className="text-[11px] text-neutral-500">{perRide.length} rides</span>
              </div>
              {perRide.length === 0 ? (
                <div className="mt-3">
                  <EmptyState
                    icon={Bike}
                    title="No rides in this period"
                    description="Go online from the captain home and accept offers to start earning."
                    action={
                      <Link to="/captain" className="btn-primary mt-1 text-xs">
                        Go to captain home
                      </Link>
                    }
                  />
                </div>
              ) : (
                <div className="mt-2 divide-y divide-neutral-100">
                  {perRide.map((row) => (
                    <div key={row.transactionId || row.rideId} className="flex items-center gap-2 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold">
                          {row.pickup || 'Pickup'} <span className="text-neutral-400">→</span> {row.drop || 'Drop'}
                        </p>
                        <p className="truncate text-[10px] text-neutral-500">{formatDate(row.at)}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-xs font-bold text-success">+{formatRupees(row.amountPaise || 0)}</p>
                        <p className="text-[10px] text-neutral-500">fare {formatRupees(row.farePaise || 0)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">Your rating</p>
                <div className="mt-1 flex items-center gap-2">
                  <Stars avg={data?.rating?.avg} />
                  <span className="text-xs font-bold">{Number(data?.rating?.avg || 0).toFixed(1)}</span>
                  <span className="text-[11px] text-neutral-500">({data?.rating?.count || 0} ratings)</span>
                </div>
              </div>
              <button
                type="button"
                className="btn-secondary min-h-[36px] px-3 text-xs"
                onClick={() => {
                  load();
                  toast('Earnings refreshed');
                }}
              >
                Refresh
              </button>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
