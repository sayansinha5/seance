import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { APP_NAME } from '../../config/app.js';
import heroImage from '../../../assets/seance_hero_tech.png';

export const ctaClass =
  'inline-block rounded-lg bg-primary px-6 py-3 font-semibold text-primary-foreground hover:bg-primary-hover active:bg-primary-active focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral focus-visible:ring-offset-2 focus-visible:ring-offset-crypt';

// Full-bleed hero, at most 800px tall (80vh, never below 500px so the content fits).
// `ml-[calc(50%-50vw)] w-screen` breaks out of the max-w-5xl column of <main> (not left-1/2: a
// sticky element treats `left` as a sticking threshold, not an offset); `-mt-8` cancels <main>'s
// top padding. The hero is `sticky top-0`, so it stays pinned while the sections after it (Landing)
// scroll up over it. `-top-32` lets the artwork run up behind the translucent sticky navbar.
// The sharp picture is centered at its natural proportions (not zoomed to the screen width), and a
// blurred, darkened copy of it fills the rest of the width. The text content stays inside max-w-7xl.
const EDGE_FADE =
  'linear-gradient(to right, transparent 0%, black 18%, black 82%, transparent 100%)';
const edgeFadeStyle = { maskImage: EDGE_FADE, WebkitMaskImage: EDGE_FADE };

// Parallax: the hero is pinned, so as the page scrolls the background and the content each drift
// up by a fraction of the scroll distance. The background is faster than the content, and both are
// slower than the page itself. The bottom fade is the exception: it rises faster than the page
// panel (speed 1), so the panel's solid edge never overtakes it. The 0.25 of surplus speed opens a
// gap of at most 0.25 x the hero height (200px at 800px) between the fade and the panel, which the
// fade's 256px solid tail covers.
const BG_SPEED = 0.4;
const CONTENT_SPEED = 0.2;
const FADE_SPEED = 1.25;

export default function LandingHero() {
  const heroRef = useRef(null);
  const bgRef = useRef(null);
  const contentRef = useRef(null);
  const fadeRef = useRef(null);

  useEffect(() => {
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduceMotion) return undefined;
    let frame = 0;
    const update = () => {
      frame = 0;
      // Past one hero-height of scrolling the sections below fully cover the hero, so stop there.
      const travel = Math.min(Math.max(window.scrollY, 0), heroRef.current?.offsetHeight ?? 0);
      if (bgRef.current) bgRef.current.style.transform = `translate3d(0, ${-travel * BG_SPEED}px, 0)`;
      if (contentRef.current) {
        contentRef.current.style.transform = `translate3d(0, ${-travel * CONTENT_SPEED}px, 0)`;
      }
      if (fadeRef.current) {
        fadeRef.current.style.transform = `translate3d(0, ${-travel * FADE_SPEED}px, 0)`;
      }
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <section
      ref={heroRef}
      id="landing-hero"
      aria-labelledby="hero-title"
      className="sticky top-0 z-0 -mt-8 ml-[calc(50%-50vw)] h-[80vh] max-h-200 min-h-125 w-screen"
    >
      <div
        ref={bgRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-20 bottom-0 overflow-hidden will-change-transform"
      >
        <img
          src={heroImage}
          alt=""
          className="absolute inset-0 block h-full w-full scale-100 object-cover object-center opacity-50 blur-xs"
        />
        <div className="absolute inset-y-0 left-1/2 aspect-[896/788] max-w-full -translate-x-1/2">
          <img
            src={heroImage}
            alt=""
            style={edgeFadeStyle}
            className="block h-full w-full object-cover object-center"
          />
        </div>
        <div className="absolute inset-0 bg-crypt/60" />
        <div className="landing-fog absolute inset-0" />
      </div>
      <div
        ref={contentRef}
        className="absolute inset-0 flex items-start will-change-transform"
      >
        <div className="mx-auto w-full max-w-3xl px-6 pt-24 text-center sm:pt-32 lg:pt-40">
          <h1 id="hero-title" className="text-6xl text-bone">
            {APP_NAME}
          </h1>
          <p className="mt-4 text-2xl text-spectral">
            Bring dead software back to life
          </p>
          <p className="mt-8 text-xl text-shadow-spectral">
            Point to a git repo, or upload your project zip and see your project
            back alive. Also, get a public report with an Equivalence Score and
            counterexamples.
          </p>
          {/* One button, centred under the text. */}
          <div className="mt-8 flex justify-center">
            <Link to="/register" className={ctaClass}>
              Summon the dead project
            </Link>
          </div>
        </div>
      </div>
      {/* Bottom fade to black. It comes after the content in the DOM, so it paints over it: as the
          fade rises (faster than the content) the text slides behind it and disappears. It is its
          own layer, rising faster than the page panel so it stays in front of the panel's edge; the
          solid tail below it fills the gap that opens up between them. */}
      <div
        ref={fadeRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 will-change-transform"
      >
        <div className="absolute inset-0 bg-linear-to-b from-transparent via-crypt/10 to-crypt" />
        <div className="absolute inset-x-0 top-full h-64 bg-crypt" />
      </div>
    </section>
  );
}
