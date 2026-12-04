import { useEffect, useRef, useState } from 'react';

const LEVEL_STYLE = {
  info: 'text-bone',
  warn: 'text-primary',
  error: 'text-red-400',
};

const NEAR_BOTTOM_PX = 24;

function formatTs(ts) {
  if (ts === undefined || ts === null || ts === '') return '';
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(11, 19);
}

/**
 * Scrollable monospace log of SSE events `{stage, level, message, progress, ts}`
 * (the `events` array returned by `useSSE`). Messages render as plain text.
 * Auto-scrolls only while the user is at the bottom; scrolling up pauses it and
 * a "Jump to latest" button resumes.
 */
export default function IncantationLog({ events = [], status, className = '' }) {
  const scroller = useRef(null);
  const stick = useRef(true);
  const [paused, setPaused] = useState(false);

  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM_PX;
    stick.current = atBottom;
    setPaused(!atBottom);
  }

  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [events.length]);

  function jump() {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
    stick.current = true;
    setPaused(false);
  }

  return (
    <section aria-label="Incantation log" className={`relative ${className}`}>
      {status && status !== 'open' && status !== 'idle' && (
        <p className="mb-1 font-mono text-xs text-primary">
          {status === 'closed' ? 'Connection closed' : 'Reconnecting to the spirits…'}
        </p>
      )}
      <div
        ref={scroller}
        onScroll={onScroll}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label="Incantation log entries"
        tabIndex={0}
        className="h-64 overflow-y-auto rounded-sm border border-moss bg-crypt p-3 font-mono text-xs sm:text-sm focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
      >
        {events.length === 0 ? (
          <p className="text-bone/70">The pumpkins are quiet…</p>
        ) : (
          <ul className="space-y-1">
            {events.map((ev, i) => {
              const level = LEVEL_STYLE[ev?.level] ? ev.level : 'info';
              const time = formatTs(ev?.ts);
              return (
                <li
                  // eslint-disable-next-line react/no-array-index-key
                  key={i}
                  data-level={level}
                  className={`break-words ${LEVEL_STYLE[level]}`}
                >
                  {time && <span className="mr-2 text-bone/60">{time}</span>}
                  {ev?.stage && <span className="mr-2 text-spectral">[{ev.stage}]</span>}
                  {level !== 'info' && <span className="mr-1 font-bold uppercase">{level}:</span>}
                  <span>{String(ev?.message ?? '')}</span>
                  {typeof ev?.progress === 'number' && (
                    <span className="ml-2 text-bone/60">{ev.progress}%</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {paused && (
        <button
          type="button"
          onClick={jump}
          className="absolute bottom-3 right-5 rounded-sm border border-spectral bg-crypt px-2 py-1 text-xs text-spectral hover:bg-spectral hover:text-crypt focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
        >
          Jump to latest
        </button>
      )}
    </section>
  );
}
