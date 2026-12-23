#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
if [ ! -f .env ]; then
  python3 -m backend.setup_demo --mode local_rag
fi
mkdir -p private_data/server-corpus
docker compose config --quiet
docker compose build api
docker compose build web
docker compose up -d --wait --wait-timeout 120
curl -fsS http://127.0.0.1:8080/api/health
curl -fsS http://127.0.0.1:8080/ >/dev/null
