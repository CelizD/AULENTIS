#!/usr/bin/env bash
set -euo pipefail
node apps/api/index.mjs > /tmp/aulentis-api.log 2>&1 &
api=$!
node apps/web/node_modules/next/dist/bin/next start apps/web --hostname 127.0.0.1 > /tmp/aulentis-web.log 2>&1 &
web=$!
node apps/worker/index.mjs > /tmp/aulentis-worker.log 2>&1 &
worker=$!
trap 'kill "$api" "$web" "$worker" 2>/dev/null || true; wait "$api" "$web" "$worker" 2>/dev/null || true' EXIT
for i in {1..30}; do
  if curl -fsS http://127.0.0.1:3000 >/dev/null && curl -fsS http://127.0.0.1:3001/health/ready >/dev/null; then
    kill -0 "$worker"
    pnpm smoke
    exit 0
  fi
  sleep 1
done
cat /tmp/aulentis-web.log /tmp/aulentis-api.log /tmp/aulentis-worker.log
exit 1
