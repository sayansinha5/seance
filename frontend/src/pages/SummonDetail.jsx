import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import {
  ArrowRight,
  ExternalLink,
  FlaskConical,
  Hourglass,
  ScrollText,
  Search,
  WandSparkles,
} from 'lucide-react';
import { api } from '../api/client.js';
import { APP_NAME } from '../config/app.js';
import { useSSE } from '../hooks/useSSE.js';
import { usePageCrumb } from '../components/shell/crumb.js';
import PumpkinProgress, { Pumpkin, deriveStageStates } from '../components/PumpkinProgress.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { TypeLogo } from '../components/TechLogo.jsx';
import TombstonePanel from '../components/TombstonePanel.jsx';
import IncantationLog from '../components/IncantationLog.jsx';
import SpecViewer from '../components/SpecViewer.jsx';
import CodePreview from '../components/CodePreview.jsx';
import VerifyTable from '../components/VerifyTable.jsx';
import { formatDate, formatScore, typeLabel } from '../components/summonFormat.js';

const ACTIVE_STATUSES = ['autopsy', 'resurrecting', 'verifying'];

/** Which stage a `failed` summon died in, from the data the backend returns. */
function failedStageOf(detail, eventFailedStage) {
  if (eventFailedStage && eventFailedStage !== 'summon') return eventFailedStage;
  if (!detail.spec) return 'autopsy';
  if (!detail.generated_files?.length) return 'resurrect';
  return 'verify';
}

/** Pumpkin states derived from the persisted Summon status (the source of truth). */
function statesFromDetail(detail, eventFailedStage) {
  const keys = ['summon', 'autopsy', 'resurrect', 'verify', 'report'];
  const states = Object.fromEntries(keys.map((k) => [k, 'pending']));
  const mark = (upTo) => {
    keys.forEach((k, i) => {
      if (i < upTo) states[k] = 'done';
    });
  };
  const s = detail?.status;
  const reported = Boolean(detail?.report_slug);
  if (s === 'summoned') mark(1);
  else if (s === 'autopsy') {
    mark(1);
    states.autopsy = 'active';
  } else if (s === 'autopsy_complete') mark(2);
  else if (s === 'resurrecting') {
    mark(2);
    states.resurrect = 'active';
  } else if (s === 'verifying') {
    mark(3);
    states.verify = 'active';
  } else if (s === 'resurrected') mark(reported ? 5 : 3);
  else if (s === 'failed') {
    const stage = failedStageOf(detail, eventFailedStage);
    mark(keys.indexOf(stage));
    states[stage] = 'failed';
  } else mark(1);
  return states;
}

const actionBtn =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover active:bg-primary-active focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral focus-visible:ring-offset-2 focus-visible:ring-offset-crypt disabled:cursor-not-allowed disabled:opacity-50';

// The one thing to do next, in a highlighted bar under the pumpkins.
function NextStep({ Icon, title, text, children }) {
  return (
    <section
      aria-label="Next step"
      className="flex flex-wrap items-center gap-4 rounded-2xl border border-primary/40 bg-primary/10 p-5 shadow-[0_0_40px_-24px_rgba(163,217,119,0.6)]"
    >
      <span
        aria-hidden="true"
        className="flex size-11 shrink-0 items-center justify-center rounded-full border border-primary/50 bg-crypt/60 text-primary"
      >
        <Icon size={20} />
      </span>
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="font-body text-lg font-semibold text-bone">{title}</h2>
        <p className="mt-0.5 text-sm text-bone/80">{text}</p>
      </div>
      {children}
    </section>
  );
}

// A titled card around a section that has no card of its own.
function Panel({ id, title, Icon, children }) {
  return (
    <section
      aria-labelledby={id}
      className="rounded-2xl border border-bone/15 bg-surface/70 p-5 sm:p-6"
    >
      <h2 id={id} className="mb-4 flex items-center gap-2 font-body text-lg font-semibold text-bone">
        <Icon size={18} aria-hidden="true" className="text-spectral" />
        {title}
      </h2>
      {children}
    </section>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-xl border border-bone/15 bg-surface/70 px-4 py-3">
      <dt className="text-xs text-bone/65">{label}</dt>
      <dd className="mt-0.5 font-mono text-lg text-bone">{value}</dd>
    </div>
  );
}

// Shown in place of the page while the summon loads, and when it cannot be loaded.
function Placeholder({ id, loadError, onRetry }) {
  const notFound = loadError?.status === 404;
  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-col items-center rounded-2xl border border-bone/15 bg-linear-to-b from-surface-hover to-surface px-6 py-12 text-center">
        <Pumpkin state={loadError ? 'failed' : 'active'} size="lg" />
        <h1 className="mt-6 font-body text-2xl font-semibold text-bone">
          {loadError ? (notFound ? 'No such summon' : 'Could not open this summon') : 'Consulting the spirits…'}
        </h1>
        {loadError ? (
          <div role="alert" className="mt-2 space-y-3">
            <p className="text-sm text-bone/80">
              {notFound
                ? `Summon ${id} was not found. It may have been deleted.`
                : `${loadError.message}`}
            </p>
            {!notFound && (
              <button
                type="button"
                onClick={onRetry}
                className="rounded-lg border border-primary px-4 py-1.5 text-sm text-primary hover:bg-primary hover:text-primary-foreground focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
              >
                Retry
              </button>
            )}
          </div>
        ) : (
          <p role="status" className="mt-2 text-sm text-bone/70">
            Fetching the remains.
          </p>
        )}
      </div>
    </div>
  );
}

export default function SummonDetail() {
  const { id } = useParams();
  const [detail, setDetail] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const d = await api.get(`/api/summons/${encodeURIComponent(id)}`);
      if (!alive.current) return;
      setDetail(d);
      setLoadError(null);
    } catch (e) {
      if (!alive.current || e?.name === 'AbortError') return;
      setLoadError(e);
    }
  }, [id]);

  useEffect(() => {
    alive.current = true;
    setDetail(null);
    setLoadError(null);
    setActionError(null);
    load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  const { events, status: streamStatus } = useSSE(id, {
    onSync: load,
    onEvent: (ev) => {
      if (ev?.level === 'error' || (typeof ev?.progress === 'number' && ev.progress >= 100)) load();
    },
  });

  // The top bar reads "Summon > project name". Until the name is known it reads "Details".
  usePageCrumb(detail?.name ?? (loadError ? (loadError.status === 404 ? 'Not found' : 'Unavailable') : null));

  useEffect(() => {
    document.title = detail?.name ? `${detail.name} | ${APP_NAME}` : `Summon ${id} | ${APP_NAME}`;
  }, [detail?.name, id]);

  async function start(stage) {
    setBusy(true);
    setActionError(null);
    try {
      await api.post(`/api/summons/${encodeURIComponent(id)}/${stage}`);
      await load();
    } catch (e) {
      setActionError(e);
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  if (!detail) {
    return (
      <Placeholder
        id={id}
        loadError={loadError}
        onRetry={() => {
          setLoadError(null);
          load();
        }}
      />
    );
  }

  const { progress, failedStage: eventFailed } = deriveStageStates(events);
  const states = statesFromDetail(detail, eventFailed);
  const status = detail.status;
  const running = ACTIVE_STATUSES.includes(status);
  const approved = Boolean(detail.spec?.approved);
  const files = detail.generated_files || [];
  const results = detail.verification_results || [];
  const failedStage = status === 'failed' ? failedStageOf(detail, eventFailed) : null;
  // A failed verify cannot be re-run directly (the backend only verifies a
  // `resurrected` summon), so its retry restarts resurrection.
  const retryStage = { autopsy: 'autopsy', resurrect: 'resurrect', verify: 'resurrect' }[failedStage];
  const error = status === 'failed' ? detail.failure_reason : null;
  const publicPath = detail.report_slug ? `/tombstone/${encodeURIComponent(detail.report_slug)}` : null;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="rounded-2xl border border-bone/15 bg-linear-to-br from-surface-hover to-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-start gap-4">
          <TypeLogo type={detail.legacy_type} size="md" />
          <div className="min-w-0 flex-1 basis-56">
            <h1 className="font-body text-2xl font-semibold break-words text-bone sm:text-3xl">
              {detail.name}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <StatusBadge status={status} />
              <span className="text-sm text-bone/70">{typeLabel(detail.legacy_type)}</span>
            </div>
          </div>
          {publicPath && (
            <a
              href={publicPath}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-spectral/60 px-4 py-2 text-sm font-semibold text-spectral hover:bg-primary hover:text-primary-foreground focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
            >
              Public tombstone
              <ExternalLink size={14} aria-hidden="true" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
        </div>
      </header>

      {/* The facts sit outside the header card, as a row of their own. */}
      <dl aria-label="Summary" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Summoned" value={formatDate(detail.created_at)} />
        <Stat label="Equivalence" value={formatScore(detail.equivalence_score, detail.status)} />
        <Stat label="Files generated" value={files.length || '—'} />
        <Stat
          label="Units tested"
          value={
            results.length
              ? `${results.filter((r) => r.outcome !== 'skipped').length} (${results.filter((r) => r.outcome === 'skipped').length} skipped)`
              : '—'
          }
        />
      </dl>

      <PumpkinProgress
        states={states}
        progress={running ? progress : undefined}
        error={error}
        onRetry={retryStage && !busy ? () => start(retryStage) : undefined}
      />

      {actionError && (
        <p role="alert" className="rounded-xl border border-danger-border bg-danger-bg p-3 text-sm text-bone">
          {actionError.message}
          {actionError.code && (
            <span className="ml-2 font-mono text-xs text-bone/70">({actionError.code})</span>
          )}
        </p>
      )}

      {status === 'summoned' && (
        <NextStep
          Icon={Search}
          title="Begin the autopsy"
          text="The remains are laid out. The Coroner will read them and explain what they did and why they died."
        >
          <button type="button" disabled={busy} onClick={() => start('autopsy')} className={actionBtn}>
            {busy ? 'Starting…' : 'Begin autopsy'}
            {!busy && <ArrowRight size={16} aria-hidden="true" />}
          </button>
        </NextStep>
      )}

      {status === 'autopsy_complete' && detail.spec?.spec && (
        <>
          <NextStep
            Icon={approved ? WandSparkles : Hourglass}
            title={approved ? 'Ready to resurrect' : 'Review the autopsy'}
            text={
              approved
                ? 'The spec is approved. The Necromancer can now write the modern code.'
                : 'Read the Behavior Spec below and fix anything that looks wrong. Save your changes, then approve it.'
            }
          >
            <button
              type="button"
              disabled={busy || !approved}
              onClick={() => start('resurrect')}
              className={actionBtn}
            >
              {busy ? 'Starting…' : 'Resurrect'}
              {!busy && <WandSparkles size={16} aria-hidden="true" />}
            </button>
          </NextStep>
          <SpecViewer
            summonId={id}
            spec={detail.spec.spec}
            approved={approved}
            onChange={(spec) => setDetail((d) => ({ ...d, spec: { spec, approved: false } }))}
            onApproved={() => setDetail((d) => ({ ...d, spec: { ...d.spec, approved: true } }))}
          />
        </>
      )}

      {status === 'resurrected' && files.length > 0 && results.length === 0 && (
        <NextStep
          Icon={FlaskConical}
          title="Verify the resurrection"
          text="The modern code is written. Run it against the original to see whether it behaves the same."
        >
          <button type="button" disabled={busy} onClick={() => start('verify')} className={actionBtn}>
            {busy ? 'Starting…' : 'Verify'}
            {!busy && <ArrowRight size={16} aria-hidden="true" />}
          </button>
        </NextStep>
      )}

      {detail.report_slug && <TombstonePanel slug={detail.report_slug} />}

      {(results.length > 0 || detail.equivalence_score != null) && (
        <Panel id="verify-title" title="Verification" Icon={FlaskConical}>
          <VerifyTable results={results} equivalenceScore={detail.equivalence_score ?? undefined} />
        </Panel>
      )}

      {files.length > 0 && <CodePreview summonId={id} files={files} />}

      <Panel id="log-title" title="Incantation log" Icon={ScrollText}>
        <IncantationLog events={events} status={streamStatus} />
      </Panel>
    </div>
  );
}
