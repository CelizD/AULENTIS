-- Stable workflow identity (institution_id, workflow_id) and append-only draft/publication snapshots.
-- No run, trigger, task, action execution or worker is introduced by F09.01.
CREATE TABLE aulentis.workflow_versions (
 institution_id uuid NOT NULL, workflow_id uuid NOT NULL, revision integer NOT NULL CHECK(revision BETWEEN 1 AND 100),
 entity_id uuid NOT NULL, schema_revision integer NOT NULL,
 state text NOT NULL CHECK(state IN ('draft','published')),
 snapshot jsonb NOT NULL CHECK(snapshot ?& ARRAY['contractVersion','entityId','schemaRevision','name','nodes','edges'] AND jsonb_typeof(snapshot->'name')='string' AND jsonb_typeof(snapshot)='object' AND octet_length(snapshot::text)<=64000
  AND (snapshot->>'contractVersion') IS NOT DISTINCT FROM '1' AND (snapshot->>'entityId') IS NOT DISTINCT FROM entity_id::text AND (snapshot->>'schemaRevision') IS NOT DISTINCT FROM schema_revision::text
  AND jsonb_typeof(snapshot->'nodes')='array' AND jsonb_array_length(snapshot->'nodes')<=30
  AND jsonb_typeof(snapshot->'edges')='array' AND jsonb_array_length(snapshot->'edges')<=60),
 actor_subject text NOT NULL, session_hash text NOT NULL, membership_revision integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,workflow_id,revision),
 FOREIGN KEY(institution_id,entity_id,schema_revision) REFERENCES aulentis.studio_versions(institution_id,entity_id,revision),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,session_hash) REFERENCES aulentis.sessions(institution_id,token_hash)
);
CREATE INDEX workflow_entity_idx ON aulentis.workflow_versions(institution_id,entity_id,workflow_id,revision DESC);
ALTER TABLE aulentis.workflow_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.workflow_versions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON aulentis.workflow_versions FROM PUBLIC;
CREATE POLICY workflow_read ON aulentis.workflow_versions FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY workflow_append ON aulentis.workflow_versions FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant());
GRANT SELECT ON aulentis.workflow_versions TO aulentis_runtime;
GRANT INSERT(institution_id,workflow_id,revision,entity_id,schema_revision,state,snapshot,actor_subject,session_hash,membership_revision) ON aulentis.workflow_versions TO aulentis_runtime;
CREATE FUNCTION aulentis.guard_workflow_revision() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE prev aulentis.workflow_versions%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT * INTO prev FROM aulentis.workflow_versions WHERE institution_id=NEW.institution_id AND workflow_id=NEW.workflow_id ORDER BY revision DESC LIMIT 1;
 IF NOT aulentis.formula_actor(NEW.institution_id,NEW.actor_subject,NEW.session_hash,NEW.membership_revision)
  OR NOT aulentis.formula_schema_current(NEW.institution_id,NEW.entity_id,NEW.schema_revision)
  OR NEW.revision<>coalesce(prev.revision,0)+1
  OR (prev.revision IS NOT NULL AND prev.entity_id<>NEW.entity_id)
  OR (SELECT count(*) FROM aulentis.workflow_versions WHERE institution_id=NEW.institution_id)>=1000
  OR (prev.revision IS NULL AND (SELECT count(DISTINCT workflow_id) FROM aulentis.workflow_versions WHERE institution_id=NEW.institution_id)>=50)
  OR (NEW.state='published' AND (prev.state IS DISTINCT FROM 'draft' OR prev.schema_revision<>NEW.schema_revision OR prev.snapshot IS DISTINCT FROM NEW.snapshot))
 THEN RAISE EXCEPTION 'invalid workflow revision' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_workflow_revision() FROM PUBLIC;
CREATE TRIGGER workflow_revision_guard BEFORE INSERT ON aulentis.workflow_versions FOR EACH ROW EXECUTE FUNCTION aulentis.guard_workflow_revision();
ALTER TABLE aulentis.security_events DROP CONSTRAINT security_events_action_check;
ALTER TABLE aulentis.security_events ADD CHECK(action IN ('login','logout','denied','invitation.created','invitation.accepted','membership.suspended','context.campus_changed','context.retired','operation.invalid','operation.conflict','studio.grant.changed','studio.export','formula.published','formula.queued','formula.viewed','workflow.draft_saved','workflow.published'));
