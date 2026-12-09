import { Link, NavLink, useNavigate } from 'react-router-dom';
import { LogOut, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import useAuth from '../store/auth.js';
import { BrandMark } from './AppHeader.jsx';
import { NAV_BY_ROLE } from './BottomNav.jsx';
import cn from '../lib/cn.js';

/** Desktop sidebar (md+): brand, role navigation, support note and logout. */
export default function SideNav({ role }) {
  const { logout, user } = useAuth();
  const navigate = useNavigate();
  const items = NAV_BY_ROLE[role] || [];
  if (!user) return null;

  const onLogout = () => {
    logout();
    toast.success('Logged out');
    navigate('/login', { replace: true });
  };

  return (
    <aside className="sticky top-0 hidden h-[100dvh] w-[248px] shrink-0 flex-col border-r border-line bg-white px-4 py-5 md:flex">
      <Link to="/" className="mb-6 block px-1">
        <BrandMark />
      </Link>
      <nav className="flex flex-col gap-1">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => cn('nav-item', isActive && 'nav-item-active')}
          >
            <item.icon size={17} strokeWidth={2.3} />
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto space-y-3">
        <div className="rounded-2xl bg-brand-50 p-3">
          <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-brand-800">
            <Sparkles size={12} /> Sweet price
          </p>
          <p className="mt-1 text-[11px] leading-snug text-ink-muted">
            Every ride is metered in paise, capped by admin surge settings.
          </p>
        </div>
        <div className="rounded-2xl border border-line p-3">
          <p className="truncate text-sm font-bold">{user.name}</p>
          <p className="truncate text-[11px] text-ink-muted">{user.email}</p>
          <button type="button" onClick={onLogout} className="mt-2 flex items-center gap-1.5 text-xs font-bold text-danger">
            <LogOut size={13} /> Log out
          </button>
        </div>
      </div>
    </aside>
  );
}
