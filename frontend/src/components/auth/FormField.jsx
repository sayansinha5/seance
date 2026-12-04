import { useId, useState } from 'react';
import { Eye, EyeOff, LoaderCircle, Skull } from 'lucide-react';

const inputCls =
  'w-full rounded-lg border bg-crypt/60 py-2.5 text-bone placeholder:text-bone/40 ' +
  'focus:border-spectral focus:outline-hidden focus:ring-2 focus:ring-spectral/60 disabled:opacity-50';

/**
 * Labelled input with an inline error wired through aria-invalid / aria-describedby.
 * `icon` is an optional lucide icon shown inside the field, on the left, to make the field easy to
 * recognise at a glance (decorative: the label names the field).
 */
export function FormField({ label, error, hint, icon: Icon, type = 'text', passwordToggle = false, ...rest }) {
  const id = useId();
  const errId = `${id}-error`;
  const hintId = `${id}-hint`;
  const [shown, setShown] = useState(false);
  const describedBy = [error ? errId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;
  const inputType = passwordToggle && shown ? 'text' : type;

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-body text-sm font-medium text-bone">
        {label}
      </label>
      <div className="relative">
        {Icon && (
          <Icon
            size={18}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-bone/50"
          />
        )}
        <input
          id={id}
          type={inputType}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy}
          className={`${inputCls} ${error ? 'border-danger' : 'border-bone/30'} ${Icon ? 'pl-10' : 'pl-3'} ${passwordToggle ? 'pr-12' : 'pr-3'}`}
          {...rest}
        />
        {passwordToggle && (
          <button
            type="button"
            onClick={() => setShown((s) => !s)}
            aria-pressed={shown}
            aria-label={shown ? 'Hide password' : 'Show password'}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-bone/60 hover:text-spectral focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
          >
            {shown ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
          </button>
        )}
      </div>
      {hint && (
        <p id={hintId} className="mt-1.5 text-xs text-bone/65">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} className="mt-1.5 text-sm text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}

/** The red message above a form when the server refuses a request. */
export function FormAlert({ children }) {
  if (!children) return null;
  return (
    <p
      role="alert"
      className="flex items-start gap-2.5 rounded-lg border border-danger-border bg-danger-bg px-3 py-2.5 text-sm text-red-300"
    >
      <Skull size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/**
 * The form's submit button: full width, with an icon, and a spinner and the `busyLabel` while the
 * request is pending (it is disabled then, so a form cannot be sent twice).
 */
export function SubmitButton({ pending, label, busyLabel, icon: Icon }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground shadow-[0_0_24px_rgba(163,217,119,0.25)] hover:bg-primary-hover active:bg-primary-active focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral focus-visible:ring-offset-2 focus-visible:ring-offset-crypt disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? (
        <LoaderCircle size={18} aria-hidden="true" className="animate-spin" />
      ) : (
        <Icon size={18} aria-hidden="true" />
      )}
      {pending ? busyLabel : label}
    </button>
  );
}

/** Message shown for a failed auth request. `context` is 'login' or 'register'. */
export function serverMessage(err, context) {
  if (err?.status === 429 || err?.code === 'rate_limited') {
    const s = err.retryAfter;
    return s != null
      ? `Too many attempts. Try again in ${s} ${s === 1 ? 'second' : 'seconds'}.`
      : 'Too many attempts. Try again later.';
  }
  if (err?.code === 'email_taken') return 'An account with this email is already registered.';
  if (err?.code === 'invalid_credentials') return 'Invalid email or password.';
  if (err?.code === 'network_error') return 'Could not reach the server. Try again.';
  if (err?.code === 'invalid_request') return 'Some details are not valid. Check the fields and try again.';
  return context === 'login' ? 'Could not log in. Try again.' : 'Could not create the account. Try again.';
}
