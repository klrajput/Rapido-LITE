import cn from '../../lib/cn.js';

export default function Card({ as: Tag = 'div', flat = false, className = '', children, ...props }) {
  return (
    <Tag className={cn(flat ? 'card-flat' : 'card', className)} {...props}>
      {children}
    </Tag>
  );
}
