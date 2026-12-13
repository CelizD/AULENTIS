-- F09.02: versioned trigger configurations, not event deliveries or executable schedules.
CREATE TABLE aulentis.workflow_trigger_versions (
 institution_id uuid NOT NULL, workflow_id uuid NOT NULL, trigger_id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision BETWEEN 1 AND 30),
 workflow_revision integer NOT NULL,
 kind text NOT NULL CHECK(kind IN ('record_changed','scheduled_date','api_event')),
 definition jsonb NOT NULL CHECK(jsonb_typeof(definition)='object' AND octet_length(definition::text)<=2048
   AND definition ?& ARRAY['contractVersion','kind','config'] AND (definition->>'contractVersion') IS NOT DISTINCT FROM '1'
   AND definition - ARRAY['contractVersion','kind','config']='{}'::jsonb
   AND definition->'contractVersion'='1'::jsonb
   AND (definition->>'kind') IS NOT DISTINCT FROM kind AND jsonb_typeof(definition->'config')='object'
   AND CASE kind
     WHEN 'record_changed' THEN definition->'config' ? 'field' AND (definition->'config')-'field'='{}'::jsonb AND jsonb_typeof(definition->'config'->'field')='string' AND definition->'config'->>'field' ~ '^[a-z][a-z0-9_]{0,63}$'
     WHEN 'scheduled_date' THEN definition->'config' ? 'date' AND (definition->'config')-'date'='{}'::jsonb AND jsonb_typeof(definition->'config'->'date')='string' AND definition->'config'->>'date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     WHEN 'api_event' THEN definition->'config' ? 'name' AND (definition->'config')-'name'='{}'::jsonb AND jsonb_typeof(definition->'config'->'name')='string' AND length(definition->'config'->>'name')<=64 AND definition->'config'->>'name' ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){0,3}$'
     ELSE false END),
 actor_subject text NOT NULL, session_hash text NOT NULL, membership_revision integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,workflow_id,trigger_id,revision),
 FOREIGN KEY(institution_id,workflow_id,workflow_revision) REFERENCES aulentis.workflow_versions(institution_id,workflow_id,revision),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,session_hash) REFERENCES aulentis.sessions(institution_id,token_hash)
);
CREATE INDEX workflow_trigger_pin_idx ON aulentis.workflow_trigger_versions(institution_id,workflow_id,workflow_revision);
ALTER TABLE aulentis.workflow_trigger_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.workflow_trigger_versions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON aulentis.workflow_trigger_versions FROM PUBLIC;
CREATE POLICY workflow_trigger_read ON aulentis.workflow_trigger_versions FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY workflow_trigger_append ON aulentis.workflow_trigger_versions FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant());
GRANT SELECT ON aulentis.workflow_trigger_versions TO aulentis_runtime;
GRANT INSERT(institution_id,workflow_id,trigger_id,revision,workflow_revision,kind,definition,actor_subject,session_hash,membership_revision) ON aulentis.workflow_trigger_versions TO aulentis_runtime;
CREATE FUNCTION aulentis.guard_workflow_trigger() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE prev aulentis.workflow_trigger_versions%ROWTYPE; w aulentis.workflow_versions%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT * INTO w FROM aulentis.workflow_versions WHERE institution_id=NEW.institution_id AND workflow_id=NEW.workflow_id AND revision=NEW.workflow_revision;
 SELECT * INTO prev FROM aulentis.workflow_trigger_versions WHERE institution_id=NEW.institution_id AND workflow_id=NEW.workflow_id AND trigger_id=NEW.trigger_id ORDER BY revision DESC LIMIT 1;
 IF NOT aulentis.formula_actor(NEW.institution_id,NEW.actor_subject,NEW.session_hash,NEW.membership_revision)
  OR w.state IS DISTINCT FROM 'published'
  OR NOT aulentis.formula_schema_current(NEW.institution_id,w.entity_id,w.schema_revision)
  OR NEW.revision<>coalesce(prev.revision,0)+1
  OR (SELECT count(*) FROM aulentis.workflow_trigger_versions WHERE institution_id=NEW.institution_id)>=500
  OR (prev.revision IS NULL AND (SELECT count(DISTINCT trigger_id) FROM aulentis.workflow_trigger_versions WHERE institution_id=NEW.institution_id AND workflow_id=NEW.workflow_id)>=10)
 THEN RAISE EXCEPTION 'invalid workflow trigger revision' USING ERRCODE='23514'; END IF;
 IF NEW.kind='scheduled_date' AND to_char((NEW.definition->'config'->>'date')::date,'YYYY-MM-DD') IS DISTINCT FROM NEW.definition->'config'->>'date'
 THEN RAISE EXCEPTION 'invalid scheduled date' USING ERRCODE='23514'; END IF;
 IF NEW.kind='record_changed' AND NOT EXISTS (
   SELECT 1 FROM aulentis.studio_versions sv
   CROSS JOIN LATERAL jsonb_array_elements(sv.snapshot->'sections') AS section
   CROSS JOIN LATERAL jsonb_array_elements(section->'fields') AS field
   WHERE sv.institution_id=NEW.institution_id AND sv.entity_id=w.entity_id AND sv.revision=w.schema_revision AND sv.state='published'
   AND coalesce(field->'visibleWhen','null'::jsonb)='null'::jsonb
   AND field->'field'->>'type' IN ('integer','decimal','money','text','boolean','date','enum')
   AND field->'field'->>'key'=NEW.definition->'config'->>'field')
 THEN RAISE EXCEPTION 'invalid trigger field' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_workflow_trigger() FROM PUBLIC;
CREATE TRIGGER workflow_trigger_guard BEFORE INSERT ON aulentis.workflow_trigger_versions FOR EACH ROW EXECUTE FUNCTION aulentis.guard_workflow_trigger();
ALTER TABLE aulentis.security_events DROP CONSTRAINT security_events_action_check;
ALTER TABLE aulentis.security_events ADD CHECK(action IN ('login','logout','denied','invitation.created','invitation.accepted','membership.suspended','context.campus_changed','context.retired','operation.invalid','operation.conflict','studio.grant.changed','studio.export','formula.published','formula.queued','formula.viewed','workflow.draft_saved','workflow.published','workflow.trigger_registered'));
