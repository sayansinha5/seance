#!/usr/bin/env sh
# Build the Séance sandbox images: seance-py2, seance-py3, seance-node.
# Internet is needed only at build time; runtime uses --network none.
set -eu
cd "$(dirname "$0")"
for name in py2 py3 node; do
  echo "Building seance-$name"
  docker build -f "$name.Dockerfile" -t "seance-$name:latest" .
done
