import { Link } from 'react-router';
import { ChevronRight, Menu } from 'lucide-react';
import NotificationsMenu from './NotificationsMenu.jsx';
import UserMenu from './UserMenu.jsx';

/**
 * The bar across the top of the page, to the right of the sidebar. Left: the title of the current
 * view, in Inter and with no icon (and, on small screens, the button that opens the sidebar). Right:
 * the notification bell and the account menu. The title is plain text, not a heading: each page has
 * its own h1, which is hidden from view because this title already says it.
 *
 * With `backTo` (a summon's details) the title becomes a breadcrumb: "Summon > project name". The
 * title is a link back to `backTo` and `crumb` is the current page's name.
 */
export default function TopBar({ title, backTo, crumb, onOpenSidebar, sidebarOpen }) {
  return (
    <header
      className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-bone/10 bg-crypt/80 px-4 backdrop-blur-md sm:px-8"
    >
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          aria-label="Open menu"
          aria-expanded={sidebarOpen}
          aria-controls="app-sidebar"
          onClick={onOpenSidebar}
          className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-bone/25 text-bone/80 hover:border-spectral/50 hover:text-spectral focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral lg:hidden"
        >
          <Menu size={18} aria-hidden="true" />
        </button>
        {backTo ? (
          <nav aria-label="Breadcrumb" className="min-w-0">
            <ol className="flex min-w-0 items-center gap-1.5 font-body text-xl font-semibold">
              <li className="shrink-0">
                <Link
                  to={backTo}
                  title="Back to the Graveyard"
                  aria-label={`${title}, back to the Graveyard`}
                  className="rounded-sm text-bone/70 underline-offset-4 hover:text-spectral hover:underline focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
                >
                  {title}
                </Link>
              </li>
              <li aria-hidden="true" className="shrink-0 text-bone/50">
                <ChevronRight size={18} />
              </li>
              <li aria-current="page" className="min-w-0 text-bone">
                <span className="block truncate">{crumb || 'Details'}</span>
              </li>
            </ol>
          </nav>
        ) : (
          <p className="min-w-0 font-body text-xl font-semibold text-bone">
            <span className="block truncate">{title}</span>
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <NotificationsMenu />
        <UserMenu />
      </div>
    </header>
  );
}
