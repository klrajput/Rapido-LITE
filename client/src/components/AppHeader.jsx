import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import AvatarMenu from './ui/AvatarMenu.jsx';
import cn from '../lib/cn.js';

export function BrandMark({ compact = false }) {
  return (
    <div className="flex items-center gap-2">
      <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-brand shadow-glow">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0C0C0C" strokeWidth="2.2" strokeLinecap="round">
          <circle cx="5.5" cy="17.5" r="3.5" />
          <circle cx="18.5" cy="17.5" r="3.5" />
          <path d="M5.5 17.5 9 9h5l4 8" />
          <path d="M9 9h6" />
        </svg>
      </span>
      <div className="leading-none">
        <p className={cn('font-black tracking-tight', compact ? 'text-base' : 'text-lg')}>
          rapido<span className="text-brand-600">.</span>
        </p>
        {!compact ? <p className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.22em] text-ink-muted">lite</p> : null}
      </div>
    </div>
  );
}

/** Sticky app header: optional back button, title/subtitle and the account menu (logout lives there). */
export default function AppHeader({ title, subtitle, back = null, right = null, className = '' }) {
  const navigate = useNavigate();
  return (
    <header
      className={cn(
        'sticky top-0 z-[500] shrink-0 border-b border-line/80 glass safe-top',
        className
      )}
    >
      <div className="app-container flex min-h-[60px] items-center justify-between gap-3 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {back ? (
            <button type="button" className="icon-btn h-9 w-9" onClick={() => (back === true ? navigate(-1) : navigate(back))} aria-label="Back">
              <ArrowLeft size={17} />
            </button>
          ) : (
            <>
              <span className="md:hidden">
                <BrandMark compact />
              </span>
            </>
          )}
          <div className="min-w-0">
            {title ? <h1 className="truncate text-[15px] font-black tracking-tight">{title}</h1> : null}
            {subtitle ? <p className="truncate text-[11px] font-medium text-ink-muted">{subtitle}</p> : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">{right || <AvatarMenu />}</div>
      </div>
    </header>
  );
}
