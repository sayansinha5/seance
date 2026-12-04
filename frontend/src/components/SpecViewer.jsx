import { useEffect, useId, useState } from 'react';
import { api } from '../api/client.js';

const linesToList = (text) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
const listToLines = (list) => (list || []).join('\n');

function toDraft(spec) {
  return {
    summary: spec?.summary ?? '',
    causeText: listToLines(spec?.cause_of_death),
    depsText: listToLines(spec?.dependencies),
    deprecated: (spec?.deprecated || []).map((d) => ({ ...d })),
    units: (spec?.units || []).map((u) => ({ ...u })),
  };
}

function fromDraft(base, draft) {
  return {
    ...base,
    summary: draft.summary.trim(),
    cause_of_death: linesToList(draft.causeText),
    dependencies: linesToList(draft.depsText),
    deprecated: draft.deprecated,
    units: draft.units,
  };
}

/** Returns a list of validation messages for the draft (empty when valid). */
function validateDraft(draft) {
  const errors = [];
  if (!draft.summary.trim()) errors.push('Summary must not be empty.');
  draft.deprecated.forEach((d, i) => {
    if (!d.note.trim()) errors.push(`Deprecated API ${d.api} (${d.file}:${d.line}) needs a note.`);
    if (!d.api.trim()) errors.push(`Deprecated entry ${i + 1} needs an API name.`);
  });
  draft.units.forEach((u) => {
    if (!u.description.trim()) errors.push(`Behavior unit ${u.name} needs a description.`);
  });
  return errors;
}

const field =
  'w-full rounded-sm border border-bone/40 bg-crypt px-3 py-2 text-bone focus:outline-hidden focus:ring-2 focus:ring-spectral disabled:opacity-50';
const btn =
  'rounded-sm border border-bone/40 px-3 py-2 text-sm text-bone focus:outline-hidden focus:ring-2 focus:ring-spectral disabled:opacity-50';

/**
 * Editable Behavior Spec. Save sends PUT /api/summons/{id}/spec (clears approval),
 * Approve sends POST /api/summons/{id}/approve.
 *
 * Props: summonId, spec, approved, onChange(spec) after save, onApproved() after approve.
 */
export default function SpecViewer({ summonId, spec, approved = false, onChange, onApproved }) {
  const uid = useId();
  const [draft, setDraft] = useState(() => toDraft(spec));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(null); // 'save' | 'approve' | null
  const [error, setError] = useState(null);
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    if (!dirty) setDraft(toDraft(spec));
  }, [spec]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!spec) return null;

  const errors = validateDraft(draft);
  const disabled = busy !== null;

  function update(patch) {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
    setError(null);
  }

  async function save() {
    if (errors.length) {
      setShowErrors(true);
      return null;
    }
    setBusy('save');
    setError(null);
    const body = fromDraft(spec, draft);
    try {
      await api.put(`/api/summons/${summonId}/spec`, body);
      setDirty(false);
      setShowErrors(false);
      onChange?.(body);
      return body;
    } catch (e) {
      setError(e.message || 'Could not save the spec.');
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function approve() {
    setBusy('approve');
    setError(null);
    try {
      await api.post(`/api/summons/${summonId}/approve`);
      onApproved?.();
    } catch (e) {
      setError(e.message || 'Could not approve the spec.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      aria-label="Behavior Spec"
      className="space-y-6 rounded-2xl border border-bone/15 bg-surface/70 p-5 sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-body text-lg font-semibold text-bone">Behavior Spec</h2>
        {approved && !dirty && (
          <span className="rounded-sm bg-moss px-2 py-1 text-sm text-bone" role="status">
            Approved
          </span>
        )}
      </div>

      <div>
        <label htmlFor={`${uid}-summary`} className="mb-1 block font-body text-base font-semibold text-bone">
          Summary
        </label>
        <textarea
          id={`${uid}-summary`}
          rows={3}
          value={draft.summary}
          disabled={disabled}
          aria-invalid={!draft.summary.trim() ? 'true' : undefined}
          onChange={(e) => update({ summary: e.target.value })}
          className={field}
        />
      </div>

      <div>
        <label htmlFor={`${uid}-cause`} className="mb-1 block font-body text-base font-semibold text-bone">
          Cause of death (one per line)
        </label>
        <textarea
          id={`${uid}-cause`}
          rows={3}
          value={draft.causeText}
          disabled={disabled}
          onChange={(e) => update({ causeText: e.target.value })}
          className={field}
        />
      </div>

      <div>
        <label htmlFor={`${uid}-deps`} className="mb-1 block font-body text-base font-semibold text-bone">
          Dependencies (one per line)
        </label>
        <textarea
          id={`${uid}-deps`}
          rows={3}
          value={draft.depsText}
          disabled={disabled}
          onChange={(e) => update({ depsText: e.target.value })}
          className={field}
        />
      </div>

      <div>
        <h3 className="mb-2 font-body text-base font-semibold text-bone">Deprecated APIs</h3>
        {draft.deprecated.length === 0 ? (
          <p className="text-sm text-bone/70">None found.</p>
        ) : (
          <ul className="space-y-3">
            {draft.deprecated.map((d, i) => (
              <li key={`${d.file}:${d.line}:${d.api}:${i}`} className="rounded-sm border border-bone/20 p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-bone">
                    <code>{d.api}</code> <span className="text-bone/70">{`${d.file}:${d.line}`}</span>
                  </p>
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={`Remove deprecated API ${d.api} at ${d.file}:${d.line}`}
                    onClick={() => update({ deprecated: draft.deprecated.filter((_, j) => j !== i) })}
                    className={btn}
                  >
                    Remove
                  </button>
                </div>
                <label htmlFor={`${uid}-dep-note-${i}`} className="sr-only">
                  {`Note for ${d.api} at ${d.file}:${d.line}`}
                </label>
                <input
                  id={`${uid}-dep-note-${i}`}
                  type="text"
                  value={d.note}
                  disabled={disabled}
                  onChange={(e) =>
                    update({
                      deprecated: draft.deprecated.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)),
                    })
                  }
                  className={`${field} mt-2`}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h3 className="mb-2 font-body text-base font-semibold text-bone">Behavior units</h3>
        {draft.units.length === 0 ? (
          <p className="text-sm text-bone/70">None.</p>
        ) : (
          <ul className="space-y-3">
            {draft.units.map((u, i) => (
              <li key={`${u.file}:${u.name}:${i}`} className="rounded-sm border border-bone/20 p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-bone">
                    <code>{u.signature || u.name}</code> <span className="text-bone/70">{u.file}</span>
                    {!u.pure && <span className="ml-2 text-sm text-bone/70">(impure)</span>}
                  </p>
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={`Remove behavior unit ${u.name}`}
                    onClick={() => update({ units: draft.units.filter((_, j) => j !== i) })}
                    className={btn}
                  >
                    Remove
                  </button>
                </div>
                <label htmlFor={`${uid}-unit-desc-${i}`} className="sr-only">
                  {`Description of ${u.name}`}
                </label>
                <textarea
                  id={`${uid}-unit-desc-${i}`}
                  rows={2}
                  value={u.description}
                  disabled={disabled}
                  onChange={(e) =>
                    update({
                      units: draft.units.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)),
                    })
                  }
                  className={`${field} mt-2`}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      {showErrors && errors.length > 0 && (
        <ul role="alert" className="list-disc pl-5 text-sm text-red-300">
          {errors.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={save} disabled={disabled || !dirty} className={btn}>
          {busy === 'save' ? 'Saving…' : 'Save changes'}
        </button>
        <button
          type="button"
          onClick={approve}
          disabled={disabled || dirty || approved}
          className="rounded-sm bg-moss px-3 py-2 text-sm text-bone focus:outline-hidden focus:ring-2 focus:ring-spectral disabled:opacity-50"
        >
          {busy === 'approve' ? 'Approving…' : approved ? 'Approved' : 'Approve'}
        </button>
      </div>
      {dirty && <p className="text-sm text-bone/70">You have unsaved changes. Save before approving.</p>}
    </section>
  );
}
