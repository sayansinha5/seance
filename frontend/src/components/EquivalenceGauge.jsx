/**
 * Accessible Equivalence Score gauge. `score` is a 0-1 fraction.
 * Value is conveyed by role=meter semantics, a text percentage and a label,
 * never by color alone.
 */
export default function EquivalenceGauge({ score, unitsTested }) {
  // null/undefined means no unit could be tested: show "not measured", never 0%.
  if (typeof score !== 'number' || !Number.isFinite(score)) {
    return (
      <div>
        <p className="font-display text-4xl" aria-label="Equivalence Score: not measured">
          Not measured
        </p>
        <p className="text-sm">No units could be tested; see skip reasons.</p>
      </div>
    );
  }
  const fraction = Math.min(1, Math.max(0, score));
  const pct = Math.round(fraction * 100);
  const label = pct >= 90 ? 'Faithful' : pct >= 60 ? 'Partial' : 'Diverging';
  return (
    <div>
      <div className="flex items-baseline gap-3">
        <span className="font-display text-4xl">{pct}%</span>
        <span className="text-sm">
          Equivalence Score ({label}
          {unitsTested != null ? `, ${unitsTested} unit(s) tested` : ''})
        </span>
      </div>
      <div
        role="meter"
        aria-label="Equivalence Score"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`${pct}% (${label})`}
        className="mt-2 h-3 w-full overflow-hidden rounded-sm border border-current"
      >
        <div className="h-full bg-current" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
