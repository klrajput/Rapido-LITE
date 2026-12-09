import { Loader2 } from 'lucide-react';
import Modal from './Modal.jsx';

/** Two-button confirmation used before destructive actions (cancel ride, SOS). */
export default function ConfirmDialog({
  open,
  title = 'Are you sure?',
  message = '',
  confirmLabel = 'Confirm',
  cancelLabel = 'Go back',
  tone = 'danger',
  loading = false,
  onConfirm,
  onClose,
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      dismissable={!loading}
      footer={
        <>
          <button type="button" className="btn-secondary flex-1" onClick={() => onClose?.()} disabled={loading}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`${tone === 'danger' ? 'btn-danger' : 'btn-primary'} flex-1`}
            onClick={() => onConfirm?.()}
            disabled={loading}
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : null}
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-sm text-neutral-600">{message}</p>
    </Modal>
  );
}
