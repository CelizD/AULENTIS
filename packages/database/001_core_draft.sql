-- PROPOSED schema; not deployed. Run migrations using an owner distinct from application role.
-- Verified server must set app.institution_id within the same transaction only after membership authorization.
BEGIN;
CREATE SCHEMA IF NOT EXISTS aulentis;
CREATE TABLE aulentis.institutions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE aulentis.departments (
 institution_id uuid NOT NULL REFERENCES aulentis.institutions(id), id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL, PRIMARY KEY (institution_id,id), UNIQUE (institution_id,name)
);
CREATE TABLE aulentis.memberships (
 institution_id uuid NOT NULL REFERENCES aulentis.institutions(id), subject text NOT NULL,
 role text NOT NULL CHECK (role IN ('admin','designer','reviewer','requester','auditor')),
 active boolean NOT NULL DEFAULT true, PRIMARY KEY(institution_id,subject)
);
CREATE TABLE aulentis.applications (
 institution_id uuid NOT NULL REFERENCES aulentis.institutions(id), id uuid NOT NULL DEFAULT gen_random_uuid(),
 department_id uuid, name text NOT NULL, PRIMARY KEY(institution_id,id),
 FOREIGN KEY(institution_id,department_id) REFERENCES aulentis.departments(institution_id,id)
);
CREATE TABLE aulentis.app_versions (
 institution_id uuid NOT NULL, app_id uuid NOT NULL, version integer NOT NULL CHECK(version > 0),
 schema_json jsonb NOT NULL CHECK(jsonb_typeof(schema_json) = 'object'),
 PRIMARY KEY(institution_id,app_id,version),
 FOREIGN KEY(institution_id,app_id) REFERENCES aulentis.applications(institution_id,id)
);
CREATE TABLE aulentis.records (
 institution_id uuid NOT NULL, app_id uuid NOT NULL, schema_version integer NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(), values_json jsonb NOT NULL CHECK(jsonb_typeof(values_json) = 'object'),
 status text NOT NULL CHECK(status IN ('draft','pending','approved','rejected')),
 revision integer NOT NULL DEFAULT 1 CHECK(revision > 0), created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,id),
 FOREIGN KEY(institution_id,app_id,schema_version) REFERENCES aulentis.app_versions(institution_id,app_id,version)
);
CREATE TABLE aulentis.audit_events (
 institution_id uuid NOT NULL REFERENCES aulentis.institutions(id), id uuid NOT NULL DEFAULT gen_random_uuid(),
 actor_subject text NOT NULL, action text NOT NULL, target_id uuid, at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,id)
);
CREATE FUNCTION aulentis.current_tenant() RETURNS uuid LANGUAGE sql STABLE AS
 $$ SELECT nullif(current_setting('app.institution_id', true),'')::uuid $$;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['departments','memberships','applications','app_versions','records','audit_events'] LOOP
  EXECUTE format('ALTER TABLE aulentis.%I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE aulentis.%I FORCE ROW LEVEL SECURITY', t);
  EXECUTE format('CREATE POLICY tenant_scope ON aulentis.%I USING (institution_id = aulentis.current_tenant()) WITH CHECK (institution_id = aulentis.current_tenant())',t);
 END LOOP;
END $$;
ALTER TABLE aulentis.institutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.institutions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON aulentis.institutions USING (id = aulentis.current_tenant()) WITH CHECK (id = aulentis.current_tenant());
-- Explicit grants, immutable audit, membership bootstrap, roles, per-record permissions,
-- workflow/outbox and migration tests remain release blockers. Never expose this schema directly.
COMMIT;
