import { NavLink } from 'react-router-dom';
import { Bike, History, Wallet, LayoutDashboard, BadgeIndianRupee, IdCard } from 'lucide-react';
import cn from '../lib/cn.js';

export const NAV_BY_ROLE = {
  RIDER: [
    { to: '/rider', label: 'Book', icon: Bike, end: true },
    { to: '/rider/history', label: 'Rides', icon: History },
    { to: '/rider/wallet', label: 'Wallet', icon: Wallet },
  ],
  CAPTAIN: [
    { to: '/captain', label: 'Home', icon: Bike, end: true },
    { to: '/captain/earnings', label: 'Earnings', icon: BadgeIndianRupee },
    { to: '/captain/onboarding', label: 'Docs', icon: IdCard },
  ],
  ADMIN: [{ to: '/admin', label: 'Console', icon: LayoutDashboard, end: true }],
};

/** Mobile bottom tab bar. Hidden from md breakpoint up (desktop uses the sidebar). */
export default function BottomNav({ role }) {
  const items = NAV_BY_ROLE[role] || [];
  if (!items.length) return null;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-[700] border-t border-line bg-white/95 px-2 backdrop-blur md:hidden safe-bottom">
      <div className="mx-auto flex w-full max-w-md items-stretch">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => cn('bottom-tab', isActive && 'bottom-tab-active')}
          >
            {({ isActive }) => (
              <>
                <span
                  className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-full transition',
                    isActive ? 'bg-brand text-ink shadow-glow' : 'text-ink-muted'
                  )}
                >
                  <item.icon size={18} strokeWidth={2.3} />
                </span>
                <span>{item.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
