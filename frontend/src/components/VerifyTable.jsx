import { Fragment, useState } from 'react';
import { Check, CircleHelp, Minus, RotateCw, X } from 'lucide-react';

const OUTCOME = {
  equivalent: { label: 'Equivalent', Icon: Check, cls: 'border-spectral text-spectral' },
  repaired: { label: 'Repaired', Icon: RotateCw, cls: 'border-primary text-primary' },
  diverged: { label: 'Diverged', Icon: X, cls: 'border-blood text-bone bg-blood/40' },
  skipped: { label: 'Skipped', Icon: Minus, cls: 'border-moss text-bone/80' },
};

const LIMIT = 300;

function formatPct(score) {
  if (typeof score !== 'number' || Number.isNaN(score)) return '—';
  return `${Math.round(score * 1000) / 10}%`;
}

export function stringify(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
}

function OutcomeBadge({ outcome }) {
  const o = OUTCOME[outcome] || { label: outcome || 'Unknown', Icon: CircleHelp, cls: 'border-moss text-bone/80' };
  return (
    <span className={`inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-sm ${o.cls}`}>
      <o.Icon size={16} aria-hidden="true" />
      {o.label}
    </span>
  );
}

function Value({ text, differs, label }) {
  const [full, setFull] = useState(false);
  const long = text.length > LIMIT;
  const shown = long && !full ? `${text.slice(0, LIMIT)}…` : text;
  return (
    <div>
      <pre
        data-differs={differs ? 'true' : 'false'}
        className={`overflow-x-auto whitespace-pre-wrap break-words rounded-sm p-2 font-mono text-xs ${
          differs ? 'border border-blood bg-blood/30 text-bone' : 'bg-moss/20 text-bone/90'
        }`}
      >
        {shown}
      </pre>
      {long && (
        <button
          type="button"
          aria-expanded={full}
          onClick={() => setFull((f) => !f)}
          className="mt-1 rounded-sm text-xs text-spectral underline focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
        >
          {full ? `Show less ${label}` : `Show full ${label}`}
        </button>
      )}
    </div>
  );
}

// A DOM scenario is shown as its steps (what the test clicked, typed or waited for) and, for each
// version, what the page looked like after the last step. Plain text only.
function stepText(s) {
  if (!s || typeof s !== 'object') return String(s);
  const parts = [s.action];
  if (s.selector) parts.push(s.selector);
  if (s.value !== null && s.value !== undefined && s.value !== '') parts.push(JSON.stringify(s.value));
  return parts.join(' ');
}

function DomCounterexample({ ce, index }) {
  const input = ce.input_json || {};
  const steps = Array.isArray(input.steps) ? input.steps : [];
  const legacy = stringify(ce.legacy_output);
  const modern = stringify(ce.modern_output);
  const differs = legacy !== modern;
  return (
    <li className="rounded-sm border border-moss p-3">
      <p className="text-sm text-bone">
        Counterexample {index + 1}: scenario <span className="font-mono">{String(input.scenario ?? '')}</span>
        {ce.repaired && <span className="ml-2 text-primary">(fixed by repair)</span>}
      </p>
      <p className="mt-2 text-xs text-bone/70">Steps{input.at ? `, differs ${input.at}` : ''}</p>
      {steps.length === 0 ? (
        <p className="text-xs text-bone/80">No steps; the pages differed right after loading.</p>
      ) : (
        <ol className="list-decimal pl-5 font-mono text-xs text-bone/90">
          {steps.map((s, i) => (
            <li key={i}>{stepText(s)}</li>
          ))}
        </ol>
      )}
      <div className="mt-2 grid gap-2 md:grid-cols-2">
        <div>
          <p className="text-xs text-bone/70">Legacy page showed</p>
          <Value text={legacy} differs={differs} label="legacy page" />
        </div>
        <div>
          <p className="text-xs text-bone/70">Modern page showed</p>
          <Value text={modern} differs={differs} label="modern page" />
        </div>
      </div>
      {differs && <p className="mt-1 text-xs text-bone/70">The pages differ.</p>}
    </li>
  );
}

function Counterexample({ ce, index }) {
  if (ce.input_json && ce.input_json.kind === 'dom') return <DomCounterexample ce={ce} index={index} />;
  const input = stringify(ce.input_json);
  const legacy = stringify(ce.legacy_output);
  const modern = stringify(ce.modern_output);
  const differs = legacy !== modern;
  return (
    <li className="rounded-sm border border-moss p-3">
      <p className="text-sm text-bone">
        Counterexample {index + 1}
        {ce.repaired && <span className="ml-2 text-primary">(fixed by repair)</span>}
      </p>
      <p className="mt-2 text-xs text-bone/70">Input</p>
      <Value text={input} differs={false} label="input" />
      <div className="mt-2 grid gap-2 md:grid-cols-2">
        <div>
          <p className="text-xs text-bone/70">Legacy output</p>
          <Value text={legacy} differs={differs} label="legacy output" />
        </div>
        <div>
          <p className="text-xs text-bone/70">Modern output</p>
          <Value text={modern} differs={differs} label="modern output" />
        </div>
      </div>
      {differs && <p className="mt-1 text-xs text-bone/70">Outputs differ.</p>}
    </li>
  );
}

/**
 * Per-unit verification results. `equivalenceScore` is a 0..1 fraction.
 */
export default function VerifyTable({ results = [], equivalenceScore }) {
  const [open, setOpen] = useState({});
  const toggle = (i) => setOpen((o) => ({ ...o, [i]: !o[i] }));

  const skipped = results.filter((r) => r.outcome === 'skipped').length;
  const tested = results.length - skipped;
  const measured = typeof equivalenceScore === 'number' && !Number.isNaN(equivalenceScore);

  return (
    <section aria-label="Verification results">
      <p className="mb-1 text-bone">
        Equivalence Score:{' '}
        <strong className="font-mono">
          {measured ? formatPct(equivalenceScore) : results.length > 0 ? 'Not measured' : '—'}
        </strong>
      </p>
      {results.length > 0 && (
        <p className="mb-3 text-sm text-bone/80">
          {tested} unit{tested === 1 ? '' : 's'} tested, {skipped} skipped.
          {!measured && tested === 0 && ' No units could be tested; see skip reasons below.'}
        </p>
      )}
      {results.length === 0 ? (
        <p className="text-bone/80">No verification results yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-bone">
            <caption className="sr-only">Verification outcome per behavior unit</caption>
            <thead>
              <tr className="border-b border-moss">
                <th scope="col" className="p-2">Unit</th>
                <th scope="col" className="p-2">Outcome</th>
                <th scope="col" className="p-2">Skip reason</th>
                <th scope="col" className="p-2">Examples / scenarios run</th>
                <th scope="col" className="p-2">Counterexamples</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r, i) => {
                const ces = r.counterexamples || [];
                const rowId = `ce-row-${i}`;
                return (
                  <Fragment key={`${r.unit_name}-${i}`}>
                    <tr className="border-b border-moss/50">
                      <th scope="row" className="p-2 font-mono font-normal">{r.unit_name}</th>
                      <td className="p-2"><OutcomeBadge outcome={r.outcome} /></td>
                      <td className="p-2">{r.skip_reason || '—'}</td>
                      <td className="p-2 font-mono">{r.examples_run ?? 0}</td>
                      <td className="p-2">
                        {ces.length === 0 ? (
                          '—'
                        ) : (
                          <button
                            type="button"
                            aria-expanded={!!open[i]}
                            aria-controls={rowId}
                            onClick={() => toggle(i)}
                            className="rounded-sm border border-moss px-2 py-1 hover:text-primary focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            {open[i] ? 'Hide' : 'Show'} {ces.length} counterexample{ces.length === 1 ? '' : 's'}
                            <span className="sr-only"> for {r.unit_name}</span>
                          </button>
                        )}
                      </td>
                    </tr>
                    {open[i] && ces.length > 0 && (
                      <tr id={rowId} className="border-b border-moss/50">
                        <td colSpan={5} className="p-2">
                          <ul className="space-y-3">
                            {ces.map((ce, j) => (
                              <Counterexample key={j} ce={ce} index={j} />
                            ))}
                          </ul>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
