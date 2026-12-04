import { useEffect, useId, useRef, useState } from 'react';
import { Ghost, GitBranch, LoaderCircle, WandSparkles } from 'lucide-react';
import { api } from '../api/client.js';

const DEFAULT_MAX_UPLOAD_MB = 10;

const OWNER_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;

/**
 * Client-side mirror of the backend's github.com/owner/repo check.
 * Returns an error message, or null when the URL looks valid.
 */
function validateGithubUrl(value) {
  const url = (value || '').trim();
  if (!url) return 'Enter a GitHub repository URL.';
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return 'Enter a full URL like https://github.com/owner/repo.';
  }
  if (parsed.protocol !== 'https:' || parsed.host !== 'github.com' || parsed.username || parsed.password) {
    return 'The URL must start with https://github.com/.';
  }
  if (parsed.search || parsed.hash) return 'Remove the query string or fragment from the URL.';
  const segs = parsed.pathname.split('/').filter((s, i, a) => !(s === '' && i === a.length - 1));
  const [, owner, rawRepo] = segs;
  const repo = rawRepo && rawRepo.endsWith('.git') ? rawRepo.slice(0, -4) : rawRepo;
  if (!owner || !repo) return 'Use the form https://github.com/owner/repo.';
  if (!OWNER_RE.test(owner) || owner.includes('--') || !REPO_RE.test(repo) || repo === '.' || repo === '..') {
    return 'The owner or repository name is not valid.';
  }
  return null;
}

/**
 * Returns an error message, or null when the file is an acceptable zip.
 * `maxMb` is the server's MAX_UPLOAD_MB (GET /api/config); defaults to 10.
 */
function validateZipFile(file, maxMb = DEFAULT_MAX_UPLOAD_MB) {
  if (!file) return 'Choose a .zip file.';
  if (!/\.zip$/i.test(file.name)) return 'Only .zip archives are supported.';
  if (file.size > maxMb * 1024 * 1024) return `The archive is larger than ${maxMb} MB.`;
  return null;
}

// The letters along the top of the board. Purely decorative.
const BOARD_LETTERS = 'SUMMON'.split('');

/**
 * Ouija-board styled input: GitHub URL field plus zip picker.
 * Calls onSubmit({ github_url } | { file }) after client-side validation.
 *
 * A row of letters runs along the top like a ouija board, with a planchette (the little ghost) at its
 * left end. While a summoning is under way (`disabled`) the planchette glides across the letters.
 */
export default function OuijaInput({ onSubmit, disabled = false }) {
  const urlId = useId();
  const fileId = useId();
  const errId = useId();
  const [url, setUrl] = useState('');
  const [file, setFile] = useState(null);
  const [error, setError] = useState(null);
  const [maxMb, setMaxMb] = useState(DEFAULT_MAX_UPLOAD_MB);
  const fileRef = useRef(null);

  // Server-configured upload limit; keep the default if the call fails.
  useEffect(() => {
    let live = true;
    api
      .get('/api/config')
      .then((cfg) => {
        const mb = Number(cfg?.max_upload_mb);
        if (live && Number.isInteger(mb) && mb >= 1) setMaxMb(mb);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  function handleSubmit(e) {
    e.preventDefault();
    if (disabled) return;
    if (file) {
      const msg = validateZipFile(file, maxMb);
      if (msg) return setError(msg);
      setError(null);
      return onSubmit({ file });
    }
    const msg = validateGithubUrl(url);
    if (msg) return setError(msg);
    setError(null);
    onSubmit({ github_url: url.trim() });
  }

  function handleFile(e) {
    const f = e.target.files?.[0] || null;
    setFile(f);
    setError(f ? validateZipFile(f, maxMb) : null);
  }

  function clearFile() {
    setFile(null);
    setError(null);
    if (fileRef.current) fileRef.current.value = '';
  }

  const field =
    'w-full rounded-lg border bg-crypt/60 py-2.5 pr-3 pl-10 text-bone placeholder:text-bone/40 ' +
    'focus:border-spectral focus:outline-hidden focus:ring-2 focus:ring-spectral/60 disabled:opacity-50';

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-describedby={error ? errId : undefined}
      className="space-y-5 rounded-2xl border border-bone/20 bg-surface/80 p-5 shadow-[0_0_60px_-30px_rgba(188,235,148,0.4)] sm:p-7"
    >
      {/* The board's letters, with the planchette. It glides while summoning. */}
      <div
        aria-hidden="true"
        className="relative flex items-center justify-between rounded-xl border border-bone/15 bg-crypt/70 py-3 pr-5 pl-16 font-display text-lg tracking-[0.35em] text-bone/35"
      >
        <span
          className={`planchette absolute top-1/2 left-2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-spectral/50 bg-primary/15 text-spectral shadow-[0_0_18px_rgba(188,235,148,0.35)] ${
            disabled ? 'planchette-glide' : ''
          }`}
        >
          <Ghost size={20} />
        </span>
        {BOARD_LETTERS.map((letter, i) => (
          <span key={i}>{letter}</span>
        ))}
      </div>

      <div>
        <label htmlFor={urlId} className="mb-1.5 block font-body text-sm font-medium text-bone">
          GitHub repository URL
        </label>
        <div className="relative">
          <GitBranch
            size={18}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-bone/50"
          />
          <input
            id={urlId}
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://github.com/owner/repo"
            value={url}
            disabled={disabled || !!file}
            aria-invalid={error && !file ? 'true' : undefined}
            onChange={(e) => {
              setUrl(e.target.value);
              setError(null);
            }}
            className={`${field} ${error && !file ? 'border-danger' : 'border-bone/30'}`}
          />
        </div>
      </div>

      <div className="flex items-center gap-3 text-xs tracking-[0.2em] text-bone/55 uppercase" aria-hidden="true">
        <span className="h-px flex-1 bg-bone/15" />
        or
        <span className="h-px flex-1 bg-bone/15" />
      </div>

      <div>
        <label htmlFor={fileId} className="mb-1.5 block font-body text-sm font-medium text-bone">
          Upload a .zip archive (max {maxMb} MB)
        </label>
        <div className="flex items-center gap-3 rounded-lg border border-dashed border-bone/30 bg-crypt/40 p-3">
          <input
            id={fileId}
            ref={fileRef}
            type="file"
            accept=".zip,application/zip"
            disabled={disabled}
            onChange={handleFile}
            className="block w-full text-sm text-bone/80 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-primary/20 file:px-3 file:py-2 file:font-medium file:text-spectral hover:file:bg-primary/30 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
          />
          {file && (
            <button
              type="button"
              onClick={clearFile}
              disabled={disabled}
              className="shrink-0 rounded-lg border border-bone/30 px-3 py-2 text-sm text-bone hover:border-spectral hover:text-spectral focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {error && (
        <p id={errId} role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={disabled}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground shadow-[0_0_24px_rgba(163,217,119,0.25)] hover:bg-primary-hover active:bg-primary-active focus:outline-hidden focus-visible:ring-2 focus-visible:ring-spectral focus-visible:ring-offset-2 focus-visible:ring-offset-crypt disabled:cursor-not-allowed disabled:opacity-60"
      >
        {disabled ? (
          <LoaderCircle size={18} aria-hidden="true" className="animate-spin" />
        ) : (
          <WandSparkles size={18} aria-hidden="true" />
        )}
        {disabled ? 'Summoning…' : 'Summon'}
      </button>
    </form>
  );
}
