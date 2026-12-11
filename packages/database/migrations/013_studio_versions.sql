-- Studio version journal. Separate from legacy demo records; no runtime UPDATE/DELETE.
CREATE TABLE aulentis.studio_versions (
 institution_id uuid NOT NULL REFERENCES aulentis.institutions(id),
 entity_id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision BETWEEN 1 AND 1000),
 state text NOT NULL CHECK(state IN ('draft','published','retired')),
 snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object' AND octet_length(snapshot::text)<=150000 AND (snapshot->>'entityId') IS NOT NULL AND snapshot->>'entityId'=entity_id::text),
 actor_subject text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,entity_id,revision),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject)
);
ALTER TABLE aulentis.studio_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.studio_versions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON aulentis.studio_versions FROM PUBLIC;
CREATE POLICY studio_read ON aulentis.studio_versions FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY studio_append ON aulentis.studio_versions FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant());
GRANT SELECT ON aulentis.studio_versions TO aulentis_runtime;
GRANT INSERT(institution_id,entity_id,revision,state,snapshot,actor_subject) ON aulentis.studio_versions TO aulentis_runtime;
CREATE FUNCTION aulentis.guard_studio_revision() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE prev aulentis.studio_versions%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT * INTO prev FROM aulentis.studio_versions WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id ORDER BY revision DESC LIMIT 1;
 IF NEW.revision<>coalesce(prev.revision,0)+1 OR NOT EXISTS (SELECT 1 FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=NEW.actor_subject AND active AND role='admin') OR
 (prev.revision IS NULL AND NEW.state<>'draft') OR prev.state='retired' OR
 (NEW.state='published' AND (prev.state IS DISTINCT FROM 'draft' OR NEW.snapshot IS DISTINCT FROM prev.snapshot)) OR
 (NEW.state='retired' AND (prev.state IS DISTINCT FROM 'published' OR NEW.snapshot IS DISTINCT FROM prev.snapshot))
 THEN RAISE EXCEPTION 'invalid Studio transition' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_studio_revision() FROM PUBLIC;
CREATE TRIGGER studio_revision BEFORE INSERT ON aulentis.studio_versions FOR EACH ROW EXECUTE FUNCTION aulentis.guard_studio_revision();
