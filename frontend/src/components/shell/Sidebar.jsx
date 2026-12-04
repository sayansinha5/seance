import { Link, useLocation } from 'react-router';
import { X } from 'lucide-react';
import gravesImage from '../../../assets/seance_graves.png';
import { APP_NAME } from '../../config/app.js';
import { NAV_ITEMS, viewFor } from './views.js';

// The graves at the foot of the sidebar fade in from nothing, so they never end in a hard edge.
const GRAVES_FADE = 'linear-gradient(to bottom, transparent 0%, black 55%)';
const gravesStyle = { maskImage: GRAVES_FADE, WebkitMaskImage: GRAVES_FADE };

/**
 * The sidebar: the brand, then Dashboard, Summon and Graveyard, with the page you are on
 * highlighted. From the `lg` breakpoint up it stays in view on the left; on smaller screens it is a
 * drawer that slides in over the page (`open`) with a dimmed backdrop, and closes on a link press, a
 * backdrop press or the close button. (Escape is handled by AppShell.)
 */
export default function Sidebar({ open, onClose }) {
  const { pathname } = useLocation();
  const { section } = viewFor(pathname);
  return (
    <>
      {open && (
        <div
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-crypt/75 backdrop-blur-sm lg:hidden"
        />
      )}
      <aside
        id="app-sidebar"
        data-open={open ? 'true' : 'false'}
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col overflow-hidden border-r border-bone/10 bg-surface transition-transform duration-300 lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-auto lg:translate-x-0 lg:self-start ${
          open ? 'translate-x-0' : '-translate-x-full max-lg:invisible'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-bone/10 px-5">
          <Link
            to="/"
            onClick={onClose}
            className="rounded-sm font-display text-3xl text-bone hover:text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
          >
            {APP_NAME}
          </Link>
          <button
            type="button"
            aria-label="Close menu"
            onClick={onClose}
            className="flex size-9 items-center justify-center rounded-lg border border-bone/25 text-bone/80 hover:text-spectral focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral lg:hidden"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Primary" className="relative z-10 px-3 pt-6">
          <ul className="space-y-1">
            {NAV_ITEMS.map(({ to, label, Icon }) => {
              const active = section === to;
              return (
                <li key={to}>
                  <Link
                    to={to}
                    onClick={onClose}
                    aria-current={pathname === to ? 'page' : active ? 'true' : undefined}
                    data-active={active ? 'true' : 'false'}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral ${
                      active
                        ? 'bg-primary/15 text-spectral'
                        : 'text-bone/75 hover:bg-bone/5 hover:text-bone'
                    }`}
                  >
                    <Icon size={18} aria-hidden="true" className="shrink-0" />
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* The graveyard at the foot of the sidebar. Decorative. */}
        <div aria-hidden="true" className="pointer-events-none mt-auto">
          <img
            src={gravesImage}
            alt=""
            width="1152"
            height="512"
            loading="lazy"
            decoding="async"
            style={gravesStyle}
            className="block h-auto w-full opacity-60 select-none"
          />
        </div>
      </aside>
    </>
  );
}
