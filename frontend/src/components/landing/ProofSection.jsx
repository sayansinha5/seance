import { useId, useRef } from 'react';
import mirrorGhostImage from '../../../assets/seance_ghost_in_mirror.png';
import { REVEAL_EASE, useScrollProgressVar, useScrollReveal } from '../../hooks/useScrollReveal.js';
import { SECTION_GAP } from './spacing.js';
import { APP_NAME } from '../../config/app.js';
import {
  Bug,
  Check,
  FileCode,
  Ghost,
  GitCompare,
  RotateCw,
  ShieldCheck,
  Shuffle,
  Skull,
  Sparkles,
  X,
} from 'lucide-react';

// ---------------------------------------------------------------------------------------------
// Example: the same function, before and after resurrection. The modern version differs on the
// highlighted lines. The `/` -> `//` change is the one a naive port gets wrong, and it is the
// counterexample the test run finds below.
// ---------------------------------------------------------------------------------------------
const LEGACY_LINES = [
  { code: 'def average(scores):' },
  { code: '    total = 0' },
  { code: '    for name, score in scores.iteritems():', change: 'removed' },
  { code: '        total += score' },
  { code: '    print "average:", total / len(scores)', change: 'removed' },
  { code: '    return total / len(scores)', change: 'removed' },
];

const MODERN_LINES = [
  { code: 'def average(scores):' },
  { code: '    total = 0' },
  { code: '    for name, score in scores.items():', change: 'added' },
  { code: '        total += score' },
  { code: '    print("average:", total // len(scores))', change: 'added' },
  { code: '    return total // len(scores)', change: 'added' },
  { code: '    # repaired: integer division, as in Python 2', change: 'added' },
];

// ---------------------------------------------------------------------------------------------
// A tiny Python tokenizer, enough to colour the snippets above (no dependency). Python 2's
// `print "x"` is a statement, so it is coloured as a keyword; Python 3's `print(...)` as a builtin.
// ---------------------------------------------------------------------------------------------
const KEYWORDS = new Set([
  'def', 'for', 'in', 'return', 'if', 'else', 'elif', 'import', 'from', 'as', 'class', 'while',
  'with', 'not', 'and', 'or', 'is', 'lambda', 'pass', 'True', 'False', 'None',
]);
const BUILTINS = new Set([
  'len', 'sum', 'range', 'dict', 'list', 'str', 'int', 'float', 'open', 'sorted', 'enumerate',
  'zip', 'map', 'filter', 'min', 'max', 'abs', 'round',
]);

function tokenize(line) {
  const tokens = [];
  const re =
    /(#.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\d+(?:\.\d+)?)|([A-Za-z_]\w*)|(\s+)|(\/\/|[+\-*/%=<>!]=?|.)/g;
  let prevWord = null;
  let m;
  while ((m = re.exec(line)) !== null) {
    const text = m[0];
    let type = 'plain';
    if (m[1]) type = 'com';
    else if (m[2]) type = 'str';
    else if (m[3]) type = 'num';
    else if (m[4]) {
      const rest = line.slice(re.lastIndex).trimStart();
      if (text === 'print') type = rest.startsWith('(') ? 'builtin' : 'kw';
      else if (KEYWORDS.has(text)) type = 'kw';
      else if (BUILTINS.has(text)) type = 'builtin';
      else if (prevWord === 'def' || rest.startsWith('(')) type = 'fn';
    } else if (m[6] && /^[+\-*/%=<>!]/.test(text)) type = 'op';
    if (!m[5]) prevWord = m[4] ? text : null;
    tokens.push({ type, text });
  }
  return tokens;
}

// Dracula palette (draculatheme.com).
const TOKEN_CLASS = {
  kw: 'text-[#ff79c6]',
  op: 'text-[#ff79c6]',
  fn: 'text-[#50fa7b]',
  builtin: 'text-[#8be9fd] italic',
  str: 'text-[#f1fa8c]',
  num: 'text-[#bd93f9]',
  com: 'text-[#6272a4] italic',
  plain: 'text-[#f8f8f2]',
};

// The highlight behind a changed line: red for a removed line, green for an added one. It is its
// own layer so it can fade in on its own.
const LINE_STYLE = {
  removed: 'bg-[#ff5555]/10 shadow-[inset_3px_0_0_#ff5555]',
  added: 'bg-[#50fa7b]/10 shadow-[inset_3px_0_0_#50fa7b]',
};

// The highlights wipe in from the left, red first and then green, in the direction of the arrow
// between the two editors. `--hl` is the "Resurrected and Verified" section's scroll progress
// (0 to 1): it stays 0 until the section's top edge is 38% of the way up the screen, then rises over a further 60% of a screen
// (see useScrollProgressVar). A highlight grows from nothing to its full width over a 0.26 slice of
// that: the removed (red) lines go first, the added (green) lines start at the half way point, and
// within each colour the k-th changed line starts 0.08 after the one before it. The last green line
// finishes at exactly 1. The width is `scale-x` from the left edge (`origin-left`), clamped to 0..1.
// Where nothing sets `--hl` (reduced motion), `var(--hl, 1)` shows every highlight in full.
// (Written out in full so Tailwind can see each class.)
const SWEEP = {
  removed: [
    'scale-x-[clamp(0,calc((var(--hl,1)_-_0)_/_0.26),1)]',
    'scale-x-[clamp(0,calc((var(--hl,1)_-_0.08)_/_0.26),1)]',
    'scale-x-[clamp(0,calc((var(--hl,1)_-_0.16)_/_0.26),1)]',
  ],
  added: [
    'scale-x-[clamp(0,calc((var(--hl,1)_-_0.5)_/_0.26),1)]',
    'scale-x-[clamp(0,calc((var(--hl,1)_-_0.58)_/_0.26),1)]',
    'scale-x-[clamp(0,calc((var(--hl,1)_-_0.66)_/_0.26),1)]',
    'scale-x-[clamp(0,calc((var(--hl,1)_-_0.74)_/_0.26),1)]',
  ],
};
// The +/- marker fades in on the same schedule.
const MARK_FADE = {
  removed: [
    'opacity-[calc((var(--hl,1)_-_0)_/_0.26)]',
    'opacity-[calc((var(--hl,1)_-_0.08)_/_0.26)]',
    'opacity-[calc((var(--hl,1)_-_0.16)_/_0.26)]',
  ],
  added: [
    'opacity-[calc((var(--hl,1)_-_0.5)_/_0.26)]',
    'opacity-[calc((var(--hl,1)_-_0.58)_/_0.26)]',
    'opacity-[calc((var(--hl,1)_-_0.66)_/_0.26)]',
    'opacity-[calc((var(--hl,1)_-_0.74)_/_0.26)]',
  ],
};
const pick = (table, change, k) => table[change][Math.min(k, table[change].length - 1)];
const MARKER = { removed: '\u2212', added: '+' };
const MARKER_CLASS = { removed: 'text-[#ff5555]', added: 'text-[#50fa7b]' };

// The three window dots: one solid, muted slate grey (#5d627a), in tune with the editor's chrome
// and dark enough not to draw the eye. Their size is set
// explicitly (12 x 12 and `flex: none`) so no flex rule can squeeze one narrower than it is tall.
const DOT_COUNT = 3;
const dotStyle = { width: 12, height: 12, flex: 'none', borderRadius: '50%' };

/**
 * A Dracula-themed code editor window. The top bar is a VS Code tab strip: the open file is an
 * active tab (file icon, name, close mark) that runs into the editor below it, with the window dots
 * at the right-hand end. Then come the line numbers and the highlighted changed lines.
 */
function CodeEditor({ filename, lines }) {
  return (
    <div className="overflow-hidden rounded-lg border border-[#44475a] bg-[#282a36] shadow-lg">
      <div className="flex items-stretch justify-between border-b border-[#44475a] bg-[#21222c]">
        <div
          className="relative -mb-px flex items-center gap-2 border-t-2 border-r border-t-[#bd93f9] border-r-[#44475a] bg-[#282a36] py-2 pr-2 pl-3"
        >
          <FileCode size={14} aria-hidden="true" className="shrink-0 text-[#8be9fd]" />
          <span className="font-mono text-xs text-[#f8f8f2]">{filename}</span>
          <X size={12} aria-hidden="true" className="ml-1 shrink-0 text-[#6272a4]" />
        </div>
        <span aria-hidden="true" className="flex shrink-0 items-center gap-1.5 pr-3">
          {Array.from({ length: DOT_COUNT }, (_, i) => (
            <span key={i} style={dotStyle} className="block shrink-0 rounded-full bg-gray-700" />
          ))}
        </span>
      </div>
      <pre className="overflow-x-auto py-3 font-mono text-[13px] leading-6">
        <code className="block min-w-max">
          {lines.map((line, i) => {
            // Which changed line this is (0, 1, 2 ...): each wipes in a little after the one before.
            const k = line.change ? lines.slice(0, i).filter((l) => l.change).length : -1;
            const sweep = line.change ? pick(SWEEP, line.change, k) : '';
            const markFade = line.change ? pick(MARK_FADE, line.change, k) : '';
            return (
              <span key={i} className="relative grid grid-cols-[2.5rem_1.25rem_1fr]">
                {line.change && (
                  <span
                    aria-hidden="true"
                    data-change={line.change}
                    className={`pointer-events-none absolute inset-0 origin-left ${LINE_STYLE[line.change]} ${sweep}`}
                  />
                )}
                <span aria-hidden="true" className="relative select-none pr-3 text-right text-[#6272a4]">
                  {i + 1}
                </span>
                <span
                  aria-hidden="true"
                  className={`relative select-none text-center ${line.change ? `${MARKER_CLASS[line.change]} ${markFade}` : ''}`}
                >
                  {line.change ? MARKER[line.change] : ''}
                </span>
                <span className="relative whitespace-pre pr-4">
                  {line.change && (
                    <span className="sr-only">{line.change === 'removed' ? 'Removed: ' : 'Added: '}</span>
                  )}
                  {tokenize(line.code).map((t, j) => (
                    <span key={j} className={TOKEN_CLASS[t.type]}>
                      {t.text}
                    </span>
                  ))}
                </span>
              </span>
            );
          })}
        </code>
      </pre>
    </div>
  );
}

// Green gradient arrow pointing down from the Legacy card to the Modern card. The gradient uses
// userSpaceOnUse because a perfectly vertical stroke has a zero-width bounding box, which would
// make the default objectBoundingBox gradient disappear.
function FlowArrow() {
  const gradientId = useId();
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="48"
      height="64"
      viewBox="0 0 24 32"
      fill="none"
      style={{ filter: 'drop-shadow(0 0 6px rgba(163, 217, 119, 0.5))' }}
    >
      <defs>
        <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2="30">
          <stop offset="0%" stopColor="#BCEB94" />
          <stop offset="100%" stopColor="#7FB356" />
        </linearGradient>
      </defs>
      <path
        d="M12 3v25M4 20l8 8 8-8"
        stroke={`url(#${gradientId})`}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Value({ children, tone }) {
  const color = tone === 'bad' ? 'text-red-400' : 'text-primary';
  return <code className={`rounded-sm bg-black/40 px-1.5 py-0.5 font-mono text-sm ${color}`}>{children}</code>;
}

// A bullet with an icon. `tone` colours the icon tile.
const BULLET_TONE = {
  bad: 'bg-red-400/15 text-red-400',
  good: 'bg-primary/15 text-primary',
  info: 'bg-spectral/15 text-spectral',
};

function Bullet({ icon: Icon, tone = 'info', className = '', children }) {
  return (
    <li className={`flex items-start gap-3 ${className}`}>
      <span
        aria-hidden="true"
        className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md ${BULLET_TONE[tone]}`}
      >
        <Icon size={14} />
      </span>
      <span className="text-bone/85">{children}</span>
    </li>
  );
}

// What the differential test run found for the example above. The card titles are Inter
// (font-body) instead of the display face used by other headings.
// One card of the verdict list: a small icon beside the title (Inter, font-body), then bullets.
function VerdictCard({ title, icon: Icon, className, iconClass, children }) {
  return (
    <li className={`rounded-lg border bg-linear-to-br to-transparent p-4 ${REVEAL_EASE} ${className}`}>
      <h3 className="flex items-center gap-2 font-body text-lg font-semibold text-bone">
        <Icon size={18} aria-hidden="true" className={iconClass} />
        {title}
      </h3>
      {children}
    </li>
  );
}

function Verdict({ listRef }) {
  return (
    <ol ref={listRef} className="relative mt-4 space-y-4">
      <VerdictCard
        title="Naive port diverges"
        icon={Bug}
        className="border-blood/70 from-blood/50"
        iconClass="text-red-400"
      >
        <ul className="mt-3 space-y-2 text-sm">
          <Bullet icon={X} tone="bad">
            Input <code className="font-mono text-bone">average({'{"ada": 7, "bob": 2}'})</code>
          </Bullet>
          <Bullet icon={Check} tone="info">
            Legacy returns <Value>4</Value>
          </Bullet>
          <Bullet icon={Skull} tone="bad">
            A plain Python 3 port returns <Value tone="bad">4.5</Value>. The behavior died in
            translation.
          </Bullet>
        </ul>
      </VerdictCard>
      <VerdictCard
        title={`${APP_NAME} repairs it`}
        icon={RotateCw}
        className="border-moss from-moss/80"
        iconClass="text-spectral"
      >
        <ul className="mt-3 space-y-2 text-sm">
          <Bullet icon={Bug} tone="bad">
            The input is shrunk to a minimal counterexample
          </Bullet>
          <Bullet icon={RotateCw} tone="info">
            Integer division changed meaning between Python 2 and Python 3
          </Bullet>
          <Bullet icon={Sparkles} tone="good">
            The repair loop turns <Value>/</Value> into <Value>//</Value> and tests again
          </Bullet>
        </ul>
      </VerdictCard>
      <VerdictCard
        title="Re-verified"
        icon={Check}
        className="border-primary/50 from-primary/30"
        iconClass="text-primary"
      >
        <ul className="mt-3 space-y-2 text-sm">
          <Bullet icon={Check} tone="good">
            Legacy returns <Value>4</Value>, modern returns <Value>4</Value>
          </Bullet>
          <Bullet icon={ShieldCheck} tone="good">
            The outputs match on every generated input
          </Bullet>
        </ul>
      </VerdictCard>
    </ol>
  );
}

/**
 * The ghost in the mirror, next to the "Resurrected and Verified" heading. The PNG is 921 x 1152
 * with the picture in its lower right (about x 355 to 845 and y 465 to 1105) and empty space
 * around it, so it is shown in a box shaped like the artwork (49:64) and shifted so that only the
 * artwork shows. The picture is 188% of the box wide (921 / 490) and starts 72.4% (355 / 490) left
 * of it and 72.7% above it. The box fades up into place with the scroll, like the cards below.
 * `listRef` is the wrapper that useScrollReveal watches; the glow opts out of the animation.
 */
function MirrorGhost({ listRef }) {
  return (
    <div
      ref={listRef}
      className="relative justify-self-center md:justify-self-end"
    >
      <div
        aria-hidden="true"
        data-reveal-skip
        className="pointer-events-none absolute top-1/2 left-1/2 size-72 -translate-x-1/2 -translate-y-1/2 bg-[radial-gradient(closest-side,rgba(188,235,148,0.18),transparent)]"
      />
      <div
        className={`relative aspect-[49/64] w-40 overflow-hidden sm:w-48 md:w-52 ${REVEAL_EASE}`}
      >
        <img
          src={mirrorGhostImage}
          alt=""
          width="921"
          height="1152"
          loading="lazy"
          decoding="async"
          className="absolute top-[-72.7%] left-[-72.4%] h-auto w-[188%] max-w-none drop-shadow-[0_8px_20px_rgba(0,0,0,0.55)] select-none"
        />
      </div>
    </div>
  );
}

// Two sections. "Proof, not vibes": two equal halves, top-aligned, with the header, description and
// bullets on the left and the example, step by step, on the right. Below it, "Resurrected and
// Verified": the Legacy and Modern editors side by side, equal width, with the arrow between them.
export default function ProofSection() {
  // The same scroll-linked reveal as "How the ritual works": the bullets on the left slide in from
  // the left one after another, and the example's cards on the right rise into place.
  const pointsRef = useRef(null);
  const cardsRef = useRef(null);
  // "Resurrected and Verified": its heading and description come in from the left, then the code
  // cards fade up, and as each card arrives its changed lines light up (red removed, green added).
  const introRef = useRef(null);
  const codeRef = useRef(null);
  const mirrorRef = useRef(null);
  useScrollReveal(mirrorRef, 'y'); // the ghost in the mirror, beside the heading
  useScrollReveal(pointsRef, 'x');
  useScrollReveal(cardsRef, 'y');
  useScrollReveal(introRef, 'x');
  useScrollReveal(codeRef, 'y');
  // The code highlights wait until this section is 70% scrolled (its top edge 70% of the way up the
  // screen), then wipe in slowly over a further 60% of a screen: red first, then green.
  const resurrectedRef = useRef(null);
  useScrollProgressVar(resurrectedRef, '--hl', { start: 0.38, span: 0.6 });
  return (
    <>
      <section aria-labelledby="proof-title" className={SECTION_GAP}>
        <div className="grid items-start gap-10 lg:grid-cols-2">
          <div>
            <p className="mb-3 flex items-center gap-2 text-sm tracking-[0.25em] text-spectral uppercase">
              <Ghost size={16} aria-hidden="true" />
              Differential testing
            </p>
            <h2 id="proof-title" className="text-4xl text-bone">
              Proof, not vibes
            </h2>
            <p className="mt-4 text-lg text-bone">
              {APP_NAME} does not ask you to trust the model. It checks the proof.
            </p>
            <ul
              ref={pointsRef}
              className="relative mt-5 space-y-3"
            >
              <Bullet icon={Shuffle} tone="info" className={REVEAL_EASE}>
                <strong className="font-semibold text-bone">
                  Same inputs, both sides.
                </strong>{" "}
                The legacy and the resurrected code run on the same generated
                inputs (differential property-based testing).
              </Bullet>
              <Bullet icon={GitCompare} tone="info" className={REVEAL_EASE}>
                <strong className="font-semibold text-bone">
                  Every output is compared
                </strong>{" "}
                against the legacy original.
              </Bullet>
              <Bullet icon={Skull} tone="bad" className={REVEAL_EASE}>
                <strong className="font-semibold text-bone">
                  Any difference counts as a failure.
                </strong>{" "}
                It is shrunk to a minimal counterexample.
              </Bullet>
              <Bullet icon={RotateCw} tone="good" className={REVEAL_EASE}>
                <strong className="font-semibold text-bone">
                  Failures feed a repair loop
                </strong>
                , and the code is tested again.
              </Bullet>
              <Bullet icon={ShieldCheck} tone="good" className={REVEAL_EASE}>
                <strong className="font-semibold text-bone">
                  Matching outputs are the proof.
                </strong>{" "}
                They become the Equivalence Score in the report.
              </Bullet>
            </ul>
          </div>
          <div>
            <p className="text-sm tracking-[0.2em] text-bone/60 uppercase">
              One example, step by step
            </p>
            <Verdict listRef={cardsRef} />
          </div>
        </div>
      </section>
      <section
        ref={resurrectedRef}
        aria-labelledby="resurrected-title"
        className={SECTION_GAP}
      >
        {/* The heading and description on the left, the ghost in the mirror on the right (under the
          text on small screens). */}
        <div
          className="grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:gap-10"
        >
          <div
            ref={introRef}
            className="relative"
          >
            <h2
              id="resurrected-title"
              className={`text-4xl text-bone ${REVEAL_EASE}`}
            >
              Resurrected and Verified
            </h2>
            <p className={`mt-4 max-w-2xl text-bone/80 ${REVEAL_EASE}`}>
              The same function, before and after. The Necromancer rewrites the
              Python 2 original as Python 3 from the approved spec, and the
              highlighted lines show what changed. {APP_NAME} then runs both
              versions on the same generated inputs, and the result counts as
              resurrected only once their outputs match.
            </p>
          </div>
          <MirrorGhost listRef={mirrorRef} />
        </div>
        <div
          ref={codeRef}
          className="relative isolate mt-8 grid items-stretch gap-6 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
        >
          <div
            aria-hidden="true"
            data-reveal-skip
            className="pointer-events-none absolute -right-10 top-1/3 -z-10 size-96 rounded-full bg-primary/10 blur-3xl"
          />
          <div
            className={`rounded-lg border border-blood/70 bg-linear-to-br from-blood/45 to-transparent p-4 shadow-[0_0_32px_rgba(115,34,34,0.35)] ${REVEAL_EASE}`}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-base text-bone">
                Legacy (Python 2)
              </span>
              <span className="flex items-center space-x-2 rounded-full border border-blood pl-1.5 pr-2 py-0.5 text-sm text-red-400 uppercase">
                <Skull size={18} aria-hidden="true" className="text-red-400" />
                <span className="mt-0.5">dead</span>
              </span>
            </div>
            <CodeEditor filename="grades.py" lines={LEGACY_LINES} />
          </div>
          <div className={`flex items-center justify-center ${REVEAL_EASE}`}>
            {/* The arrow points down when the cards are stacked and right when they sit side by side. */}
            <span aria-hidden="true" className="inline-flex lg:-rotate-90">
              <FlowArrow />
            </span>
          </div>
          <div
            className={`rounded-lg border border-primary/50 bg-linear-to-br from-primary/25 to-transparent p-4 shadow-[0_0_32px_rgba(163,217,119,0.18)] ${REVEAL_EASE}`}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-base text-bone">
                Modern (Python 3)
              </span>
              <span className="flex space-x-2 items-center rounded-full border border-primary/60 pl-1.5 pr-2 py-0.5 text-sm text-primary uppercase">
                <Sparkles
                  size={18}
                  aria-hidden="true"
                  className="text-primary"
                />
                <span className="mt-0.5">resurrected</span>
              </span>
            </div>
            <CodeEditor filename="grades.py" lines={MODERN_LINES} />
          </div>
        </div>
      </section>
    </>
  );
}
