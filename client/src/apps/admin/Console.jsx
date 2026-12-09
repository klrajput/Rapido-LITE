import { useCallback, useEffect, useState } from 'react';
import { Activity, BadgeCheck, Clock3, Radio, Settings, ShieldCheck } from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import AvatarMenu from '../../components/ui/AvatarMenu.jsx';
import api from '../../lib/api.js';
import cn from '../../lib/cn.js';
import LiveMap from './LiveMap.jsx';
import Kpis from './Kpis.jsx';
import SettingsForm from './SettingsForm.jsx';
import Approvals from './Approvals.jsx';

const TABS = [
  { key: 'live', label: 'Live', icon: Radio },
  { key: 'kpis', label: 'KPIs', icon: Activity },
  { key: 'pricing', label: 'Pricing', icon: Settings },
  { key: 'approvals', label: 'Approvals', icon: BadgeCheck },
];

const clockTime = (date) => date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const dayLabel = (date) => date.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' });

function LiveDot({ className = '' }) {
  return (
    <span className={cn('relative flex h-2 w-2 shrink-0', className)} aria-hidden="true">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand opacity-70" />
      <span className="relative inline-flex h-2 w-2 rounded-full bg-brand" />
    </span>
  );
}

function HeroStat({ icon: Icon, label, value, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex min-w-0 items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.06] px-3 py-2.5 text-left transition hover:border-brand/50 hover:bg-white/[0.1] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/40"
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand text-ink shadow-glow">
        <Icon size={15} strokeWidth={2.4} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[9px] font-bold uppercase tracking-[0.12em] text-white/50">{label}</span>
        <span className="block text-lg font-black leading-tight tracking-tight">{value}</span>
      </span>
    </button>
  );
}

/** One-page admin console: live map, KPIs, pricing & surge settings, captain approvals. */
export default function Console() {
  const [tab, setTab] = useState('live');
  const [counts, setCounts] = useState({ activeRides: 0, pendingCaptains: 0 });
  const [syncedAt, setSyncedAt] = useState(null);
  const [now, setNow] = useState(() => new Date());

  // Ticking wall clock for the ops header strip.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Lightweight summary for tab badges: /admin/stats every 20 s (ignored on failure).
  const loadCounts = useCallback(async () => {
    try {
      const stats = await api.get('/admin/stats');
      setCounts({
        activeRides: Number(stats?.activeRides) || 0,
        pendingCaptains: Math.max(0, (Number(stats?.totalCaptains) || 0) - (Number(stats?.approvedCaptains) || 0)),
      });
      setSyncedAt(Date.now());
    } catch {
      /* badge is best-effort only */
    }
  }, []);

  useEffect(() => {
    loadCounts();
    const timer = setInterval(loadCounts, 20000);
    return () => clearInterval(timer);
  }, [loadCounts]);

  const badgeFor = (key) => {
    if (key === 'live') return counts.activeRides;
    if (key === 'approvals') return counts.pendingCaptains;
    return 0;
  };

  return (
    <Layout
      title="Ops console"
      subtitle="Live ops · pricing · approvals"
      className="max-w-[1600px]"
      headerRight={
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wide text-ink-muted sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" /> Live
          </span>
          <AvatarMenu />
        </div>
      }
    >
      <div className="space-y-4">
        {/* Dark ops header strip */}
        <section className="relative overflow-hidden rounded-3xl bg-ink p-4 text-white shadow-float sm:p-5 lg:p-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.16]"
            style={{
              backgroundImage: 'radial-gradient(circle at 1px 1px, #FFD400 1px, transparent 0)',
              backgroundSize: '18px 18px',
            }}
          />
          <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-28 h-64 w-64 rounded-full bg-brand/25 blur-3xl" />

          <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-brand">
                <LiveDot /> Live ops · Mathura
              </p>
              <h1 className="mt-1.5 text-2xl font-black tracking-tight sm:text-3xl">The city, in real time.</h1>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-white/55">
                Fleet positions refresh every 2 seconds, socket push when connected. Pricing and captain approvals stay one tap away.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-stretch">
              <HeroStat icon={Radio} label="Active rides" value={counts.activeRides} onClick={() => setTab('live')} />
              <HeroStat
                icon={ShieldCheck}
                label="Pending"
                value={counts.pendingCaptains}
                onClick={() => setTab('approvals')}
              />
            </div>
          </div>

          <div className="relative mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/10 pt-3 text-[10px] font-bold uppercase tracking-[0.14em] text-white/45">
            <span className="flex items-center gap-1.5">
              <Clock3 size={12} /> {clockTime(now)}
            </span>
            <span>{dayLabel(now)}</span>
            <span className="ml-auto flex items-center gap-1.5">
              <LiveDot /> Stats synced {syncedAt ? clockTime(new Date(syncedAt)) : '—'}
            </span>
          </div>
        </section>

        {/* Section nav: sticky on phones, inline on desktop */}
        <nav
          aria-label="Console sections"
          className="sticky top-[60px] z-[400] -mx-4 border-b border-line bg-surface/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 md:static md:mx-0 md:border-0 md:bg-transparent md:px-0 md:py-1"
        >
          <div className="grid grid-cols-4 gap-1 rounded-2xl border border-line bg-white p-1 shadow-card md:max-w-xl">
            {TABS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.key;
              const badge = badgeFor(item.key);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  aria-pressed={active}
                  className={cn(
                    'relative flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-bold transition',
                    active ? 'bg-brand text-ink shadow-glow' : 'text-ink-muted hover:bg-surface hover:text-ink'
                  )}
                >
                  <Icon size={16} strokeWidth={2.4} />
                  <span className="truncate">{item.label}</span>
                  {badge > 0 ? (
                    <span
                      className={cn(
                        'absolute right-1 top-1 rounded-full px-1 text-[9px] font-black leading-4',
                        active ? 'bg-ink text-brand' : 'bg-danger text-white'
                      )}
                    >
                      {badge > 99 ? '99+' : badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </nav>

        <div key={tab} className="animate-slide-up pb-2">
          {tab === 'live' ? <LiveMap onOpenApprovals={() => setTab('approvals')} /> : null}
          {tab === 'kpis' ? <Kpis /> : null}
          {tab === 'pricing' ? <SettingsForm /> : null}
          {tab === 'approvals' ? <Approvals /> : null}
        </div>
      </div>
    </Layout>
  );
}
