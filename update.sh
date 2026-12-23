#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
mkdir -p private_data/backups
snapshot="private_data/backups/$(date -u +%Y%m%dT%H%M%SZ).db"
docker compose exec -T api python -c 'import sqlite3,sys
src=sqlite3.connect("file:/state/app.db?mode=ro",uri=True)
dst=sqlite3.connect(":memory:")
src.backup(dst)
sys.stdout.buffer.write(dst.serialize())' > "$snapshot"
test -s "$snapshot"
git pull --ff-only
sh deploy.sh
