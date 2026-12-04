# Séance

**Resurrect dead software, and prove it.**

A lot of useful software dies because the language version or libraries it was written for are gone. Séance takes such a project (a "corpse"), works out what it does, rewrites it for a modern stack, and then tests the old and new versions against each other.

You summon a project from a public GitHub repository, or a `.zip` upload. Séance then runs it through five stages:

**Summon → Autopsy → Resurrect → Verify → Report**

1. **Summon:**
The source is downloaded and its type is detected (Python 2 or jQuery-era JavaScript).

2. **Autopsy:**
Static analysis plus an LLM (the "Coroner") write a Behavior Spec: a summary, the cause of death, dependencies, deprecated APIs with file and line, and the Behavior Units (functions) to preserve. You can edit the spec, and you approve it before anything is generated.

3. **Resurrect:**
An LLM (the "Necromancer") generates modern code from the approved spec and the original source: Python 3, or ES modules and React. Syntax errors go through a repair loop (up to 3 attempts).

4. **Verify:**
Differential property-based testing. Hypothesis generates inputs, and the legacy and modern code both run on them inside a locked-down Docker sandbox with no network. When the outputs differ, Séance shrinks the input to a minimal counterexample and asks the LLM for a fix (up to 3 repairs per unit).

   Pure functions are tested by calling them with generated inputs. jQuery-era pages are mostly inline event handlers with no function to call, so those become **DOM units** (`kind: "dom"`). The Coroner writes scenarios for them (a fixture page, steps such as click, input or keydown, and the elements to observe). Both versions replay the same scenarios in jsdom inside the offline `seance-node` sandbox: the original scripts run with a bundled jQuery (the project's own copy wins if it ships one), and the generated `<file>.dom.js` module (`export function mount(root)`) attaches the new behavior to the same markup. Observed text, classes, visibility, attributes, values, requests and alerts are compared after every step, and a difference becomes a counterexample (the steps plus both observations) that feeds the repair loop.

5. **Report:**
A public Tombstone (what died and why) and Birth Certificate (what came back, the Equivalence Score, and every counterexample), shared at `/tombstone/{slug}`.


Summoning and the Graveyard (your list of summons) need an account. Each user sees only their own summons. The Landing page and Tombstone reports are public.

| Route | Access |
| --- | --- |
| `/` | Public, static, no API calls |
| `/login`, `/register` | Signed-out visitors only. A signed-in user is redirected (replace) to the page they came from, or `/summon`. While the session is checked a "Checking your session…" status shows instead of the form. |
| `/dashboard`, `/summon`, `/graveyard`, `/summons/:id` | Signed-in users; others are sent to `/login` |
| `/tombstone/:slug` | Public |

## License

Séance is released under the [MIT License](LICENSE).

## Requirements
## Setup steps

A quick start from a fresh clone to a running app. Each step links to the section with the full details. Commands are for bash; Windows PowerShell differences are noted where they matter.

**1. Clone the repo**

```bash
git clone <repository-url> seance
cd seance
```

**2. Create the backend settings** ([details](#backend-setup))

```bash
cp backend/.env.example backend/.env
```

On Windows PowerShell, use `Copy-Item backend/.env.example backend/.env`. Then open `backend/.env` and fill in:

- `LLM_PROVIDER`, `LLM_MODEL` and `LLM_API_KEY`;
- `MYSQL_PASSWORD` and `MYSQL_ROOT_PASSWORD`, two different strong passwords;
- `AUTH_SECRET`, at least 32 random characters. Generate one with `python -c "import secrets; print(secrets.token_urlsafe(48))"`.

**3. Start MySQL and the backend** ([details](#running-the-backend))

```bash
cd backend
docker compose up --build -d
```

This one command also builds the three sandbox images that verification uses, and runs the database migrations when the backend starts. The first run takes a few minutes. When http://localhost:8000/api/config answers, the backend is ready.

**4. Optional: add the demo accounts** ([details](#optional-demo-login-credentials))

Still in `backend/`:

```bash
docker compose exec backend alembic upgrade demo@head
```

This adds two accounts you can sign in with: `ada@example.com` / `Seance-Demo-1` and `alan@example.com` / `Seance-Demo-2`. Skip this step if you prefer to register your own account.

**5. Set up and start the frontend** ([details](#frontend-setup))

In a second terminal, from the repo root:

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

On Windows PowerShell, use `Copy-Item .env.example .env`. Use `npm.cmd` instead of `npm` if scripts are blocked.

**6. Open the app**

Go to http://localhost:5173, register or sign in with a demo account, and summon your first corpse. The [demo walkthrough](#try-the-demo) shows a 3-minute tour.
## Setup steps

1. Clone the repository and create the two env files.
2. Start MySQL and the backend with Docker Compose (`backend/docker-compose.yml`). This also builds the three sandbox images, and migrations run automatically.
3. Optional: add the two demo accounts with `docker compose exec backend alembic upgrade demo@head` (run from `backend/`).
4. Install and start the frontend.
5. Open http://localhost:5173, register (or sign in with a demo account), and summon your first corpse.

The sections below cover each step.

## Backend setup

### 1. Create `backend/.env`

All backend settings and secrets live in `backend/.env`. There is no `.env` at the repo root, and `backend/.env` is git-ignored.

```bash
cp backend/.env.example backend/.env
```

On Windows PowerShell: `Copy-Item backend/.env.example backend/.env`.

Open `backend/.env` and set at least:

- `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`
- `MYSQL_PASSWORD` and `MYSQL_ROOT_PASSWORD` (two different strong passwords)
- `AUTH_SECRET` (at least 32 characters). Generate one with:

  ```bash
  python -c "import secrets; print(secrets.token_urlsafe(48))"
  ```

The MySQL container applies `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE` and `MYSQL_ROOT_PASSWORD` only the first time it creates its data volume. To change a password later, run `ALTER USER` in MySQL and then update `backend/.env`. Alternatively, recreate the volume with `docker compose down -v` (this deletes all data) and start again.

## Running the backend

Start it from the `backend/` folder (Open a new terminal):

```bash
cd backend
docker compose up --build
```

This also builds the three sandbox images that verification runs code in (`seance-py2`, `seance-py3` and `seance-node`, from `backend/app/sandbox/images/`). They are built by the `sandbox-py2`, `sandbox-py3` and `sandbox-node` services, which exit straight away once the image is built; that is expected. The backend waits for them before it starts.

Compose reads `backend/.env` for the container settings and for the host ports (`BACKEND_PORT`, `MYSQL_PORT`), so no extra flags are needed. The backend container also gets:

- the Docker socket (`/var/run/docker.sock`), so it can start sandbox containers. This gives the backend control of your Docker daemon, so run it only on a machine you trust;
- a shared `/tmp/seance-work` folder at the same path inside and outside the container, for sandbox files;
- `demo-corpses/`, mounted read-only, so the three demo projects are available.

Check that it is up: http://localhost:8000/api/config should return `{"max_upload_mb":10,"max_source_mb":8}`.

### Optional: Demo Login Credentials

To try Séance without registering, you can add two demo accounts.

This is a separate migration that never runs on its own. With the backend running, run this from inside `backend/` directory:

```bash
docker compose exec backend alembic upgrade demo@head
```

You can then sign in at http://localhost:5173/login with:

| Email | Password |
|---|---|
| `ada@example.com` | `Seance-Demo-1` |
| `alan@example.com` | `Seance-Demo-2` |

Running the command again changes nothing. If an account with one of these emails already exists, it is left as it is.

To remove the demo accounts, run the command below. It also deletes the summons they created:

```bash
docker compose exec backend alembic downgrade demo@base
```

These passwords are published here, so use the demo accounts only on a local or demo installation, never on a public server.

## Frontend setup

The frontend does not run in Docker. It runs natively with Vite. Open a separate terminal and go inside `/frontend` directory.

#### Install the dependencies:
```bash
cd frontend
npm install
```

## Run the frontend

```bash
npm run dev
```

### Try the demo

1. Open http://localhost:5173 and register an account, or login with a demo accounts.
2. Go to **Summon** and pick a demo corpse, for example `text-utility`.
3. On the summon's page, run the **Autopsy** and watch the candle progress. Review the Behavior Spec, edit it if you like, and approve it.
4. Run **Resurrect**, then **Verify**. If a port diverges on one of the traps, you see a shrunk counterexample and the repair loop trying to fix it. You can download the generated code as a zip.
5. Open the **Tombstone** link for the public report with the Equivalence Score.

The three demo corpses hide deliberate legacy traps, such as Python 2 integer division, half-even rounding and `toFixed` rounding. A strong model often ports them correctly on the first try, so you may simply see "equivalent". Details are in [`demo-corpses/README.md`](demo-corpses/README.md).

### Fix limits from `.env`

- A project may have up to 200 files and 8 MB of uncompressed source. An uploaded `.zip` may be up to 10 MB. Change these with `MAX_SOURCE_MB` and `MAX_UPLOAD_MB`. Since, it consumes token so you may run out of cost.
- Each user can start 5 summons per hour.
- Only part of a large project reaches the LLM:
  - Autopsy sends up to 20,000 characters per file and 120,000 in total.
  - Resurrect works in groups of up to 40,000 characters.

## Screenshots

### Landing page

![Landing page hero: "Bring dead software back to life" over a graveyard, with the "Summon the dead project" button](screenshots/screenshot01.png)

![Landing page section "Resurrected and Verified": legacy Python 2 code next to the modern Python 3 code, with the changed lines highlighted](screenshots/screenshot13.png)

![Landing page closing call to action: "Bring your dead project back to life"](screenshots/screenshot14.png)

### Register and log in

![Register page](screenshots/screenshot02.png)

![Log in page](screenshots/screenshot03.png)

### Dashboard

![Dashboard with summon counts, average equivalence and recent summons](screenshots/screenshot04.png)

### Summon

![Summon page: GitHub URL or .zip upload, and the famous dead projects](screenshots/screenshot05.png)

### Autopsy, Behavior Spec and Verification

![Verification results table and the resurrected code, with a Download ZIP button](screenshots/screenshot08.png)

![Summon detail page after the ritual is complete, with the public tombstone link](screenshots/screenshot09.png)

### Tombstone and Birth Certificate

![Tombstone record: what died and why, with the deprecated APIs found in the Autopsy](screenshots/screenshot10.png)

![Birth Certificate with the Equivalence Score and unit breakdown](screenshots/screenshot11.png)

![Public tombstone page header with the stats and Download Markdown button](screenshots/screenshot12.png)

### Graveyard

![Summon detail page after the Autopsy: pumpkin progress and the editable Behavior Spec](screenshots/screenshot06.png)

### Public Shareable Report
![Graveyard listing every summon with its status and equivalence](screenshots/screenshot07.png)

## Conclusion

Séance turns "rewrite the old code" from a leap of faith into something you can check. The LLM does the reading and the rewriting, and differential testing in a sealed sandbox decides whether the result behaves like the original. Every disagreement is shown as a concrete, minimal counterexample. The Tombstone and Birth Certificate keep a public record of what died, what came back, and how closely it matches.

Known limitations:

- Version 1 supports only Python 2 → Python 3 and jQuery-era JavaScript → modern ES modules and React.
- Only pure functions and DOM units with scenarios are tested differentially. Other units (I/O, randomness, global state, or a DOM unit whose scenarios cannot run) are skipped with a reason and listed in the report.
- DOM units are compared through the declared observers only: layout, CSS transitions, real network replies and the React component tree are not compared. The module under test is the framework-free `mount(root)` entry, not the React components. Timers only advance with `wait` steps, animations are off, and external scripts other than jQuery are not available offline. Specs stored before DOM units existed have no scenarios; run the Autopsy again to get them.
- The repository has no automated test suite.
- Rate limits are kept in memory, per backend process.

Project specifications are in `specs_list/` (requirements, design and tasks), and notes on how the project was built with Kiro are in [`.kiro/KIRO_NOTES.md`](.kiro/KIRO_NOTES.md).
