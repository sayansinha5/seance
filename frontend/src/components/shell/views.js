import { LayoutDashboard, Skull, WandSparkles } from 'lucide-react';
import { APP_NAME } from '../../config/app.js';

// The pages in the sidebar, top to bottom. Each is a protected page shown inside the app shell.
export const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { to: '/summon', label: 'Summon', Icon: WandSparkles },
  { to: '/graveyard', label: 'Graveyard', Icon: Skull },
];

/**
 * What the shell shows for a path: the `title` for the top bar (text only, no icon) and the
 * `section` (the sidebar item to highlight). A summon's detail page (/summons/:id) is reached from
 * the Graveyard, so the Graveyard stays highlighted. Its top bar reads "Summon > project name": the
 * title is a link back (`backTo`) to the Graveyard, and the page supplies the project name.
 */
export function viewFor(pathname) {
  const graveyard = NAV_ITEMS.find((item) => item.to === '/graveyard');
  if (pathname === '/summons' || pathname.startsWith('/summons/')) {
    return { title: 'Summon', section: graveyard.to, backTo: graveyard.to };
  }
  const item = NAV_ITEMS.find((i) => pathname === i.to || pathname.startsWith(`${i.to}/`));
  return item ? { title: item.label, section: item.to } : { title: APP_NAME, section: null };
}
