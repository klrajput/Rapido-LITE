import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  BarChart3,
  Bike,
  ChevronLeft,
  IndianRupee,
  ListChecks,
  Receipt,
  RefreshCw,
  Star,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import Skeleton from '../../components/Skeleton.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import Badge from '../../components/ui/Badge.jsx';
import StatCard from '../../components/ui/StatCard.jsx';
import AvatarMenu from '../../components/ui/AvatarMenu.jsx';
import api from '../../lib/api.js';
import { formatRupees, formatDate, toRupees } from '../../lib/money.js';
import cn from '../../lib/cn.js';
import { CardHeading, SectionLabel, Stars, WeekBars } from './Parts.jsx';

function weekdayLabel(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  return Number.isNaN(d.getTime()) ? dateStr : d.toLocaleDateString('en-IN', { weekday: 'short' });
}

/** Captain earnings: today/week hero, 7-day Recharts chart, per-ride table/cards, payout split and rating. */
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
  const ratingAvg = Number(data?.rating?.avg || 0);
  const ratingCount = Number(data?.rating?.count || 0);

  const totals = useMemo(() => {
    const fares = perRide.reduce((sum, row) => sum + (Number(row.farePaise) || 0), 0);
    const earned = perRide.reduce((sum, row) => sum + (Number(row.amountPaise) || 0), 0);
    const gross = fares > 0 ? fares : Math.round(weekPaise / 0.8);
    const net = earned > 0 ? earned : weekPaise;
    const platform = Math.max(0, gross - net);
    const share = gross > 0 ? Math.min(100, Math.max(0, Math.round((net / gross) * 100))) : 80;
    return { gross, net, platform, share };
  }, [perRide, weekPaise]);

  const chartEmpty = perRide.length === 0 && weekPaise === 0;

  return (
    <Layout
      title="Earnings"
      subtitle="Today & last 7 days"
      className="max-w-6xl"
      headerRight={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              load();
              toast('Earnings refreshed');
            }}
            aria-label="Refresh earnings"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-ink shadow-sm transition hover:bg-surface active:scale-95"
          >
            <RefreshCw size={15} strokeWidth={2.4} className={loading ? 'animate-spin' : ''} />
          </button>
          <Link
            to="/captain"
            className="hidden items-center gap-1 rounded-full border border-line bg-white px-3 py-2 text-xs font-bold text-ink shadow-sm sm:inline-flex"
          >
            <ChevronLeft size={14} /> Home
          </Link>
          <AvatarMenu />
        </div>
      }
    >
      <div className="space-y-4">
        {loading ? (
          <>
            <Skeleton className="h-52 w-full rounded-3xl" />
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-24 w-full rounded-2xl" />
              ))}
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <div className="space-y-4">
                <Skeleton className="h-64 w-full rounded-2xl" />
                <Skeleton className="h-56 w-full rounded-2xl" />
              </div>
              <div className="space-y-4">
                <Skeleton className="h-44 w-full rounded-2xl" />
                <Skeleton className="h-40 w-full rounded-2xl" />
              </div>
            </div>
          </>
        ) : error ? (
          <ErrorState error={error} onRetry={load} title="Could not load earnings" />
        ) : (
          <>
            {/* Hero: today's earnings + weekly trend */}
            <section className="relative overflow-hidden rounded-3xl bg-ink p-5 text-white shadow-float">
              <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-brand/20 blur-3xl" />
              <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-20 h-56 w-56 rounded-full bg-brand/10 blur-3xl" />
              <div className="relative flex flex-wrap items-start justify-between gap-5">
                <div className="min-w-0">
                  <SectionLabel className="text-white/50">Captain earnings</SectionLabel>
                  <p className="mt-2 text-[10px] font-bold uppercase tracking-[0.16em] text-white/50">Today</p>
                  <p className="mt-1 truncate text-[42px] font-black leading-none tracking-tight tabular-nums">
                    {formatRupees(data?.todayPaise || 0)}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold">
                      <TrendingUp size={11} className="text-brand" /> {formatRupees(weekPaise)} this week
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold">
                      <ListChecks size={11} className="text-brand" /> {perRide.length} rides
                    </span>
                    {ratingCount > 0 ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold">
                        <Star size={11} className="fill-brand text-brand" /> {ratingAvg.toFixed(1)}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="w-full max-w-[190px]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/40">7-day trend</p>
                    <p className="text-[10px] font-bold text-white/40">{perRide.length} trips</p>
                  </div>
                  {weekPaise > 0 ? (
                    <WeekBars days={data?.days || []} className="mt-2" />
                  ) : (
                    <div className="mt-2 flex h-14 items-end gap-1.5" aria-hidden="true">
                      {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                        <span key={n} className="flex h-full flex-1 items-end rounded-full bg-white/5">
                          <span className="h-[10%] w-full rounded-full bg-white/10" />
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* KPI row */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <StatCard tone="brand" label="Today" value={formatRupees(data?.todayPaise || 0)} hint="Credited to your ledger" icon={IndianRupee} />
              <StatCard label="This week" value={formatRupees(weekPaise)} hint="Last 7 days" icon={TrendingUp} />
              <StatCard label="Rides" value={perRide.length} hint="Completed in period" icon={ListChecks} />
              <StatCard label="Rating" value={ratingCount ? `${ratingAvg.toFixed(1)} / 5` : '—'} hint={`${ratingCount} ratings`} icon={Star} />
            </div>

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
              {/* Left: chart + per-ride ledger */}
              <div className="space-y-4">
                <div className="card">
                  <CardHeading
                    icon={BarChart3}
                    title="Last 7 days"
                    hint="Daily captain earnings after the platform fee."
                    action={<Badge tone="brand">{formatRupees(weekPaise)}</Badge>}
                  />
                  {chartEmpty ? (
                    <div className="mt-3">
                      <EmptyState
                        icon={BarChart3}
                        title="No earnings yet"
                        description="Go online and complete your first ride to see the weekly chart."
                        action={
                          <Link to="/captain" className="btn-primary mt-1 text-xs">
                            Go to captain home
                          </Link>
                        }
                      />
                    </div>
                  ) : (
                    <div className="mt-3 h-52 w-full md:h-60">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chartData} margin={{ top: 6, right: 4, bottom: 0, left: 4 }} barCategoryGap="28%">
                          <defs>
                            <linearGradient id="captainBarFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#FFD400" />
                              <stop offset="100%" stopColor="#FFE97A" />
                            </linearGradient>
                          </defs>
                          <XAxis
                            dataKey="day"
                            tick={{ fontSize: 10, fontWeight: 700, fill: '#6B6B6B' }}
                            tickLine={false}
                            axisLine={false}
                            interval={0}
                          />
                          <YAxis hide />
                          <Tooltip
                            cursor={{ fill: 'rgba(255,212,0,0.12)' }}
                            contentStyle={{
                              borderRadius: 16,
                              border: '1px solid #E7E4DC',
                              boxShadow: '0 6px 28px -8px rgba(12,12,12,0.28)',
                              fontSize: 12,
                              fontWeight: 600,
                            }}
                            formatter={(value) => [`\u20b9${Number(value).toFixed(0)}`, 'Earned']}
                            labelFormatter={(_label, payload) =>
                              payload?.[0]?.payload?.date ? formatDate(payload[0].payload.date).split(',')[0] : ''
                            }
                          />
                          <Bar dataKey="rupees" fill="url(#captainBarFill)" radius={[10, 10, 10, 10]} maxBarSize={34} background={{ fill: '#F6F5F2', radius: 10 }} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="card">
                  <CardHeading
                    icon={Receipt}
                    title="Per-ride earnings"
                    hint="Captain share credited after each completed trip."
                    action={<Badge tone="soft">{perRide.length} rides</Badge>}
                  />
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
                    <>
                      {/* Desktop table */}
                      <div className="mt-3 hidden overflow-hidden rounded-2xl border border-line md:block">
                        <table className="w-full text-sm">
                          <thead className="bg-surface-sunken">
                            <tr className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-muted">
                              <th className="px-4 py-2.5 text-left font-bold">Trip</th>
                              <th className="px-4 py-2.5 text-left font-bold">When</th>
                              <th className="px-4 py-2.5 text-right font-bold">Fare</th>
                              <th className="px-4 py-2.5 text-right font-bold">You earned</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-line bg-white">
                            {perRide.map((row) => (
                              <tr key={row.transactionId || row.rideId} className="transition hover:bg-surface/70">
                                <td className="px-4 py-3">
                                  <p className="max-w-[260px] truncate font-semibold text-ink">
                                    {row.pickup || 'Pickup'} <span className="text-ink-muted">→</span> {row.drop || 'Drop'}
                                  </p>
                                  <p className="text-[10px] text-ink-muted">
                                    #{String(row.rideId || row.transactionId || '').slice(-6)}
                                  </p>
                                </td>
                                <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-muted">{formatDate(row.at)}</td>
                                <td className="whitespace-nowrap px-4 py-3 text-right text-xs tabular-nums text-ink-soft">
                                  {formatRupees(row.farePaise || 0)}
                                </td>
                                <td className="whitespace-nowrap px-4 py-3 text-right text-sm font-black tabular-nums text-success">
                                  +{formatRupees(row.amountPaise || 0)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile cards */}
                      <ul className="mt-3 space-y-2 md:hidden">
                        {perRide.map((row) => (
                          <li key={row.transactionId || row.rideId} className="flex items-start gap-3 rounded-2xl border border-line bg-surface px-3 py-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-ink shadow-sm">
                              <Bike size={15} strokeWidth={2.3} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-bold text-ink">
                                {row.pickup || 'Pickup'} <span className="text-ink-muted">→</span> {row.drop || 'Drop'}
                              </p>
                              <p className="mt-0.5 truncate text-[10px] text-ink-muted">
                                {formatDate(row.at)} · fare {formatRupees(row.farePaise || 0)}
                              </p>
                            </div>
                            <p className="shrink-0 text-sm font-black tabular-nums text-success">+{formatRupees(row.amountPaise || 0)}</p>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              </div>

              {/* Right: payout + rating */}
              <div className="space-y-4">
                <div className="card">
                  <CardHeading
                    icon={Wallet}
                    title="Payout summary"
                    hint="Settled to your ledger after every ride."
                    action={<Badge tone="brand">80% share</Badge>}
                  />
                  <div className="mt-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-ink-muted">Gross fares</span>
                      <span className="font-bold tabular-nums">{formatRupees(totals.gross)}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-ink-muted">Platform fee</span>
                      <span className="font-bold tabular-nums text-ink-muted">−{formatRupees(totals.platform)}</span>
                    </div>
                    <div className="h-px bg-line" />
                    <div className="flex items-end justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-muted">Net payout</span>
                      <span className="text-xl font-black tracking-tight tabular-nums">{formatRupees(totals.net)}</span>
                    </div>
                  </div>
                  {totals.gross > 0 ? (
                    <>
                      <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-surface-sunken">
                        <span className="rounded-full bg-brand" style={{ width: `${totals.share}%` }} />
                        <span className="flex-1 bg-ink/15" />
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.08em] text-ink-muted">
                        <span>You {totals.share}%</span>
                        <span>Platform {100 - totals.share}%</span>
                      </div>
                    </>
                  ) : (
                    <p className="mt-3 rounded-2xl bg-surface-sunken px-3 py-2 text-[11px] font-medium text-ink-muted">
                      No payout yet — complete a ride to see your split.
                    </p>
                  )}
                  <p className="mt-3 rounded-2xl bg-brand/15 px-3 py-2 text-[11px] leading-snug font-medium text-ink-soft">
                    Your 80% share is credited to your ledger as soon as a trip is completed. Platform keeps 20% to run the app.
                  </p>
                </div>

                <div className="card">
                  <CardHeading
                    icon={Star}
                    title="Your rating"
                    hint="Riders rate you after every trip."
                    action={<Badge tone="soft">{ratingCount} ratings</Badge>}
                  />
                  <div className="mt-3 flex items-center gap-3">
                    <p className="text-3xl font-black leading-none tracking-tight tabular-nums">{ratingAvg.toFixed(1)}</p>
                    <div className="min-w-0">
                      <Stars avg={ratingAvg} size={15} />
                      <p className="mt-1 text-[11px] font-medium text-ink-muted">
                        {ratingCount ? `Based on ${ratingCount} rider ratings` : 'No ratings yet — complete a ride to get rated'}
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 rounded-2xl bg-success-soft px-3 py-2 text-[11px] font-semibold text-success">
                    Keep your rating above 4.5 to stay in priority dispatch.
                  </p>
                </div>

                <div className="card">
                  <CardHeading icon={ListChecks} title="Payout schedule" hint="Mock money, real ledger maths." />
                  <ul className={cn('mt-2.5 space-y-1.5 text-[11px] leading-snug text-ink-muted')}>
                    <li>• Earnings appear instantly after each completed trip.</li>
                    <li>• Cancel fees and refunds are handled by the platform.</li>
                    <li>• Estimates are metered in paise; displays round to rupees.</li>
                  </ul>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
