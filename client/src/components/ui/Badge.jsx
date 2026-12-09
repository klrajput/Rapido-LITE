import cn from '../../lib/cn.js';

const TONES = {
  brand: 'bg-brand text-ink',
  dark: 'bg-ink text-white',
  soft: 'bg-surface-sunken text-ink-soft',
  success: 'bg-success-soft text-success',
  danger: 'bg-danger-soft text-danger',
  warning: 'bg-brand-100 text-brand-800',
  info: 'bg-blue-50 text-route',
  outline: 'border border-line text-ink-soft',
};

export default function Badge({ tone = 'soft', dot = false, className = '', children, ...props }) {
  return (
    <span className={cn('badge', TONES[tone], className)} {...props}>
      {dot ? <span className="h-1.5 w-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}
