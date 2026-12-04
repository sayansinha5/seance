# seance-py2: Python 2.7 + Hypothesis (last release supporting 2.7 is 4.57.1)
FROM python:2.7.18-slim-buster

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

RUN pip install "hypothesis==4.57.1" \
 && useradd --no-create-home --shell /usr/sbin/nologin --uid 10001 sandbox

USER 10001:10001
WORKDIR /code
CMD ["python"]
