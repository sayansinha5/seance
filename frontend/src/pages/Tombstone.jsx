import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Check, Copy, Download, FileCode2, ListChecks, RotateCw, Skull } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { APP_NAME } from '../config/app.js';
import { Pumpkin } from '../components/PumpkinProgress.jsx';
import ConcludingHero from '../components/landing/ConcludingHero.jsx';
import { ctaClass } from '../components/landing/LandingHero.jsx';
import {
  BirthCertificateCard,
  CERTIFICATE_ROW,
  CounterexamplesCard,
  ReportHeader,
  TOMBSTONE_ROW,
  TombstoneCard,
} from '../components/report/ReportParts.jsx';
import { eraParts, reportView } from '../components/report/reportView.js';
import { formatDate } from '../components/summonFormat.js';
import { REVEAL_EASE, useScrollReveal } from '../hooks/useScrollReveal.js';
import heroImage from '../../assets/seance_hero_tech.png';

const list = (v) => (Array.isArray(v) ? v : []);

const OUTCOME = {
  equivalent: { label: 'Equivalent', cls: 'border-success-border bg-success-bg text-success' },
  repaired: { label: 'Repaired', cls: 'border-warning-border bg-warning-bg text-warning' },
  diverged: { label: 'Diverged', cls: 'border-danger-border bg-danger-bg text-danger' },
  skipped: { label: 'Skipped', cls: 'border-bone/25 bg-bone/5 text-bone/80' },
};

const secondaryBtn =
  'inline-flex items-center gap-2 rounded-lg border border-bone/30 px-4 py-2 text-sm font-semibold text-bone hover:border-spectral hover:text-spectral focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral focus-visible:ring-offset-2 focus-visible:ring-offset-crypt';

function downloadMarkdown(slug, markdown) {
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `tombstone-${slug}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// One big number with its label, in the strip under the title.
function Stat({ label, value }) {
  return (
    <div className="rounded-xl border border-bone/15 bg-surface/70 px-4 py-3 text-center backdrop-blur-sm">
      <dt className="text-[10px] tracking-[0.18em] text-bone/65 uppercase">{label}</dt>
      <dd className="mt-1 font-mono text-2xl text-bone">{value}</dd>
    </div>
  );
}

/**
 * The top of the report: the project's name over a moonlit, blurred copy of the home page's hero
 * picture, with what kind of project it was, when the report was written, the actions (download,
 * copy the link) and four numbers. It is full-bleed, like the home page's hero, and runs up behind
 * the navbar.
 */
function ReportHero({ slug, data, view }) {
  const t = data.tombstone ?? {};
  const [copied, setCopied] = useState(null); // null | 'copied' | 'failed'
  const { years } = eraParts(t.death_era);
  const cert = view.certificate;
  const tested = cert.units.equivalent + cert.units.repaired + cert.units.diverged;

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied('copied');
    } catch {
      setCopied('failed');
    }
  }

  return (
    <section
      aria-labelledby="report-title"
      className="relative -mt-8 ml-[calc(50%-50vw)] w-screen"
    >
      {/* The picture starts at the very top of the page. The navbar above is sticky, so it takes
          room in the layout and this section starts below it; `-top-40` lifts the picture up behind
          the translucent navbar to the top edge (160px is more than the bar ever needs, even when
          its links wrap, and anything above the page is simply cut off). */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-40 bottom-0 overflow-hidden"
      >
        <img
          src={heroImage}
          alt=""
          className="absolute inset-0 block h-full w-full object-cover object-center opacity-40 blur-xs"
        />
        <div className="absolute inset-0 bg-crypt/65" />
        <div className="landing-fog absolute inset-0" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-linear-to-b from-transparent to-crypt" />
      </div>

      <div className="relative mx-auto max-w-4xl px-6 pt-32 pb-12 text-center sm:pt-40">
        <p className="flex items-center justify-center gap-2 text-sm tracking-[0.25em] text-spectral uppercase">
          Public tombstone
        </p>
        <h1 id="report-title" className="mt-4 text-4xl break-words text-bone sm:text-6xl">
          <span className="sr-only">Tombstone of </span>
          {t.name}
        </h1>
        <ul className="mt-5 flex flex-wrap items-center justify-center gap-2 text-xs">
          {t.type_label && (
            <li className="rounded-full border border-bone/25 bg-bone/5 px-3 py-1 text-bone/90">
              {t.type_label}
            </li>
          )}
          {years && (
            <li className="rounded-full border border-bone/25 bg-bone/5 px-3 py-1 text-bone/90">
              R.I.P. {years}
            </li>
          )}
          {data.generated_at && (
            <li className="rounded-full border border-bone/25 bg-bone/5 px-3 py-1 text-bone/90">
              Report written {formatDate(data.generated_at)}
            </li>
          )}
        </ul>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => downloadMarkdown(slug, data.markdown || '')}
            className={secondaryBtn}
          >
            <Download size={15} aria-hidden="true" />
            Download Markdown
          </button>
          <button type="button" onClick={copyLink} className={secondaryBtn}>
            {copied === 'copied' ? (
              <Check size={15} aria-hidden="true" />
            ) : (
              <Copy size={15} aria-hidden="true" />
            )}
            {copied === 'copied' ? 'Link copied' : 'Copy link'}
          </button>
        </div>
        <p role="status" className="sr-only">
          {copied === 'copied' ? 'Link copied.' : ''}
        </p>
        {copied === 'failed' && (
          <p role="alert" className="mt-3 text-sm text-danger">
            Could not copy. Copy the address from your browser's address bar.
          </p>
        )}

        <dl className="mx-auto mt-10 grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Equivalence" value={typeof cert.score === 'number' ? `${cert.score}%` : 'Not measured'} />
          <Stat label="Units tested" value={tested} />
          <Stat label="Counterexamples" value={view.counterexamples.found} />
          <Stat label="Files generated" value={cert.files} />
        </dl>
      </div>
    </section>
  );
}

// The per-unit results: every unit the tests ran, how it came out, and the files that were written.
function UnitsSection({ sectionRef, units, files }) {
  return (
    <section ref={sectionRef} aria-labelledby="report-units-title" className="relative">
      <div className={`text-center ${REVEAL_EASE}`}>
        <p className="flex items-center justify-center gap-2 text-xs tracking-[0.25em] text-spectral uppercase">
          <ListChecks size={14} aria-hidden="true" />
          The full results
        </p>
        <h3 id="report-units-title" className="mt-3 text-3xl text-bone">
          Unit by unit
        </h3>
      </div>

      <div
        className={`mt-6 overflow-hidden rounded-xl border border-moss bg-linear-to-br from-surface-hover via-surface to-abyss ${REVEAL_EASE}`}
      >
        {units.length === 0 ? (
          <p className="p-5 text-bone/80">No units were verified.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-bone">
              <caption className="sr-only">How each unit came out</caption>
              <thead>
                <tr className="border-b border-moss text-xs tracking-wider text-bone/70 uppercase">
                  <th scope="col" className="px-4 py-3 font-medium">
                    Unit
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Outcome
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Examples run
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Note
                  </th>
                </tr>
              </thead>
              <tbody>
                {units.map((u, i) => {
                  const o = OUTCOME[u.outcome] ?? {
                    label: String(u.outcome ?? 'Unknown'),
                    cls: 'border-bone/25 bg-bone/5 text-bone/80',
                  };
                  return (
                    <tr key={i} className="border-b border-moss/50 last:border-0">
                      <th scope="row" className="px-4 py-2.5 font-mono font-normal break-all">
                        {u.name}
                      </th>
                      <td className="px-4 py-2.5">
                        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${o.cls}`}>
                          {o.label}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono">{u.examples_run ?? 0}</td>
                      <td className="px-4 py-2.5 text-bone/75">{u.skip_reason || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {files.length > 0 && (
          <div className="border-t border-moss p-5">
            <h4 className="flex items-center gap-2 text-xs tracking-[0.2em] text-bone/80 uppercase">
              <FileCode2 size={14} aria-hidden="true" className="text-spectral" />
              Files generated ({files.length})
            </h4>
            <ul className="mt-3 flex flex-wrap gap-2">
              {files.map((f, i) => (
                <li
                  key={i}
                  className="rounded-md border border-bone/15 bg-bone/5 px-2 py-0.5 font-mono text-xs break-all text-bone/85"
                >
                  {String(f)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

// The report itself. It is its own component so the scroll reveals attach once the data is here.
function Report({ slug, data }) {
  const { user } = useAuth();
  const view = useMemo(() => reportView(data), [data]);
  const tombstoneRowRef = useRef(null);
  const certificateRowRef = useRef(null);
  const unitsRef = useRef(null);
  useScrollReveal(tombstoneRowRef, 'y');
  useScrollReveal(certificateRowRef, 'y');
  useScrollReveal(unitsRef, 'y');
  const b = data.birth_certificate ?? {};

  return (
    <>
      <ReportHero slug={slug} data={data} view={view} />

      {/* The same wide column as the home page's sections. */}
      <div className="ml-[calc(50%-50vw)] w-screen px-4">
        <div className="mx-auto w-full max-w-7xl space-y-20 pt-6 lg:space-y-28">
          {/* Each section is its heading, centered, with its card under it. Each child of a
              section rises into place on its own as it scrolls into view. */}
          <div ref={tombstoneRowRef} className="relative mx-auto max-w-5xl space-y-6">
            <div className={REVEAL_EASE}>
              <ReportHeader centered titleId="report-tombstone-title" {...TOMBSTONE_ROW} />
            </div>
            <TombstoneCard idPrefix="report" {...view.tombstone} />
          </div>
          <div ref={certificateRowRef} className="relative mx-auto max-w-5xl space-y-6">
            <div className={REVEAL_EASE}>
              <ReportHeader centered titleId="report-certificate-title" {...CERTIFICATE_ROW} />
            </div>
            <BirthCertificateCard idPrefix="report" {...view.certificate} />
            <div className={REVEAL_EASE}>
              <CounterexamplesCard idPrefix="report" {...view.counterexamples} />
            </div>
          </div>
          <UnitsSection sectionRef={unitsRef} units={list(b.units)} files={list(b.files_generated)} />
        </div>
      </div>

      {/* The invitation: this report is public, so it ends by inviting the reader to make their own. */}
      <ConcludingHero
        eyebrow="Your turn"
        title="Wanna summon your project?"
        text={`This tombstone began as a forgotten project. Bring yours to ${APP_NAME}, read the autopsy, and get a public report like this one, with an Equivalence Score that shows the new code behaves like the old.`}
        cta={user ? { to: '/summon', label: 'Summon a dead project' } : { to: '/register', label: 'Create your free account' }}
        secondary={user ? null : { text: 'Already have an account?', to: '/login', label: 'Log in' }}
      />
    </>
  );
}

// Shown while the report loads, and when it cannot be shown: a pumpkin, a line, and a way onward.
function Notice({ state, title, children }) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center">
      <Pumpkin state={state} size="lg" />
      <h1 className="mt-6 text-3xl text-bone">{title}</h1>
      <div className="mt-3 space-y-4 text-bone/80">{children}</div>
    </div>
  );
}

export default function Tombstone() {
  const { slug } = useParams();
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ status: 'loading' });
    api
      .get(`/api/tombstone/${encodeURIComponent(slug)}`, { signal: ctrl.signal })
      .then((data) => setState({ status: 'ok', data }))
      .catch((e) => {
        if (e?.name === 'AbortError') return;
        setState({
          status: e?.status === 404 ? 'notfound' : 'error',
          message: e?.message || 'Something went wrong.',
        });
      });
    return () => ctrl.abort();
  }, [slug, attempt]);

  const name = state.status === 'ok' ? state.data.tombstone?.name : null;
  useEffect(() => {
    document.title = name ? `Tombstone of ${name} | ${APP_NAME}` : `Tombstone ${slug} | ${APP_NAME}`;
  }, [name, slug]);

  if (state.status === 'loading') {
    return (
      <Notice state="active" title="Reading the inscription…">
        <p role="status">Digging up the tombstone.</p>
      </Notice>
    );
  }
  if (state.status === 'notfound') {
    return (
      <Notice state="failed" title="No tombstone here">
        <p role="alert">No tombstone was found for this link. It may have been mistyped or removed.</p>
        <Link to="/" className={ctaClass}>
          Back to {APP_NAME}
        </Link>
      </Notice>
    );
  }
  if (state.status === 'error') {
    return (
      <Notice state="failed" title="Could not open this tombstone">
        <p role="alert">{state.message}</p>
        <button
          type="button"
          onClick={() => setAttempt((n) => n + 1)}
          className={`${secondaryBtn} mx-auto`}
        >
          <RotateCw size={15} aria-hidden="true" />
          Try again
        </button>
      </Notice>
    );
  }

  return <Report slug={slug} data={state.data} />;
}
