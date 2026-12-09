# PostgreSQL F02
PostgreSQL 16, four sequential migrations with SHA-256 ledger and advisory lock. The old draft is preserved in Git history, not executable. The migration login must be authorized to assume the NOLOGIN migration owner; the API login must inherit only runtime, never migrator or admin. Run bootstrap with a database administrator. The migrator cannot read tenant rows after FORCE RLS; future backfills need scoped, reviewed policies or an authorized maintenance procedure. Migration failures roll back the current transaction; never drop historical data as a rollback.

`pnpm test:db` provisions a disposable PostgreSQL container on loopback, with synthetic roles and data, runs fresh and upgrade cases, concurrency, RLS, and encrypted temporary backup/restore. No production URL accepted by the script. No database is exposed to the browser; F03 must supply verified identity and F06 schema/domain authorization before enabling record endpoints.

## ERD
```mermaid
erDiagram
 institutions ||--o{ campuses : contains
 institutions ||--o{ memberships : authorizes
 campuses ||--o{ departments : contains
 institutions ||--o{ applications : owns
 departments o|--o{ applications : scopes
 applications ||--o{ app_versions : versions
 app_versions ||--o{ records : defines
 records ||--o{ audit_events : tracks
 records ||--o{ outbox : emits
 memberships ||--o{ audit_events : acts
```

All tenant references include institution_id; institutions uses its own ID. Department must match campus. UTC instants stored as timestamptz. Unique operation ID and record revision/event type prevent duplicate effects. Read committed optimistic UPDATE compares expected revision; a concurrent writer waits for the row lock then rechecks the predicate. No external dispatch yet. Audit contains actor subject (opaque identity), action enum, target, correlation and timestamp only. Candidate retention: 365 days online, longer only with approved legal/operational policy; no automated purge until approval, no runtime deletion.

| Role | Access |
|---|---|
| aulentis_migrator | Owns schema/DDL and ledger; no login, no bypass |
| aulentis_runtime | Tenant SELECT; record CRUD; audit and outbox INSERT; no other mutations |
| aulentis_reader | Tenant SELECT only |
| PUBLIC | No schema access |
| administrator | Isolated fixture/provisioning, not API |

Context uses transaction-local set_config after validated identity and checks active membership/institution before exposing any query. RLS guards against omitted filters, not arbitrary SQL by compromised runtime credentials (which can set context). Never grant database access to untrusted callers. The repository restricts draft updates to preliminary roles; record/field permissions and schema validation remain F03/F06 gates. Pool credentials require separate provisioning and secrets management.

## Recovery
001–003 are additive: rollback by restoring a pre-change backup into a separate database or deploying the prior compatible application; do not DROP. 004 is fail-closed: never disable RLS for rollback; fix forward or restore isolated pre-change backup with access blocked. Validate migrations, row/constraint hashes, runtime policies and job state before cutover. CI measures backup/restore of synthetic data only; production RPO/RTO and key custody remain F23/F25 gates.
