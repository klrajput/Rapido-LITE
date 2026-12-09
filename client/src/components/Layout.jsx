import { Outlet } from 'react-router-dom';
import Footer from './Footer.jsx';

/**
 * Shared shell: header + page + disclaimer footer on every page.
 * `bare` lets map pages hand the full remaining height to an absolutely-positioned map.
 */
export default function Layout({
  title,
  subtitle,
  children,
  headerRight = null,
  bare = false,
  footer = true,
  className = '',
}) {
  return (
    <div className={`flex min-h-[100dvh] flex-col bg-neutral-100 ${className}`}>
      {title ? (
        <header className="sticky top-0 z-[400] flex shrink-0 items-center justify-between gap-3 border-b border-neutral-200 bg-white/95 px-4 py-3 backdrop-blur">
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold">
              {title} <span className="ml-1 rounded bg-brand px-1.5 py-0.5 text-[10px] font-black">RAPIDO-LITE</span>
            </h1>
            {subtitle ? <p className="truncate text-xs text-neutral-500">{subtitle}</p> : null}
          </div>
          {headerRight}
        </header>
      ) : null}
      <main className={bare ? 'relative min-h-0 flex-1 overflow-hidden' : 'flex-1'}>{children ?? <Outlet />}</main>
      {footer ? <Footer /> : null}
    </div>
  );
}
