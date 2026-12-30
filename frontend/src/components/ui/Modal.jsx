import { useId, useLayoutEffect, useRef } from 'react';
import Button from './Button';

export default function Modal({ open, onClose, title, children, confirmText = 'Confirm', onConfirm, loading, danger }) {
  const panel = useRef(null);
  const id = useId();

  useLayoutEffect(() => {
    if (!open) return;
    const dialog = panel.current;
    const trigger = document.activeElement;
    const overflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (trigger?.isConnected) trigger.focus();
    };
  }, [open]);

  if (!open) return null;
  return (
    <dialog ref={panel} aria-labelledby={id} aria-describedby={id + '-body'}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl shadow-xl backdrop:bg-black/40"
      onCancel={event => { event.preventDefault(); if (!loading) onClose(); }}
      onClick={event => { if (!loading && event.target === panel.current) onClose(); }}>
      <div className="p-5 sm:p-6">
        <h2 id={id} className="text-lg font-semibold mb-3">{title || 'Confirm action'}</h2>
        <div id={id + '-body'} className="text-sm text-gray-600 mb-6">{children}</div>
        <div className="flex flex-wrap justify-end gap-3">
          <Button type="button" variant="secondary" disabled={loading} onClick={onClose}>Cancel</Button>
          {onConfirm && (
            <Button type="button" variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
              {confirmText}
            </Button>
          )}
        </div>
        <span role="status" className="sr-only">{loading && 'Processing request'}</span>
      </div>
    </dialog>
  );
}
