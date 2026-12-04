# Séance backend: FastAPI + Alembic. Build context is ./backend.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# Docker CLI only (no daemon). The backend launches sandbox containers through
# the host daemon via the mounted /var/run/docker.sock.
COPY --from=docker:27-cli /usr/local/bin/docker /usr/local/bin/docker

# Layout matters: routers/summons.py resolves demo corpses as
# <app root>/../demo-corpses, i.e. /srv/demo-corpses (mounted by docker-compose.yml).
WORKDIR /srv/backend

COPY requirements.txt ./
RUN pip install -r requirements.txt

COPY . .
RUN sed -i 's/\r$//' docker-entrypoint.sh \
 && chmod +x docker-entrypoint.sh \
 && mkdir -p /srv/demo-corpses /tmp/seance-work

# Runs as root on purpose: access to /var/run/docker.sock needs the host's
# docker group GID, which is not known at build time. The sandbox containers
# themselves run as an unprivileged user with no network (see sandbox/images).
EXPOSE 8000
ENTRYPOINT ["./docker-entrypoint.sh"]
