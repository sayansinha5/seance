# Implementation Plan

- [x] 1. Project scaffolding and configuration
  - [x] 1.1 Create repo layout, MIT LICENSE, README skeleton, `.env.example` (LLM_PROVIDER, LLM_MODEL, LLM_API_KEY, DATABASE_URL), `docker-compose.yml` (mysql, backend, frontend). Ensure `.kiro/` is NOT in `.gitignore`.
    - _Requirements: 11.1, 11.2, 11.3, 8.5_
  - [x] 1.2 Implement `config.py` with validated `Settings` (SecretStr key; fail fast naming missing/invalid var).
    - _Requirements: 8.1, 8.3, 8.4_
  - [x]* 1.3 Write property test for config validation
    - **Property 11: Config validation** — _Validates: Req 8.3_
  - [x]* 1.4 Write property test for secret hygiene
    - **Property 10: Secret hygiene** — _Validates: Req 8.4_

- [x] 2. Database layer
  - [x] 2.1 Implement SQLAlchemy models and Alembic migration for all tables in design.md.
    - _Requirements: 6.3, 10.5_
  - [x] 2.2 Implement startup hook marking in-flight Summons `failed: interrupted`.
    - _Requirements: 10.5_
  - [x]* 2.3 Write property test for pipeline state machine
    - **Property 9: State machine validity** — _Validates: Req 2.1, 3.1, 4.1, 10.5_

- [x] 3. LLM abstraction
  - [x] 3.1 Implement `LLMClient` protocol, anthropic/openai/gemini adapters, and `factory.get_client()`.
    - _Requirements: 8.2_
  - [x] 3.2 Implement `complete_json` with Pydantic validation retry (×2) and transient backoff (×3).
    - _Requirements: 2.5, 8.6_
  - [x] 3.3 Add a `FakeLLMClient` that replays recorded fixtures for tests.
  - [x]* 3.4 Write unit tests for retry/backoff and invalid-output handling.

- [x] 4. Summon stage
  - [x] 4.1 Implement `github.fetch_repo` and URL parser.
    - _Requirements: 1.1, 1.3_
  - [x]* 4.2 Write property test for URL validation
    - **Property 2** — _Validates: Req 1.3_
  - [x] 4.3 Implement `archive.safe_extract` with traversal, symlink, zip-bomb, and size/file-count limits.
    - _Requirements: 1.2, 1.4, 10.2_
  - [x]* 4.4 Write property test for safe extraction
    - **Property 1** — _Validates: Req 10.2, 1.4_
  - [x] 4.5 Implement `detect.detect_type` for `python2` and `jquery`; reject unsupported.
    - _Requirements: 1.5, 1.6_
  - [x] 4.6 Implement `POST /api/summons`, `GET /api/summons`, `GET /api/summons/{id}`, `DELETE`, plus `/api/demo-corpses`.
    - _Requirements: 1.1, 1.2, 1.7, 6.1, 6.3_
  - [x] 4.7 Implement per-session rate limiting (5/hour).
    - _Requirements: 10.3_
  - [x]* 4.8 Write property test for rate limiting
    - **Property 13** — _Validates: Req 10.3_

- [x] 5. Events and SSE
  - [x] 5.1 Implement event emitter persisting to `events` and `GET /api/summons/{id}/events` with `after` replay.
    - _Requirements: 7.1, 7.3_
  - [x]* 5.2 Write property test for event replay
    - **Property 12** — _Validates: Req 7.3_

- [x] 6. Autopsy stage
  - [x] 6.1 Define `BehaviorSpec`, `BehaviorUnit`, `ParamDomain`, `DeprecatedHit` Pydantic models.
    - _Requirements: 2.2, 2.3_
  - [x]* 6.2 Write property test for spec round-trip
    - **Property 3** — _Validates: Req 2.2, 2.6_
  - [x] 6.3 Implement static pre-pass (file tree, imports, deprecated-API rules with line refs).
    - _Requirements: 2.4_
  - [x] 6.4 Implement the Coroner LLM prompt, spec generation, and failure handling.
    - _Requirements: 2.1, 2.2, 2.5_
  - [x]* 6.5 Write property test: invalid LLM output is never persisted
    - **Property 4** — _Validates: Req 2.5_
  - [x] 6.6 Implement `POST /autopsy`, `PUT /spec`, `POST /approve`.
    - _Requirements: 2.6, 2.7_

- [x] 7. Sandbox runner
  - [x] 7.1 Build Docker images `seance-py2`, `seance-py3`, `seance-node`.
  - [x] 7.2 Implement `sandbox/runner.py` with `--network none`, memory, CPU, pids, read-only FS, and timeout.
    - _Requirements: 4.7, 10.1_
  - [x] 7.3 Implement the legacy and modern harnesses (`run(unit, input_json)` JSON protocol).
    - _Requirements: 4.2_

- [x] 8. Resurrection stage
  - [x] 8.1 Implement the Necromancer prompt and per-file-group generation for Python 3 and modern JS/React.
    - _Requirements: 3.2, 3.3_
  - [x] 8.2 Implement the lint/syntax gate and repair loop (×3).
    - _Requirements: 3.4, 3.6_
  - [x] 8.3 Persist generated files; implement `POST /resurrect` and `GET /download` (zip).
    - _Requirements: 3.1, 3.5_

- [x] 9. Verification stage (differential PBT)
  - [x] 9.1 Implement output `normalize` (Py2/Py3 types, float tolerance, exception categories).
    - _Requirements: 4.2_
  - [x]* 9.2 Write property test for normalization
    - **Property 5** — _Validates: Req 4.2_
  - [x] 9.3 Implement strategy-descriptor → Hypothesis/fast-check mapping.
    - _Requirements: 4.1, 4.3_
  - [x] 9.4 Implement the differential runner with shrinking and counterexample capture.
    - _Requirements: 4.2, 4.4_
  - [x]* 9.5 Write differential detection and identity property tests
    - **Property 7, Property 8** — _Validates: Req 4.2, 4.4_
  - [x] 9.6 Implement the counterexample-driven repair loop (×3) and per-unit outcomes, skip handling.
    - _Requirements: 4.5, 4.6, 4.8_
  - [x] 9.7 Implement Equivalence Score.
    - _Requirements: 4.9_
  - [x]* 9.8 Write property test for score bounds
    - **Property 6** — _Validates: Req 4.8, 4.9_

- [x] 10. Report stage
  - [x] 10.1 Implement report builder (Tombstone + Birth Certificate Markdown and JSON) and slug.
    - _Requirements: 5.1, 5.3, 5.4_
  - [x]* 10.2 Write property test for report completeness
    - **Property 14** — _Validates: Req 5.4_
  - [x] 10.3 Implement `GET /api/tombstone/{slug}` (public).
    - _Requirements: 5.3_

- [x] 11. Checkpoint — backend end-to-end
  - Run all demo corpses through the pipeline using `FakeLLMClient`. Ensure all tests pass; ask the user if questions arise.

- [x] 12. Frontend foundation and theme
  - [x] 12.1 Scaffold Vite + React (JSX) + Tailwind; define theme tokens, fonts, shared layout (`NavBar`, `Footer`), API client, anonymous session ID.
    - _Requirements: 9.1, 6.4, 12.4_
  - [x] 12.1a Configure `react-router` with the route table from design.md: `/` → Landing, `/summon`, `/graveyard`, `/summons/:id`, `/tombstone/:slug`, `*` → NotFound. `/` must render the Landing page directly with no redirect.
    - _Requirements: 12.1, 12.7_
  - [x] 12.1b Add SPA history fallback (nginx `try_files` in the frontend Docker image) so deep links and refreshes work.
    - _Requirements: 12.6_
  - [x]* 12.1c Write property test for route resolution
    - **Property 15: Route resolution** — _Validates: Req 12.1, 12.7_
  - [x] 12.2 Implement `useSSE` hook with reconnect and state refetch.
    - _Requirements: 7.1, 7.3_

- [x] 13. Frontend features
  - [x] 13.0 Build the **Landing page at `/`**: `LandingHero` (CTA → `/summon`, secondary link → `/graveyard`), `RitualSteps`, `ProofSection`, `SampleTombstone`, supported targets, final CTA, `Footer`. Fully static, no API calls; set `<title>` and meta description.
    - _Requirements: 12.1, 12.2, 12.3, 12.5, 12.8_
  - [x]* 13.0a Write Vitest tests: Landing renders at `/` with backend unreachable; CTA navigates to `/summon`; NavBar logo links to `/`.
    - _Requirements: 12.1, 12.3, 12.4, 12.5_
  - [x] 13.0b Build `NotFound.jsx` (themed 404 linking to `/`).
    - _Requirements: 12.7_
  - [x] 13.1 `OuijaInput` + **Summon page (`/summon`)** with demo-corpse quick picks. On submit, navigate to `/summons/:id`.
    - _Requirements: 1.1, 1.7, 9.2_
  - [x] 13.2 `CandleProgress` and `IncantationLog`.
    - _Requirements: 7.2, 7.4, 9.3_
  - [x] 13.3 `SpecViewer` with edit/remove and Approve action.
    - _Requirements: 2.6, 2.7_
  - [x] 13.4 `CodePreview` with file tree and download.
    - _Requirements: 3.5_
  - [x] 13.5 `VerifyTable` with counterexample diff view.
    - _Requirements: 4.4, 4.6_
  - [x] 13.6 Graveyard page with `TombstoneCard`s and detail tabs; delete action.
    - _Requirements: 6.1, 6.2, 6.3_
  - [x] 13.7 Public Tombstone page with Equivalence gauge and Markdown download.
    - _Requirements: 5.2, 5.3_
  - [x] 13.8 Accessibility and polish: `prefers-reduced-motion`, keyboard nav, AA contrast, responsive 360–1440 px.
    - _Requirements: 9.4, 9.5, 9.6_
  - [x]* 13.9 Write Vitest tests for OuijaInput, CandleProgress states, SSE reconnect, reduced-motion.

- [x] 14. Demo corpses and Kiro deliverables
  - [x] 14.1 Add 3 demo dead projects under `/demo-corpses` (e.g., a Py2 text-utility script, a Py2 date/number formatter, a jQuery cart-total calculator) with at least one seeded Py2-vs-Py3 behavior trap each (integer division, `unicode`, rounding) so PBT catches real bugs.
    - _Requirements: 11.4_
  - [x] 14.2 Record LLM fixtures for deterministic tests and a reliable live demo fallback.
  - [x] 14.3 Finalize README (setup, env vars, `docker compose up`, demo walkthrough) and Kiro write-up notes (specs, steering, hooks, agents, MCP, PBT).
    - _Requirements: 11.1, 11.2, 11.3_

- [x] 15. Final checkpoint
  - Ensure all tests pass, `docker compose up` works from a clean clone, `/` shows the Landing page (also after refreshing on deep links), and the 3-minute demo path succeeds end-to-end. Ask the user if questions arise.

- [x] 16. Accounts (optional login and register; user-requested addition)
  - [x] 16.1 Backend: `users` table + migration `0002`, argon2id passwords, JWT cookie, `/api/auth/register|login|logout|me`, throttling, `AUTH_SECRET` / `AUTH_TOKEN_EXPIRE_MINUTES` / `AUTH_COOKIE_SECURE`, tests, README. Does not link summons to users (follow-up).
    - _Requirements: 13.1–13.11_
  - [x] 16.2 Frontend: Login screen (email, password) and Register screen (first name, last name, email, password), auth API client, NavBar sign-in state; the Landing page `/` stays static with no API calls.
    - _Requirements: 13.12, 13.11, 12.5_

- [x] 17. Protected summons (user-requested change: summoning and the Graveyard require login; reopens 4.6)
  - [x] 17.1 Backend: `summons.user_id` (FK users, ON DELETE CASCADE, indexed, nullable only for orphaned legacy rows) + migration `0003`; `current_user` dependency on every `/api/summons*` route (including SSE `events` and `download`) and `/api/demo-corpses`; ownership by `user_id` (other users get `404 not_found`); per-user summon rate limit; `X-Session-Id` no longer grants access; public tombstone, `/api/config`, `/api/auth/*` unchanged; existing tests moved to authenticated users via `tests/auth_helpers.py`; `tests/test_protected_summons.py` incl. **Property 16: Ownership isolation**; README and `.kiro/KIRO_NOTES.md`.
    - _Requirements: 14.1–14.8, 6.1, 6.3, 10.3_
    - **Property 16** — _Validates: Req 14.1, 14.2, 14.3, 14.4_
  - [x] 17.2 Frontend: protect `/summon`, `/graveyard`, and `/summons/:id` with a `RequireAuth` wrapper that redirects to `/login` with a return path (back to the requested page after login); send credentials with API and SSE requests and drop `X-Session-Id`; treat `401 unauthenticated` as "go to login"; the Landing page `/` stays static with no API calls.
    - _Requirements: 14.9, 12.5, 13.12_

## Notes
- Tasks marked `*` are optional test tasks, but implement them: the property tests are central to the hackathon story.
- Build order for time pressure: 1 → 2 → 3 → 4 → 6 → 8 → 7 → 9 → 10 → 12 → 13. If frontend time is tight, build the Landing page (13.0) early, since it is the first thing judges see at `/`. Keep Python 2 working end-to-end before adding jQuery.
