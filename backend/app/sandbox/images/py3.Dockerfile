# seance-py3: Python 3 + Hypothesis
FROM python:3.12.7-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

RUN pip install "hypothesis==6.115.3" \
 && useradd --no-create-home --shell /usr/sbin/nologin --uid 10001 sandbox

USER 10001:10001
WORKDIR /code
CMD ["python"]
