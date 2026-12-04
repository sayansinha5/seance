import { RotateCw } from 'lucide-react';
import colorPumpkin from '../../assets/seance_pumpkin_color_sm.png';
import bwPumpkin from '../../assets/seance_pumpkin_bw_sm.png';

// The five steps of the ritual, in order. `blurb` says what is happening while the step runs.
export const STAGES = [
  { key: 'summon', label: 'Summon', blurb: 'The remains are being brought in and unpacked.' },
  { key: 'autopsy', label: 'Autopsy', blurb: 'The Coroner is reading the code and writing the Behavior Spec.' },
  { key: 'resurrect', label: 'Resurrect', blurb: 'The Necromancer is writing modern code from the approved spec.' },
  { key: 'verify', label: 'Verify', blurb: 'The old and new code are run side by side in a sandbox.' },
  { key: 'report', label: 'Report', blurb: 'The Tombstone and Birth Certificate are being written.' },
];

// How each state is said in words (also read aloud), so a state is never shown by colour alone.
const STATE_LABEL = {
  pending: 'Waiting',
  active: 'In progress',
  done: 'Complete',
  failed: 'Failed',
};

const STATE_TEXT = {
  pending: 'text-bone/60',
  active: 'text-spectral',
  done: 'text-primary',
  failed: 'text-danger',
};

/** Map an event/status stage name (e.g. "resurrecting") onto a STAGES key. */
function normalizeStage(name) {
  if (typeof name !== 'string') return null;
  const n = name.toLowerCase();
  const hit = STAGES.find((s) => n.startsWith(s.key.slice(0, 6)));
  return hit ? hit.key : null;
}

/**
 * Derive step states from an SSE event list `{stage, level, message, progress}`.
 * A stage with an error event is failed; a stage with progress >= 100 is done;
 * the latest stage seen is active unless done/failed; earlier stages are done.
 * @returns {{ states: Record<string,string>, progress: number, error: string|null,
 *            failedStage: string|null }}
 */
export function deriveStageStates(events = []) {
  const states = Object.fromEntries(STAGES.map((s) => [s.key, 'pending']));
  let latest = -1;
  let progress = 0;
  let error = null;
  let failedStage = null;
  for (const ev of events) {
    const key = normalizeStage(ev?.stage);
    if (!key) continue;
    const idx = STAGES.findIndex((s) => s.key === key);
    if (idx > latest) latest = idx;
    if (ev.level === 'error') {
      states[key] = 'failed';
      failedStage = key;
      error = ev.message ?? 'Stage failed';
    } else if (states[key] !== 'failed') {
      states[key] = typeof ev.progress === 'number' && ev.progress >= 100 ? 'done' : 'active';
      if (failedStage === key) failedStage = null;
    }
    if (typeof ev.progress === 'number') progress = ev.progress;
  }
  for (let i = 0; i < latest; i += 1) {
    if (states[STAGES[i].key] === 'active') states[STAGES[i].key] = 'done';
  }
  return { states, progress, error, failedStage };
}

const clamp = (n) => (Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 0);

const SIZE = { md: 'size-12 sm:size-16', lg: 'size-20' };

/**
 * One pumpkin for one state:
 *   pending: black-and-white, no glow          active: colour, glow pulsing
 *   done: colour, steady glow                  failed: black-and-white, red glow
 * Decorative: the step's name and state are always written next to it.
 */
export function Pumpkin({ state = 'pending', size = 'md' }) {
  const lit = state === 'active' || state === 'done';
  return (
    <span
      aria-hidden="true"
      data-testid="pumpkin"
      data-state={state}
      data-lit={lit ? 'true' : 'false'}
      className={`pumpkin pumpkin-${state} ${SIZE[size]}`}
    >
      {state !== 'pending' && <span className="pumpkin-halo" />}
      <img
        src={lit ? colorPumpkin : bwPumpkin}
        alt=""
        width="64"
        height="64"
        decoding="async"
        className="pumpkin-img"
      />
    </span>
  );
}

/**
 * How far the line behind the pumpkins is filled, 0 to 1. The line runs from the first pumpkin's
 * centre to the last one's. It reaches a pumpkin once the step before it is done, and fills toward
 * the running step as that step's progress grows.
 */
function fillRatio(stateOf, progress) {
  const idx = STAGES.findIndex((s) => stateOf(s.key) !== 'done');
  if (idx === -1) return 1;
  const gaps = STAGES.length - 1;
  if (stateOf(STAGES[idx].key) === 'active') {
    const p = typeof progress === 'number' && Number.isFinite(progress) ? clamp(progress) / 100 : 0.5;
    return Math.max(0, (idx - 1 + p) / gaps);
  }
  return Math.max(0, (idx - 1) / gaps);
}

/**
 * The ritual as five pumpkins, one per step.
 * Props:
 *  - states: { summon|autopsy|resurrect|verify|report: 'pending'|'active'|'done'|'failed' }
 *  - progress: 0-100 progress of the running step (optional)
 *  - error: message shown when a step failed
 *  - onRetry: () => void; shows a Retry button when a step failed
 */
export default function PumpkinProgress({ states = {}, progress, error, onRetry }) {
  const stateOf = (key) => (STATE_LABEL[states[key]] ? states[key] : 'pending');
  const failed = STAGES.find((s) => stateOf(s.key) === 'failed');
  const active = STAGES.find((s) => stateOf(s.key) === 'active');
  const doneCount = STAGES.filter((s) => stateOf(s.key) === 'done').length;
  const allDone = doneCount === STAGES.length;
  const hasProgress = typeof progress === 'number' && Number.isFinite(progress);
  const pct = clamp(
    active && hasProgress
      ? (doneCount * 100 + clamp(progress)) / STAGES.length
      : (doneCount * 100) / STAGES.length,
  );
  const text = failed
    ? `${failed.label} failed`
    : active
      ? `${active.label} in progress`
      : allDone
        ? 'Ritual complete'
        : 'Waiting to begin';
  const caption = failed
    ? null
    : active
      ? active.blurb
      : allDone
        ? 'The ritual is complete. The dead project walks again.'
        : 'Nothing is running. Your next step is below.';
  const fill = Math.round(fillRatio(stateOf, hasProgress ? progress : undefined) * 1000) / 10;

  return (
    <section
      aria-labelledby="ritual-title"
      className="rounded-2xl border border-bone/15 bg-linear-to-b from-surface-hover to-surface p-5 shadow-[0_0_48px_-30px_rgba(163,217,119,0.5)] sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="ritual-title" className="font-body text-lg font-semibold text-bone">
          The ritual
        </h2>
        <p className={`text-sm ${failed ? 'text-danger' : 'text-bone/75'}`}>
          {text} <span aria-hidden="true">·</span> <span className="font-mono">{pct}%</span>
        </p>
      </div>

      <div className="relative mt-6">
        {/* The line behind the pumpkins, filled up to the running step. It is the progress bar. */}
        <div
          role="progressbar"
          aria-label="Ritual progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-valuetext={`${text}, ${pct}% overall`}
          className="absolute top-6 right-[10%] left-[10%] h-1 -translate-y-1/2 rounded-full bg-moss/70 sm:top-8"
        >
          <div
            className="h-full rounded-full bg-linear-to-r from-primary to-spectral shadow-[0_0_10px_rgba(163,217,119,0.6)] transition-[width] duration-700"
            style={{ width: `${fill}%` }}
          />
        </div>

        <ol className="relative grid grid-cols-5">
          {STAGES.map((s, i) => {
            const st = stateOf(s.key);
            return (
              <li
                key={s.key}
                data-stage={s.key}
                data-state={st}
                aria-current={st === 'active' ? 'step' : undefined}
                className="flex min-w-0 flex-col items-center text-center"
              >
                <Pumpkin state={st} />
                <span
                  className={`mt-2 text-xs font-medium sm:text-sm ${st === 'pending' ? 'text-bone/70' : 'text-bone'}`}
                >
                  <span className="sr-only">{`Step ${i + 1}: `}</span>
                  {s.label}
                  <span className="sr-only">{`, ${STATE_LABEL[st]}`}</span>
                </span>
                <span
                  aria-hidden="true"
                  className={`mt-0.5 hidden text-xs sm:block ${STATE_TEXT[st]}`}
                >
                  {STATE_LABEL[st]}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      {caption && <p className="mt-5 text-center text-sm text-bone/80">{caption}</p>}

      <p className="sr-only" role="status">
        {text}
      </p>

      {failed && (
        <div role="alert" className="mt-5 rounded-xl border border-danger-border bg-danger-bg p-4 text-sm">
          <p className="font-medium text-bone">{failed.label} failed.</p>
          <p className="mt-1 text-bone/85">{error || 'The ritual could not continue.'}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-primary px-3 py-1.5 text-primary hover:bg-primary hover:text-primary-foreground focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
            >
              <RotateCw size={14} aria-hidden="true" />
              Retry
            </button>
          )}
        </div>
      )}
    </section>
  );
}
