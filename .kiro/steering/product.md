# Product: Séance

Séance resurrects dead software. A user summons an abandoned project (public GitHub repo, `.zip` up to 10 MB, or a demo corpse). Séance then runs a pipeline:

Summon → Autopsy → Resurrect → Verify → Report

- **Autopsy**: static analysis plus an LLM ("Coroner") produce a Behavior Spec (summary, cause of death, dependencies, deprecated APIs with file/line, Behavior Units). The user can edit and approve it.
- **Resurrect**: an LLM ("Necromancer") generates modern code from the approved spec and original source.
- **Verify**: differential property-based testing runs legacy and modern code in a network-less Sandbox. Mismatches produce shrunk counterexamples and feed a repair loop (max 3).
- **Report**: Tombstone (what died) and Birth Certificate (what returned, Equivalence Score, counterexamples), public at `/tombstone/{slug}`.

v1 targets: Python 2 → Python 3, and jQuery-era JS → modern ES modules/React.
Summoning and the Graveyard require an account (Requirements 13 and 14): register with first name, last name, email, password; log in with email and password (`/api/auth/*`, httpOnly `seance_auth` cookie). Each summon belongs to the user who created it (`summons.user_id`); a user sees only their own graveyard, and another user's summon is `404`. Public: Landing `/`, `/login`, `/register`, `/api/config`, `/api/auth/*`, and the Tombstone `/tombstone/{slug}`. The old anonymous session ID (`X-Session-Id`) no longer grants access; summons created before accounts are orphaned legacy rows (`user_id` NULL), kept but never returned.
`/` is a fully static Landing page (no API calls, no redirect).

Source of truth: `specs_list/requirements.md`.
