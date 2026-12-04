// Turns the public report (GET /api/tombstone/{slug}) into the props of the report cards.
// Pure functions, no React: everything here is safe to run on any shape the server sends.

const LIMIT = 200;

const list = (v) => (Array.isArray(v) ? v : []);

/** A value as one line of text: JSON (so "3" and 3 differ), cut off when very long. */
export function show(v) {
  let s;
  if (v === undefined) s = 'null';
  else {
    try {
      s = JSON.stringify(v);
    } catch {
      s = String(v);
    }
    if (typeof s !== 'string') s = String(v);
  }
  return s.length > LIMIT ? `${s.slice(0, LIMIT)}…` : s;
}

/**
 * Splits the report's death era, for example "c. 2008-2020 (Python 2 reached end of life on
 * 2020-01-01)", into the years ("2008 - 2020") and the note in brackets. Anything else is kept
 * whole as the note.
 */
export function eraParts(era) {
  if (typeof era !== 'string' || !era.trim() || era === 'unknown') return { years: null, note: null };
  const years = era.match(/(\d{4})\s*[-–]\s*(\d{4})/);
  const paren = era.match(/\(([^)]*)\)/);
  return {
    years: years ? `${years[1]} - ${years[2]}` : null,
    note: paren ? paren[1] : years ? null : era.trim(),
  };
}

/** The props for the three report cards, from the report's data. */
export function reportView(data) {
  const t = data?.tombstone ?? {};
  const b = data?.birth_certificate ?? {};
  const { years, note } = eraParts(t.death_era);

  const counts = { equivalent: 0, repaired: 0, diverged: 0 };
  list(b.units).forEach((u) => {
    if (u && u.outcome in counts) counts[u.outcome] += 1;
  });

  const items = list(b.counterexamples).map((c) => ({
    status: c.repaired ? 'repaired' : 'diverged',
    title: String(c.unit ?? 'Unknown unit'),
    input: show(c.input),
    legacy: show(c.legacy_output),
    modern: show(c.modern_output),
    note: c.repaired
      ? 'Fixed by the repair loop and tested again.'
      : 'Still differs after the repair attempts.',
  }));

  const name = String(t.name ?? 'Unnamed project');
  const modern = String(b.modern_stack ?? 'modern code');
  return {
    tombstone: {
      name,
      rip: years ? `R.I.P. [ ${years} ]` : 'R.I.P.',
      chips: [t.type_label, note ? `Death era: ${note}` : null].filter(Boolean).map(String),
      summary: typeof t.summary === 'string' ? t.summary : '',
      cause: list(t.cause_of_death).map(String),
      dependencies: list(t.obsolete_tech?.dependencies).map(String),
      rot: list(t.obsolete_tech?.deprecated_apis).map((d) => [
        String(d.api ?? ''),
        `${d.file ?? ''}:${d.line ?? ''}`,
        d.note ? String(d.note) : undefined,
      ]),
    },
    certificate: {
      name,
      modern,
      units: counts,
      score: typeof b.equivalence_score === 'number' ? Math.round(b.equivalence_score * 100) : undefined,
      files: list(b.files_generated).length,
    },
    counterexamples: {
      items,
      found: items.length,
      repaired: typeof b.counterexamples_repaired === 'number'
        ? b.counterexamples_repaired
        : items.filter((c) => c.status === 'repaired').length,
    },
  };
}
