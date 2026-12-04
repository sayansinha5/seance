// Client-side mirror of backend/app/schemas.py (accounts section).
const NAME_MAX = 50;
const EMAIL_MAX = 254;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 128;

const CONTROL_RE = /[\p{Cc}\p{Cs}\u2028\u2029]/u;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Length in code points, as the backend counts characters.
const len = (s) => Array.from(s).length;

export function validateName(value, label) {
  const v = (value ?? '').trim();
  if (!v) return `Enter your ${label}.`;
  if (len(v) > NAME_MAX) return `Use at most ${NAME_MAX} characters.`;
  if (CONTROL_RE.test(v)) return 'Remove control characters.';
  return null;
}

export function validateEmail(value) {
  const v = (value ?? '').trim();
  if (!v) return 'Enter your email address.';
  if (v.length > EMAIL_MAX) return `Use at most ${EMAIL_MAX} characters.`;
  if (!EMAIL_RE.test(v)) return 'Enter a valid email address, like name@example.com.';
  return null;
}

/** Registration: 8 to 128 characters, not only whitespace. */
export function validateNewPassword(value) {
  const v = value ?? '';
  if (!v) return 'Choose a password.';
  const n = len(v);
  if (n < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (n > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  if (!v.trim()) return 'The password cannot be only spaces.';
  return null;
}

/** Login is lenient, like the backend: only presence and the length cap. */
export function validateLoginPassword(value) {
  const v = value ?? '';
  if (!v) return 'Enter your password.';
  if (len(v) > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  return null;
}

/** Drop empty entries so `{}` means valid. */
export function compact(errors) {
  return Object.fromEntries(Object.entries(errors).filter(([, v]) => v));
}

/** Only same-app absolute paths, never the auth screens themselves. */
export function safeRedirect(from, fallback = '/summon') {
  const path = typeof from === 'string' ? from : from?.pathname;
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) return fallback;
  if (path.includes('\\')) return fallback;
  if (path === '/login' || path === '/register') return fallback;
  const search = typeof from === 'object' && typeof from?.search === 'string' ? from.search : '';
  return path + search;
}
