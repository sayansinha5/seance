import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { RotateCw, WandSparkles } from 'lucide-react';
import { api } from '../api/client.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { GROUP_LABEL, statusGroup } from '../components/StatusBadge.jsx';
import TombstoneCard from '../components/TombstoneCard.jsx';
import { formatScore, statusLabel } from '../components/summonFormat.js';
import summonDeadImage from '../../assets/seance_summon_dead.png';

// The filters above the list, in this order. 'all' shows everything; the others are the status groups.
const FILTERS = ['all', 'resurrected', 'active', 'waiting', 'failed'];
const FILTER_LABEL = { all: 'All', ...GROUP_LABEL };

const TABS = ['Autopsy', 'Resurrection', 'Verification', 'Report'];

function errMsg(e, fallback) {
  return (e && e.message) || fallback;
}

function asList(v) {
  return Array.isArray(v) ? v : [];
}

function itemText(v) {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object') return v.name || v.api || v.title || JSON.stringify(v);
  return String(v);
}

function AutopsyPanel({ detail }) {
  const spec = detail.spec?.spec;
  if (!spec || typeof spec !== 'object') {
    return <p className="text-bone/80">No autopsy has been recorded yet.</p>;
  }
  const deps = asList(spec.dependencies);
  const apis = asList(spec.deprecated_apis);
  const units = asList(spec.behavior_units);
  return (
    <div className="space-y-3 text-bone/90">
      {spec.summary && <p>{String(spec.summary)}</p>}
      {spec.cause_of_death && (
        <p>
          <span className="text-bone/70">Cause of death: </span>
          {String(spec.cause_of_death)}
        </p>
      )}
      <p className="text-sm text-bone/70">
        Spec {detail.spec.approved ? 'approved' : 'not yet approved'}.
      </p>
      {deps.length > 0 && (
        <div>
          <h4 className="font-semibold">Dependencies</h4>
          <ul className="list-disc pl-5 text-sm">
            {deps.map((d, i) => (
              <li key={i}>{itemText(d)}</li>
            ))}
          </ul>
        </div>
      )}
      {apis.length > 0 && (
        <div>
          <h4 className="font-semibold">Deprecated APIs</h4>
          <ul className="list-disc pl-5 text-sm">
            {apis.map((a, i) => (
              <li key={i}>
                {itemText(a)}
                {a && typeof a === 'object' && a.file && (
                  <span className="font-mono text-bone/70">
                    {' '}
                    ({a.file}
                    {a.line != null ? `:${a.line}` : ''})
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {units.length > 0 && (
        <div>
          <h4 className="font-semibold">Behavior units</h4>
          <ul className="list-disc pl-5 text-sm">
            {units.map((u, i) => (
              <li key={i}>{itemText(u)}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ResurrectionPanel({ detail }) {
  const files = asList(detail.generated_files);
  if (files.length === 0) {
    return <p className="text-bone/80">No modern code has been generated yet.</p>;
  }
  return (
    <div className="text-bone/90">
      <p className="text-sm text-bone/70">
        {files.length} generated file{files.length === 1 ? '' : 's'}
      </p>
      <ul className="mt-2 space-y-1 font-mono text-sm">
        {files.map((f) => (
          <li key={`${f.path}@${f.revision}`}>
            {f.path} <span className="text-bone/70">(rev {f.revision})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function VerificationPanel({ detail }) {
  const results = asList(detail.verification_results);
  if (results.length === 0) {
    return <p className="text-bone/80">No verification results yet.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm text-bone/90">
        <caption className="sr-only">Verification results per behavior unit</caption>
        <thead>
          <tr className="border-b border-moss text-bone/70">
            <th scope="col" className="py-1 pr-3">Unit</th>
            <th scope="col" className="py-1 pr-3">Outcome</th>
            <th scope="col" className="py-1 pr-3">Examples</th>
            <th scope="col" className="py-1">Counterexamples</th>
          </tr>
        </thead>
        <tbody>
          {results.map((r) => (
            <tr key={r.unit_name} className="border-b border-moss/50">
              <td className="py-1 pr-3 font-mono">{r.unit_name}</td>
              <td className="py-1 pr-3">
                {r.outcome}
                {r.skip_reason ? ` (${r.skip_reason})` : ''}
              </td>
              <td className="py-1 pr-3">{r.examples_run}</td>
              <td className="py-1">{asList(r.counterexamples).length}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReportPanel({ detail }) {
  const caught = asList(detail.verification_results).flatMap((r) => asList(r.counterexamples));
  const repaired = caught.filter((c) => c.repaired).length;
  if (!detail.report_slug) {
    return (
      <p className="text-bone/80">
        No report yet.
        {detail.failure_reason ? ` ${detail.failure_reason}` : ''}
      </p>
    );
  }
  return (
    <div className="space-y-2 text-bone/90">
      <p>
        <span className="text-bone/70">Equivalence Score: </span>
        <span className="font-mono">{formatScore(detail.equivalence_score, detail.status)}</span>
      </p>
      <p>
        <span className="text-bone/70">Counterexamples: </span>
        {caught.length} caught, {repaired} repaired
      </p>
      <Link
        to={`/tombstone/${detail.report_slug}`}
        className="inline-block rounded-sm text-spectral underline hover:text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
      >
        View Tombstone and Birth Certificate
      </Link>
    </div>
  );
}

function DetailTabs({ summonId }) {
  const [state, setState] = useState({ loading: true, error: null, detail: null });
  const [tab, setTab] = useState(0);
  const tabRefs = useRef([]);

  useEffect(() => {
    let cancelled = false;
    setState({ loading: true, error: null, detail: null });
    setTab(0);
    api
      .get(`/api/summons/${summonId}`)
      .then((detail) => !cancelled && setState({ loading: false, error: null, detail }))
      .catch(
        (e) =>
          !cancelled &&
          setState({ loading: false, error: errMsg(e, 'Could not load details.'), detail: null }),
      );
    return () => {
      cancelled = true;
    };
  }, [summonId]);

  function onKeyDown(e) {
    let next = tab;
    if (e.key === 'ArrowRight') next = (tab + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') next = (tab + TABS.length - 1) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    else return;
    e.preventDefault();
    setTab(next);
    tabRefs.current[next]?.focus();
  }

  const { loading, error, detail } = state;
  const panels = detail
    ? [AutopsyPanel, ResurrectionPanel, VerificationPanel, ReportPanel]
    : [];
  const Panel = panels[tab];

  return (
    <section
      aria-label="Summon details"
      className="mt-8 rounded-xl border border-bone/20 bg-surface/80 p-5 sm:p-6"
    >
      {loading && <p role="status">Consulting the spirits…</p>}
      {error && (
        <p role="alert" className="text-bone">
          {error}
        </p>
      )}
      {detail && (
        <>
          <h2 className="font-display text-2xl text-bone">{detail.name}</h2>
          <p className="text-sm text-bone/70">{statusLabel(detail.status)}</p>
          <div role="tablist" aria-label="Summon sections" className="mt-3 flex flex-wrap gap-2">
            {TABS.map((label, i) => (
              <button
                key={label}
                ref={(el) => (tabRefs.current[i] = el)}
                role="tab"
                type="button"
                id={`gy-tab-${i}`}
                aria-selected={tab === i}
                aria-controls={`gy-panel-${i}`}
                tabIndex={tab === i ? 0 : -1}
                onClick={() => setTab(i)}
                onKeyDown={onKeyDown}
                className={`rounded-t-sm border-b-2 px-3 py-1.5 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
                  tab === i
                    ? 'border-primary text-primary'
                    : 'border-transparent text-bone hover:text-spectral'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div
            role="tabpanel"
            id={`gy-panel-${tab}`}
            aria-labelledby={`gy-tab-${tab}`}
            tabIndex={0}
            className="mt-3 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
          >
            {Panel && <Panel detail={detail} />}
          </div>
        </>
      )}
    </section>
  );
}

export default function Graveyard() {
  const [summons, setSummons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleteError, setDeleteError] = useState(null);
  const [filter, setFilter] = useState('all');
  const triggerRef = useRef(null);

  // How many summons are in each filter, and the ones the current filter shows.
  const counts = useMemo(() => {
    const c = { all: summons.length, resurrected: 0, active: 0, waiting: 0, failed: 0 };
    for (const s of summons) c[statusGroup(s.status)] += 1;
    return c;
  }, [summons]);
  const shown = useMemo(
    () => (filter === 'all' ? summons : summons.filter((s) => statusGroup(s.status) === filter)),
    [summons, filter],
  );

  const load = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .get('/api/summons')
      .then((list) => {
        if (!cancelled) setSummons(Array.isArray(list) ? list : []);
      })
      .catch((e) => {
        if (!cancelled) setError(errMsg(e, 'Could not load the graveyard.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => load(), [load]);

  function askDelete(summon, trigger) {
    triggerRef.current = trigger;
    setDeleteError(null);
    setPendingDelete(summon);
  }

  async function confirmDelete() {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;
    const index = summons.findIndex((s) => s.id === target.id);
    setSummons((cur) => cur.filter((s) => s.id !== target.id));
    if (selectedId === target.id) setSelectedId(null);
    try {
      await api.del(`/api/summons/${target.id}`);
    } catch (e) {
      setSummons((cur) => {
        if (cur.some((s) => s.id === target.id)) return cur;
        const next = [...cur];
        next.splice(Math.min(Math.max(index, 0), next.length), 0, target);
        return next;
      });
      setDeleteError(`Could not delete "${target.name}": ${errMsg(e, 'unknown error')}`);
    }
  }

  return (
    <section aria-labelledby="graveyard-heading">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          {/* The top bar already names this page, so its h1 is hidden from view (screen readers
              still get it). */}
          <h1 id="graveyard-heading" className="sr-only">
            Graveyard
          </h1>
          {/* "Graves" is shown only when there is something to list. It sits on the left, on the
              same line as the New summon button on the right. */}
          {!loading && !error && summons.length > 0 && (
            <h2 className="font-body text-2xl font-semibold text-bone">Graves</h2>
          )}
        </div>
        {/* Shown only once there is something in the graveyard: when it is empty, the empty state
            below already has the button to summon the first one. */}
        {!loading && !error && summons.length > 0 && (
          <Link
            to="/summon"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover active:bg-primary-active focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral focus-visible:ring-offset-2 focus-visible:ring-offset-crypt"
          >
            <WandSparkles size={16} aria-hidden="true" />
            New summon
          </Link>
        )}
      </header>

      {deleteError && (
        <p role="alert" className="mt-4 rounded-lg border border-danger-border bg-danger-bg p-3 text-sm text-red-300">
          {deleteError}
        </p>
      )}

      {loading && (
        <p role="status" className="mt-8 text-bone/80">
          Unearthing tombstones…
        </p>
      )}

      {!loading && error && (
        <div role="alert" className="mt-8 rounded-xl border border-danger-border bg-danger-bg p-5">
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

      {!loading && !error && summons.length === 0 && (
        // No box around it: no border, no fill. Just the content on a glowing, spooky backdrop.
        // `isolate` keeps the two glows (z-index -10) behind this content and no further back.
        <div className="relative isolate mt-8 px-6 py-12 text-center">
          {/* A wide, soft green glow over the whole area... */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1/2 -z-10 h-136 w-208 max-w-full -translate-x-1/2 -translate-y-1/2 bg-[radial-gradient(closest-side,rgba(188,235,148,0.2),rgba(188,235,148,0.07)_60%,transparent)]"
          />
          {/* ...and a brighter core behind the picture, flickering like a candle. */}
          <div
            aria-hidden="true"
            className="landing-candle pointer-events-none absolute top-[38%] left-1/2 -z-10 size-96 max-w-full -translate-x-1/2 -translate-y-1/2 bg-[radial-gradient(closest-side,rgba(188,235,148,0.26),transparent)]"
          />
          <img
            src={summonDeadImage}
            alt=""
            width="1136"
            height="937"
            loading="lazy"
            decoding="async"
            className="mx-auto h-auto w-64 max-w-full select-none [filter:drop-shadow(0_0_28px_rgba(188,235,148,0.25))_drop-shadow(0_10px_24px_rgba(0,0,0,0.6))] sm:w-80"
          />
          <p className="mt-5 font-display text-3xl text-bone">The graveyard is empty</p>
          <p className="mx-auto mt-2 max-w-md text-bone/80">
            Summon a project and its tombstone will appear here.
          </p>
          <Link
            to="/summon"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 font-semibold text-primary-foreground shadow-[0_0_24px_rgba(163,217,119,0.25)] hover:bg-primary-hover active:bg-primary-active focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral focus-visible:ring-offset-2 focus-visible:ring-offset-crypt"
          >
            <WandSparkles size={16} aria-hidden="true" />
            Summon a dead project
          </Link>
        </div>
      )}

      {!loading && !error && summons.length > 0 && (
        <>
          {/* Filter by where each project is in the ritual. Each shows how many it holds. */}
          <div role="group" aria-label="Filter by status" className="mt-6 flex flex-wrap gap-2">
            {FILTERS.map((key) => {
              const on = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={on}
                  data-filter={key}
                  disabled={key !== 'all' && counts[key] === 0}
                  onClick={() => setFilter(key)}
                  className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral disabled:cursor-not-allowed disabled:opacity-40 ${
                    on
                      ? 'border-spectral bg-primary/15 text-spectral'
                      : 'border-bone/25 text-bone/80 hover:border-bone/50 hover:text-bone'
                  }`}
                >
                  {FILTER_LABEL[key]}
                  <span className="rounded-full bg-bone/10 px-1.5 text-xs tabular-nums">{counts[key]}</span>
                </button>
              );
            })}
          </div>

          {shown.length === 0 ? (
            <p className="mt-6 text-bone/75">Nothing here matches this filter.</p>
          ) : (
            <ul className="mt-5 grid gap-6 xl:grid-cols-2">
              {shown.map((s) => (
                <TombstoneCard
                  key={s.id}
                  summon={s}
                  selected={selectedId === s.id}
                  onSelect={(id) => setSelectedId((cur) => (cur === id ? null : id))}
                  onDelete={askDelete}
                />
              ))}
            </ul>
          )}
        </>
      )}

      {selectedId && <DetailTabs summonId={selectedId} />}

      {pendingDelete && (
        <ConfirmDialog
          title="Delete this summon?"
          message={`"${pendingDelete.name}" and all of its files and results will be permanently removed.`}
          confirmLabel="Delete"
          onConfirm={confirmDelete}
          onCancel={() => setPendingDelete(null)}
          returnFocusRef={triggerRef}
        />
      )}
    </section>
  );
}
