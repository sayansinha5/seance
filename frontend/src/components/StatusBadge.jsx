import { CircleCheck, Flame, Hourglass, Skull } from 'lucide-react';
import { statusLabel } from './summonFormat.js';

// Where a summon is in its life, as one of four groups, so a badge, a filter and a count all agree:
//   resurrected: it came back; failed: it died in the ritual;
//   active: a stage is running right now; waiting: it is waiting for you (to start or to approve).
export function statusGroup(status) {
  if (status === 'resurrected') return 'resurrected';
  if (status === 'failed') return 'failed';
  if (status === 'autopsy' || status === 'resurrecting' || status === 'verifying') return 'active';
  return 'waiting';
}

export const GROUP_LABEL = {
  resurrected: 'Resurrected',
  active: 'In progress',
  waiting: 'Waiting',
  failed: 'Failed',
};

// One look per group. `active` has a flickering flame, like the glowing pumpkin on a summon's page.
const LOOK = {
  resurrected: { Icon: CircleCheck, cls: 'border-primary/50 bg-primary/10 text-primary' },
  active: { Icon: Flame, cls: 'border-warning-border bg-warning-bg text-warning' },
  waiting: { Icon: Hourglass, cls: 'border-bone/25 bg-bone/5 text-bone/80' },
  failed: { Icon: Skull, cls: 'border-danger-border bg-danger-bg text-danger' },
};

/** A small pill with an icon and the status in words (never colour alone). */
export default function StatusBadge({ status, className = '' }) {
  const group = statusGroup(status);
  const { Icon, cls } = LOOK[group];
  return (
    <span
      data-group={group}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls} ${className}`}
    >
      <Icon size={13} aria-hidden="true" className={group === 'active' ? 'candle-flicker' : ''} />
      {statusLabel(status)}
    </span>
  );
}
