import { useCallback, useId, useRef, useState } from 'react';
import { ChevronDown, LifeBuoy, LogOut, Settings } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useDismiss } from './useDismiss.js';

// Pages that do not exist yet. They are shown, marked "Soon", and do nothing when pressed.
const SOON_ITEMS = [
  { label: 'Help and Support', Icon: LifeBuoy },
  { label: 'Profile settings', Icon: Settings },
];

const itemCls =
  'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral';

/**
 * The account button at the right end of the top bar: the visitor's first name, with a dropdown that
 * shows their full name and email, then (under a divider) Help and Support, Profile settings and
 * Log out. It is a plain disclosure: the button toggles a panel of ordinary buttons, so Tab walks
 * through them and Escape closes the panel.
 */
export default function UserMenu() {
  const { user, signOut, signOutError } = useAuth();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const panelId = useId();
  const close = useCallback((reason) => {
    setOpen(false);
    if (reason === 'escape') triggerRef.current?.focus();
  }, []);
  useDismiss(rootRef, open, close);

  if (!user) return null;
  const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ');
  const initial = (user.first_name || user.email || '?').trim().charAt(0).toUpperCase();

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 items-center gap-2.5 rounded-lg border border-bone/25 pr-2.5 pl-1.5 text-bone hover:border-spectral/50 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
      >
        <span
          aria-hidden="true"
          className="flex size-7 items-center justify-center rounded-md bg-primary/20 text-sm font-semibold text-spectral"
        >
          {initial}
        </span>
        <span className="max-w-24 truncate text-sm font-medium sm:max-w-40">
          {user.first_name}
        </span>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className={`shrink-0 text-bone/60 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          id={panelId}
          className="absolute top-full right-0 z-50 mt-2 w-72 rounded-xl border border-bone/20 bg-surface p-2 shadow-[0_12px_40px_-8px_rgba(0,0,0,0.8)]"
        >
          <div className="px-3 py-2">
            <p className="truncate text-sm font-semibold text-bone">
              {fullName}
            </p>
            <p className="truncate text-sm text-bone/65">
              {user.email}
            </p>
          </div>
          <hr className="my-2 border-bone/15" />
          <ul className="space-y-0.5">
            {SOON_ITEMS.map(({ label, Icon }) => (
              <li key={label}>
                <button
                  type="button"
                  aria-disabled="true"
                  title="Coming soon"
                  className={`${itemCls} cursor-not-allowed text-bone/70`}
                >
                  <Icon size={16} aria-hidden="true" className="shrink-0" />
                  <span className="flex-1">{label}</span>
                  <span className="rounded-full border border-bone/20 px-2 py-0.5 text-[10px] tracking-wider text-bone/60 uppercase">
                    Soon
                  </span>
                </button>
              </li>
            ))}
            <li>
              <button
                type="button"
                onClick={signOut}
                className={`${itemCls} text-red-300 hover:bg-danger-bg`}
              >
                <LogOut size={16} aria-hidden="true" className="shrink-0" />
                Log out
              </button>
            </li>
          </ul>
          {signOutError && (
            <p role="alert" className="mt-1 px-3 py-2 text-xs text-red-300">
              {signOutError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
