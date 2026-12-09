import { Loader2 } from 'lucide-react';
import cn from '../../lib/cn.js';

const VARIANTS = {
  primary: 'btn-primary',
  dark: 'btn-dark',
  secondary: 'btn-secondary',
  ghost: 'btn-ghost',
  danger: 'btn-danger',
  success: 'btn-success',
};
const SIZES = { sm: 'btn-sm', md: '', lg: 'btn-lg' };

export default function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  block = false,
  icon: Icon,
  iconRight: IconRight,
  className = '',
  children,
  ...props
}) {
  return (
    <button
      type="button"
      className={cn(VARIANTS[variant] || VARIANTS.primary, SIZES[size], block && 'btn-block', className)}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading ? <Loader2 size={16} className="animate-spin" /> : Icon ? <Icon size={16} strokeWidth={2.4} /> : null}
      {children}
      {IconRight ? <IconRight size={16} strokeWidth={2.4} /> : null}
    </button>
  );
}
