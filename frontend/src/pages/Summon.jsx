import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowRight, Ghost } from 'lucide-react';
import { api } from '../api/client.js';
import { APP_NAME } from '../config/app.js';
import OuijaInput from '../components/OuijaInput.jsx';
import { TypeLogo } from '../components/TechLogo.jsx';
import { typeLabel } from '../components/summonFormat.js';

// What happens after the summoning, in order. Shown beside the form so a first-time visitor knows
// what they are starting.
const RITUAL_STEPS = [
  ['Bring it here', 'A public GitHub repository, a .zip archive, or a famous dead project below.'],
  ['Read the autopsy', 'The Coroner explains what the project did and why it died. You can edit it.'],
  ['Approve and resurrect', 'The Necromancer writes modern code from the spec you approved.'],
  ['See the proof', 'Old and new code run side by side, and you get a public report.'],
];

export default function Summon() {
  const navigate = useNavigate();
  const [corpses, setCorpses] = useState([]);
  const [corpsesFailed, setCorpsesFailed] = useState(false);
  const [loadingCorpses, setLoadingCorpses] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const ctrl = new AbortController();
    api
      .get('/api/demo-corpses', { signal: ctrl.signal })
      .then((list) => setCorpses(Array.isArray(list) ? list : []))
      .catch((e) => {
        if (e?.name !== 'AbortError') setCorpsesFailed(true);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoadingCorpses(false);
      });
    return () => ctrl.abort();
  }, []);

  async function summon({ github_url, demo_id, file }) {
    setBusy(true);
    setError(null);
    try {
      let body;
      if (file) {
        body = new FormData();
        body.append('file', file);
      } else {
        body = github_url ? { github_url } : { demo_id };
      }
      const created = await api.post('/api/summons', body);
      navigate(`/summons/${created.id}`);
    } catch (e) {
      setError(e?.message || 'The summoning failed.');
      setBusy(false);
    }
  }

  return (
    <div className="space-y-10">
      <header className="max-w-2xl">
        {/* The top bar already names this page, so its h1 is hidden from view (screen readers still
            get it). */}
        <h1 className="sr-only">Summon</h1>
      </header>

      {/* The two columns are stretched to the same height: the form sets it, and the "What happens
          next" card grows to match (items-stretch is the grid's default; it is written out so it
          stays that way). The error message is under the grid, so it never changes the form's
          height. */}
      <div className="grid items-stretch gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <OuijaInput onSubmit={summon} disabled={busy} />

        {/* What happens next. */}
        <aside
          aria-label="What happens next"
          className="relative flex flex-col overflow-hidden rounded-2xl border border-bone/15 bg-linear-to-b from-primary/10 via-surface/80 to-surface/80 p-5 sm:p-6"
        >
          <Ghost
            size={160}
            strokeWidth={1}
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -bottom-10 text-spectral/[0.07]"
          />
          <p className="relative font-display text-2xl text-bone">What happens next</p>
          {/* `flex-1` and `justify-between` spread the steps over the card's height. */}
          <ol className="relative mt-5 flex flex-1 flex-col justify-between gap-4">
            {RITUAL_STEPS.map(([title, text], i) => (
              <li key={title} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-7 shrink-0 items-center justify-center rounded-full border border-spectral/50 bg-primary/10 font-mono text-xs text-spectral"
                >
                  {i + 1}
                </span>
                <div>
                  <p className="text-sm font-semibold text-bone">{title}</p>
                  <p className="mt-0.5 text-sm text-bone/70">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </aside>
      </div>

      {error && (
        <p role="alert" className="-mt-4 rounded-lg border border-danger-border bg-danger-bg p-3 text-sm text-red-300">
          {error}
        </p>
      )}

      <section aria-labelledby="famous-dead">
        <h2 id="famous-dead" className="font-display text-2xl text-bone">
          Famous dead projects
        </h2>
        <p className="mt-1 text-sm text-bone/70">No project at hand? Summon one of these with a single click.</p>

        {loadingCorpses && (
          <p role="status" className="mt-4 text-bone/70">
            Consulting the graveyard…
          </p>
        )}
        {!loadingCorpses && corpsesFailed && (
          <p className="mt-4 text-bone/70">Demo corpses could not be loaded. You can still summon by URL or zip.</p>
        )}
        {!loadingCorpses && !corpsesFailed && corpses.length === 0 && (
          <p className="mt-4 text-bone/70">No demo corpses are available right now.</p>
        )}
        {corpses.length > 0 && (
          // `sm:auto-rows-fr` makes every row the same height once the cards sit side by side, so
          // all the cards are equal. (On a phone they stack, and each fits its own text.)
          <ul data-testid="corpse-list" className="mt-4 grid gap-4 sm:auto-rows-fr sm:grid-cols-2 xl:grid-cols-3">
            {corpses.map((c) => {
              return (
                <li
                  key={c.id}
                  data-testid="corpse-card"
                  aria-labelledby={`corpse-${c.id}`}
                  className="flex h-full flex-col rounded-t-3xl rounded-b-xl border border-bone/20 bg-linear-to-b from-surface-hover to-surface p-5 pt-6"
                >
                  {/* The card itself is not clickable: only its "Summon project" button summons it. */}
                  <TypeLogo type={c.legacy_type} size="md" />
                  <h3 id={`corpse-${c.id}`} className="mt-3 font-body text-lg font-semibold text-bone">
                    {c.name}
                  </h3>
                  {c.legacy_type && (
                    <p className="mt-1 text-xs tracking-wide text-spectral uppercase">{typeLabel(c.legacy_type)}</p>
                  )}
                  {c.description && <p className="mt-2 text-sm text-bone/75">{c.description}</p>}
                  {/* `mt-auto` pushes the button to the bottom of the card, so the buttons line up
                      across cards whose text is longer or shorter. */}
                  <div data-testid="corpse-action" className="mt-auto pt-5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => summon({ demo_id: c.id })}
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-spectral/60 px-4 py-2 text-sm font-semibold text-spectral hover:bg-primary hover:text-primary-foreground focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral focus-visible:ring-offset-2 focus-visible:ring-offset-crypt disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-spectral"
                    >
                      <span>
                        Summon project<span className="sr-only"> {c.name}</span>
                      </span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
