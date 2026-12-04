import { useRef } from 'react';
import { ArrowDown } from 'lucide-react';
import { REVEAL_EASE, useScrollReveal } from '../../hooks/useScrollReveal.js';
import { SECTION_GAP } from './spacing.js';

const STEPS = [
  ['Summon', 'Point us at a GitHub repo, a .zip, or a demo corpse.'],
  ['Autopsy', 'Static analysis and the Coroner write a Behavior Spec you can edit.'],
  ['Resurrect', 'The Necromancer generates modern code from the approved spec.'],
  ['Verify', 'Legacy and modern code are run side by side in a sealed sandbox.'],
  ['Tombstone', 'Get a public report with an Equivalence Score and counterexamples.'],
];

// Who does each step and what it hands on to the next one (shown in the step index).
const META = {
  Summon: { actor: 'You', output: 'The project source' },
  Autopsy: { actor: 'The Coroner', output: 'A Behavior Spec' },
  Resurrect: { actor: 'The Necromancer', output: 'Modern code' },
  Verify: { actor: 'The Sandbox', output: 'Counterexamples and repairs' },
  Tombstone: { actor: 'Public report', output: 'An Equivalence Score' },
};

/**
 * One step, as a row of the stack: the title (Inter) and the description. The rows touch, and each
 * draws its own border and background, so the stack is built row by row as they appear. A round
 * down-arrow straddles the line under the row and points to the next step. The last step has none
 * and is a little brighter, as the payoff.
 *
 * `layer` stacks earlier rows above later ones. A moving row has its own stacking context, and
 * without this the next row would paint over the lower half of this row's arrow.
 */
function Step({ name, text, first, last, layer }) {
  const frame = last ? 'rounded-b-xl border border-bone/30 bg-bone/10' : 'border-x border-t border-bone/15 bg-bone/5';
  return (
    <li
      style={{ zIndex: layer }}
      className={`relative hover:bg-bone/15 ${REVEAL_EASE} ${frame} ${first ? 'rounded-t-xl' : ''}`}
    >
      <div className="px-5 py-8 md:px-6">
        <h3 className="font-body text-lg tracking-wide text-bone/90">{name}</h3>
        <p className="mt-2 max-w-xl text-sm text-bone/60 tracking-wide">{text}</p>
      </div>
      {!last && (
        <span
          aria-hidden="true"
          className="absolute -bottom-6 left-1/2 z-10 flex size-10 -translate-x-1/2 items-center justify-center rounded-full border border-bone/30 bg-crypt text-bone"
        >
          <ArrowDown size={20} />
        </span>
      )}
    </li>
  );
}

// The dashed line under each index step: 6px dashes with 6px gaps, in bone, that fade out towards
// the right-hand end. (A border can't fade along its length, so the line is its own 1px element.)
const FADE_OUT = 'linear-gradient(to right, black 0%, black 35%, transparent 100%)';
const dashedFadeStyle = {
  backgroundImage:
    'repeating-linear-gradient(to right, rgba(237, 242, 234, 0.4) 0 6px, transparent 6px 12px)',
  maskImage: FADE_OUT,
  WebkitMaskImage: FADE_OUT,
};

/**
 * The index of the five steps: the step number in a square, the name, and under it who does the
 * step and what it produces ("Done by … | Produces …"). A dashed line that fades out at its end
 * separates the steps, except after the last one. The last step is filled in, like its card is
 * brighter.
 */
function StepIndex({ listRef }) {
  return (
    <ol ref={listRef} className="relative mt-8 space-y-4">
      {STEPS.map(([name], i) => {
        const last = i === STEPS.length - 1;
        const meta = META[name];
        return (
          <li
            key={name}
            className={`relative flex items-start space-x-6 pb-4 last:pb-0 ${REVEAL_EASE}`}
          >
            <span
              className={`flex shrink-0 items-center justify-center rounded-md font-mono text-2xl font-semibold border-bone/40 text-bone tracking-widest`}
            >
              {String(i + 1).padStart(2, "0")}
            </span>
            <div>
              <span
                className={`block font-body text-lg uppercase tracking-wider ${last ? "text-bone" : "text-bone/80"}`}
              >
                {name}
              </span>
              <p className="mt-2 flex flex-wrap items-center gap-x-3 text-xs text-bone/55">
                <span>
                  Done by{" "}
                  <strong className="font-semibold text-bone">
                    {meta.actor}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-bone/30">
                  |
                </span>
                <span>
                  Produces{" "}
                  <strong className="font-semibold text-bone">
                    {meta.output}
                  </strong>
                </span>
              </p>
            </div>
            {!last && (
              <span
                aria-hidden="true"
                style={dashedFadeStyle}
                className="absolute inset-x-0 bottom-0 h-px"
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

// Two halves. Left: the header, the description and the step index (pinned while you scroll through
// the cards on wide screens). Right: the five steps stacked on top of each other, each fading up
// onto the stack as it scrolls into view. Bone-coloured throughout.
export default function RitualSteps() {
  const listRef = useRef(null);
  const indexRef = useRef(null);
  useScrollReveal(listRef, 'y'); // the cards rise into place
  useScrollReveal(indexRef, 'x'); // the step index slides in from the left
  return (
    <section aria-labelledby="ritual-title" className={SECTION_GAP}>
      <div className="grid gap-12 lg:grid-cols-2 lg:items-start lg:gap-16">
        <div className="lg:sticky lg:top-28">
          <h2 id="ritual-title" className="text-4xl text-bone">
            How the ritual works
          </h2>
          <p className="mt-4 max-w-xl text-bone/80">
            Each step hands its result to the next, so you can see how an
            abandoned project comes back and what proves it works.
          </p>

          <p className="mt-10">
            <span className="flex-wrap items-center gap-2 text-sm tracking-[0.25em] text-bone/60 uppercase">
              5 steps from dead to proven
            </span>
          </p>

          <StepIndex listRef={indexRef} />
        </div>
        <ol ref={listRef} className="relative">
          {STEPS.map(([name, text], i) => (
            <Step
              key={name}
              name={name}
              text={text}
              first={i === 0}
              last={i === STEPS.length - 1}
              layer={STEPS.length - i}
            />
          ))}
        </ol>
      </div>
    </section>
  );
}
