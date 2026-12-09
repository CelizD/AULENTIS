#!/usr/bin/env bash
set -euo pipefail
# Disposable isolated database and restore; no production URL accepted.
name="aulentis-f02-${RANDOM}-$$"
dir="$(mktemp -d)"
trap 'docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
docker run -d --name "$name" -e POSTGRES_PASSWORD=synthetic-only -p 127.0.0.1::5432 postgres:16 >/dev/null
for i in {1..60}; do
  if docker exec "$name" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "$name" pg_isready -h 127.0.0.1 -U postgres
port="$(docker port "$name" 5432/tcp | cut -d: -f2)"
docker exec -i "$name" psql -v ON_ERROR_STOP=1 -U postgres < packages/database/bootstrap.sql
docker exec -i "$name" psql -v ON_ERROR_STOP=1 -U postgres <<'SQL'
CREATE ROLE aulentis_test_runtime LOGIN PASSWORD 'synthetic-runtime' IN ROLE aulentis_runtime;
CREATE ROLE aulentis_test_reader LOGIN PASSWORD 'synthetic-reader' IN ROLE aulentis_reader;
SQL
export TEST_DATABASE_URL="postgres://postgres:synthetic-only@127.0.0.1:$port/postgres"
export TEST_RUNTIME_URL="postgres://aulentis_test_runtime:synthetic-runtime@127.0.0.1:$port/postgres"
export TEST_READER_URL="postgres://aulentis_test_reader:synthetic-reader@127.0.0.1:$port/postgres"
docker exec "$name" createdb -U postgres fresh
docker exec -i "$name" psql -v ON_ERROR_STOP=1 -U postgres -d fresh < packages/database/bootstrap.sql
TEST_DATABASE_URL="postgres://postgres:synthetic-only@127.0.0.1:$port/fresh" node --input-type=module -e 'import assert from "node:assert/strict"; import {migrate} from "./packages/database/migrate.mjs"; assert.equal((await migrate(process.env.TEST_DATABASE_URL)).length,4); assert.deepEqual(await migrate(process.env.TEST_DATABASE_URL),[]);'
node --test packages/database/tests/integration.mjs
node packages/database/tests/snapshot.mjs > "$dir/before"
# Encrypt the temporary synthetic backup; key stays in the disposable process environment.
export BACKUP_KEY="$(openssl rand -hex 32)"
start=$SECONDS
docker exec "$name" pg_dump -U postgres -Fc postgres | openssl enc -aes-256-cbc -salt -pbkdf2 -pass env:BACKUP_KEY > "$dir/backup.enc"
docker exec "$name" createdb -U postgres restored
openssl enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_KEY -in "$dir/backup.enc" | docker exec -i "$name" pg_restore -U postgres -d restored --exit-on-error
unset BACKUP_KEY
export TEST_DATABASE_URL="postgres://postgres:synthetic-only@127.0.0.1:$port/restored"
node packages/database/tests/snapshot.mjs > "$dir/after"
diff -u "$dir/before" "$dir/after"
cat "$dir/after"
# Restore must keep RLS and the runtime grants, not only row counts.
TEST_RUNTIME_URL="postgres://aulentis_test_runtime:synthetic-runtime@127.0.0.1:$port/restored" node packages/database/tests/restore-check.mjs
echo "AT-F02.06 / AT-X09 restore passed; backup + restore seconds=$((SECONDS-start)); synthetic snapshot RPO=0"
