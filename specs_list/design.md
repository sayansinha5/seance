# Design Document

## Overview

Séance is a three-tier app: a React/Tailwind SPA, a FastAPI backend running a staged pipeline (Summon → Autopsy → Resurrect → Verify → Report), and MySQL for persistence. Untrusted code runs in a Docker-based Sandbox. All LLM calls go through a provider-agnostic `LLMClient` configured by `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`.

```
React SPA ──REST + SSE──> FastAPI ──> Pipeline Orchestrator ──> LLMClient ──> Provider
                              │                │
                              │                └──> Sandbox Runner (Docker, no network)
                              └──> MySQL (SQLAlchemy + Alembic)
```

## Repository Layout

```
seance/
├── LICENSE                     # MIT
├── README.md
├── docker-compose.yml          # mysql, backend, frontend
├── .env.example                # LLM_PROVIDER, LLM_MODEL, LLM_API_KEY, DATABASE_URL
├── .kiro/                      # specs, steering, hooks, agents (committed!)
├── demo-corpses/               # 3 pre-picked dead projects
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py           # env loading + validation
│   │   ├── db.py, models.py, schemas.py
│   │   ├── routers/            # summons.py, events.py, reports.py
│   │   ├── llm/                # base.py, anthropic.py, openai.py, gemini.py, factory.py
│   │   ├── pipeline/           # orchestrator.py, summon.py, autopsy.py,
│   │   │                       # resurrect.py, verify.py, report.py
│   │   ├── sandbox/            # runner.py, images/ (python2, python3, node)
│   │   └── utils/              # github.py, archive.py, detect.py, events.py
│   ├── tests/
│   └── alembic/
└── frontend/
    ├── tailwind.config.js
    └── src/
        ├── App.jsx, main.jsx   # router: '/' -> Landing
        ├── api/                # client.js, useSSE.js
        ├── components/         # NavBar, Footer, LandingHero, RitualSteps, ProofSection,
        │                       # SampleTombstone, OuijaInput, CandleProgress, IncantationLog,
        │                       # TombstoneCard, SpecViewer, CodePreview, VerifyTable
        ├── pages/              # Landing.jsx ('/'), Summon.jsx ('/summon'), SummonDetail.jsx,
        │                       # Graveyard.jsx, Tombstone.jsx, NotFound.jsx
        └── theme/
```

## Components and Interfaces

### Config (`config.py`)
Loads and validates env at import time.
```python
class Settings(BaseSettings):
    LLM_PROVIDER: Literal["anthropic", "openai", "gemini"]
    LLM_MODEL: str
    LLM_API_KEY: SecretStr
    DATABASE_URL: str
    SANDBOX_TIMEOUT_S: int = 10
    SANDBOX_MEM_MB: int = 256
    PBT_EXAMPLES: int = 100
```
Missing/invalid values raise a `ValidationError` naming the variable (Req 8.3). `LLM_API_KEY` is `SecretStr` and never serialized.

### LLMClient (`llm/`)
```python
class LLMClient(Protocol):
    async def complete(self, system: str, prompt: str, *, json_schema: dict | None = None) -> str: ...
    async def complete_json(self, system: str, prompt: str, model: type[BaseModel]) -> BaseModel: ...
```
`factory.get_client()` returns the adapter for `LLM_PROVIDER`. `complete_json` validates against a Pydantic model and retries up to 2 times feeding back validation errors. Transient errors use exponential backoff (3 tries).

### Pipeline Orchestrator
Runs stages as background `asyncio` tasks. Each stage: updates `summons.status`, emits events, persists artifacts, and on exception sets `failed` with `failure_reason`. State machine:

`summoned → autopsy → autopsy_complete → (user approves) → resurrecting → verifying → resurrected | failed`

### Summon stage
- `github.fetch_repo(url)`: validates `https://github.com/{owner}/{repo}`, downloads the default-branch zipball via the GitHub API.
- `archive.safe_extract(zip)`: rejects absolute paths, `..`, symlinks, and total uncompressed size > 8 MB.
- `detect.detect_type(files)`: `python2` if `.py` files contain Py2 markers (`print "x"`, `except X, e`, `xrange`, `unicode(`, `dict.has_key`) or lack Py3 markers; `jquery` if `.js`/`.html` reference `jquery` or use `$(`.

### Autopsy stage
1. Static pre-pass collects file tree, imports/dependencies, deprecated-API hits (regex/AST rules) with line refs.
2. Coroner LLM call (`complete_json`) produces a `BehaviorSpec`.
3. Spec is persisted and shown for user edit/approval.

### Resurrection stage
1. Necromancer LLM call per file group with the approved spec plus original source.
2. Lint/syntax gate: `python -m py_compile` / `ruff` for Python; `node --check` for JS in the Sandbox.
3. Repair loop on failure (max 3).
4. Outputs stored in `generated_files`.

### Verification stage
For each pure `BehaviorUnit`:
1. LLM generates a **strategy descriptor** (JSON) from the unit's input domain, mapped by deterministic code to Hypothesis strategies (Python) or fast-check arbitraries (JS). The LLM does NOT write arbitrary test code, which keeps tests safe and predictable.
2. A **harness** in the Sandbox: legacy container (Python 2.7 / old Node) and modern container each expose `run(unit, input_json) -> {ok, value | error_type}`. Harness generates N inputs, calls both, and compares normalized outputs.
3. On mismatch, shrinking yields a minimal counterexample, which is stored and fed to the repair loop.

Output normalization: JSON-serializable canonical form; Py2 `str`/`unicode` and `long`/`int` normalized; floats compared with relative tolerance 1e-9; exceptions compared by category (`ValueError`, `TypeError`, etc.), not message.

### Sandbox Runner
`docker run --rm --network none --memory 256m --cpus 0.5 --pids-limit 64 --read-only --tmpfs /tmp` with a wall-clock timeout. Code is mounted read-only. Images: `seance-py2`, `seance-py3`, `seance-node`.

### Report stage
Builds a `Report` record (Markdown + structured JSON) and a public slug (`secrets.token_urlsafe(8)`).

### Events (SSE)
`GET /api/summons/{id}/events` streams `{stage, level, message, progress, ts}`. Events are also stored in `events` so that reconnecting clients can replay via `?after=<event_id>` (Last-Event-ID).

## Data Models (MySQL)

```sql
CREATE TABLE summons (
  id            CHAR(36) PRIMARY KEY,
  user_id       BIGINT NULL,            -- owner (Req 14); FK users(id) ON DELETE CASCADE; NULL only for legacy rows
  session_id    VARCHAR(64) NOT NULL,   -- legacy anonymous session; no longer used for authorization
  name          VARCHAR(255) NOT NULL,
  source_kind   ENUM('github','upload','demo') NOT NULL,
  source_ref    VARCHAR(1024),
  legacy_type   ENUM('python2','jquery') NOT NULL,
  status        ENUM('summoned','autopsy','autopsy_complete','resurrecting',
                     'verifying','resurrected','failed') NOT NULL,
  failure_reason TEXT NULL,
  equivalence_score DECIMAL(5,4) NULL,
  created_at    DATETIME NOT NULL, updated_at DATETIME NOT NULL,
  INDEX (session_id, created_at),
  INDEX ix_summons_user_created (user_id, created_at)
);
CREATE TABLE source_files (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, summon_id CHAR(36) NOT NULL,
  path VARCHAR(1024) NOT NULL, content MEDIUMTEXT NOT NULL,
  FOREIGN KEY (summon_id) REFERENCES summons(id) ON DELETE CASCADE
);
CREATE TABLE behavior_specs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, summon_id CHAR(36) NOT NULL UNIQUE,
  spec_json JSON NOT NULL, approved TINYINT(1) NOT NULL DEFAULT 0,
  FOREIGN KEY (summon_id) REFERENCES summons(id) ON DELETE CASCADE
);
CREATE TABLE generated_files (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, summon_id CHAR(36) NOT NULL,
  path VARCHAR(1024) NOT NULL, content MEDIUMTEXT NOT NULL, revision INT NOT NULL DEFAULT 1,
  FOREIGN KEY (summon_id) REFERENCES summons(id) ON DELETE CASCADE
);
CREATE TABLE verification_results (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, summon_id CHAR(36) NOT NULL,
  unit_name VARCHAR(255) NOT NULL,
  outcome ENUM('equivalent','repaired','diverged','skipped') NOT NULL,
  examples_run INT NOT NULL DEFAULT 0, skip_reason VARCHAR(512) NULL,
  FOREIGN KEY (summon_id) REFERENCES summons(id) ON DELETE CASCADE
);
CREATE TABLE counterexamples (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, result_id BIGINT NOT NULL,
  input_json JSON NOT NULL, legacy_output JSON, modern_output JSON,
  repaired TINYINT(1) NOT NULL DEFAULT 0,
  FOREIGN KEY (result_id) REFERENCES verification_results(id) ON DELETE CASCADE
);
CREATE TABLE reports (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, summon_id CHAR(36) NOT NULL UNIQUE,
  slug VARCHAR(16) NOT NULL UNIQUE, markdown MEDIUMTEXT NOT NULL, data_json JSON NOT NULL,
  FOREIGN KEY (summon_id) REFERENCES summons(id) ON DELETE CASCADE
);
CREATE TABLE events (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, summon_id CHAR(36) NOT NULL,
  stage VARCHAR(32) NOT NULL, level ENUM('info','warn','error') NOT NULL,
  message TEXT NOT NULL, progress TINYINT NULL, created_at DATETIME NOT NULL,
  INDEX (summon_id, id),
  FOREIGN KEY (summon_id) REFERENCES summons(id) ON DELETE CASCADE
);
```

### BehaviorSpec (Pydantic)
```python
class DeprecatedHit(BaseModel): file: str; line: int; api: str; note: str
class BehaviorUnit(BaseModel):
    name: str; file: str; signature: str; description: str
    input_domain: list[ParamDomain]   # {name, type: int|float|str|bool|list|dict, constraints}
    pure: bool
class BehaviorSpec(BaseModel):
    summary: str
    cause_of_death: list[str]
    dependencies: list[str]
    deprecated: list[DeprecatedHit]
    units: list[BehaviorUnit]
```

## API

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/summons` | Body `{github_url}` or multipart zip or `{demo_id}`; **auth required** (Requirement 14; the `X-Session-Id` header is no longer used) |
| GET | `/api/summons` | List the caller's own Summons (Graveyard); auth required |
| GET | `/api/summons/{id}` | Detail incl. spec, files, results |
| DELETE | `/api/summons/{id}` | Delete |
| POST | `/api/summons/{id}/autopsy` | Start autopsy |
| PUT | `/api/summons/{id}/spec` | Edit spec |
| POST | `/api/summons/{id}/approve` | Approve spec |
| POST | `/api/summons/{id}/resurrect` | Start resurrection + verification |
| POST | `/api/summons/{id}/retry` | Retry failed stage |
| GET | `/api/summons/{id}/events` | SSE stream |
| GET | `/api/summons/{id}/download` | Generated files zip |
| GET | `/api/tombstone/{slug}` | Public report JSON |
| GET | `/api/demo-corpses` | Pre-picked dead projects |
| GET | `/api/health` | Health check |

Errors: `{ "code": "INVALID_URL", "message": "..." }` with proper HTTP status.

Access (Requirement 14): every `/api/summons*` route (including `events` and `download`) and `/api/demo-corpses` require a signed-in user and are scoped to that user. Public: `/api/config`, `/api/auth/*`, `/api/tombstone/{slug}`, `/api/health`. See "Protected Summons" below.

## Frontend Design

- **Theme tokens** (`tailwind.config.js`): `bone` (#e8e2d0), `crypt` (#0b0b10), `moss` (#2d3b2f), `ember` (#ff9f1c), `spectral` (#7ee8c7), `blood` (#8b1e2d). Fonts: a gothic display font for headings, mono for logs.
### Routes

| Path | Page | Notes |
|---|---|---|
| `/` | `Landing.jsx` | **Root route. Landing page.** Static, no API calls, no redirect. |
| `/summon` | `Summon.jsx` | OuijaInput, GitHub URL / zip upload, demo-corpse quick picks |
| `/graveyard` | `Graveyard.jsx` | Session's tombstone cards |
| `/summons/:id` | `SummonDetail.jsx` | Tabs: Autopsy, Resurrection, Verification, Report; candle progress |
| `/tombstone/:slug` | `Tombstone.jsx` | Public report |
| `*` | `NotFound.jsx` | Themed 404 with link to `/` |

Routing uses `react-router` `BrowserRouter`. The frontend container serves the built app via nginx with `try_files $uri /index.html;` so deep links and refreshes work (Vite dev server does this by default). The `NavBar` is rendered in a shared layout; the logo links to `/`.

### Landing page (`/`)
Sections, top to bottom:
1. **Hero**: "Séance" wordmark, tagline "Bring dead software back to life, and prove it." Primary CTA button → `/summon`, secondary link → `/graveyard`. Background: fog and flickering candle animation (CSS only, disabled under reduced-motion).
2. **How the ritual works**: five candle-numbered steps (Summon, Autopsy, Resurrect, Verify, Tombstone), each with a one-line description.
3. **Proof, not vibes**: short explanation of differential property-based testing, with a static example of a counterexample (legacy vs modern output, e.g. integer division).
4. **Sample Tombstone**: a hard-coded `SampleTombstone` component showing a birth certificate with an Equivalence Score gauge.
5. **Supported targets**: Python 2 → Python 3, jQuery → modern JS/React.
6. **Final CTA + Footer**: repeated "Summon a dead project" button; GitHub and MIT license links.

All copy is static in the component (no fetch), so the page renders without the backend. `<title>` and meta description are set via `index.html` / `react-helmet-async`.

- **OuijaInput**: board-styled panel (lives on `/summon`); the planchette animates toward "GOODBYE"/"YES" letters on submit.
- **CandleProgress**: five candles; lit = running (flicker), flared = done, snuffed = failed.
- **IncantationLog**: auto-scrolling monospace log fed by `useSSE`.
- **SpecViewer**: list of Behavior Units with inline edit/remove and an "Approve & Resurrect" button.
- **VerifyTable**: per-unit outcome chips, expandable counterexamples (legacy vs modern diff).
- **Tombstone page**: stone-textured card, RIP dates, epitaph = cause of death, birth certificate panel with Equivalence Score gauge.
- State: React hooks + context (no heavy state library). Routing: `react-router`.

## Correctness Properties

*A property is a characteristic that should hold across all valid executions. These drive the PBT suite for Séance itself (Hypothesis on the backend, fast-check on the frontend).*

**Property 1: Safe extraction.** For any zip archive, extraction never writes outside the target directory and rejects archives whose uncompressed size exceeds the limit. *Validates: Req 10.2, 1.4*

**Property 2: URL validation.** For any string, `parse_github_url` accepts it iff it matches `https://github.com/{owner}/{repo}` (optional `.git`, trailing slash, `/tree/...`), and never raises an unhandled exception. *Validates: Req 1.3*

**Property 3: Spec schema round-trip.** For any valid `BehaviorSpec`, `parse(serialize(spec)) == spec`. *Validates: Req 2.2, 2.6*

**Property 4: Invalid LLM output is never persisted.** For any LLM response that fails schema validation after retries, no `behavior_specs` row is written and status becomes `failed`. *Validates: Req 2.5*

**Property 5: Output normalization is an equivalence relation.** `normalize` is idempotent, `normalize(a) == normalize(b)` is symmetric, and Py2 `long`/`int` and `str`/`unicode` of equal value normalize identically. *Validates: Req 4.2*

**Property 6: Equivalence Score bounds.** For any set of unit outcomes, score ∈ [0, 1], skipped units are excluded, and score = 1.0 iff every tested unit is `equivalent` or `repaired`. *Validates: Req 4.9, 4.8*

**Property 7: Differential detection.** For any pure function `f` and any mutated copy `g` that differs on at least one input in the domain, the differential harness reports a counterexample (given sufficient examples), and the shrunk counterexample still distinguishes `f` from `g`. *Validates: Req 4.2, 4.4*

**Property 8: Differential identity.** For any pure function `f`, comparing `f` against itself yields no counterexamples. *Validates: Req 4.2*

**Property 9: State machine validity.** For any sequence of pipeline events, `status` only transitions along allowed edges and ends in `resurrected` or `failed`. *Validates: Req 2.1, 3.1, 4.1, 10.5*

**Property 10: Secret hygiene.** For any API response and log line produced during a run, the string value of `LLM_API_KEY` never appears. *Validates: Req 8.4*

**Property 11: Config validation.** For any environment missing any of the three LLM variables or having an unsupported provider, startup fails with an error naming that variable. *Validates: Req 8.3*

**Property 12: Event replay.** For any list of stored events and any `after` id, replay returns exactly the events with id > `after`, in order, with no duplicates. *Validates: Req 7.3*

**Property 13: Rate limiting.** For any sequence of summon timestamps for a session, the 6th request inside one hour is rejected and earlier ones accepted. *Validates: Req 10.3*

**Property 15: Route resolution.** For any path in the defined route table, rendering the router at that path shows the matching page, `/` always shows the Landing page with no redirect, and any path not in the table shows NotFound. *Validates: Req 12.1, 12.7*

**Property 14: Report completeness.** For any completed verification, every counterexample in the DB appears in the generated report Markdown. *Validates: Req 5.4*

## Error Handling

| Failure | Behavior |
|---|---|
| Invalid URL / oversize / unsupported type | 4xx with `{code, message}`; no Summon created |
| LLM schema failure | Retry ×2 with validation feedback, then `failed` |
| LLM transient error | Exponential backoff ×3, then `failed` |
| Lint failure after generation | Repair loop ×3, then `failed` with partial output kept |
| Sandbox timeout/OOM | Unit marked `skipped` with reason; pipeline continues |
| Divergence after 3 repairs | Unit `diverged`; surfaced prominently in report |
| Server restart mid-run | In-flight Summons set `failed: interrupted` at startup |

## Testing Strategy

- **Unit tests (pytest):** URL parsing, type detection, config, report rendering, API contract.
- **Property tests (Hypothesis):** Properties 1–14 above. Minimum 100 examples each, tagged with the property number.
- **Integration:** the three `demo-corpses` run end-to-end with a mocked `LLMClient` (recorded fixtures) so CI is deterministic and free.
- **Frontend (Vitest + React Testing Library):** OuijaInput submit, CandleProgress states, SSE reconnect, reduced-motion behavior.
- **E2E smoke (Playwright, optional):** summon demo project → report page renders.

## Security Notes
Sandbox flags above; the LLM never executes code directly; generated test strategies come from a closed JSON vocabulary; CORS limited to the frontend origin; uploads validated by magic bytes, not only extension.

## Accounts (Requirement 13)

Auth endpoints. Summons are linked to users and protected as described in "Protected Summons (Requirement 14)" below.

**Table** (Alembic `0002_users`):
```sql
CREATE TABLE users (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  first_name VARCHAR(50) NOT NULL, last_name VARCHAR(50) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,      -- stored trimmed + lowercased
  password_hash VARCHAR(255) NOT NULL,     -- argon2id (argon2-cffi defaults)
  created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL
);
```

**Passwords:** argon2id; verification is constant-time, and an unknown email verifies against a dummy hash so login timing does not reveal accounts. Hashes are upgraded on login when parameters change.

**Auth cookie:** `seance_auth` holds an HS256 JWT (`sub`=user id, `iat`, `exp`) signed with `AUTH_SECRET` (`SecretStr`, at least 32 characters, required; validated by `AuthSettings`, so Alembic does not need it). The cookie is `httpOnly`, `SameSite=Lax`, path `/`, max-age `AUTH_TOKEN_EXPIRE_MINUTES` (default 10080, range 5 to 43200). `Secure` follows `AUTH_COOKIE_SECURE` if set, else the request scheme or `X-Forwarded-Proto`. Logout clears the cookie; tokens are stateless and stay valid until expiry if copied elsewhere.

| Method | Path | Success | Errors |
|---|---|---|---|
| POST | `/api/auth/register` | 201 user, sets cookie | 409 `email_taken`, 422 `invalid_request` (names the fields), 429 `rate_limited` |
| POST | `/api/auth/login` | 200 user, sets cookie | 401 `invalid_credentials` (generic), 422 `invalid_request`, 429 `rate_limited` |
| POST | `/api/auth/logout` | 204, clears cookie | none |
| GET | `/api/auth/me` | 200 user | 401 `unauthenticated` |

The user object is `{id, first_name, last_name, email}`.

**Throttling** (`utils/ratelimit.py`, in memory, injectable clock): failed logins are counted per client IP plus email (10 per 15 minutes) and per client IP (30 per 15 minutes); a success clears the IP-plus-email counter. Registration attempts are limited to 10 per hour per client IP. The client IP is the socket peer address; `X-Forwarded-For` is not trusted. Counters are per process.

**Properties:** Property 10 (secret hygiene) is extended to `AUTH_SECRET`, passwords, and tokens: none appear in repr, logs, errors, or responses.

## Protected Summons (Requirement 14)

**Ownership.** `summons.user_id BIGINT NULL`, `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`, `INDEX ix_summons_user_created (user_id, created_at)` (Alembic `0003_summons_user_id`, chained after `0002`; earlier migrations are untouched). The column is nullable only so that rows created before accounts survive the migration. The API always sets it on new rows and never returns a row whose `user_id` is NULL or different from the caller's. Those NULL-owner rows are **orphaned legacy rows**: invisible to everyone, not deleted. `session_id` stays (NOT NULL, old rows need it) but is not used for authorization; new rows store the placeholder `user-<id>`. Deleting a user cascades to their Summons and, through the existing cascades, to all related rows.

**Auth dependency.** `routers/summons.py: current_user(request, db, settings) -> User` reads the `seance_auth` cookie, decodes it with `AUTH_SECRET`, loads the user, and otherwise raises `ApiError(401, "unauthenticated", ...)`. It is applied to every route below via `Depends`, so it runs before any body parsing, rate limiting, or database work on a summon. A cookie for a deleted account is rejected like a missing one.

| Route | Access |
|---|---|
| `POST /api/summons`, `GET /api/summons` | `current_user`; list filters `Summon.user_id == user.id` |
| `GET/DELETE /api/summons/{id}`, `POST .../autopsy`, `PUT .../spec`, `POST .../approve`, `POST .../resurrect`, `POST .../verify`, `GET .../download` | `current_user` plus `_owned(db, user, id)`; another user's or ownerless row gives `404 not_found` (same body as a missing id) |
| `GET /api/summons/{id}/events` (SSE) | `current_user` plus `_owned` before the stream starts. The browser's same-origin `fetch`/`EventSource` sends the `httpOnly` cookie, so no token travels in the URL |
| `GET /api/demo-corpses` | `current_user` |
| `GET /api/config`, `/api/auth/*`, `GET /api/tombstone/{slug}`, `/api/health` | public |

**Rate limiting.** `POST /api/summons` depends on `current_user` first, then keys the existing injectable-clock `SlidingWindowLimiter` on `user:<id>` (5 per hour). An unauthenticated request never reaches the limiter.

**Background work.** Pipeline tasks and startup recovery operate by summon id and need no user; authorization happens once, at the HTTP edge.

**Privacy.** `GET /api/tombstone/{slug}` returns only an allow-listed set of keys (`slug`, `generated_at`, `tombstone`, `birth_certificate`, `markdown`), so `user_id`, names, email, and session ids cannot appear. `SummonOut` does not include `user_id` or `session_id`.

**Frontend.** `/summon`, `/graveyard`, and `/summons/:id` render behind a `RequireAuth` wrapper that redirects visitors who are not signed in to `/login`, carrying the requested path so they return there after login. `/` stays static with no API call. A `401 unauthenticated` from any gated call sends the user to `/login`.

**Property 16: Ownership isolation.** For any interleaving of creates, lists, gets, and deletes by two users, each list returns exactly that user's live Summon ids, and any get or delete of the other user's id is `404` and changes nothing. *Validates: Req 14.1, 14.2, 14.3, 14.4*
