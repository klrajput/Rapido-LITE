export function Skeleton({ className = '' }) {
  return <div className={`animate-pulse rounded-xl bg-neutral-200 ${className}`} aria-hidden="true" />;
}

export function SkeletonList({ rows = 3 }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="card space-y-2">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-3 w-2/3" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}

/** Full-page skeleton used while a page's first request is in flight. */
export function SkeletonPage({ cards = 2, map = false }) {
  return (
    <div className="space-y-3 p-4" role="status" aria-label="Loading page">
      {map ? <Skeleton className="h-44 w-full" /> : null}
      {Array.from({ length: cards }).map((_, i) => (
        <div key={i} className="card space-y-3">
          <Skeleton className="h-5 w-2/5" />
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-3 w-3/5" />
        </div>
      ))}
    </div>
  );
}

/** Invoice-style skeleton rows for history / ledger lists. */
export function SkeletonRows({ rows = 4 }) {
  return (
    <div className="space-y-2" role="status" aria-label="Loading list">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="card flex items-center gap-3">
          <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-4 w-14" />
        </div>
      ))}
    </div>
  );
}

export default Skeleton;
