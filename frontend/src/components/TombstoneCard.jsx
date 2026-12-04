import { Link } from 'react-router';
import { ExternalLink, Trash2 } from 'lucide-react';
import tombstoneImage from '../../assets/seance_rip_tombstone.png';
import birthdayGhostImage from '../../assets/seance_ghost_birthday.png';
import StatusBadge, { statusGroup } from './StatusBadge.jsx';
import { TypeLogo } from './TechLogo.jsx';
import { formatDate, formatScore, typeLabel } from './summonFormat.js';

// A grave is in one of two looks. A project that has come back (resurrected) is a moonlit card, like
// the "Tombstone record" on a summon's page. Any other (still in the ritual, waiting for you, or
// failed) is bone-coloured: a bone fill and border, and no green, like the cards in "Supported
// targets". The status badge still says exactly where it is.
const LOOK = {
  done: {
    frame:
      'border-spectral/30 bg-linear-to-br from-surface-hover via-surface to-abyss shadow-[0_0_60px_-24px_rgba(188,235,148,0.3)] hover:border-spectral/50',
    // The picture on the card: the birthday ghost of the Birth Certificate (it came back).
    image: { src: birthdayGhostImage, width: 1024, height: 1024 },
    panel: 'border-bone/10 bg-abyss/60',
    link: 'text-spectral hover:text-primary',
    bar: 'bg-primary',
    track: 'bg-crypt',
  },
  bone: {
    frame: 'border-bone/25 bg-bone/10 hover:border-bone/40 hover:bg-bone/15',
    // Not back yet: the tombstone.
    image: { src: tombstoneImage, width: 874, height: 1216 },
    panel: 'border-bone/15 bg-crypt/40',
    link: 'text-bone hover:text-spectral',
    bar: 'bg-bone/80',
    track: 'bg-crypt/60',
  },
};

const linkBase =
  'inline-flex items-center gap-1.5 rounded-sm text-sm underline-offset-2 hover:underline focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary';

/**
 * One grave in the Graveyard: a card laid out like the "Tombstone record" on a summon's page, with
 * a picture on the left (the tombstone, or the Birth Certificate's birthday ghost once the project
 * is resurrected) and the project on the right: its name (press it to show its
 * details below), type and status, how well it came back, and when it was summoned. Links go to the
 * full page and, when a report exists, to the public tombstone. A project that is not yet
 * resurrected is drawn in bone colour.
 */
export default function TombstoneCard({ summon, selected = false, onSelect, onDelete }) {
  const group = statusGroup(summon.status);
  const look = LOOK[group === 'resurrected' ? 'done' : 'bone'];
  const headingId = `tomb-${summon.id}`;
  const score = typeof summon.equivalence_score === 'number' ? summon.equivalence_score : null;
  return (
    <li
      aria-labelledby={headingId}
      data-group={group}
      data-look={group === 'resurrected' ? 'done' : 'bone'}
      className={`relative grid overflow-hidden rounded-xl border sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] ${look.frame} ${
        selected ? 'ring-2 ring-spectral' : ''
      }`}
    >
      <div
        className={`relative flex items-center justify-center overflow-hidden border-b p-5 sm:border-r sm:border-b-0 ${look.panel}`}
      >
        {/* Moonlight behind the picture. */}
        <div aria-hidden="true" className="landing-fog pointer-events-none absolute inset-0 opacity-60" />
        <img
          src={look.image.src}
          alt=""
          width={look.image.width}
          height={look.image.height}
          loading="lazy"
          decoding="async"
          className="relative mx-auto h-auto w-full max-w-28 drop-shadow-[0_10px_24px_rgba(0,0,0,0.65)] sm:max-w-none"
        />
      </div>

      <div className="flex min-w-0 flex-col p-5">
        <p className="font-mono text-sm text-bone/70">R.I.P.</p>
        <h3 id={headingId} className="mt-1 font-mono text-xl font-semibold [overflow-wrap:anywhere] text-bone">
          <button
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect?.(summon.id)}
            className="rounded-sm text-left hover:text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
          >
            {summon.name}
          </button>
        </h3>

        <ul className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <li className="inline-flex items-center gap-1.5 rounded-full border border-bone/20 bg-bone/5 py-0.5 pr-3 pl-1 text-bone/85">
            <TypeLogo type={summon.legacy_type} size="xs" />
            {typeLabel(summon.legacy_type)}
          </li>
          <li>
            <StatusBadge status={summon.status} />
          </li>
        </ul>

        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm text-bone/90">
          <dt className="text-bone/65">Equivalence</dt>
          <dd className="font-mono">{formatScore(summon.equivalence_score, summon.status)}</dd>
          <dt className="text-bone/65">Summoned</dt>
          <dd>
            <time dateTime={summon.created_at}>{formatDate(summon.created_at)}</time>
          </dd>
        </dl>

        {/* The score as a bar too, so it can be compared across cards at a glance. */}
        <div aria-hidden="true" className={`mt-3 h-1.5 overflow-hidden rounded-full ${look.track}`}>
          <div
            className={`h-full rounded-full ${look.bar}`}
            style={{ width: `${score === null ? 0 : Math.round(score * 100)}%` }}
          />
        </div>

        {/* `mt-auto` keeps the links at the bottom, so they line up across cards of unequal height. */}
        <div className="mt-auto pt-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-bone/10 pt-4">
            <Link to={`/summons/${summon.id}`} className={`${linkBase} ${look.link}`}>
              Open
            </Link>
            {summon.report_slug && (
              <Link to={`/tombstone/${summon.report_slug}`} className={`${linkBase} ${look.link}`}>
                Public tombstone
                <ExternalLink size={13} aria-hidden="true" />
              </Link>
            )}
            <button
              type="button"
              onClick={(e) => onDelete?.(summon, e.currentTarget)}
              aria-label={`Delete ${summon.name}`}
              title="Delete"
              className="ml-auto inline-flex size-8 items-center justify-center rounded-lg border border-danger-border text-red-300 hover:bg-danger-bg focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}
