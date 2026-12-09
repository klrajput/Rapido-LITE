import { Inbox } from 'lucide-react';

export default function EmptyState({ title = 'Nothing here yet', description = '', action = null, icon: Icon = Inbox }) {
  return (
    <div className="card flex flex-col items-center gap-2 py-10 text-center">
      <span className="rounded-full bg-neutral-100 p-3">
        <Icon size={22} className="text-neutral-500" />
      </span>
      <p className="text-sm font-semibold">{title}</p>
      {description ? <p className="max-w-xs text-xs text-neutral-500">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
