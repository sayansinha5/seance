# Repository Structure

```
seance/
├── LICENSE (MIT), README.md, SECURITY.md   # no .env and no compose file at the root
├── .gitignore, .gitattributes, .editorconfig
├── .kiro/                 # committed, NOT git-ignored
├── specs_list/            # source of truth (requirements, design, tasks)
├── demo-corpses/          # 3 demo dead projects
├── backend/
│   ├── app/               # main.py, config.py, db.py, models.py, schemas.py,
│   │   ├── routers/       #   summons, events, reports
│   │   ├── llm/           #   base, anthropic, openai, gemini, factory
│   │   ├── pipeline/      #   orchestrator, summon, autopsy, resurrect, verify, report
│   │   ├── sandbox/       #   runner.py, images/
│   │   └── utils/         #   github, archive, detect, events
│   ├── alembic/
│   ├── Dockerfile, docker-compose.yml   # backend image; mysql + backend stack
│   └── .env, .env.example # backend env (secrets); .env is git-ignored
└── frontend/
    ├── .env, .env.example # VITE_ vars only (public); .env is git-ignored
    └── src/               # App.jsx, main.jsx, api/, components/, pages/, theme/
```

Conventions:
- Docker runs only the backend and MySQL, through `backend/docker-compose.yml` (project name `seance`). There is no compose file at the root. The frontend runs natively with Vite in a terminal.
- There is no automated test suite (removed on user request), and no test-only hooks or fake/fixture LLM in the app code.
- Env files: `backend/.env` (secrets) and `frontend/.env` (public `VITE_` vars). Never create a root `.env`. Real `.env` files are git-ignored; `*.env.example` are tracked.
- Routes: `/` Landing, `/summon`, `/graveyard`, `/summons/:id`, `/tombstone/:slug`, `*` NotFound.
