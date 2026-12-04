# seance-node: Node.js + fast-check (installed globally, resolved via NODE_PATH)
# plus jsdom and bundled jQuery builds for DOM-bound ("dom") unit verification.
# Everything is installed at build time; containers run with --network none.
FROM node:20.18.0-alpine3.20

ENV NODE_PATH=/usr/local/lib/node_modules:/opt/vendor/node_modules \
    NODE_ENV=production \
    NPM_CONFIG_UPDATE_NOTIFIER=false

# /opt/vendor/node_modules holds jsdom plus three aliased jQuery builds the DOM
# harness evaluates inside the jsdom window (the legacy side only; the project's
# own copy wins when it ships one):
#   jq1 = jQuery 1.12.4 (+ jq1migrate 1.4.1 restores .live()/.bind()-era APIs)
#   jq3 = jQuery 3.7.1
RUN npm install -g --no-audit --no-fund fast-check@3.22.0 \
 && mkdir -p /opt/vendor && cd /opt/vendor \
 && npm init -y >/dev/null \
 && npm install --no-audit --no-fund --omit=dev \
      jsdom@24.1.3 jq1@npm:jquery@1.12.4 jq3@npm:jquery@3.7.1 jq1migrate@npm:jquery-migrate@1.4.1 \
 && npm cache clean --force \
 && adduser -D -H -s /sbin/nologin -u 10001 sandbox

USER 10001:10001
WORKDIR /code
CMD ["node"]
