#!/usr/bin/env bash
set -euo pipefail
# Disposable isolated database and restore; no production URL accepted.
name="aulentis-f02-${RANDOM}-$$"
dir="$(mktemp -d)"
trap 'docker rm -f "$name-mail" "$name-oidc" "$name" >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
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
CREATE ROLE aulentis_test_onboarding LOGIN PASSWORD 'synthetic-onboarding' IN ROLE aulentis_onboarding;
SQL
export TEST_DATABASE_URL="postgres://postgres:synthetic-only@127.0.0.1:$port/postgres"
export TEST_RUNTIME_URL="postgres://aulentis_test_runtime:synthetic-runtime@127.0.0.1:$port/postgres"
export TEST_READER_URL="postgres://aulentis_test_reader:synthetic-reader@127.0.0.1:$port/postgres"
export TEST_ONBOARDING_URL="postgres://aulentis_test_onboarding:synthetic-onboarding@127.0.0.1:$port/postgres"
docker exec "$name" createdb -U postgres fresh
docker exec -i "$name" psql -v ON_ERROR_STOP=1 -U postgres -d fresh < packages/database/bootstrap.sql
TEST_DATABASE_URL="postgres://postgres:synthetic-only@127.0.0.1:$port/fresh" node --input-type=module -e 'import assert from "node:assert/strict"; import {migrate} from "./packages/database/migrate.mjs"; assert.equal((await migrate(process.env.TEST_DATABASE_URL,{through:4})).length,4); assert.deepEqual(await migrate(process.env.TEST_DATABASE_URL,{through:4}),[]);'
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

# Apply F03 after the F02 snapshot/restore gate, exercising upgrade.
export TEST_DATABASE_URL="postgres://postgres:synthetic-only@127.0.0.1:$port/postgres"
node --test apps/api/tests/security.integration.mjs
node --test packages/database/tests/onboarding.integration.mjs
node --test apps/api/tests/organization.integration.mjs
node --test apps/api/tests/memberships.integration.mjs
node --test apps/api/tests/settings.integration.mjs
node --test apps/api/tests/context.integration.mjs
node --test apps/api/tests/audit.integration.mjs

# F04 archive recovery: full upgraded synthetic database, compare immutable history and runtime permissions.
node packages/database/tests/audit-snapshot.mjs > "$dir/f04-before"
export BACKUP_KEY="$(openssl rand -hex 32)"
start=$SECONDS
docker exec "$name" pg_dump -U postgres -Fc postgres | openssl enc -aes-256-cbc -salt -pbkdf2 -pass env:BACKUP_KEY > "$dir/f04-backup.enc"
docker exec "$name" createdb -U postgres restored_f04
openssl enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_KEY -in "$dir/f04-backup.enc" | docker exec -i "$name" pg_restore -U postgres -d restored_f04 --exit-on-error
unset BACKUP_KEY
TEST_DATABASE_URL="postgres://postgres:synthetic-only@127.0.0.1:$port/restored_f04" TEST_RUNTIME_URL="postgres://aulentis_test_runtime:synthetic-runtime@127.0.0.1:$port/restored_f04" node packages/database/tests/audit-snapshot.mjs > "$dir/f04-after"
diff -u "$dir/f04-before" "$dir/f04-after"
echo "AT-F04.06 recovery passed; synthetic audit snapshot RPO=0; seconds=$((SECONDS-start))"

# F10 upgrade gate: build populated F09 schema before applying 029.
export TEST_F10_UPGRADE=1
node --test apps/api/tests/studio.integration.mjs
node --test apps/api/tests/studio-records.integration.mjs
node --test apps/api/tests/studio-migrations.integration.mjs
node --test apps/api/tests/import-ingest.integration.mjs
node --test apps/api/tests/import-mapping.integration.mjs
node --test apps/api/tests/import-staging.integration.mjs
node --test apps/api/tests/import-confirm.integration.mjs
node --test apps/api/tests/import-reconciliation.integration.mjs
node --test apps/api/tests/secure-exports.integration.mjs
node --test apps/api/tests/formula-publication.integration.mjs
node --test apps/api/tests/formula-parity.integration.mjs
node --test apps/api/tests/workflow-model.integration.mjs
node --test apps/api/tests/workflow-simulation.integration.mjs
node --test apps/api/tests/workflow-runs.integration.mjs
node --test apps/api/tests/workflow-actions.integration.mjs
node --test apps/api/tests/workflow-deadlines.integration.mjs
node --test apps/api/tests/workflow-integrated.integration.mjs
node --test apps/api/tests/notification-audience.integration.mjs
node --test apps/api/tests/notification-templates.integration.mjs
node --test apps/api/tests/notification-outbox.integration.mjs

# Real IdP test; separate disposable Keycloak and rate-window fixture, never a live tenant.
# Earlier HTTP suites use ephemeral ports that may collide with the fixed OIDC origin.
# Copy the fully upgraded synthetic DB; reset rate windows ONLY in this disposable clone.
# Runtime privileges and consume_security_rate retain the actual 60/minute limit.
docker exec "$name" createdb -U postgres -T postgres isolated_idp
docker exec "$name" psql -v ON_ERROR_STOP=1 -U postgres -d isolated_idp -c 'TRUNCATE aulentis.security_rate_windows'
docker run -d --name "$name-mail" --network host -e MP_SMTP_BIND_ADDR=127.0.0.1:39034 -e MP_UI_BIND_ADDR=127.0.0.1:39033 axllent/mailpit:v1.21.8 >/dev/null
docker run -d --name "$name-oidc" --network host -e KC_BOOTSTRAP_ADMIN_USERNAME=synthetic-admin -e KC_BOOTSTRAP_ADMIN_PASSWORD=synthetic-admin-only \
  -v "$PWD/infra/keycloak/realm-test.json:/opt/keycloak/data/import/realm-test.json:ro" \
  quay.io/keycloak/keycloak:26.4.7 start-dev --import-realm --hostname-strict=false --http-host=127.0.0.1 --http-port=39032 >/dev/null
export TEST_KEYCLOAK_ISSUER="http://127.0.0.1:39032/realms/aulentis-test"
for i in {1..120}; do
  if curl -fsS "$TEST_KEYCLOAK_ISSUER/.well-known/openid-configuration" >/dev/null 2>&1; then break; fi
  sleep 2
done
curl -fsS "$TEST_KEYCLOAK_ISSUER/.well-known/openid-configuration" >/dev/null
TEST_DATABASE_URL="postgres://postgres:synthetic-only@127.0.0.1:$port/isolated_idp" TEST_RUNTIME_URL="postgres://aulentis_test_runtime:synthetic-runtime@127.0.0.1:$port/isolated_idp" node --test apps/api/tests/keycloak.integration.mjs || { docker logs "$name-oidc" 2>&1 | grep -E "WARN|ERROR" | sed -E "s/(token|code|session_state)=[^ &]+/\1=REDACTED/g" | tail -20; exit 1; }
