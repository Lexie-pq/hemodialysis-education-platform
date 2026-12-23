#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
if [ ! -f .env ]; then
  python3 -m backend.setup_demo --mode local_rag
fi
mkdir -p private_data/server-corpus
chmod 750 private_data/server-corpus
if ! grep -q "^CORPUS_GID=" .env; then
  printf "\nCORPUS_GID=%s\n" "$(stat -c %g private_data/server-corpus)" >> .env
fi
docker compose config --quiet
docker compose build api
docker compose build web
docker compose up -d --wait --wait-timeout 120
curl -fsS http://127.0.0.1:8080/api/health
curl -fsS http://127.0.0.1:8080/ >/dev/null
