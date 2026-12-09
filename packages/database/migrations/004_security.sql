CREATE FUNCTION aulentis.current_tenant() RETURNS uuid LANGUAGE sql STABLE
SET search_path = pg_catalog
AS $$ SELECT nullif(current_setting('app.institution_id', true),'')::uuid $$;
REVOKE ALL ON FUNCTION aulentis.current_tenant() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION aulentis.current_tenant() TO aulentis_runtime,aulentis_reader;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['institutions','campuses','departments','memberships','applications','app_versions','records','audit_events','outbox'] LOOP
  EXECUTE format('ALTER TABLE aulentis.%I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE aulentis.%I FORCE ROW LEVEL SECURITY', t);
  EXECUTE format('CREATE POLICY tenant_scope ON aulentis.%I TO aulentis_runtime,aulentis_reader USING (%I = aulentis.current_tenant()) WITH CHECK (%I = aulentis.current_tenant())',t,
   CASE WHEN t='institutions' THEN 'id' ELSE 'institution_id' END,
   CASE WHEN t='institutions' THEN 'id' ELSE 'institution_id' END);
  EXECUTE format('REVOKE ALL ON aulentis.%I FROM PUBLIC',t);
  EXECUTE format('GRANT SELECT ON aulentis.%I TO aulentis_runtime,aulentis_reader',t);
 END LOOP;
END $$;
GRANT INSERT, UPDATE, DELETE ON aulentis.records TO aulentis_runtime;
GRANT INSERT ON aulentis.audit_events,aulentis.outbox TO aulentis_runtime;
-- Memberships, hierarchy and schemas are read-only at this stage.
-- Audit and outbox are append-only; worker delivery privileges are deferred.
