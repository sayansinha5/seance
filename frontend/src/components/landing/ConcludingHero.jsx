import { useRef } from 'react';
import { Link } from 'react-router';
import { Ghost } from 'lucide-react';
import gravesImage from '../../../assets/seance_graves.png';
import { REVEAL_EASE, useScrollReveal } from '../../hooks/useScrollReveal.js';
import { ctaClass } from './LandingHero.jsx';
import { SECTION_PAD } from './spacing.js';

// Static: no fetch.

// The graves fade out a little at their left and right ends, so the opaque ground does not end in a
// hard edge. The fade is short (10% each side), so the picture still reads as reaching the edges of
// the content column.
const SIDE_FADE = 'linear-gradient(to right, transparent 0%, black 10%, black 90%, transparent 100%)';
const sideFadeStyle = { maskImage: SIDE_FADE, WebkitMaskImage: SIDE_FADE };

// Space under the button, which sets how tall the section is and how far the graves rise behind the
// text. The picture is as wide as the content of the other sections, which is the screen minus 1rem
// of padding on each side, up to max-w-7xl (80rem). Its tallest grave (the big cross, left of the
// button) rises 0.384 of that width above the bottom edge (442px of 1152px). The padding is that
// height minus 5rem, so the cross tip reaches up to the bottom of the paragraph: 5rem is the
// button (3rem) plus the gap above it (2rem). The graves are a little behind the button, and the
// cross stands beside it, clear of the text. (Written out in full so Tailwind sees the class.)
const CLEAR_THE_GRAVES = 'pb-[calc(min(100vw_-_2rem,80rem)*0.384_-_5rem)]';

/**
 * The last section of the Landing page: a closing call to action over a graveyard.
 *
 * The graves picture sits at the bottom, behind the text, and is as wide as the other sections of
 * the page: the same max-w-7xl box with 1rem of padding at the sides, so its edges line up with
 * their content. A gradient from clear to the page colour
 * (crypt) covers its lower part, so the ground melts into the footer that follows, which has the
 * same colour. The section is full-bleed (it breaks out of <main>'s column the same way the
 * sections above do; `-mb-8` cancels <main>'s bottom padding so it meets the footer) and opaque,
 * so it also covers the pinned hero behind the page.
 *
 * Layers, bottom to top: the moonlight, the graves, the fade, then the text (later in the DOM and
 * positioned, so it paints above the graves).
 */
export default function ConcludingHero({
  eyebrow = 'Ready when you are',
  title = 'Bring your dead project back to life',
  text = 'Summon a project, review what the Coroner found, and get a public report with an Equivalence Score that shows the new code behaves like the old.',
  cta = { to: '/register', label: 'Summon a dead project' },
  // An optional line under the button: { text: 'Already have an account?', to, label }.
  secondary = null,
}) {
  const contentRef = useRef(null);
  // The text rises into place, block by block, as it scrolls into view.
  useScrollReveal(contentRef, 'y');
  return (
    <section
      aria-labelledby="final-cta-title"
      className="relative z-10 -mb-8 ml-[calc(50%-50vw)] w-screen overflow-hidden bg-crypt"
    >
      {/* Moonlight over the text. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_30%,rgba(188,235,148,0.14),transparent_60%)]"
      />

      {/* The graveyard, at the bottom behind the text. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0">
        {/* The same box as the other sections' content (see Landing.jsx), so the picture's edges
            line up with theirs. */}
        <div className="mx-auto w-full max-w-7xl px-4">
          <img
            src={gravesImage}
            alt=""
            width="1152"
            height="512"
            loading="lazy"
            decoding="async"
            style={sideFadeStyle}
            className="block h-auto w-full opacity-90 select-none"
          />
        </div>
      </div>

      {/* The fade into the footer: clear at the top, the page colour at the bottom edge. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-linear-to-b from-transparent via-crypt/60 to-crypt sm:h-56"
      />

      <div
        ref={contentRef}
        className={`relative mx-auto max-w-3xl px-6 text-center ${SECTION_PAD} ${CLEAR_THE_GRAVES}`}
      >
        <p
          className={`flex items-center justify-center gap-2 text-sm tracking-[0.25em] text-spectral uppercase ${REVEAL_EASE}`}
        >
          <Ghost size={16} aria-hidden="true" />
          {eyebrow}
        </p>
        <h2
          id="final-cta-title"
          className={`mt-4 text-4xl text-balance text-bone sm:text-5xl ${REVEAL_EASE}`}
        >
          {title}
        </h2>
        <p className={`mx-auto mt-5 max-w-xl text-lg text-bone/80 ${REVEAL_EASE}`}>{text}</p>
        <div className={`mt-8 flex justify-center ${REVEAL_EASE}`}>
          <Link to={cta.to} className={`${ctaClass} shadow-[0_0_32px_rgba(163,217,119,0.35)]`}>
            {cta.label}
          </Link>
        </div>
        {secondary && (
          <p className={`mt-4 text-sm text-bone/75 ${REVEAL_EASE}`}>
            {secondary.text}{' '}
            <Link
              to={secondary.to}
              className="rounded-sm font-semibold text-spectral underline-offset-2 hover:text-primary hover:underline focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
            >
              {secondary.label}
            </Link>
          </p>
        )}
      </div>
    </section>
  );
}
