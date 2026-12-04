const BASE = (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/$/, '');

// The AuthProvider registers a callback here, so the client never imports React code.
let unauthenticatedHandler = null;

/** Register (or clear with null) the callback run on a 401 `unauthenticated` response. */
export function setUnauthenticatedHandler(fn) {
  unauthenticatedHandler = typeof fn === 'function' ? fn : null;
}

/**
 * Report an expired session. Auth endpoints are excluded: /api/auth/me is the
 * session probe and login/register 401s are form errors.
 */
export function notifyUnauthenticated(path, status, code) {
  if (status !== 401 || code !== 'unauthenticated') return;
  if (String(path).startsWith('/api/auth/')) return;
  unauthenticatedHandler?.();
}

/** Error carrying the backend's `{ code, message }` payload. */
class ApiError extends Error {
  constructor(code, message, status, retryAfter = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    /** Seconds from the Retry-After header (429), or null. */
    this.retryAfter = retryAfter;
  }
}

function parseRetryAfter(res) {
  const raw = res.headers?.get?.('retry-after');
  const n = raw == null ? NaN : Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.ceil(n) : null;
}

async function toApiError(res) {
  let code = 'http_error';
  let message = `Request failed (${res.status})`;
  try {
    const body = await res.json();
    const err = body && typeof body.code === 'string' ? body : body?.detail;
    if (err && typeof err.code === 'string') code = err.code;
    if (err && typeof err.message === 'string') message = err.message;
  } catch {
    // Non-JSON body: keep generic message.
  }
  return new ApiError(code, message, res.status, parseRetryAfter(res));
}

/**
 * fetch wrapper: prefixes the API base, sends the auth cookie, serializes JSON
 * bodies (FormData passes through), and throws ApiError on non-2xx.
 */
export async function request(path, { method = 'GET', body, headers = {}, signal } = {}) {
  const init = {
    method,
    signal,
    // Send the httpOnly auth cookie (same-origin through the Vite proxy).
    credentials: 'same-origin',
    headers: { ...headers },
  };
  if (body !== undefined) {
    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      init.body = body;
    } else {
      init.body = JSON.stringify(body);
      init.headers['Content-Type'] = 'application/json';
    }
  }

  let res;
  try {
    res = await fetch(`${BASE}${path}`, init);
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new ApiError('network_error', 'Could not reach the server.', 0);
  }
  if (!res.ok) {
    const err = await toApiError(res);
    notifyUnauthenticated(path, err.status, err.code);
    throw err;
  }
  if (res.status === 204) return null;
  const type = res.headers.get('content-type') || '';
  return type.includes('application/json') ? res.json() : res.text();
}

/** GET a binary resource (with the auth cookie) and return it as a Blob. */
export async function requestBlob(path, { signal } = {}) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: 'GET',
      signal,
      credentials: 'same-origin',
    });
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new ApiError('network_error', 'Could not reach the server.', 0);
  }
  if (!res.ok) {
    const err = await toApiError(res);
    notifyUnauthenticated(path, err.status, err.code);
    throw err;
  }
  return res.blob();
}

export const api = {
  get: (path, opts) => request(path, { ...opts, method: 'GET' }),
  post: (path, body, opts) => request(path, { ...opts, method: 'POST', body }),
  put: (path, body, opts) => request(path, { ...opts, method: 'PUT', body }),
  del: (path, opts) => request(path, { ...opts, method: 'DELETE' }),
};
