# Rules

- `specs_list/` is the source of truth for building and running the project (requirements.md, design.md, tasks.md). Never modify, delete, or regenerate those files as part of context work.
- `.kiro/specs` is a derived working copy. If it disagrees with `specs_list/`, `specs_list/` wins.
- Do not invent requirements. Work one task at a time.
- LLM configuration only via `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`. Never log or persist the key.
