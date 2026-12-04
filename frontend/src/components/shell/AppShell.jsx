import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import Sidebar from './Sidebar.jsx';
import TopBar from './TopBar.jsx';
import { CrumbContext } from './crumb.js';
import { viewFor } from './views.js';

/**
 * The frame around every page behind sign-in (Dashboard, Summon, Graveyard and a summon's details).
 * It replaces the public navbar and footer on those pages: a sidebar on the left and, to its right,
 * a top bar over the page. The page itself is the <Outlet />, inside <main>. It makes no API calls.
 *
 * On small screens the sidebar is a drawer. It closes when the route changes and on Escape.
 */
export default function AppShell() {
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  // The page's own name for the top bar (a summon's project name), set by the page itself.
  const [crumb, setCrumb] = useState(null);
  const view = viewFor(pathname);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <div
      className="min-h-screen overflow-x-clip bg-crypt text-bone lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]"
    >
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="flex min-h-screen min-w-0 flex-col bg-[radial-gradient(ellipse_at_50%_-10%,rgba(163,217,119,0.08),transparent_55%)]">
        <TopBar
          title={view.title}
          backTo={view.backTo}
          crumb={crumb}
          sidebarOpen={menuOpen}
          onOpenSidebar={() => setMenuOpen(true)}
        />
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl min-w-0 flex-1 px-4 py-6 focus:outline-hidden sm:px-8 sm:py-8"
        >
          <CrumbContext.Provider value={setCrumb}>
            <Outlet />
          </CrumbContext.Provider>
        </main>
      </div>
    </div>
  );
}
