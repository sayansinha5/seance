import { useEffect, useId, useRef } from 'react';

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Accessible modal confirmation: role="dialog", labelled, Escape cancels,
 * Tab is trapped, initial focus on Cancel, focus returns to `returnFocusRef`.
 */
export default function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  onConfirm,
  onCancel,
  returnFocusRef,
}) {
  const titleId = useId();
  const descId = useId();
  const boxRef = useRef(null);
  const cancelRef = useRef(null);

  useEffect(() => {
    const returnTo = returnFocusRef?.current;
    cancelRef.current?.focus();
    return () => {
      if (returnTo && returnTo.isConnected) returnTo.focus();
    };
  }, [returnFocusRef]);

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onCancel();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = boxRef.current?.querySelectorAll(FOCUSABLE);
    if (!items || items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-crypt/80 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        onKeyDown={onKeyDown}
        className="w-full max-w-md rounded-sm border border-blood bg-crypt p-5 text-bone"
      >
        <h2 id={titleId} className="font-display text-2xl">
          {title}
        </h2>
        <p id={descId} className="mt-2 text-bone/90">
          {message}
        </p>
        <div className="mt-5 flex justify-end gap-3">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="rounded-sm border border-spectral px-3 py-1.5 text-spectral hover:border-primary hover:text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-sm border border-blood bg-blood px-3 py-1.5 text-bone hover:bg-blood/80 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
