-- Immutable, tenant-scoped mapping configurations, without source values.
CREATE TABLE aulentis.import_mappings (
 institution_id uuid NOT NULL,
 receipt_id uuid NOT NULL,
 version integer NOT NULL CHECK(version BETWEEN 1 AND 100),
 entity_id uuid NOT NULL,
 schema_revision integer NOT NULL,
 configuration jsonb NOT NULL CHECK(jsonb_typeof(configuration)='object' AND octet_length(configuration::text)<=8192),
 actor_subject text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,receipt_id,version),
 FOREIGN KEY(institution_id,receipt_id) REFERENCES aulentis.import_receipts(institution_id,id),
 FOREIGN KEY(institution_id,entity_id,schema_revision) REFERENCES aulentis.studio_versions(institution_id,entity_id,revision),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject)
);
ALTER TABLE aulentis.import_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.import_mappings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON aulentis.import_mappings FROM PUBLIC;
CREATE POLICY import_mapping_read ON aulentis.import_mappings FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY import_mapping_append ON aulentis.import_mappings FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant());
GRANT SELECT ON aulentis.import_mappings TO aulentis_runtime;
GRANT INSERT(institution_id,receipt_id,version,entity_id,schema_revision,configuration,actor_subject) ON aulentis.import_mappings TO aulentis_runtime;
CREATE FUNCTION aulentis.guard_import_mapping() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE item jsonb;
BEGIN
 IF NOT (NEW.configuration ?& ARRAY['sheet','header','columns']) OR NEW.configuration - ARRAY['sheet','header','columns'] <> '{}'::jsonb
 OR jsonb_typeof(NEW.configuration->'sheet') IS DISTINCT FROM 'number'
 OR jsonb_typeof(NEW.configuration->'header') IS DISTINCT FROM 'number'
 OR (NEW.configuration->>'sheet') !~ '^[1-9][0-9]?$'
 OR (NEW.configuration->>'sheet')::integer > 10
 OR (NEW.configuration->>'header') !~ '^[1-9][0-9]{0,3}$'
 OR (NEW.configuration->>'header')::integer > 2001
 OR jsonb_typeof(NEW.configuration->'columns') IS DISTINCT FROM 'array' THEN
 RAISE EXCEPTION 'invalid mapping configuration' USING ERRCODE='23514'; END IF;
 IF jsonb_array_length(NEW.configuration->'columns') NOT BETWEEN 1 AND 40 THEN
 RAISE EXCEPTION 'invalid mapping columns' USING ERRCODE='23514'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(NEW.configuration->'columns') LOOP
  IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR NOT (item ?& ARRAY['column','field','mode'])
  OR item - ARRAY['column','field','mode'] <> '{}'::jsonb
  OR jsonb_typeof(item->'column') IS DISTINCT FROM 'number'
  OR (item->>'column') !~ '^[1-9][0-9]?$' OR (item->>'column')::integer > 40
  OR jsonb_typeof(item->'field') IS DISTINCT FROM 'string' OR (item->>'field') !~ '^[a-z][a-z0-9_]{0,63}$'
  OR jsonb_typeof(item->'mode') IS DISTINCT FROM 'string'
  OR (item->>'mode') NOT IN ('text','integer','decimal-dot','decimal-comma','date-iso','date-dmy','date-mdy','date-excel','boolean') THEN
  RAISE EXCEPTION 'invalid mapping column' USING ERRCODE='23514'; END IF;
 END LOOP;
 IF (SELECT count(DISTINCT value->>'column') FROM jsonb_array_elements(NEW.configuration->'columns')) <> jsonb_array_length(NEW.configuration->'columns')
 OR (SELECT count(DISTINCT value->>'field') FROM jsonb_array_elements(NEW.configuration->'columns')) <> jsonb_array_length(NEW.configuration->'columns') THEN
 RAISE EXCEPTION 'duplicate mapping column or field' USING ERRCODE='23514'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 IF NOT EXISTS (SELECT 1 FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=NEW.actor_subject AND active AND role='admin') THEN
 RAISE EXCEPTION 'invalid mapping actor' USING ERRCODE='23514'; END IF;
 IF NEW.version <> (SELECT coalesce(max(version),0)+1 FROM aulentis.import_mappings WHERE institution_id=NEW.institution_id AND receipt_id=NEW.receipt_id) THEN
 RAISE EXCEPTION 'mapping revision conflict' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM aulentis.studio_versions WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id AND revision=NEW.schema_revision AND state='published')
 OR EXISTS (SELECT 1 FROM aulentis.studio_versions WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id AND revision>NEW.schema_revision AND state IN ('published','retired')) THEN
 RAISE EXCEPTION 'inactive mapping schema' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_import_mapping() FROM PUBLIC;
CREATE TRIGGER import_mapping_guard BEFORE INSERT ON aulentis.import_mappings FOR EACH ROW EXECUTE FUNCTION aulentis.guard_import_mapping();
