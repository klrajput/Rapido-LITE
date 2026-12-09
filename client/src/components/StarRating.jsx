import { Star } from 'lucide-react';

/** Stars are always paired with a numeric label so it is never colour/shape alone. */
export default function StarRating({ value = 0, onChange, readOnly = false, size = 30, label = 'Rating' }) {
  return (
    <div className="flex items-center gap-1" role={readOnly ? 'img' : 'group'} aria-label={`${label}: ${value || 0} out of 5`}>
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= value;
        return readOnly ? (
          <Star
            key={star}
            size={size}
            className={filled ? 'fill-brand text-brand' : 'text-neutral-300'}
            aria-hidden="true"
          />
        ) : (
          <button
            key={star}
            type="button"
            onClick={() => onChange?.(star)}
            aria-label={`${star} star${star > 1 ? 's' : ''}`}
            aria-pressed={value === star}
            className="rounded-full p-0.5 transition active:scale-95"
          >
            <Star size={size} className={filled ? 'fill-brand text-brand' : 'text-neutral-300'} />
          </button>
        );
      })}
      {!readOnly ? <span className="ml-2 text-xs text-neutral-500">{value ? `${value}/5` : 'Tap to rate'}</span> : null}
    </div>
  );
}
