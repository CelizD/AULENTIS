-- Immutable data revisions; legacy records remain untouched.
CREATE TABLE aulentis.studio_record_revisions (
 institution_id uuid NOT NULL, entity_id uuid NOT NULL, record_id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision BETWEEN 1 AND 10000),
 schema_revision integer NOT NULL,
 values_json jsonb NOT NULL CHECK(jsonb_typeof(values_json)='object' AND octet_length(values_json::text)<=150000),
 deleted boolean NOT NULL DEFAULT false,
 actor_subject text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,entity_id,record_id,revision),
 FOREIGN KEY(institution_id,entity_id,schema_revision) REFERENCES aulentis.studio_versions(institution_id,entity_id,revision),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject)
);
ALTER TABLE aulentis.studio_record_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.studio_record_revisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON aulentis.studio_record_revisions FROM PUBLIC;
CREATE POLICY record_read ON aulentis.studio_record_revisions FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY record_append ON aulentis.studio_record_revisions FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant());
GRANT SELECT ON aulentis.studio_record_revisions TO aulentis_runtime;
GRANT INSERT(institution_id,entity_id,record_id,revision,schema_revision,values_json,deleted,actor_subject) ON aulentis.studio_record_revisions TO aulentis_runtime;
CREATE FUNCTION aulentis.guard_studio_record() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE prev aulentis.studio_record_revisions%ROWTYPE; published integer; current_state text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT * INTO prev FROM aulentis.studio_record_revisions WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id AND record_id=NEW.record_id ORDER BY revision DESC LIMIT 1;
 SELECT state INTO current_state FROM aulentis.studio_versions WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id ORDER BY revision DESC LIMIT 1;
 SELECT max(revision) INTO published FROM aulentis.studio_versions WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id AND state='published';
 IF NEW.revision<>coalesce(prev.revision,0)+1 OR prev.deleted OR
 NOT EXISTS (SELECT 1 FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=NEW.actor_subject AND active AND role='admin') OR
 published IS NULL OR
 (prev.revision IS NULL AND (NEW.deleted OR NEW.schema_revision<>published)) OR
 (prev.revision IS NOT NULL AND NEW.schema_revision<>prev.schema_revision) OR
 (NOT NEW.deleted AND current_state='retired') OR
 (NEW.deleted AND NEW.values_json IS DISTINCT FROM prev.values_json)
 THEN RAISE EXCEPTION 'invalid Studio record revision' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_studio_record() FROM PUBLIC;
CREATE TRIGGER studio_record_revision BEFORE INSERT ON aulentis.studio_record_revisions FOR EACH ROW EXECUTE FUNCTION aulentis.guard_studio_record();
