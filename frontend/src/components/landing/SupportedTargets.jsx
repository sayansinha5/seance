import { useRef } from 'react';
import { ArrowRight, Check, Ghost, Skull, Sparkles } from 'lucide-react';
import TechLogo from '../TechLogo.jsx';
import { REVEAL_EASE, useScrollReveal } from '../../hooks/useScrollReveal.js';
import { SECTION_GAP } from './spacing.js';
import { APP_NAME } from '../../config/app.js';

// Static section: no fetch.

/**
 * The two kinds of dead software v1 can raise. Each has a legacy side (what dies) and a modern side
 * (what it returns as).
 *
 * `logo` is a key (or a list of keys) from `TECH` in `components/TechLogo.jsx`.
 */
const TARGETS = [
  {
    id: 'python',
    name: 'Python',
    kind: 'Scripts and modules',
    legacy: {
      name: 'Python 2',
      note: 'Reached end of life in 2020.',
      logo: 'python',
    },
    modern: {
      name: 'Python 3',
      note: 'The same, in modern Python.',
      logo: 'python',
    },
    changes: [
      'Print statements become print() calls.',
      'Integer division and old dict methods are found and fixed.',
      'Every function is tested against the original.',
    ],
  },
  {
    id: 'jquery',
    name: 'jQuery',
    kind: 'jQuery-era JavaScript',
    legacy: {
      name: 'jQuery',
      note: 'Global scripts and DOM handlers.',
      logo: 'jquery',
    },
    modern: {
      name: 'ES modules / React',
      note: 'Components where there is a UI.',
      logo: ['js', 'react'],
    },
    changes: [
      'Script-tag code becomes ES modules.',
      'DOM handlers become React components.',
      'Every function is tested against the original.',
    ],
  },
];

// One side of a card: what dies (legacy) or what it comes back as (modern).
function Side({ side, tech }) {
  const legacy = side === 'legacy';
  const frame = legacy
    ? 'border-blood/70 bg-linear-to-br from-blood/35 to-transparent'
    : 'border-primary/50 bg-linear-to-br from-primary/20 to-transparent';
  const Mark = legacy ? Skull : Sparkles;
  return (
    <div data-side={side} className={`min-w-0 rounded-lg border p-4 ${frame}`}>
      <p
        className={`flex items-center gap-1.5 text-[11px] tracking-[0.25em] uppercase ${legacy ? 'text-red-400' : 'text-primary'}`}
      >
        <Mark size={13} aria-hidden="true" />
        {legacy ? 'Dies as' : 'Returns as'}
      </p>
      <div className="mt-3 flex items-center gap-3">
        <TechLogo tech={tech.logo} size="md" />
        <p className="min-w-0 text-lg leading-tight font-semibold text-bone">{tech.name}</p>
      </div>
      <p className="mt-3 text-sm text-bone/75">{tech.note}</p>
    </div>
  );
}

function TargetCard({ target }) {
  const { id, name, kind, legacy, modern, changes } = target;
  return (
    <li
      data-target={id}
      aria-labelledby={`target-${id}`}
      className={`group relative overflow-hidden rounded-xl border border-bone/25 bg-bone/10 p-5 shadow-[0_0_48px_-26px_rgba(237,242,234,0.3)] hover:border-bone/40 hover:bg-bone/15 sm:p-6 ${REVEAL_EASE}`}
    >
      {/* The card is bone-coloured, like the cards in "How the ritual works": a bone fill and border
          and no green. A faint ghost sits in the corner. */}
      <Ghost
        size={140}
        aria-hidden="true"
        strokeWidth={1}
        className="pointer-events-none absolute -right-6 -bottom-8 text-bone/[0.07]"
      />

      <div className="relative">
        <h3 id={`target-${id}`} className="text-3xl text-bone">
          {name}
        </h3>
        <p className="mt-1 text-sm text-bone/70">{kind}</p>

        <div className="mt-5 grid items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <Side side="legacy" tech={legacy} />
          <span
            aria-hidden="true"
            className="mx-auto flex size-10 rotate-90 items-center justify-center rounded-full border border-spectral/40 bg-crypt text-spectral shadow-[0_0_18px_rgba(188,235,148,0.25)] sm:rotate-0"
          >
            <ArrowRight size={20} />
          </span>
          <Side side="modern" tech={modern} />
        </div>

        <h4 className="mt-6 text-xs tracking-[0.2em] text-bone/70 uppercase">What changes</h4>
        <ul className="mt-3 space-y-2">
          {changes.map((text) => (
            <li key={text} className="flex items-start gap-2.5 text-sm text-bone/85">
              <Check size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-primary" />
              {text}
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}

// "Supported targets": what Séance can raise, as two bone-coloured cards (Python and jQuery), each
// showing what dies and what comes back. The intro slides in from the left and the cards rise into
// place as they scroll into view, the same as the sections above it.
export default function SupportedTargets() {
  const introRef = useRef(null);
  const listRef = useRef(null);
  useScrollReveal(introRef, 'x');
  useScrollReveal(listRef, 'y');
  return (
    <section aria-labelledby="targets-title" className={SECTION_GAP}>
      <div ref={introRef} className="relative max-w-2xl">
        <p
          className={`mb-3 flex items-center gap-2 text-sm tracking-[0.25em] text-spectral uppercase ${REVEAL_EASE}`}
        >
          <Ghost size={16} aria-hidden="true" />
          What can come back
        </p>
        <h2 id="targets-title" className={`text-4xl text-bone ${REVEAL_EASE}`}>
          Supported targets
        </h2>
        <p className={`mt-4 text-bone/80 ${REVEAL_EASE}`}>
          {APP_NAME} can raise two kinds of dead software today. For each one, the old version dies as
          it is and the new version returns in modern code, then the two are tested side by side.
        </p>
      </div>

      <ul ref={listRef} className="relative mt-10 grid gap-6 lg:grid-cols-2">
        {TARGETS.map((target) => (
          <TargetCard key={target.id} target={target} />
        ))}
      </ul>
    </section>
  );
}
