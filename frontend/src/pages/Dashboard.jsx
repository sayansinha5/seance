import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Flame, RotateCw, Skull, Sparkles, WandSparkles } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import StatusBadge, { statusGroup } from '../components/StatusBadge.jsx';
import { TypeLogo } from '../components/TechLogo.jsx';
import { formatDate, formatScore, typeLabel } from '../components/summonFormat.js';
import ghostImage from '../../assets/seance_ghost_birthday.png';

// How many of the newest summons the list shows.
const RECENT_COUNT = 5;

/** The numbers for the stat cards, from the list the API returns. */
function summarize(summons) {
  const out = { total: summons.length, resurrected: 0, active: 0, waiting: 0, failed: 0, average: null };
  const scores = [];
  for (const s of summons) {
    out[statusGroup(s.status)] += 1;
    if (statusGroup(s.status) === 'resurrected' && typeof s.equivalence_score === 'number') {
      scores.push(s.equivalence_score);
    }
  }
  if (scores.length) out.average = scores.reduce((a, b) => a + b, 0) / scores.length;
  return out;
}

// The newest first. (The API may list them in any order, so sort by the date they were summoned.)
function newestFirst(summons) {
  return [...summons].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
}

function Stat({ Icon, label, value, note, tone }) {
  return (
    <div className="rounded-xl border border-bone/15 bg-surface/80 p-5">
      <span
        aria-hidden="true"
        className={`flex size-10 items-center justify-center rounded-lg border ${tone}`}
      >
        <Icon size={18} />
      </span>
      <p className="mt-4 font-body text-3xl font-semibold tracking-tight text-bone">
        {value}
      </p>
      <p className="mt-1 text-sm text-bone/80">{label}</p>
      {note && <p className="mt-0.5 text-xs text-bone/60">{note}</p>}
    </div>
  );
}

/**
 * The page you land on after signing in: a welcome, the numbers for your graveyard at a glance, and
 * your newest summons with a way to carry on with each.
 */
export default function Dashboard() {
  const { user } = useAuth();
  const [state, setState] = useState({ loading: true, error: null, summons: [] });

  const load = useCallback(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    api
      .get('/api/summons')
      .then((list) => {
        if (!cancelled) setState({ loading: false, error: null, summons: Array.isArray(list) ? list : [] });
      })
      .catch((e) => {
        if (!cancelled) {
          setState({ loading: false, error: (e && e.message) || 'Could not load your summons.', summons: [] });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => load(), [load]);

  const { loading, error, summons } = state;
  const stats = useMemo(() => summarize(summons), [summons]);
  const recent = useMemo(() => newestFirst(summons).slice(0, RECENT_COUNT), [summons]);
  const name = user?.first_name;

  return (
    <section aria-labelledby="dashboard-heading" className="space-y-8">
      {/* Welcome, with the main action. */}
      <header className="relative overflow-hidden rounded-2xl border border-bone/15 bg-linear-to-br from-primary/15 via-surface to-abyss p-6 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 -right-10 size-72 bg-[radial-gradient(closest-side,rgba(188,235,148,0.18),transparent)]"
        />
        <img
          src={ghostImage}
          alt=""
          width="1024"
          height="1024"
          loading="lazy"
          decoding="async"
          className="pointer-events-none absolute right-4 bottom-0 hidden h-auto w-40 translate-y-3 drop-shadow-[0_10px_24px_rgba(0,0,0,0.6)] select-none sm:block"
        />
        <div className="relative max-w-xl">
          {/* The top bar already names this page, so the page's own h1 is hidden from view (screen
              readers still get it). The welcome is the first thing you see. */}
          <h1 id="dashboard-heading" className="sr-only">
            Dashboard
          </h1>
          <p className="font-display text-3xl text-bone">
            {name ? `Welcome back, ${name}` : 'Welcome back'}
          </p>
          <p className="mt-3 text-bone/80">
            Your séance at a glance: what you have raised, what is still on the table, and what you can
            call forth next.
          </p>
          <Link
            to="/summon"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 font-semibold text-primary-foreground shadow-[0_0_24px_rgba(163,217,119,0.25)] hover:bg-primary-hover active:bg-primary-active focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral focus-visible:ring-offset-2 focus-visible:ring-offset-crypt"
          >
            <WandSparkles size={16} aria-hidden="true" />
            Summon a dead project
          </Link>
        </div>
      </header>

      {loading && (
        <p role="status" className="text-bone/80">
          Counting your tombstones…
        </p>
      )}

      {!loading && error && (
        <div role="alert" className="rounded-xl border border-danger-border bg-danger-bg p-5">
          <p className="text-bone">{error}</p>
          <button
            type="button"
            onClick={load}
            className="mt-3 inline-flex items-center gap-2 rounded-lg border border-spectral px-3 py-1.5 text-sm text-spectral hover:border-primary hover:text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
          >
            <RotateCw size={14} aria-hidden="true" />
            Try again
          </button>
        </div>
      )}

      {!loading && !error && (
        <>
          <section aria-label="Your numbers" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Stat
              Icon={Skull}
              label="Summoned"
              value={stats.total}
              tone="border-bone/25 text-bone/80"
            />
            <Stat
              Icon={Sparkles}
              label="Resurrected"
              value={stats.resurrected}
              note={stats.average === null ? 'No score yet' : `Average equivalence ${formatScore(stats.average)}`}
              tone="border-primary/50 bg-primary/10 text-primary"
            />
            <Stat
              Icon={Flame}
              label="In progress"
              value={stats.active + stats.waiting}
              note={stats.waiting ? `${stats.waiting} waiting for you` : null}
              tone="border-warning-border bg-warning-bg text-warning"
            />
            <Stat
              Icon={Skull}
              label="Failed"
              value={stats.failed}
              tone="border-danger-border bg-danger-bg text-danger"
            />
          </section>

          <section aria-labelledby="recent-heading">
            <div className="flex items-end justify-between gap-4">
              <h2 id="recent-heading" className="font-display text-2xl text-bone">
                Recent summons
              </h2>
              {summons.length > 0 && (
                <Link
                  to="/graveyard"
                  className="inline-flex items-center gap-1.5 rounded-sm text-sm text-spectral hover:text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                >
                  View the graveyard
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              )}
            </div>

            {recent.length === 0 ? (
              <p
                className="mt-4 rounded-xl border border-dashed border-bone/25 bg-surface/60 p-6 text-bone/80"
              >
                Nothing has been summoned yet. Start with a GitHub repository, a zip, or one of the
                famous dead projects.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-bone/10 overflow-hidden rounded-xl border border-bone/15 bg-surface/70">
                {recent.map((s) => {
                  return (
                    <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5">
                      <TypeLogo type={s.legacy_type} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-bone">{s.name}</p>
                        <p className="text-xs text-bone/65">
                          {typeLabel(s.legacy_type)} · summoned{' '}
                          <time dateTime={s.created_at}>{formatDate(s.created_at)}</time>
                        </p>
                      </div>
                      <StatusBadge status={s.status} />
                      <Link
                        to={`/summons/${s.id}`}
                        aria-label={`Open ${s.name}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-bone/25 px-3 py-1.5 text-sm text-bone hover:border-spectral hover:text-spectral focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
                      >
                        Open
                        <ArrowRight size={14} aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </section>
  );
}
