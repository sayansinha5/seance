#!/bin/sh
# Apply the schema migrations (main branch only; the optional demo-users branch
# is applied on request, see README), then start the API.
set -eu
alembic upgrade main@head
exec uvicorn app.main:app --host 0.0.0.0 --port 8000
