import { useCallback, useEffect, useState } from 'react';
import { Activity, BadgeCheck, Radio, Settings } from 'lucide-react';
import Layout from '../../components/Layout.jsx';
import useAuth from '../../store/auth.js';
import api from '../../lib/api.js';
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

/** One-page admin console: live map, KPIs, pricing & surge settings, captain approvals. */
export default function Console() {
  const { user } = useAuth();
  const [tab, setTab] = useState('live');
  const [counts, setCounts] = useState({ activeRides: 0, pendingCaptains: 0 });

  // Lightweight summary for tab badges: /admin/stats every 20 s (ignored on failure).
  const loadCounts = useCallback(async () => {
    try {
      const stats = await api.get('/admin/stats');
      setCounts({
        activeRides: Number(stats?.activeRides) || 0,
        pendingCaptains: Math.max(0, (Number(stats?.totalCaptains) || 0) - (Number(stats?.approvedCaptains) || 0)),
      });
    } catch {
      /* badge is best-effort only */
    }
  }, []);

  useEffect(() => {
    loadCounts();
    const timer = setInterval(loadCounts, 20000);
    return () => clearInterval(timer);
  }, [loadCounts]);

  return (
    <Layout
      title="Admin console"
      subtitle="Live ops · pricing · approvals"
      headerRight={
        <span className="badge bg-ink text-white">
          <BadgeCheck size={12} /> {user?.name || 'Admin'}
        </span>
      }
    >
      <div className="mx-auto w-full max-w-md">
        <div className="sticky top-[57px] z-[300] border-b border-neutral-200 bg-neutral-100/95 px-3 py-2 backdrop-blur">
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-white p-1 shadow-sm">
            {TABS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.key;
              const badge = item.key === 'live' ? counts.activeRides : item.key === 'approvals' ? counts.pendingCaptains : 0;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  aria-pressed={active}
                  className={`relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-[10px] font-semibold transition ${
                    active ? 'bg-brand text-ink' : 'text-neutral-500 hover:bg-neutral-50'
                  }`}
                >
                  <Icon size={16} />
                  {item.label}
                  {badge > 0 ? (
                    <span className="absolute right-1 top-1 rounded-full bg-danger px-1 text-[9px] font-bold leading-4 text-white">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-3 pb-24">
          {tab === 'live' ? <LiveMap /> : null}
          {tab === 'kpis' ? <Kpis /> : null}
          {tab === 'pricing' ? <SettingsForm /> : null}
          {tab === 'approvals' ? <Approvals /> : null}
        </div>
      </div>
    </Layout>
  );
}
