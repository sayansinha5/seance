# Security Policy

## Reporting a vulnerability

Please do not open a public issue for security problems. Report them privately
through GitHub's "Report a vulnerability" (Security Advisories) on this
repository, with steps to reproduce and the affected version or commit. You
should get an acknowledgement within a few days. Once a fix is available, the
advisory is published with credit to the reporter unless you ask otherwise.

Only the latest commit on the default branch is supported.

## Security model

Séance runs untrusted code (the projects users summon) and talks to an LLM
provider, so it is built around these rules:

- **Secrets stay in `backend/.env`.** `LLM_API_KEY`, `MYSQL_PASSWORD`,
  `DATABASE_URL` and `AUTH_SECRET` are `SecretStr` values. They are never
  logged, returned by the API or stored, and event messages are scrubbed of the
  LLM key. `frontend/.env` holds only public `VITE_` variables. Real `.env`
  files are git-ignored; only the `*.env.example` templates are tracked.
- **Sandboxed execution.** Legacy and generated code run only in Docker
  containers with `--network none`, memory/CPU/PID limits, a read-only root
  filesystem, a tmpfs `/tmp`, `--cap-drop ALL`, `no-new-privileges`, a
  read-only code mount and a wall-clock timeout. No host environment variable
  is forwarded into a sandbox.
- **Safe input handling.** Uploaded and downloaded archives are extracted in
  memory with checks for path traversal, absolute paths, symlinks, encrypted or
  nested archives, zip bombs and size/file-count limits. GitHub fetches accept
  only `https://github.com/<owner>/<repo>` URLs and follow redirects only to
  GitHub hosts.
- **Accounts.** Passwords are hashed with argon2id. Sessions are HS256 JWTs in
  an httpOnly, `SameSite=Lax` cookie (`Secure` over https). Login, registration
  and summons are rate-limited. Each user sees only their own summons; other
  users' summons answer `404`.
- **Errors** are returned as `{ "code", "message" }` without stack traces.

## Known limitations

- The backend container mounts `/var/run/docker.sock` to start sandbox
  containers, so it effectively has root on the Docker host. Run it only on a
  host dedicated to Séance.
- Rate limits are in-memory and per process; put a reverse proxy with its own
  limits in front of a public deployment.
- Serve the app over https in production and set `AUTH_COOKIE_SECURE=true`.
