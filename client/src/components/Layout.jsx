import { Outlet } from 'react-router-dom';
import useAuth from '../store/auth.js';
import AppHeader from './AppHeader.jsx';
import SideNav from './SideNav.jsx';
import BottomNav from './BottomNav.jsx';
import Footer from './Footer.jsx';
import cn from '../lib/cn.js';

/**
 * Shared app shell for every screen:
 * app bar (brand + account menu with logout) · desktop sidebar / mobile bottom tabs · content · disclaimer.
 * `bare` hands the content area to full-bleed children (map screens).
 */
export default function Layout({
  title,
  subtitle,
  children,
  headerRight = null,
  back = null,
  bare = false,
  footer = true,
  className = '',
}) {
  const user = useAuth((s) => s.user);
  const role = user?.role;
  return (
    <div className="flex min-h-[100dvh] bg-surface">
      <SideNav role={role} />
      <div className="flex min-h-[100dvh] min-w-0 flex-1 flex-col">
        <AppHeader title={title} subtitle={subtitle} back={back} right={headerRight} />
        <main className={cn('relative flex-1', bare ? 'overflow-hidden' : '')}>
          {bare ? (
            <div className="flex h-[calc(100dvh-60px-64px)] flex-col md:h-[calc(100dvh-60px)]">{children ?? <Outlet />}</div>
          ) : (
            <div className={cn('app-container py-4 pb-24 md:pb-6', className)}>{children ?? <Outlet />}</div>
          )}
        </main>
        {footer && !bare ? <Footer /> : null}
      </div>
      <BottomNav role={role} />
      {bare ? <BottomNav role={role} /> : null}
    </div>
  );
}
