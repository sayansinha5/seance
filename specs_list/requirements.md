# Requirements Document

## Introduction

Séance is a web application that resurrects dead software. A user "summons" an abandoned project (a public GitHub repo or an uploaded archive). Séance performs an **autopsy** that reverse-engineers the project's real behavior into a structured behavior spec, **resurrects** it on a modern stack from that spec, **verifies** the resurrection with differential property-based testing (legacy vs. modern), and issues a **tombstone and birth certificate** report with the evidence.

**Tech stack:** React (JSX) + Tailwind CSS frontend, FastAPI backend, MySQL database. LLM access is configured only through the environment variables `LLM_PROVIDER`, `LLM_MODEL`, and `LLM_API_KEY`.

**Supported resurrection targets (v1 scope):**
- Python 2 scripts/modules → Python 3
- jQuery-era JavaScript logic → modern ES modules / React components

**Category:** Resurrection (with Costume Contest-grade UI).

## Glossary

- **Séance**: the overall system.
- **Summon**: submitting a dead project for resurrection.
- **Autopsy**: static analysis plus LLM reverse-engineering of a project into a Behavior Spec.
- **Behavior Spec**: structured JSON/Markdown document listing the project's Behavior Units, dependencies, and cause of death.
- **Behavior Unit**: a single testable, side-effect-isolated function with a signature, description, and input domain.
- **Resurrection**: generation of modern code from the Behavior Spec.
- **Verification**: differential property-based testing comparing legacy and modern Behavior Units.
- **Sandbox**: isolated, network-disabled container used to execute legacy and modern code.
- **Tombstone**: report section describing what died (cause of death, obsolete tech).
- **Birth Certificate**: report section describing what was revived and the test evidence.
- **Coroner / Necromancer**: the two LLM roles (analysis / generation).

## Requirements

### Requirement 1: Summoning a Dead Project

**User Story:** As a developer, I want to submit an abandoned project, so that Séance can begin resurrecting it.

#### Acceptance Criteria
1. WHEN a user submits a public GitHub repository URL THEN the system SHALL fetch the repository contents and create a Summon record with status `summoned`.
2. WHEN a user uploads a `.zip` archive up to 10 MB THEN the system SHALL extract it and create a Summon record with status `summoned`.
3. IF the URL is not a valid public GitHub repository URL THEN the system SHALL reject it with a descriptive error and SHALL NOT create a Summon record.
4. IF the fetched or uploaded project exceeds 200 files or 8 MB of source THEN the system SHALL reject it and state the limits.
5. WHEN a project is fetched THEN the system SHALL detect its primary legacy type (`python2` or `jquery`) and display it.
6. IF the detected type is unsupported THEN the system SHALL tell the user which types are supported and SHALL NOT proceed.
7. WHEN the user opens the Summon page (`/summon`) THEN the system SHALL offer at least 3 pre-picked "famous dead projects" that can be summoned in one click.

### Requirement 2: Autopsy

**User Story:** As a developer, I want the dead project analyzed, so that I understand what it did and why it died.

#### Acceptance Criteria
1. WHEN an autopsy starts THEN the system SHALL set status to `autopsy` and stream progress events to the client.
2. WHEN the autopsy completes THEN the system SHALL persist a Behavior Spec containing: project summary, cause of death (obsolete language version, deprecated APIs, dead dependencies), dependency list, and a list of Behavior Units.
3. Each Behavior Unit SHALL include: name, source file, signature, plain-language description, input domain (types and constraints), and a purity flag.
4. WHEN the autopsy detects deprecated APIs or syntax THEN the system SHALL list each with file and line reference.
5. IF the LLM returns output that does not validate against the Behavior Spec schema THEN the system SHALL retry up to 2 times with the validation errors, then fail with status `failed` and a readable reason.
6. WHEN the Behavior Spec is complete THEN the system SHALL render it in the UI and allow the user to edit or remove Behavior Units before resurrection.
7. WHEN the user approves the Behavior Spec THEN the system SHALL mark it `approved` and enable resurrection.

### Requirement 3: Resurrection

**User Story:** As a developer, I want a working modern version generated from the Behavior Spec, so that the dead project lives again.

#### Acceptance Criteria
1. WHEN the user starts resurrection THEN the system SHALL set status to `resurrecting` and stream progress events.
2. WHEN the legacy type is `python2` THEN the system SHALL generate Python 3 code. WHEN the type is `jquery` THEN the system SHALL generate modern ES module code with React components where UI exists.
3. The system SHALL generate code from the approved Behavior Spec and the original source, and SHALL preserve each Behavior Unit's name and signature mapping.
4. WHEN generation completes THEN the system SHALL run a syntax/lint check; IF it fails THEN the system SHALL feed the errors back to the LLM up to 3 repair attempts.
5. WHEN resurrection succeeds THEN the system SHALL store each generated file and allow the user to preview and download all files as a `.zip`.
6. IF resurrection fails after all repair attempts THEN the system SHALL set status `failed`, keep partial output, and display the failure reason.

### Requirement 4: Verification via Property-Based Testing

**User Story:** As a developer, I want proof that the resurrected code behaves like the original, so that I can trust it.

#### Acceptance Criteria
1. WHEN verification starts THEN the system SHALL set status to `verifying` and, for each pure Behavior Unit, generate a differential property test.
2. Each property test SHALL generate inputs from the unit's input domain, execute the legacy and modern implementations in the Sandbox, and assert equal outputs (including equal raised-exception categories).
3. The system SHALL run at least 100 generated examples per Behavior Unit (configurable up to 1000).
4. WHEN a test finds a mismatch THEN the system SHALL record the minimal shrunk counterexample (input, legacy output, modern output).
5. WHEN a mismatch is found THEN the system SHALL invoke an automatic repair loop (up to 3 iterations) that supplies the counterexample to the LLM and re-runs verification.
6. WHEN verification finishes THEN the system SHALL record per-unit results: `equivalent`, `repaired`, `diverged`, or `skipped` (non-pure).
7. The system SHALL execute all legacy and modern code only inside the Sandbox with no network access, a CPU/time limit of 10 seconds per example batch, and a memory limit of 256 MB.
8. IF a unit is non-pure or cannot be sandboxed THEN the system SHALL mark it `skipped` with a reason and SHALL NOT count it toward the equivalence score.
9. WHEN verification finishes THEN the system SHALL compute an Equivalence Score = units `equivalent` or `repaired` divided by units tested.

### Requirement 5: Tombstone and Birth Certificate Report

**User Story:** As a developer, I want a shareable report, so that I can see and show what died, what returned, and the evidence.

#### Acceptance Criteria
1. WHEN verification completes THEN the system SHALL generate a report with a Tombstone section (name, type, cause of death, obsolete tech, death-era estimate) and a Birth Certificate section (modern stack, files generated, Equivalence Score, counterexamples caught and fixed).
2. The system SHALL render the report as a themed page and allow download as Markdown.
3. WHEN the report is generated THEN the system SHALL assign it a public slug and make it viewable at `/tombstone/{slug}` without authentication.
4. The report SHALL list every counterexample the property tests found, including those repaired.

### Requirement 6: Graveyard (History)

**User Story:** As a user, I want to see all projects I've resurrected, so that I can revisit them.

#### Acceptance Criteria
1. WHEN a user opens the Graveyard THEN the system SHALL list all Summons with name, type, status, Equivalence Score, and created date as tombstone cards.
2. WHEN a user selects a tombstone card THEN the system SHALL open the project's detail view with Autopsy, Resurrection, Verification, and Report tabs.
3. WHEN a user deletes a Summon THEN the system SHALL remove it and all related records and files.
4. The system SHALL work without user accounts in v1, identifying a visitor by a browser-generated anonymous session ID stored in `localStorage`. *(Superseded by Requirement 14: summoning and the Graveyard require a signed-in user, and the Graveyard lists only the signed-in user's Summons. The anonymous session ID no longer grants access to Summons.)*

### Requirement 7: Live Progress ("Candle" Progress)

**User Story:** As a user, I want to watch the ritual progress, so that long operations feel alive.

#### Acceptance Criteria
1. WHEN any pipeline stage runs THEN the system SHALL stream events to the client via Server-Sent Events.
2. WHEN events arrive THEN the UI SHALL display a candle progress indicator (one candle per stage: Summon, Autopsy, Resurrect, Verify, Report) and a scrolling "incantation log".
3. IF the SSE connection drops THEN the client SHALL reconnect and fetch the current state so no progress is lost.
4. IF a stage fails THEN the UI SHALL snuff the stage's candle and show the error and a retry action.

### Requirement 8: LLM Configuration

**User Story:** As an operator, I want to configure the LLM purely via environment variables, so that I can switch providers without code changes.

#### Acceptance Criteria
1. The backend SHALL read `LLM_PROVIDER`, `LLM_MODEL`, and `LLM_API_KEY` from the environment at startup.
2. WHEN `LLM_PROVIDER` is one of `anthropic`, `openai`, or `gemini` THEN the system SHALL route all LLM calls through the matching adapter behind a single `LLMClient` interface.
3. IF any of the three variables is missing or `LLM_PROVIDER` is unsupported THEN the system SHALL fail startup with a clear error naming the missing/invalid variable.
4. The system SHALL NOT log, return in API responses, or persist `LLM_API_KEY`.
5. A `.env.example` file SHALL document all three variables.
6. IF an LLM call fails with a rate-limit or transient error THEN the system SHALL retry with exponential backoff up to 3 times.

### Requirement 9: Haunted Interface

**User Story:** As a user, I want a polished, spooky interface, so that the experience is memorable.

#### Acceptance Criteria
1. The UI SHALL use a consistent dark graveyard/ouija theme implemented with Tailwind CSS design tokens defined in `tailwind.config.js`.
2. The Summon page (`/summon`) SHALL present an ouija-board "summoning" input (planchette animation on submit).
3. WHEN a stage completes THEN the UI SHALL play a subtle animation (candle flare, tombstone rising).
4. The UI SHALL respect `prefers-reduced-motion` by disabling non-essential animation.
5. The UI SHALL meet WCAG AA contrast for body text and be fully usable by keyboard.
6. The UI SHALL be responsive from 360 px to 1440 px width.

### Requirement 10: Safety and Robustness

**User Story:** As an operator, I want untrusted code handled safely, so that the system isn't compromised.

#### Acceptance Criteria
1. The system SHALL NEVER execute uploaded or fetched code outside the Sandbox.
2. The system SHALL sanitize archive extraction against path traversal and zip bombs.
3. The system SHALL rate-limit summons to 5 per hour per anonymous session.
4. WHEN any unhandled backend error occurs THEN the API SHALL return a structured error `{code, message}` without stack traces.
5. WHEN the server restarts mid-pipeline THEN the system SHALL mark in-flight Summons `failed` with reason `interrupted` and allow retry.

### Requirement 12: Landing Page at the Root Route

**User Story:** As a first-time visitor, I want the root URL to explain what Séance is and let me start, so that I understand the product before using it.

#### Acceptance Criteria
1. WHEN a visitor navigates to `/` THEN the system SHALL render the Landing page, and SHALL NOT redirect to any other route or require any prior action.
2. The Landing page SHALL contain: a hero (product name, one-line value proposition, primary call-to-action "Summon a dead project"), a "How the ritual works" section showing the five stages (Summon, Autopsy, Resurrect, Verify, Tombstone), a "Proof, not vibes" section explaining differential property-based testing, a preview of a sample Tombstone/Birth Certificate, the supported targets (Python 2, jQuery), and a footer with GitHub and license links.
3. WHEN the visitor activates the primary call-to-action THEN the system SHALL navigate to `/summon`. A secondary link SHALL navigate to `/graveyard`.
4. The primary navigation bar SHALL be present on all pages and SHALL link the logo to `/`, plus `Summon` (`/summon`) and `Graveyard` (`/graveyard`).
5. The Landing page SHALL be fully static (no API call is required to render it) so that it loads even when the backend is unavailable.
6. WHEN a visitor navigates directly to any deep link (e.g. `/graveyard`, `/tombstone/{slug}`) or refreshes the page THEN the web server SHALL serve the SPA entry point (history fallback) so routes resolve correctly.
7. IF a visitor navigates to an unknown route THEN the system SHALL show a themed 404 page with a link back to `/`.
8. The Landing page SHALL meet the same theme, accessibility, reduced-motion, and responsive requirements as Requirement 9, and SHALL set a descriptive `<title>` and meta description.

### Requirement 11: Repository and Kiro Deliverables

**User Story:** As a hackathon entrant, I want the repo to satisfy submission rules.

#### Acceptance Criteria
1. The repository SHALL include an open-source LICENSE (MIT) detectable by GitHub.
2. The repository SHALL include a `/.kiro` directory (specs, steering, hooks, agents) that is NOT git-ignored.
3. The repository SHALL include a README with setup, env vars, and run instructions (including `docker compose up`).
4. The repository SHALL include 3 demo dead projects under `/demo-corpses` with known-good resurrection outcomes.

### Requirement 13: Optional User Accounts

**User Story:** As a visitor, I want to create an account and sign in with my email and password, so that I have an identity on Séance without losing the anonymous experience.

#### Acceptance Criteria
1. WHEN a visitor submits first name, last name, email, and password to register THEN the system SHALL create the account, sign the visitor in, and return the user (`id`, `first_name`, `last_name`, `email`); the password and its hash SHALL NOT appear in any response.
2. IF the email already belongs to an account (compared case-insensitively) THEN the system SHALL reject the registration with `409 email_taken`.
3. The system SHALL validate registration input: names are trimmed and 1 to 50 characters without control characters; the email is a valid address of at most 254 characters, trimmed and stored lowercase; the password is 8 to 128 characters and not only whitespace. IF any field is invalid THEN the system SHALL respond `422 invalid_request` with a message naming each offending field and SHALL NOT echo the submitted password.
4. WHEN a visitor logs in with an email and password THEN the system SHALL sign the visitor in and return the user. IF the email is unknown or the password is wrong THEN the system SHALL respond `401 invalid_credentials` with the same generic message and without revealing which was wrong, and SHALL take comparable time in both cases.
5. The system SHALL store only a salted argon2id hash of the password. It SHALL NOT log, return, or persist the plaintext password, and SHALL NOT log tokens.
6. A signed-in visitor SHALL be identified by a signed token in an `httpOnly`, `SameSite=Lax` cookie `seance_auth` (path `/`, `Secure` over https) that expires after `AUTH_TOKEN_EXPIRE_MINUTES`. The token is signed with the required secret `AUTH_SECRET` (at least 32 characters, never logged or returned); IF it is missing or too short THEN startup SHALL fail with an error naming `AUTH_SECRET`.
7. WHEN a visitor calls logout THEN the system SHALL clear the cookie and respond `204`. WHEN a visitor requests `/api/auth/me` THEN the system SHALL return the signed-in user, or `401 unauthenticated` if the cookie is missing, invalid, expired, or belongs to a deleted account.
8. Account endpoints SHALL be `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, and `GET /api/auth/me`, and errors SHALL use the `{code, message}` shape without stack traces.
9. WHEN failed login attempts from one client IP for one email, or from one client IP overall, exceed the configured limit within the window THEN the system SHALL respond `429 rate_limited` with a `Retry-After` header. Registration attempts SHALL be limited per client IP.
10. Registering is optional for browsing: the Landing page and public Tombstones need no account. *(Amended by Requirement 14: summoning and the Graveyard now require an account; the original "anonymous use keeps working" wording no longer applies to Summons.)*
11. The Landing page (`/`) SHALL remain fully static, with no account or other API call to render it (Requirement 12.5).
12. The login screen SHALL ask for email and password; the register screen SHALL ask for first name, last name, email, and password.

### Requirement 14: Protected Summons

**User Story:** As a signed-in user, I want to summon projects and see only my own graveyard, so that my work is private to my account.

#### Acceptance Criteria
1. WHEN a request without a valid `seance_auth` cookie (missing, malformed, expired, or for a deleted account) calls any Summon endpoint (`POST/GET /api/summons`, `GET/DELETE /api/summons/{id}`, `.../autopsy`, `.../spec`, `.../approve`, `.../resurrect`, `.../verify`, `.../download`, `.../events`) or `GET /api/demo-corpses` THEN the system SHALL respond `401 unauthenticated` with the `{code, message}` shape, before doing any work or consuming rate-limit budget.
2. Each new Summon SHALL be owned by the user who created it (`summons.user_id`). `GET /api/summons` SHALL return only the caller's Summons.
3. WHEN a user requests, modifies, deletes, downloads, or streams events for a Summon owned by another user (or by nobody) THEN the system SHALL respond `404 not_found`, identical to a Summon that does not exist.
4. The anonymous `X-Session-Id` header SHALL NOT grant access to any Summon; sending it SHALL be harmless.
5. The following SHALL stay public: the Landing page `/` (static, no API calls, Requirement 12.5), `GET /api/config`, `/api/auth/*`, and `GET /api/tombstone/{slug}`. The public Tombstone SHALL NOT expose the owner's user id, name, email, or any session id.
6. The Summon rate limit (Requirement 10.3) SHALL apply per user instead of per anonymous session.
7. Summons that existed before accounts (no owner) SHALL be treated as orphaned legacy rows: the system SHALL NOT return them to anyone and SHALL NOT delete them automatically.
8. WHEN a user account is deleted THEN the system SHALL delete that user's Summons and their related records.
9. The frontend SHALL protect `/summon`, `/graveyard`, and `/summons/:id`: a visitor who is not signed in is redirected to `/login` and, after signing in, returned to the page they asked for. The Landing page (`/`) SHALL stay static and make no API call.
