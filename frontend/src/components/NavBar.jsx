import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useAuth } from '../auth/AuthContext.jsx';
import { APP_NAME } from '../config/app.js';

// id of the landing hero section (see LandingHero.jsx).
const HERO_ID = 'landing-hero';

/**
 * True once the page is scrolled at least half the hero's height (or if there is no hero). The
 * hero is pinned (sticky) while the next sections cover it, so its own position does not change;
 * the scroll distance is what measures progress through it.
 */
function heroHalfwayPassed() {
  const hero = document.getElementById(HERO_ID);
  if (!hero) return true;
  const { height } = hero.getBoundingClientRect();
  return window.scrollY >= height / 2;
}

const links = [
  { to: '/summon', label: 'Summon' },
  { to: '/graveyard', label: 'Graveyard' },
];

const linkCls = 'text-bone/80 hover:text-spectral';

// The green call-to-action button in the bar (the same green as the page's other buttons).
const summonNowCls =
  'inline-block rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-[0_0_18px_rgba(163,217,119,0.3)] hover:bg-primary-hover active:bg-primary-active focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral focus-visible:ring-offset-2 focus-visible:ring-offset-crypt';

export default function NavBar() {
  const { user, signOut, signOutError } = useAuth();
  const isHome = useLocation().pathname === '/';
  // On the landing page the bar stays hidden until the visitor has scrolled half way through the
  // hero. Every other page always shows it.
  const [pastHero, setPastHero] = useState(false);
  useEffect(() => {
    if (!isHome) {
      setPastHero(false);
      return undefined;
    }
    const update = () => setPastHero(heroHalfwayPassed());
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [isHome]);
  const shown = !isHome || pastHero;
  return (
    <header className="pointer-events-none sticky top-0 z-40 px-4 pt-3">
      <div
        data-visible={shown ? 'true' : 'false'}
        className={`mx-auto w-full max-w-6xl rounded-lg border border-moss bg-crypt/70 backdrop-blur-md transition-[opacity,transform,visibility] duration-300 ${
          shown
            ? 'pointer-events-auto visible translate-y-0 opacity-100'
            : 'pointer-events-none invisible -translate-y-4 opacity-0'
        }`}
      >
      <nav
        aria-label="Primary"
        className="flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3"
      >
        <Link to="/" className="font-display text-2xl text-bone hover:text-primary">
          {APP_NAME}
        </Link>
        <ul className="flex flex-wrap items-center gap-x-6 gap-y-1">
          {!isHome &&
            links.map((l) => (
              <li key={l.to}>
                <Link to={l.to} className={linkCls}>
                  {l.label}
                </Link>
              </li>
            ))}
          {user && (
            <>
              <li className="text-bone">
                {user.first_name}
              </li>
              <li>
                <button type="button" onClick={signOut} className={`${linkCls} rounded-sm`}>
                  Log out
                </button>
              </li>
            </>
          )}
          {/* Signed out or unknown (the landing page makes no session check): /login, which links to
              Register. A signed-in visitor who follows it is redirected on to /summon by GuestOnly;
              when the user is known we link to /summon directly. */}
          <li>
            <Link to={user ? '/summon' : '/login'} className={summonNowCls}>
              Summon now
            </Link>
          </li>
        </ul>
      </nav>
      {signOutError && (
        <p role="alert" className="px-4 pb-2 text-sm text-red-300">
          {signOutError}
        </p>
      )}
      </div>
    </header>
  );
}
