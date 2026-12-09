import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogOut, ChevronDown, History, Wallet, LayoutDashboard, Bike, Shield } from 'lucide-react';
import toast from 'react-hot-toast';
import useAuth from '../../store/auth.js';
import cn from '../../lib/cn.js';

const ROLE_META = {
  RIDER: { label: 'Rider', icon: Bike, home: '/rider' },
  CAPTAIN: { label: 'Captain', icon: Bike, home: '/captain' },
  ADMIN: { label: 'Admin', icon: Shield, home: '/admin' },
};

/** Profile menu with the account details and the Logout action (present on every app screen). */
export default function AvatarMenu({ className = '' }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!user) return null;
  const meta = ROLE_META[user.role] || ROLE_META.RIDER;
  const initials = (user.name || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const links =
    user.role === 'RIDER'
      ? [
          { to: '/rider', label: 'Book a ride', icon: Bike },
          { to: '/rider/history', label: 'My rides', icon: History },
          { to: '/rider/wallet', label: 'Wallet', icon: Wallet },
        ]
      : user.role === 'CAPTAIN'
        ? [
            { to: '/captain', label: 'Captain home', icon: Bike },
            { to: '/captain/earnings', label: 'Earnings', icon: Wallet },
          ]
        : [{ to: '/admin', label: 'Admin console', icon: LayoutDashboard }];

  const onLogout = () => {
    logout();
    toast.success('Logged out');
    navigate('/login', { replace: true });
  };

  return (
    <div ref={ref} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full border border-line bg-white py-1 pl-1 pr-2.5 shadow-sm transition hover:bg-surface focus-ring"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-xs font-black text-ink">
          {initials}
        </span>
        <span className="hidden max-w-[90px] truncate text-xs font-bold sm:block">{user.name?.split(' ')[0]}</span>
        <ChevronDown size={14} className={cn('text-ink-muted transition', open && 'rotate-180')} />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+8px)] z-[900] w-60 origin-top-right animate-pop-in overflow-hidden rounded-2xl border border-line bg-white p-2 shadow-float"
        >
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-black">{user.name}</p>
            <p className="truncate text-[11px] text-ink-muted">{user.email}</p>
            <span className="badge mt-2 bg-brand text-ink">
              <meta.icon size={11} /> {meta.label}
            </span>
          </div>
          <div className="divider my-1" />
          {links.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-ink-soft hover:bg-surface"
            >
              <l.icon size={15} /> {l.label}
            </Link>
          ))}
          <div className="divider my-1" />
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-bold text-danger hover:bg-danger-soft"
          >
            <LogOut size={15} /> Log out
          </button>
        </div>
      ) : null}
    </div>
  );
}
