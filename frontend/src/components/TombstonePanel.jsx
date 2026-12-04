import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Link2, RotateCw, ScrollText } from 'lucide-react';
import { api } from '../api/client.js';
import {
  BirthCertificateCard,
  CERTIFICATE_ROW,
  CounterexamplesCard,
  ReportHeader,
  TOMBSTONE_ROW,
  TombstoneCard,
} from './report/ReportParts.jsx';
import { reportView } from './report/reportView.js';
import { formatDate } from './summonFormat.js';

/**
 * The summon's report, shown inside its own page once the ritual is complete: the public link, then
 * the "Tombstone record" and "The Birth Certificate" exactly as on the home page's sample, but with
 * this project's real data. The report is loaded from the public endpoint
 * (GET /api/tombstone/{slug}), the same data as the public page at /tombstone/{slug}. The link row
 * needs only the slug, so it shows even if the report itself cannot be loaded.
 */
export default function TombstonePanel({ slug }) {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState(null); // null | 'copied' | 'failed'

  const path = `/tombstone/${encodeURIComponent(slug)}`;
  const url = `${window.location.origin}${path}`;

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ status: 'loading' });
    api
      .get(`/api/tombstone/${encodeURIComponent(slug)}`, { signal: ctrl.signal })
      .then((data) => setState({ status: 'ok', data }))
      .catch((e) => {
        if (e?.name === 'AbortError') return;
        setState({ status: 'error', message: e?.message || 'Something went wrong.' });
      });
    return () => ctrl.abort();
  }, [slug, attempt]);

  useEffect(() => {
    if (!copied) return undefined;
    const t = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(t);
  }, [copied]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied('copied');
    } catch {
      setCopied('failed');
    }
  }

  const data = state.status === 'ok' ? state.data : null;
  const view = useMemo(() => (data ? reportView(data) : null), [data]);

  return (
    <section aria-labelledby="tombstone-title" className="space-y-12 lg:space-y-16">
      <div className="rounded-2xl border border-bone/15 bg-linear-to-b from-surface-hover to-surface p-5 shadow-[0_0_56px_-30px_rgba(163,217,119,0.5)] sm:p-6">
        <h2 id="tombstone-title" className="flex items-center gap-2 font-body text-xl font-semibold text-bone">
          <ScrollText size={20} aria-hidden="true" className="text-spectral" />
          Tombstone and Birth Certificate
        </h2>
        <p className="mt-1 text-sm text-bone/70">
          The report for this resurrection
          {data?.generated_at ? `, written ${formatDate(data.generated_at)}` : ''}. Anyone with the link can read
          it.
        </p>

        {/* The public link: anyone can open it, no sign-in needed. It opens in a new tab. */}
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-spectral/30 bg-primary/5 p-3">
          <Link2 size={16} aria-hidden="true" className="shrink-0 text-spectral" />
          <div className="min-w-0 flex-1 basis-56">
            <p className="text-xs text-bone/65">Public link, open to everyone</p>
            <a
              href={path}
              target="_blank"
              rel="noopener noreferrer"
              className="block rounded-sm font-mono text-sm break-all text-spectral underline-offset-2 hover:text-primary hover:underline focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
            >
              {url}
            </a>
          </div>
          <button
            type="button"
            onClick={copyLink}
            className="inline-flex items-center gap-1.5 rounded-lg border border-bone/25 px-3 py-1.5 text-sm text-bone hover:border-spectral hover:text-spectral focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
          >
            {copied === 'copied' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            {copied === 'copied' ? 'Copied' : 'Copy link'}
          </button>
          <a
            href={path}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover active:bg-primary-active focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
          >
            Open public tombstone
            <ExternalLink size={14} aria-hidden="true" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          <p role="status" className="sr-only">
            {copied === 'copied' ? 'Link copied.' : ''}
          </p>
        </div>
        {copied === 'failed' && (
          <p role="alert" className="mt-2 text-sm text-danger">
            Could not copy. Select the link above and copy it by hand.
          </p>
        )}

        {state.status === 'loading' && (
          <p role="status" className="mt-4 text-sm text-bone/70">
            Reading the inscription…
          </p>
        )}

        {state.status === 'error' && (
          <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 text-sm text-bone/85">
            <p>Could not load the report. {state.message}</p>
            <button
              type="button"
              onClick={() => setAttempt((n) => n + 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-primary px-3 py-1 text-primary hover:bg-primary hover:text-primary-foreground focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
            >
              <RotateCw size={14} aria-hidden="true" />
              Retry
            </button>
          </div>
        )}
      </div>

      {/* Here the sections are just a heading and the card under it: the descriptions the home page
          shows beside them are left out. */}
      {view && (
        <>
          <div>
            <ReportHeader titleId="report-tombstone-title" {...TOMBSTONE_ROW} />
            <div className="mt-6">
              <TombstoneCard idPrefix="report" {...view.tombstone} />
            </div>
          </div>
          <div>
            <ReportHeader titleId="report-certificate-title" {...CERTIFICATE_ROW} />
            <div className="mt-6 space-y-6">
              <BirthCertificateCard idPrefix="report" {...view.certificate} />
              <CounterexamplesCard idPrefix="report" {...view.counterexamples} />
            </div>
          </div>
        </>
      )}
    </section>
  );
}
