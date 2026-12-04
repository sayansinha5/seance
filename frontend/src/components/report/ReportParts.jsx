import { useState } from 'react';
import { Bug, Ghost, ShieldCheck, Skull } from 'lucide-react';
import tombstoneImage from '../../../assets/seance_rip_tombstone.png';
import ghostImage from '../../../assets/seance_ghost_birthday.png';
import pumpkinBorder from '../../../assets/seance_pumpkin_border.png';
import { REVEAL_EASE } from '../../hooks/useScrollReveal.js';
import { APP_NAME } from '../../config/app.js';

// The Tombstone and the Birth Certificate, as cards. They are pure: they draw what they are given
// and never fetch. The landing page's sample report and a real summon's report both use them, so the
// two look the same. (The landing page must stay static, so nothing here may call the API.)

const ROT_SHOWN = 6;

const STATUS_STYLE = {
  repaired: 'border-warning-border bg-warning-bg text-warning',
  diverged: 'border-danger-border bg-danger-bg text-danger',
};

// One cell of the certificate's facts strip: a small label over its value.
function Fact({ label, children }) {
  return (
    <div className="min-w-0 px-2 py-3 text-center">
      <dt className="text-[10px] tracking-[0.18em] text-bone/65 uppercase">{label}</dt>
      <dd className="mt-1 text-base font-semibold break-words text-bone">{children}</dd>
    </div>
  );
}

function Counterexample({ status, title, input, legacy, modern, note }) {
  return (
    <li data-status={status} className="rounded-lg border border-moss bg-abyss/50 p-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span
          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wider uppercase ${STATUS_STYLE[status]}`}
        >
          {status}
        </span>
        <span className="min-w-0 text-sm font-medium break-words text-bone">{title}</span>
      </div>
      {/* Three columns once the card is wide enough (a container query: the card sits in a narrow
          column beside the certificate), otherwise stacked. */}
      <dl className="mt-3 grid gap-x-4 gap-y-2 font-mono text-xs @md:grid-cols-3">
        {[
          ['Input', input, 'text-bone'],
          ['Legacy returned', legacy, 'text-bone'],
          ['Modern returned', modern, status === 'diverged' ? 'text-danger' : 'text-warning'],
        ].map(([label, value, tone]) => (
          <div key={label} className="min-w-0">
            <dt className="font-body text-[10px] tracking-wider text-bone/65 uppercase">{label}</dt>
            <dd className={`mt-0.5 break-words ${tone}`}>{value}</dd>
          </div>
        ))}
      </dl>
      {note && <p className="mt-2 text-xs text-bone/70">{note}</p>}
    </li>
  );
}

/**
 * The Tombstone card: what died. The tombstone illustration sits on the left of the card, on a
 * moonlit panel, and the details are on the right: the project's name and dates, its type and
 * death era, the cause of death and the deprecated APIs the autopsy found.
 *
 * Props: idPrefix, name, rip (the line above the name), chips (short facts), summary (optional),
 * cause (a list of lines), dependencies (optional list), rot (a list of [what, where, note?]).
 */
export function TombstoneCard({
  idPrefix,
  name,
  rip = 'R.I.P.',
  chips = [],
  summary = '',
  cause = [],
  dependencies = [],
  rot = [],
}) {
  const [showAll, setShowAll] = useState(false);
  const shownRot = showAll ? rot : rot.slice(0, ROT_SHOWN);
  return (
    <article
      aria-labelledby={`${idPrefix}-name`}
      className={`relative grid overflow-hidden rounded-xl border border-bone/20 bg-linear-to-br from-surface-hover via-surface to-abyss shadow-[0_0_60px_-24px_rgba(188,235,148,0.3)] hover:border-bone/35 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] ${REVEAL_EASE}`}
    >
      <div className="relative flex items-center justify-center overflow-hidden border-b border-bone/10 bg-abyss/60 p-5 sm:border-r sm:border-b-0">
        {/* Moonlight behind the stone. */}
        <div aria-hidden="true" className="landing-fog pointer-events-none absolute inset-0 opacity-70" />
        <img
          src={tombstoneImage}
          alt=""
          width="874"
          height="1216"
          loading="lazy"
          decoding="async"
          className="relative mx-auto h-auto w-full max-w-56 drop-shadow-[0_10px_24px_rgba(0,0,0,0.65)] sm:max-w-none"
        />
      </div>

      <div className="min-w-0 p-5 sm:p-6">
        <p className="font-mono text-sm text-bone/70">{rip}</p>
        <h4 id={`${idPrefix}-name`} className="mt-1 break-all font-mono text-xl font-semibold text-bone">
          {name}
        </h4>
        {chips.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2 text-xs">
            {chips.map((chip) => (
              <li key={chip} className="rounded-full border border-bone/20 bg-bone/5 px-3 py-1 text-bone/85">
                {chip}
              </li>
            ))}
          </ul>
        )}
        {summary && <p className="mt-4 text-sm leading-relaxed text-bone/80">{summary}</p>}

        <h5 className="mt-6 flex items-center gap-2 text-xs tracking-[0.2em] text-danger uppercase">
          <Skull size={14} aria-hidden="true" />
          Cause of death
        </h5>
        {cause.length === 0 ? (
          <p className="mt-2 text-sm text-bone/65">Not determined.</p>
        ) : cause.length === 1 ? (
          <p className="mt-2 text-sm leading-relaxed text-bone/85">{cause[0]}</p>
        ) : (
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-bone/85 marker:text-danger/70">
            {cause.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        )}

        {dependencies.length > 0 && (
          <>
            <h5 className="mt-6 text-xs tracking-[0.2em] text-bone/70 uppercase">Obsolete dependencies</h5>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {dependencies.map((d, i) => (
                <li
                  key={i}
                  className="rounded-md border border-bone/15 bg-bone/5 px-2 py-0.5 font-mono text-xs break-all text-bone/85"
                >
                  {d}
                </li>
              ))}
            </ul>
          </>
        )}

        <h5 className="mt-6 text-xs tracking-[0.2em] text-bone/70 uppercase">
          What rotted (found in the autopsy)
        </h5>
        {rot.length === 0 ? (
          <p className="mt-2 text-sm text-bone/65">No deprecated APIs were found.</p>
        ) : (
          <>
            <ul className="mt-2 divide-y divide-bone/10 rounded-lg border border-bone/15 bg-crypt/50">
              {shownRot.map(([what, where, note], i) => (
                <li key={i} className="px-3 py-2 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2 text-bone/90">
                      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-danger" />
                      <span className="min-w-0 break-words">{what}</span>
                    </span>
                    <code className="shrink-0 font-mono text-xs text-bone/70">{where}</code>
                  </div>
                  {note && <p className="mt-0.5 pl-3.5 text-xs text-bone/65">{note}</p>}
                </li>
              ))}
            </ul>
            {rot.length > ROT_SHOWN && (
              <button
                type="button"
                aria-expanded={showAll}
                onClick={() => setShowAll((v) => !v)}
                className="mt-2 rounded-sm text-xs text-spectral underline focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
              >
                {showAll ? 'Show fewer' : `Show all ${rot.length}`}
              </button>
            )}
          </>
        )}
      </div>
    </article>
  );
}

// Fades a pumpkin picture out towards the middle of the card: solid up to 62% of its width from the
// outer edge, then transparent. The same style serves the mirrored one, because the mask is
// flipped with the picture.
const PUMPKIN_MASK = 'linear-gradient(to left, black 62%, transparent 100%)';
const PUMPKIN_FADE = { maskImage: PUMPKIN_MASK, WebkitMaskImage: PUMPKIN_MASK };

// The wavy line of the divider: one wave, repeated sideways. It is a small inline SVG used as a
// repeating background, so every wave keeps its size however wide the line is, and it can fade out
// at its outer end. `fadeTo` is the side it fades towards.
const WAVE_TILE =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='10' viewBox='0 0 24 10'%3E%3Cpath d='M0 5 Q6 0 12 5 T24 5' fill='none' stroke='%23BCEB94' stroke-opacity='0.55' stroke-width='1.5'/%3E%3C/svg%3E\")";
const waveStyle = (fadeTo) => {
  const fade = `linear-gradient(to ${fadeTo}, black 40%, transparent)`;
  return {
    backgroundImage: WAVE_TILE,
    backgroundRepeat: 'repeat-x',
    backgroundPosition: 'center',
    maskImage: fade,
    WebkitMaskImage: fade,
  };
};

// A wavy line with a small ghost in the middle. Decorative.
function GhostDivider() {
  return (
    <div aria-hidden="true" className="mx-auto my-8 flex w-full max-w-3xl items-center gap-3">
      <span className="h-2.5 flex-1" style={waveStyle('left')} />
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-spectral/40 bg-crypt text-spectral shadow-[0_0_18px_rgba(188,235,148,0.25)]">
        <Ghost size={20} />
      </span>
      <span className="h-2.5 flex-1" style={waveStyle('right')} />
    </div>
  );
}

// The bar's fill is wiped in from the left, following the card's `--reveal` (0 to 1, set by
// useScrollReveal); where nothing sets it (reduced motion, or a page without the reveal)
// `var(--reveal,1)` shows it in full. (Written out in full so Tailwind sees the class.)
const BAR_WIPE = '[clip-path:inset(0_calc((1_-_var(--reveal,1))*100%)_0_0)]';

// The left column of the certificate's top section is as wide as the ghost, so the score sits right
// under it.
const TOP_GRID = 'grid items-center gap-6 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-8';

/**
 * The Birth Certificate card: what came back, in two sections.
 *
 * Top: the birthday ghost on the left, and on the right the title and the line that certifies the
 * project; under that the Equivalence Score as big text on the left and the units bar with its
 * texts on the right. A wavy ghost divider separates it from the second section: the facts and the
 * seal. Pumpkin vines grow in the two bottom corners.
 *
 * Props: idPrefix, name, modern (what it was resurrected as), reborn (the facts strip's value,
 * defaults to `modern`), units ({equivalent, repaired, diverged} counts), score (0-100, optional:
 * worked out from the counts when missing), files (number of files generated).
 */
export function BirthCertificateCard({
  idPrefix,
  name,
  modern,
  reborn,
  units,
  score,
  files = 0,
}) {
  const tested = units.equivalent + units.repaired + units.diverged;
  const matching = units.equivalent + units.repaired;
  const percent = typeof score === 'number' ? score : tested > 0 ? Math.round((matching / tested) * 100) : null;
  return (
    <article
      aria-labelledby={`${idPrefix}-certificate`}
      className={`relative overflow-hidden rounded-xl border border-spectral/30 bg-linear-to-b from-primary/15 via-surface to-abyss px-7 py-11 shadow-[0_0_60px_-24px_rgba(163,217,119,0.5)] hover:border-spectral/50 sm:px-12 ${REVEAL_EASE}`}
    >
      {/* The pumpkin vines, as a background in the two bottom corners. The picture is drawn for the
          right-hand corner; the left one is the same picture mirrored. They are absolutely
          positioned, so they take no space and never change the card's height (the card crops
          them at its edge), and they sit behind the content. They are dimmed, and fade out
          towards the middle of the card so the text on top stays easy to read. */}
      {[
        ['right', 'right-0'],
        ['left', 'left-0 -scale-x-100'],
      ].map(([side, position]) => (
        <img
          key={side}
          src={pumpkinBorder}
          alt=""
          width="1024"
          height="1024"
          loading="lazy"
          decoding="async"
          style={PUMPKIN_FADE}
          className={`pointer-events-none absolute bottom-0 w-48 translate-y-[9%] opacity-50 select-none sm:w-72 ${position}`}
        />
      ))}

      {/* The content, above the pumpkins. There is no inner frame line: the card's own padding keeps
          it away from the border. */}
      <div className="relative">
        {/* Section 1: who it is for, and how well it came back. */}
        <section aria-label="Certificate summary">
          <div className={TOP_GRID}>
            {/* The birthday ghost, on a soft moonlit glow. */}
            <div className="relative flex justify-center">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-1/2 size-64 -translate-x-1/2 -translate-y-1/2 bg-[radial-gradient(closest-side,rgba(188,235,148,0.22),transparent)]"
              />
              <img
                src={ghostImage}
                alt=""
                width="1024"
                height="1024"
                loading="lazy"
                decoding="async"
                className="relative h-auto w-44 object-contain drop-shadow-[0_10px_24px_rgba(0,0,0,0.6)] sm:w-full"
              />
            </div>
            <header className="min-w-0 text-center sm:text-left">
              <h4
                id={`${idPrefix}-certificate`}
                className="font-display text-xl tracking-wide text-bone md:text-4xl"
              >
                Birth Certificate
              </h4>
              <p className="mt-4 text-sm text-bone/75">This certifies that</p>
              <p className="mt-1 font-mono text-xl font-semibold break-all text-spectral sm:text-2xl">
                {name}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-bone/80">
                has been resurrected as {modern} and tested against the original.
              </p>
            </header>
          </div>

          <div className={`mt-8 ${TOP_GRID}`}>
            {/* The headline number, as plain big text. */}
            <div
              role="meter"
              aria-label="Equivalence Score"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent ?? 0}
              aria-valuetext={percent === null ? 'Not measured' : `${percent}%`}
              className="text-center"
            >
              <span
                className={`block font-body font-semibold tracking-tight text-spectral ${
                  percent === null ? 'text-3xl' : 'text-6xl'
                }`}
              >
                {percent === null ? (
                  'Not measured'
                ) : (
                  <>
                    {percent}
                    <span className="text-4xl">%</span>
                  </>
                )}
              </span>
              <span className="mt-1 block text-xs tracking-[0.2em] text-bone/70 uppercase">Equivalent</span>
            </div>
            {/* What it means: the units, as a bar and a legend. */}
            <div className="min-w-0">
              <p className="text-sm text-bone/85">
                {tested === 0
                  ? 'No units could be tested; see the skip reasons below.'
                  : `${matching} of ${tested} tested units behave exactly like the original.`}
              </p>
              <div className="my-4 h-2 overflow-hidden rounded-xs bg-crypt ring-1 ring-moss/60">
                <div className={`flex h-full gap-0.5 ${BAR_WIPE}`}>
                  <span style={{ flexGrow: units.equivalent }} className="basis-0 bg-success" />
                  <span style={{ flexGrow: units.repaired }} className="basis-0 bg-warning" />
                  <span style={{ flexGrow: units.diverged }} className="basis-0 bg-danger" />
                </div>
              </div>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-bone/80">
                <li className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-2 rounded-full bg-success" />
                  {units.equivalent} equivalent
                </li>
                <li className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-2 rounded-full bg-warning" />
                  {units.repaired} repaired
                </li>
                <li className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-2 rounded-full bg-danger" />
                  {units.diverged} diverged
                </li>
              </ul>
            </div>
          </div>
        </section>

        <GhostDivider />

        {/* Section 2: the rest. */}
        <section aria-label="Test details">
          <dl className="grid grid-cols-3 divide-x divide-moss/70 rounded-lg border border-moss bg-abyss/50">
            <Fact label="Reborn as">{reborn ?? modern}</Fact>
            <Fact label="Files generated">{files}</Fact>
            <Fact label="Units tested">{tested}</Fact>
          </dl>

          <footer className="mt-8 border-t border-spectral/15 pt-5 text-xs text-bone/70">
            {/* A div, not a p: it holds the seal's icon box, and a div cannot sit inside a p. */}
            <div className="mx-auto flex max-w-xs items-center justify-center space-x-4">
              <div className="rounded-lg border border-spectral/30 p-1.5">
                <ShieldCheck size={22} aria-hidden="true" className="shrink-0 text-spectral/80" />
              </div>
              <span>Verified by {APP_NAME} in a sealed sandbox with no network access.</span>
            </div>
          </footer>
        </section>
      </div>
    </article>
  );
}

/**
 * The counterexamples the tests caught, in a card of their own, in the left column under the
 * description: the inputs where the old and the new code disagreed, and whether each was repaired.
 *
 * Props: idPrefix, items (each {status, title, input, legacy, modern, note}), found, repaired.
 */
export function CounterexamplesCard({ idPrefix, items = [], found = items.length, repaired = 0 }) {
  return (
    <section
      aria-labelledby={`${idPrefix}-counterexamples`}
      className="@container rounded-xl border border-moss bg-linear-to-br from-surface-hover via-surface to-abyss p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h4
          id={`${idPrefix}-counterexamples`}
          className="flex items-center gap-2 text-xs tracking-[0.2em] text-bone/80 uppercase"
        >
          <Bug size={14} aria-hidden="true" className="text-spectral" />
          Counterexamples the tests caught
        </h4>
        <p className="text-xs text-bone/70">
          {found} found, {repaired} repaired
        </p>
      </div>
      <p className="mt-2 text-sm text-bone/70">
        Inputs where the old and the new code gave different answers. A repaired one was fixed and
        tested again.
      </p>
      {items.length === 0 ? (
        <p className="mt-4 rounded-lg border border-moss bg-abyss/50 p-3 text-sm text-bone/80">
          None. The old and the new code never disagreed.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {items.map((c, i) => (
            <Counterexample key={i} {...c} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** A report section's heading: a small coloured label over the title, centered when `centered`. */
export function ReportHeader({ Icon, eyebrow, eyebrowTone, titleId, title, centered = false }) {
  return (
    <>
      <p
        className={`flex items-center gap-2 text-xs tracking-[0.25em] uppercase ${centered ? 'justify-center' : ''} ${eyebrowTone}`}
      >
        <Icon size={14} aria-hidden="true" />
        {eyebrow}
      </p>
      <h3 id={titleId} className={`mt-3 text-3xl text-bone ${centered ? 'text-center' : ''}`}>
        {title}
      </h3>
    </>
  );
}

/**
 * One row of the report: a heading with a short description on the left and its card on the right
 * (stacked on small screens). The text and the card are the row's children, so both fade up
 * together when the row scrolls into view (when the page gives the row a `rowRef`).
 */
export function ReportRow({
  rowRef,
  Icon,
  eyebrow,
  eyebrowTone,
  titleId,
  title,
  text,
  extra = null,
  children,
}) {
  return (
    <div
      ref={rowRef}
      className="relative grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12"
    >
      <div className={`min-w-0 ${REVEAL_EASE}`}>
        <ReportHeader
          Icon={Icon}
          eyebrow={eyebrow}
          eyebrowTone={eyebrowTone}
          titleId={titleId}
          title={title}
        />
        <p className="mt-3 max-w-md text-bone/75">{text}</p>
        {/* More under the description, still in the left column (the counterexamples card). */}
        {extra && <div className="mt-8">{extra}</div>}
      </div>
      {children}
    </div>
  );
}

// The two rows' headings and descriptions, the same wherever the report is shown.
export const TOMBSTONE_ROW = {
  Icon: Skull,
  eyebrow: 'What died and why',
  eyebrowTone: 'text-danger',
  title: 'Tombstone record',
  text: 'It names the project, says when it died and what killed it, and lists each obsolete API the autopsy found, with its file and line.',
};
export const CERTIFICATE_ROW = {
  Icon: ShieldCheck,
  eyebrow: 'What came back',
  eyebrowTone: 'text-spectral',
  title: 'The Birth Certificate',
  text: 'It shows how the reborn code held up against the original: the Equivalence Score, how each unit came out, and every counterexample the tests caught.',
};
