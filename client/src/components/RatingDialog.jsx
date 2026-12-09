import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import Modal from './Modal.jsx';
import StarRating from './StarRating.jsx';

/** Post-ride rating dialog (one rating per ride, enforced by the caller + server unique index). */
export default function RatingDialog({ open, captainName, submitting = false, onSubmit, onClose }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');

  useEffect(() => {
    if (open) {
      setStars(0);
      setComment('');
    }
  }, [open]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Rate your captain"
      subtitle={captainName ? `How was your ride with ${captainName}?` : 'How was your ride?'}
      dismissable={!submitting}
      footer={
        <>
          <button type="button" className="btn-secondary flex-1" onClick={() => onClose?.()} disabled={submitting}>
            Skip
          </button>
          <button
            type="button"
            className="btn-primary flex-1"
            disabled={!stars || submitting}
            onClick={() => onSubmit?.({ stars, comment: comment.trim() })}
          >
            {submitting ? <Loader2 size={16} className="animate-spin" /> : null}
            Submit rating
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <StarRating value={stars} onChange={setStars} size={34} />
        <div>
          <label className="label" htmlFor="rating-comment">
            Comment (optional)
          </label>
          <textarea
            id="rating-comment"
            className="input min-h-[80px] resize-none"
            maxLength={280}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Smooth ride, polite captain…"
          />
          <p className="mt-1 text-right text-[10px] text-neutral-400">{comment.length}/280</p>
        </div>
      </div>
    </Modal>
  );
}
