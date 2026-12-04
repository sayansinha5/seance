import { useEffect } from 'react';

/**
 * Closes a popover when the visitor clicks outside `ref`'s element or presses Escape. `onClose` gets
 * the reason, 'outside' or 'escape', so the caller can return focus to the button after Escape.
 */
export function useDismiss(ref, open, onClose) {
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      if (ref.current && !ref.current.contains(event.target)) onClose('outside');
    };
    const onKey = (event) => {
      if (event.key === 'Escape') onClose('escape');
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [ref, open, onClose]);
}
