import { useEffect } from 'react';
import { APP_NAME } from '../config/app.js';
import LandingHero from '../components/landing/LandingHero.jsx';
import RitualSteps from '../components/landing/RitualSteps.jsx';
import ProofSection from '../components/landing/ProofSection.jsx';
import SampleTombstone from '../components/landing/SampleTombstone.jsx';
import SupportedTargets from '../components/landing/SupportedTargets.jsx';
import ConcludingHero from '../components/landing/ConcludingHero.jsx';

const LANDING_TITLE = `${APP_NAME}: resurrect dead software and prove it works`;
const LANDING_DESCRIPTION =
  `${APP_NAME} resurrects abandoned Python 2 and jQuery projects as modern code, then proves equivalence with differential property-based testing.`;

// Static page: no API calls. The shared Footer is rendered by App's layout.
export default function Landing() {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = LANDING_TITLE;
    let meta = document.querySelector('meta[name="description"]');
    const created = !meta;
    if (created) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'description');
      document.head.appendChild(meta);
    }
    const prevDesc = meta.getAttribute('content');
    meta.setAttribute('content', LANDING_DESCRIPTION);
    return () => {
      document.title = prevTitle;
      if (created) meta.remove();
      else meta.setAttribute('content', prevDesc ?? '');
    };
  }, []);

  return (
    <div>
      <LandingHero />
      {/* Breaks out of <main>'s max-w-5xl column; px-4 + max-w-7xl lines up with the navbar bar.
          Opaque and above the pinned hero (z-10), so it slides up over the hero as you scroll.
          flow-root keeps the first section's top margin inside this box, so the box covers it. */}
      <div className="relative z-10 ml-[calc(50%-50vw)] flow-root w-screen bg-crypt px-4 shadow-[0_-24px_48px_rgba(5,7,5,0.85)]">
        <div className="mx-auto w-full max-w-7xl">
          <RitualSteps />
          <ProofSection />
          <SampleTombstone />
          <SupportedTargets />
        </div>
      </div>
      {/* The closing call to action, over the graves. It is full-bleed on its own and fades into the
          footer that App renders after <main>. */}
      <ConcludingHero />
    </div>
  );
}
