import { useEffect, useRef, useState } from 'react';
import { notifyUnauthenticated } from '../api/client.js';

const BASE = (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/$/, '');

const BACKOFF_BASE_MS = 500;
const BACKOFF_MAX_MS = 15000;

/** Exponential backoff delay for the given retry attempt (0-based). */
function backoffDelay(attempt, base = BACKOFF_BASE_MS, max = BACKOFF_MAX_MS) {
  return Math.min(max, base * 2 ** Math.max(0, attempt));
}

/**
 * Incremental SSE frame parser. `push(chunk)` accepts decoded text and returns
 * the frames completed by it as `{ id, event, data }`. Comment lines (":
 * keep-alive") are ignored; frames without data are dropped. Handles
 * \n, \r\n and \r line endings and chunk boundaries anywhere in the stream.
 */
function createSSEParser() {
  let buffer = '';
  let id = null;
  let event = null;
  let data = [];

  function dispatch(out) {
    if (data.length > 0) out.push({ id, event, data: data.join('\n') });
    event = null;
    data = [];
  }

  function line(text, out) {
    if (text === '') return dispatch(out);
    if (text.startsWith(':')) return undefined;
    const i = text.indexOf(':');
    const field = i === -1 ? text : text.slice(0, i);
    let value = i === -1 ? '' : text.slice(i + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'id') id = value;
    else if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
    return undefined;
  }

  return {
    push(chunk) {
      const out = [];
      buffer += chunk;
      let m;
      const re = /\r\n|\n|\r/g;
      let start = 0;
      while ((m = re.exec(buffer)) !== null) {
        // A trailing lone \r may be the first half of \r\n; wait for more data.
        if (m[0] === '\r' && re.lastIndex === buffer.length) break;
        line(buffer.slice(start, m.index), out);
        start = re.lastIndex;
      }
      buffer = buffer.slice(start);
      return out;
    },
  };
}

/**
 * Subscribe to GET /api/summons/{id}/events. EventSource can't
 * use fetch options such as credentials, so this uses fetch + ReadableStream
 * with `credentials: 'same-origin'` (sends the auth cookie). A 401 `unauthenticated`
 * closes the stream (no retry) and reports an expired session.
 *
 * Reconnects with exponential backoff, resuming via `?after=<lastId>`, and
 * calls `onSync()` after every (re)connect so callers can refetch the Summon
 * state. Aborts on unmount or when `summonId` changes.
 *
 * @param {string|null} summonId  falsy disables the stream
 * @param {{ onEvent?: (ev: object, id: number|null) => void, onSync?: () => void,
 *           enabled?: boolean }} [opts]
 * @returns {{ events: object[], status: 'idle'|'connecting'|'open'|'reconnecting'|'closed' }}
 */
export function useSSE(summonId, { onEvent, onSync, enabled = true } = {}) {
  const [events, setEvents] = useState([]);
  const [status, setStatus] = useState('idle');
  const handlers = useRef({ onEvent, onSync });
  handlers.current = { onEvent, onSync };

  useEffect(() => {
    setEvents([]);
    if (!summonId || !enabled) {
      setStatus('idle');
      return undefined;
    }

    const controller = new AbortController();
    const { signal } = controller;
    let lastId = 0;
    let attempt = 0;
    let timer = null;
    let wake = null;

    const sleep = (ms) =>
      new Promise((resolve) => {
        wake = resolve;
        timer = setTimeout(resolve, ms);
      });

    async function connect() {
      const url = `${BASE}/api/summons/${encodeURIComponent(summonId)}/events?after=${lastId}`;
      const res = await fetch(url, {
        credentials: 'same-origin',
        headers: { Accept: 'text/event-stream' },
        signal,
      });
      if (res.status === 401) {
        let code = 'unauthenticated';
        try {
          const body = await res.json();
          const err = typeof body?.code === 'string' ? body : body?.detail;
          if (err && typeof err.code === 'string') code = err.code;
        } catch {
          // Non-JSON 401: treat as unauthenticated.
        }
        notifyUnauthenticated('/api/summons', 401, code);
      }
      if (!res.ok || !res.body) {
        const err = new Error(`SSE connect failed (${res.status})`);
        err.status = res.status;
        throw err;
      }
      attempt = 0;
      setStatus('open');
      handlers.current.onSync?.();

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const parser = createSSEParser();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        for (const frame of parser.push(decoder.decode(value, { stream: true }))) {
          const fid = frame.id !== null && /^\d+$/.test(frame.id) ? Number(frame.id) : null;
          if (fid !== null) {
            if (fid <= lastId) continue; // already seen (replay overlap)
            lastId = fid;
          }
          let payload;
          try {
            payload = JSON.parse(frame.data);
          } catch {
            continue;
          }
          setEvents((prev) => [...prev, payload]);
          handlers.current.onEvent?.(payload, fid);
        }
      }
    }

    async function run() {
      setStatus('connecting');
      while (!signal.aborted) {
        try {
          await connect();
        } catch (e) {
          if (signal.aborted || e?.name === 'AbortError') return;
          // 4xx (e.g. 404 not owned) will not heal by retrying.
          if (e?.status >= 400 && e?.status < 500 && e.status !== 408 && e.status !== 429) {
            setStatus('closed');
            return;
          }
        }
        if (signal.aborted) return;
        setStatus('reconnecting');
        await sleep(backoffDelay(attempt));
        attempt += 1;
      }
    }

    run();

    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
      if (wake) wake();
    };
  }, [summonId, enabled]);

  return { events, status };
}

export default useSSE;
