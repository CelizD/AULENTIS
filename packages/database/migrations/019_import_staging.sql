-- Sandbox staging: normalized values only, short-lived and tenant-scoped.
CREATE TABLE aulentis.import_stages (
 institution_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 receipt_id uuid NOT NULL,
 mapping_version integer NOT NULL,
 entity_id uuid NOT NULL,
 schema_revision integer NOT NULL,
 sheet integer NOT NULL CHECK(sheet BETWEEN 1 AND 10),
 natural_keys text[] NOT NULL CHECK(cardinality(natural_keys) BETWEEN 1 AND 4),
 duplicate_strategy text NOT NULL CHECK(duplicate_strategy IN ('reject','update')),
 total integer NOT NULL CHECK(total BETWEEN 1 AND 2000),
 valid integer NOT NULL CHECK(valid>=0),
 invalid integer NOT NULL CHECK(invalid>=0 AND valid+invalid=total),
 skipped integer NOT NULL CHECK(skipped BETWEEN 0 AND 2000 AND total+skipped<=2000),
 rows_json jsonb NOT NULL CHECK(jsonb_typeof(rows_json)='array' AND jsonb_array_length(rows_json)=valid AND octet_length(rows_json::text)<=5000000),
 errors_json jsonb NOT NULL CHECK(jsonb_typeof(errors_json)='array' AND jsonb_array_length(errors_json)<=164000 AND octet_length(errors_json::text)<=5000000),
 actor_subject text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT (now()+interval '24 hours'),
 PRIMARY KEY(institution_id,id),
 FOREIGN KEY(institution_id,receipt_id,mapping_version) REFERENCES aulentis.import_mappings(institution_id,receipt_id,version),
 FOREIGN KEY(institution_id,entity_id,schema_revision) REFERENCES aulentis.studio_versions(institution_id,entity_id,revision),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject)
);
ALTER TABLE aulentis.import_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.import_stages FORCE ROW LEVEL SECURITY;
REVOKE ALL ON aulentis.import_stages FROM PUBLIC;
CREATE POLICY import_stage_read ON aulentis.import_stages FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY import_stage_insert ON aulentis.import_stages FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant());
CREATE POLICY import_stage_expire ON aulentis.import_stages FOR DELETE TO aulentis_runtime USING(institution_id=aulentis.current_tenant() AND expires_at<=now());
GRANT SELECT,DELETE ON aulentis.import_stages TO aulentis_runtime;
GRANT INSERT(institution_id,receipt_id,mapping_version,entity_id,schema_revision,sheet,natural_keys,duplicate_strategy,total,valid,invalid,skipped,rows_json,errors_json,actor_subject) ON aulentis.import_stages TO aulentis_runtime;
CREATE FUNCTION aulentis.guard_import_stage() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE used bigint; batches bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 IF NOT EXISTS (SELECT 1 FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=NEW.actor_subject AND active AND role='admin')
 OR NOT EXISTS (SELECT 1 FROM aulentis.import_mappings WHERE institution_id=NEW.institution_id AND receipt_id=NEW.receipt_id AND version=NEW.mapping_version AND entity_id=NEW.entity_id AND schema_revision=NEW.schema_revision AND (configuration->>'sheet')::integer=NEW.sheet)
 OR EXISTS (SELECT 1 FROM aulentis.import_mappings WHERE institution_id=NEW.institution_id AND receipt_id=NEW.receipt_id AND version>NEW.mapping_version)
 OR EXISTS (SELECT 1 FROM aulentis.studio_versions WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id AND revision>NEW.schema_revision AND state IN ('published','retired')) THEN
 RAISE EXCEPTION 'invalid stage context' USING ERRCODE='23514'; END IF;
 SELECT count(*),coalesce(sum(octet_length(rows_json::text)+octet_length(errors_json::text)),0) INTO batches,used FROM aulentis.import_stages WHERE institution_id=NEW.institution_id;
 IF batches>=100 OR used+octet_length(NEW.rows_json::text)+octet_length(NEW.errors_json::text)>20000000 THEN
 RAISE EXCEPTION 'stage quota' USING ERRCODE='P0703'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_import_stage() FROM PUBLIC;
CREATE TRIGGER import_stage_guard BEFORE INSERT ON aulentis.import_stages FOR EACH ROW EXECUTE FUNCTION aulentis.guard_import_stage();
