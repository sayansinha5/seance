// How a summon's data is written for people: its type, its status, its score and its date.
// (The logo for each type is in TechLogo.jsx.)

const TYPE_LABEL = { python2: 'Python 2', jquery: 'jQuery' };

const STATUS_LABEL = {
  summoned: 'Summoned',
  autopsy: 'Autopsy in progress',
  autopsy_complete: 'Awaiting approval',
  resurrecting: 'Resurrecting',
  verifying: 'Verifying',
  resurrected: 'Resurrected',
  failed: 'Failed',
};

export function typeLabel(t) {
  return TYPE_LABEL[t] || t || 'Unknown';
}

export function statusLabel(s) {
  return STATUS_LABEL[s] || s || 'Unknown';
}

/** Equivalence score arrives as a 0..1 fraction; null/undefined means not scored. */
export function formatScore(score, status) {
  if (typeof score !== 'number' || Number.isNaN(score)) {
    // A finished verification with no score means no unit could be tested.
    return status === 'resurrected' ? 'Not measured' : '—';
  }
  return `${Math.round(score * 1000) / 10}%`;
}

export function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
