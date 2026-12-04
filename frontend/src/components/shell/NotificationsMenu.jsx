import { useCallback, useId, useRef, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { useDismiss } from './useDismiss.js';

/**
 * The bell in the top bar: an icon button in a square, bordered box that opens a small panel. There
 * are no notifications yet, so the panel shows an empty state.
 */
export default function NotificationsMenu() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const panelId = useId();
  const close = useCallback((reason) => {
    setOpen(false);
    if (reason === 'escape') triggerRef.current?.focus();
  }, []);
  useDismiss(rootRef, open, close);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label="Notifications"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
        className="flex size-10 items-center justify-center rounded-lg border border-bone/25 text-bone/80 hover:border-spectral/50 hover:text-spectral focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
      >
        <Bell size={18} aria-hidden="true" />
      </button>
      {open && (
        <div
          id={panelId}
          className="absolute top-full right-0 z-50 mt-2 w-72 rounded-xl border border-bone/20 bg-surface p-4 shadow-[0_12px_40px_-8px_rgba(0,0,0,0.8)]"
        >
          <p className="text-sm font-semibold text-bone">Notifications</p>
          <div className="mt-4 flex flex-col items-center py-4 text-center">
            <span
              aria-hidden="true"
              className="flex size-11 items-center justify-center rounded-full border border-bone/20 text-bone/60"
            >
              <BellOff size={20} />
            </span>
            <p className="mt-3 text-sm font-medium text-bone">You are all caught up</p>
            <p className="mt-1 text-xs text-bone/65">Nothing new from the spirits.</p>
          </div>
        </div>
      )}
    </div>
  );
}
